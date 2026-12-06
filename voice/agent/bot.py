"""Pariti's voice on WhatsApp calls, built on Pipecat.

Meta sends the caller's WebRTC offer to the main server, which forwards it here. Pipecat's
WhatsApp transport answers the call and runs one pipeline per caller: WhatsApp audio <-> Gemini Live.
What the agent says and what its tools do stay in the main server (one memory for chat and voice):
this service asks it for the caller's brief and passes every tool call back to it.
"""

import asyncio
import os
import re
import time
import uuid
import wave

import aiohttp
from aiohttp import web
from google import genai
from google.genai import live as genai_live
from google.genai import types as genai_types
from google.genai.types import HttpOptions
from loguru import logger
from pipecat.adapters.schemas.function_schema import FunctionSchema
from pipecat.adapters.schemas.tools_schema import ToolsSchema
from pipecat.frames.frames import InputAudioRawFrame, LLMRunFrame
from pipecat.processors.audio.audio_buffer_processor import AudioBufferProcessor
from pipecat.processors.frame_processor import FrameProcessor
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineTask
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair
from pipecat.services.google.gemini_live.llm import GeminiLiveLLMService
from pipecat.services.llm_service import FunctionCallParams
from pipecat.transports.base_transport import TransportParams
from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
from aiortc import RTCSessionDescription
from pipecat.transports.sip.connection import SIPConnection
from pipecat.transports.sip.transport import SIPParams, SIPTransport
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.whatsapp.api import WhatsAppApi, WhatsAppWebhookRequest
from pipecat.transports.whatsapp.client import WhatsAppClient
from pipecat.transports.daily.transport import DailyParams, DailyTransport
from pipecat.transports.daily.utils import DailyRESTHelper, DailyRoomParams, DailyRoomProperties, DailyRoomSipParams

from recording import OggRecording
from phone import dialin_call, dialout_failure, gemini_schema, phone_line

SERVER = os.environ.get("SERVER_URL", "http://127.0.0.1:8787")
SECRET = {"x-voice-secret": os.environ["VOICE_SECRET"]}


# Pipecat always names a voice and a speech language. Our browser voice, which sounds better,
# leaves both to the model: do the same, unless the person chose a voice on their settings page.
_live_connect = genai_live.AsyncLive.connect


def _connect_with_model_voice(self, *, model, config=None):
    speech = getattr(getattr(config, "generation_config", None), "speech_config", None)
    if speech is not None:
        speech.language_code = None
        voice = speech.voice_config and speech.voice_config.prebuilt_voice_config
        if not voice or voice.voice_name == "auto":
            speech.voice_config = None
    return _live_connect(self, model=model, config=config)


genai_live.AsyncLive.connect = _connect_with_model_voice


class Gemini(GeminiLiveLLMService):
    # Pipecat 1.17 only knows the 3.x live models' way of starting a turn; newer ones need it too.
    @property
    def _is_gemini_3(self) -> bool:
        v = self._gemini_version
        return v is not None and v[0] >= 3


async def fetch_brief(http: aiohttp.ClientSession, caller: str) -> dict:
    async with http.get(f"{SERVER}/voice/brief", params={"from": caller}, headers=SECRET) as r:
        return await r.json()


def gemini_for(brief: dict) -> "Gemini":
    return Gemini(
        api_key=os.environ["GEMINI_API_KEY"],
        system_instruction=brief["instructions"],
        tools=ToolsSchema(
            standard_tools=[
                FunctionSchema(
                    name=t["name"],
                    description=t["description"],
                    properties=gemini_schema({"properties": t["parameters"].get("properties", {})})["properties"],
                    required=t["parameters"].get("required", []),
                )
                for t in brief["tools"]
            ]
        ),
        settings=GeminiLiveLLMService.Settings(
            model=os.environ.get("GEMINI_MODEL", "gemini-4-live"),
            language=brief["language"],
            voice=brief.get("voice") or "auto",
        ),
        http_options=HttpOptions(api_version="v1beta"),
    )


async def converse(transport, caller: str, brief: dict, http: aiohttp.ClientSession, hang_up, started=None,
                   greet_on="on_client_connected", stop: asyncio.Event | None = None, log_transcript=False, kind="phone"):
    """Run one conversation on any transport: the call's audio <-> Gemini Live, tools via the server.
    The agent starts speaking on `greet_on`; setting `stop` ends the call. Every call is recorded (both sides, mono)
    and kept with its transcript by the server; `kind` is the line it came in on: whatsapp, phone or daily."""
    ref = brief.get("ref")
    call_id, begun = str(uuid.uuid4()), time.time()
    rec = OggRecording()
    audio = AudioBufferProcessor(sample_rate=16000, num_channels=1, buffer_size=16000 * 2 * 30, auto_start_recording=True)

    @audio.event_handler("on_audio_data")
    async def on_audio(_p, pcm, rate, _channels):
        try:
            rec.write(pcm, rate)
        except Exception as e:
            logger.error(f"recording: {e}")

    llm = gemini_for(brief)
    # The speech language code is left to the model (_connect_with_model_voice), so the first words follow this message:
    # it names the opening language that the server chose (the dialed number's country, or the person's setting).
    opening = {"hu-HU": "Hungarian", "en-US": "English"}.get(brief.get("language") or "", "")
    start = "The call has just been answered. Start speaking now" + (f", in {opening}." if opening else ".")
    context = LLMContext([{"role": "user", "content": start}])
    pair = LLMContextAggregatorPair(context)
    task = PipelineTask(Pipeline([transport.input(), pair.user(), llm, transport.output(), audio, pair.assistant()]))

    async def tool(p: FunctionCallParams):
        body = {"from": caller, "name": p.function_name, "args": dict(p.arguments or {}), "ref": ref}
        async with http.post(f"{SERVER}/voice/tool", json=body, headers=SECRET) as r:
            out = await r.json()
        await p.result_callback(out)
        if out.get("hangup"):  # the goodbye was said: let it play out, then end the call
            await asyncio.sleep(6)
            await hang_up()

    for t in brief["tools"]:
        llm.register_function(t["name"], tool)

    @transport.event_handler(greet_on)
    async def connected(_transport, _client):
        logger.info(f"call connected: {caller[:5]}…")
        await task.queue_frames([LLMRunFrame()])

    @transport.event_handler("on_client_disconnected")
    async def disconnected(_transport, _client):
        await task.cancel()

    runner = asyncio.create_task(PipelineRunner(handle_sigint=False).run(task))

    async def stopper():
        await stop.wait()
        await task.cancel()

    watcher = asyncio.create_task(stopper()) if stop else None
    try:
        if started:
            await asyncio.sleep(0.5)  # let the transport attach before the call is answered or dialled
            await started()
        await runner
    finally:
        if watcher:
            watcher.cancel()
        # Whoever hung up: the server saves the call into the person's memory and chat.
        text = transcript(context)
        if log_transcript:
            logger.info("daily call transcript: " + (text.replace("\n", " | ") or "(nothing said)"))
        call = {"id": call_id, "counterpart": caller, "direction": "out" if ref else "in", "kind": kind,
                "started_at": int(begun * 1000), "duration_s": round(time.time() - begun)}
        body = {"from": caller, "name": "call_ended", "args": {"transcript": text, "call": call}, "ref": ref}
        try:
            async with http.post(f"{SERVER}/voice/tool", json=body, headers=SECRET) as r:
                if r.status != 200:
                    logger.error(f"call_ended: {r.status} {(await r.text())[:200]}")
        except Exception as e:
            logger.error(f"call_ended: {e}")
        await asyncio.sleep(0.3)  # the last chunk of audio is handed over when the pipeline closes
        try:
            data = await asyncio.to_thread(rec.close)
            if data:
                async with http.post(f"{SERVER}/voice/recording", params={"id": call_id, "ext": "ogg", "from": caller, "direction": call["direction"], "kind": kind}, data=data, headers=SECRET) as r:
                    if r.status != 200:
                        logger.error(f"recording upload: {r.status}")
        except Exception as e:
            logger.error(f"recording: {e}")


def transcript(context: LLMContext) -> str:
    """The call as text lines, from the conversation Pipecat kept (the opening prompt left out)."""
    lines = []
    for m in context.get_messages()[1:]:
        if not isinstance(m, dict) or m.get("role") not in ("user", "assistant"):
            continue
        c = m.get("content")
        text = c if isinstance(c, str) else " ".join(p.get("text", "") for p in c or [] if isinstance(p, dict))
        if text.strip():
            lines.append(f"{'Them' if m['role'] == 'user' else 'Pariti'}: {text.strip()}")
    return "\n".join(lines)


async def talk(connection, caller: str, http: aiohttp.ClientSession, brief: dict | None = None):
    """One WhatsApp call. A caller's brief comes from the server; a call we placed brings its own."""
    brief = brief or await fetch_brief(http, caller)
    transport = SmallWebRTCTransport(
        webrtc_connection=connection,
        params=TransportParams(audio_in_enabled=True, audio_out_enabled=True),
    )
    await converse(transport, caller, brief, http, connection.disconnect, kind="whatsapp")


# ---- Ordinary phone calls through a SIP provider (Zadarma): one SIP connection per call.
SIP_DOMAIN = os.environ.get("SIP_DOMAIN", "sip.zadarma.com")


def sip_connection() -> SIPConnection:
    return SIPConnection(
        user=os.environ["SIP_USER"],
        domain=SIP_DOMAIN,
        password=os.environ["SIP_PASSWORD"],
        reg_interval=60,  # frequent refreshes keep the server's firewall path to the provider open
        max_concurrent_calls=4,
        audio_codecs=("PCMA", "PCMU"),
    )


def sip_number(sip_from: str) -> str:
    """The caller's number from a SIP From header such as "x" <sip:36201234567@host>."""
    m = re.search(r"sip:\+?(\d+)@", sip_from or "")
    return m.group(1) if m else ""


async def sip_listen(http: aiohttp.ClientSession, calls: set):
    """Keep one connection waiting for a call to the number; answer each call with the agent."""
    while True:
        connection = sip_connection()
        incoming: asyncio.Future = asyncio.get_running_loop().create_future()

        async def on_incoming(_c, data):
            if not incoming.done():
                incoming.set_result(data)

        connection.add_event_handler("incoming", on_incoming)
        try:
            await connection.connect()
            logger.info(f"SIP registered as {connection.aor}")
            data = await incoming
        except Exception as e:
            logger.error(f"SIP listen: {e}")
            await asyncio.sleep(30)
            continue
        caller = sip_number(data.get("sipFrom", ""))

        async def answer_call(connection=connection, caller=caller):
            try:
                brief = await fetch_brief(http, caller)
                transport = SIPTransport(connection, SIPParams(audio_in_enabled=True, audio_out_enabled=True, auto_answer=False))
                await converse(transport, caller, brief, http, connection.hangup, started=connection.answer, kind="phone")
            except Exception as e:
                logger.error(f"SIP call: {e}")
                await connection.disconnect()

        t = asyncio.create_task(answer_call())
        calls.add(t)
        t.add_done_callback(calls.discard)
        # loop: a fresh connection waits for the next call while this one talks


async def sip_dial(brief: dict, http: aiohttp.ClientSession, failed):
    """Ring a phone number from our number and run the conversation."""
    connection = sip_connection()
    transport = SIPTransport(connection, SIPParams(audio_in_enabled=True, audio_out_enabled=True))
    answered = False
    ready = asyncio.Event()

    @transport.event_handler("on_connected")
    async def on_connected(_t, _d=None):
        ready.set()

    @transport.event_handler("on_dialout_answered")
    async def on_answered(_t, _d):
        nonlocal answered
        answered = True

    @transport.event_handler("on_dialout_error")
    async def on_error(_t, data):
        logger.error(f"SIP dial-out: {data}")

    async def place():
        await asyncio.wait_for(ready.wait(), 20)
        _, err = await transport.start_dialout({"sipUri": f"sip:+{brief['to'].lstrip('+')}@{SIP_DOMAIN}"})
        if err:
            raise RuntimeError(err)

    async def call_closed(_c, data):
        if not answered:
            await failed(brief, "they did not pick up")

    connection.add_event_handler("call_closed", call_closed)
    async def call_failed(_c, data):
        await failed(brief, data.get("message") or "the call failed")

    connection.add_event_handler("call_failed", call_failed)
    await converse(transport, brief["to"], brief, http, connection.hangup, started=place, kind="phone")


# ---- Ordinary phone calls through our Daily (daily.co) number: one Daily room per call, the phone joins it.
DAILY_API = os.environ.get("DAILY_API_URL", "https://api.daily.co/v1")
MIN_CALL_SECS = float(os.environ.get("DAILY_MIN_CALL_SECS", "60"))
# Calls to our Daily number may come from machines, such as Meta's call that reads a WhatsApp verification code.
AUTOMATED = (
    "If the caller is a recording or an automated voice (for example one reading out a verification code), "
    "do not talk over it and do not end the call: stay silent and listen until it has finished."
)
_caller_id: dict[str, str | None] = {}


def daily_rest(http: aiohttp.ClientSession) -> DailyRESTHelper:
    return DailyRESTHelper(daily_api_key=os.environ["DAILY_API_KEY"], daily_api_url=DAILY_API, aiohttp_session=http)


async def daily_room(http: aiohttp.ClientSession, **properties) -> tuple[str, str]:
    """A private room that ends itself after an hour, and an owner token for the agent."""
    rest = daily_rest(http)
    props = DailyRoomProperties(exp=int(time.time()) + 3600, eject_at_room_exp=True, **properties)
    room = await rest.create_room(DailyRoomParams(privacy="private", properties=props))
    return room.url, await rest.get_token(room.url, 3600)


async def daily_caller_id(http: aiohttp.ClientSession) -> str | None:
    """The id Daily gave DAILY_PHONE_NUMBER, so calls show our number. None: Daily picks."""
    number = os.environ.get("DAILY_PHONE_NUMBER", "")
    if number and number not in _caller_id:
        auth = {"Authorization": f"Bearer {os.environ['DAILY_API_KEY']}"}
        async with http.get(f"{DAILY_API}/purchased-phone-numbers", headers=auth) as r:
            data = await r.json()
        _caller_id[number] = next((n["id"] for n in data.get("data", []) if n.get("number") == number), None)
    return _caller_id.get(number)


def put_through(transport, http: aiohttp.ClientSession, call: dict, stop: asyncio.Event):
    """Put the held call into the room once its SIP endpoint is ready. Pipecat 1.17 sends the whole
    dialin-ready event (now {"sipEndpoint": ..., "provider": ...}) as the URI, which Daily refuses."""

    @transport.event_handler("on_dialin_ready")
    async def on_dialin_ready(_t, ready):
        sip_uri = ready.get("sipEndpoint") if isinstance(ready, dict) else ready
        body = {"callId": call["call_id"], "callDomain": call["call_domain"], "sipUri": sip_uri}
        auth = {"Authorization": f"Bearer {os.environ['DAILY_API_KEY']}"}
        async with http.post(f"{DAILY_API}/dialin/pinlessCallUpdate", json=body, headers=auth) as r:
            if r.status != 200:
                logger.error(f"Daily pinlessCallUpdate {r.status}: {(await r.text())[:200]}")
                stop.set()


# Machines that call to read out a code (Meta verifying the number for WhatsApp): no conversation,
# only their words, recorded and transcribed into the log.
VERIFY_CALLERS = {re.sub(r"\D", "", n) for n in os.environ.get("VERIFY_CALLERS", "15415265577").split(",") if n.strip()}


class Recorder(FrameProcessor):
    def __init__(self):
        super().__init__()
        self.pcm = bytearray()
        self.rate = 16000

    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        if isinstance(frame, InputAudioRawFrame):
            self.rate = frame.sample_rate
            self.pcm += frame.audio
        await self.push_frame(frame, direction)


def transcribe(path: str) -> str:
    """Gemini's exact transcript of a WAV file, digits as digits."""
    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"], http_options=HttpOptions(api_version="v1beta"))
    audio = open(path, "rb").read()
    r = client.models.generate_content(
        model=os.environ.get("GEMINI_TEXT_MODEL", "gemini-flash-latest"),
        contents=[genai_types.Part.from_bytes(data=audio, mime_type="audio/wav"), "Transcribe exactly, digits as digits."],
    )
    return (r.text or "").strip()


async def daily_record(call: dict, http: aiohttp.ClientSession):
    """Answer a verification call silently: record the caller up to 90 s or until they hang up, then transcribe."""
    url, token = await daily_room(http, sip=DailyRoomSipParams(display_name=call["caller"] or "caller", sip_mode="dial-in", num_endpoints=1))
    transport = DailyTransport(url, token, "Pariti", DailyParams(api_key=os.environ["DAILY_API_KEY"], api_url=DAILY_API,
                                                                  audio_in_enabled=True, audio_in_sample_rate=16000))
    stop = asyncio.Event()
    put_through(transport, http, call, stop)
    rec = Recorder()
    task = PipelineTask(Pipeline([transport.input(), rec]))

    @transport.event_handler("on_client_disconnected")
    async def gone(_t, _c):
        stop.set()

    runner = asyncio.create_task(PipelineRunner(handle_sigint=False).run(task))
    try:
        await asyncio.wait_for(stop.wait(), 90)
    except TimeoutError:
        pass
    await task.cancel()
    await runner
    try:
        await daily_rest(http).delete_room_by_url(url)
    except Exception as e:
        logger.error(f"Daily room cleanup: {e}")
    path = f"/tmp/verify-{int(time.time())}.wav"
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rec.rate)
        w.writeframes(bytes(rec.pcm))
    logger.info(f"Daily verify call recorded: {path}, {len(rec.pcm) / 2 / rec.rate:.1f} s")
    text = await asyncio.to_thread(transcribe, path)
    logger.info("daily call transcript: VERIFY " + text.replace("\n", " | "))


async def daily_call(http, url: str, token: str, caller: str, brief: dict, setup=None, **kw):
    """Run the conversation in a Daily room; at the end the room is deleted, which hangs up the phone."""
    transport = DailyTransport(
        url, token, "Pariti",
        DailyParams(api_key=os.environ["DAILY_API_KEY"], api_url=DAILY_API, audio_in_enabled=True, audio_out_enabled=True),
    )
    stop = asyncio.Event()
    begun = time.monotonic()
    dialin = kw.pop("dialin", None)
    if dialin:
        put_through(transport, http, dialin, stop)

    async def hang_up():
        # Stay on the line for at least a minute: an automated caller (Meta reading a verification code)
        # repeats itself, and an early report_outcome must not cut it off.
        await asyncio.sleep(max(0.0, MIN_CALL_SECS - (time.monotonic() - begun)))
        stop.set()

    if setup:
        setup(transport, stop)
    joined = asyncio.Event()

    @transport.event_handler("on_client_connected")
    async def on_joined(_t, _p):
        joined.set()

    @transport.event_handler("on_dialin_error")
    async def on_dialin_error(_t, data):
        stop.set()

    async def watchdog():  # the phone never reached the room (a dropped dial-in, a dial-out nobody took)
        try:
            await asyncio.wait_for(joined.wait(), 90)
        except TimeoutError:
            logger.error("Daily: no phone joined the room in 90 s")
            stop.set()

    watch = asyncio.create_task(watchdog())
    try:
        await converse(transport, caller, brief, http, hang_up, stop=stop, kind="daily", **kw)
    finally:
        watch.cancel()
        try:
            await daily_rest(http).delete_room_by_url(url)
        except Exception as e:
            logger.error(f"Daily room cleanup: {e}")


async def daily_answer(call: dict, http: aiohttp.ClientSession):
    """A call to our Daily number: Daily holds it until the agent is in a room, then puts it through."""
    caller = call["caller"]
    if caller in VERIFY_CALLERS:
        logger.info(f"Daily verify call from {caller}")
        return await daily_record(call, http)
    brief, (url, token) = await asyncio.gather(
        fetch_brief(http, caller),
        daily_room(http, sip=DailyRoomSipParams(display_name=caller or "caller", sip_mode="dial-in", num_endpoints=1)),
    )
    logger.info(f"Daily call from {caller[:5]}…")
    brief = {**brief, "instructions": f"{brief['instructions']}\n{AUTOMATED}"}
    await daily_call(http, url, token, caller, brief, dialin=call, log_transcript=True)


async def daily_dial(brief: dict, http: aiohttp.ClientSession, failed):
    """Ring a phone number from our Daily number and run the conversation once they answer."""
    url, token = await daily_room(http, enable_dialout=True)
    answered = False
    done = False

    def setup(transport, stop: asyncio.Event):
        async def give_up(reason: str):
            nonlocal done
            if not done:
                done = True
                logger.error(f"Daily dial-out: {reason}")
                await failed(brief, reason)
                stop.set()

        @transport.event_handler("on_joined")
        async def joined(t, _data):
            settings = {"phoneNumber": f"+{brief['to']}"}
            try:
                if caller_id := await daily_caller_id(http):
                    settings["callerId"] = caller_id
            except Exception as e:
                logger.warning(f"Daily caller id: {e}")
            _, err = await t.start_dialout(settings)
            if err:
                await give_up(dialout_failure(brief["to"], err))

        @transport.event_handler("on_dialout_answered")
        async def on_answered(_t, _data):
            nonlocal answered
            answered = True

        @transport.event_handler("on_dialout_error")
        async def on_error(_t, data):
            await give_up(dialout_failure(brief["to"], data))

        @transport.event_handler("on_dialout_stopped")
        async def on_stopped(_t, _data):
            if not answered:
                await give_up("they did not pick up")

    await daily_call(http, url, token, brief["to"], brief, setup=setup, greet_on="on_dialout_answered")


# ---- A mock provider for tests: no phone. Pariti and a pretend customer-service agent (Gemini Live, its own
# voice, no tools) talk in one Daily room. Pariti's side is the normal call (recording, transcript, call_ended,
# report_outcome); the mock side keeps nothing.
MOCK_VOICE = os.environ.get("MOCK_VOICE", "Charon")
MOCK_MAX_SECS = float(os.environ.get("MOCK_MAX_SECS", "420"))
MOCK_PERSONA = (
    "You work in customer service at {provider}, answering the phone. Speak {language}, short natural phone sentences. "
    "The caller says they act for a customer. First check that: ask the customer's name and what the call is about. "
    "Refuse the first request politely (the price is the price). When they push back or mention leaving, offer one concrete "
    "cheaper plan or a discount with a number, then answer their questions about it. When they are done, say goodbye."
)


async def mock_provider(url: str, token: str, mock: dict, language: str, done: asyncio.Event):
    """The other side of a mock call: listens first, answers as the provider. Ends when `done` is set or Pariti leaves."""
    provider = mock.get("provider") or "the provider"
    transport = DailyTransport(url, token, provider, DailyParams(api_key=os.environ["DAILY_API_KEY"], api_url=DAILY_API,
                                                                  audio_in_enabled=True, audio_out_enabled=True))
    llm = Gemini(
        api_key=os.environ["GEMINI_API_KEY"],
        system_instruction=mock.get("instructions") or MOCK_PERSONA.format(provider=provider, language=language),
        settings=GeminiLiveLLMService.Settings(model=os.environ.get("GEMINI_MODEL", "gemini-4-live"), language=language,
                                               voice=mock.get("voice") or MOCK_VOICE),
        inference_on_context_initialization=False,  # the caller speaks first
        http_options=HttpOptions(api_version="v1beta"),
    )
    context = LLMContext([{"role": "user", "content": "You just picked up the phone. Wait for the caller to speak, then answer."}])
    pair = LLMContextAggregatorPair(context)
    task = PipelineTask(Pipeline([transport.input(), pair.user(), llm, transport.output(), pair.assistant()]), enable_rtvi=False)  # no RTVI chatter to Pariti

    @transport.event_handler("on_client_connected")
    async def connected(_t, _c):
        await task.queue_frames([LLMRunFrame()])

    @transport.event_handler("on_client_disconnected")
    async def gone(_t, _c):
        done.set()

    runner = asyncio.create_task(PipelineRunner(handle_sigint=False).run(task))
    try:
        await asyncio.wait_for(done.wait(), MOCK_MAX_SECS)
    except TimeoutError:
        logger.warning("mock provider: call too long, ending it")
    finally:
        await task.cancel()
        await runner


async def mock_dial(brief: dict, http: aiohttp.ClientSession):
    """A negotiation call to a mock provider: one Daily room; Pariti joins, then the mock; the room is deleted after."""
    url, token = await daily_room(http)
    mock_token = await daily_rest(http).get_token(url, 3600)
    done = asyncio.Event()
    mock: asyncio.Task | None = None
    logger.info(f"mock call to {brief['mock'].get('provider')}")

    def setup(transport, stop: asyncio.Event):
        @transport.event_handler("on_joined")
        async def joined(_t, _data):  # the mock answers once Pariti is in the room, so Pariti sees it join
            nonlocal mock
            mock = asyncio.create_task(mock_provider(url, mock_token, brief["mock"], brief.get("language") or "en-US", done))
            mock.add_done_callback(lambda _m: stop.set())  # the mock gave up (too long, or failed): end the call

    try:
        await daily_call(http, url, token, brief["to"], brief, setup=setup)  # deletes the room at the end
    finally:
        done.set()
        if mock:
            await asyncio.gather(mock, return_exceptions=True)


async def main():
    http = aiohttp.ClientSession()
    whatsapp = WhatsAppClient(
        whatsapp_token=os.environ["META_TOKEN"],
        phone_number_id=os.environ["META_PHONE_ID"],
        session=http,
    )
    # A call is answered as the number it was made to: the app may carry more than one number
    # (the registered one and Meta's test number), and only some of them have calling on.
    clients = {os.environ["META_PHONE_ID"]: whatsapp}

    def client_for(body: dict) -> WhatsAppClient:
        for entry in body.get("entry", []):
            for change in entry.get("changes", []):
                pid = str(change.get("value", {}).get("metadata", {}).get("phone_number_id") or "")
                if pid:
                    if pid not in clients:
                        clients[pid] = WhatsAppClient(whatsapp_token=os.environ["META_TOKEN"], phone_number_id=pid, session=http)
                    return clients[pid]
        return whatsapp
    calls: set[asyncio.Task] = set()

    def start(connection, number, brief=None):
        t = asyncio.create_task(talk(connection, number, http, brief))
        calls.add(t)
        t.add_done_callback(calls.discard)

    async def on_call(connection, call):
        start(connection, call.from_ or "")

    # Calls we place. Meta takes our WebRTC offer, rings the person, and posts their answer to the webhook.
    ringing: dict[str, tuple[SmallWebRTCConnection, dict]] = {}
    graph = f"{WhatsAppApi.BASE_URL}{os.environ['META_PHONE_ID']}/calls"
    auth = {"Authorization": f"Bearer {os.environ['META_TOKEN']}"}

    async def failed(brief: dict, reason: str):
        body = {"from": brief["to"], "name": "call_failed", "args": {"reason": reason}, "ref": brief["ref"]}
        async with http.post(f"{SERVER}/voice/tool", json=body, headers=SECRET):
            pass

    async def dial(req: web.Request):
        if req.headers.get("x-voice-secret") != SECRET["x-voice-secret"]:
            return web.json_response({}, status=401)
        brief = await req.json()
        if brief.get("via") == "mock":
            if not os.environ.get("DAILY_API_KEY"):
                return web.json_response({"error": "Mock calls need DAILY_API_KEY."}, status=503)

            async def run_mock():
                try:
                    await mock_dial(brief, http)
                except Exception as e:
                    logger.error(f"mock call: {e}")
                    await failed(brief, f"the mock call failed ({e})")

            t = asyncio.create_task(run_mock())
            calls.add(t)
            t.add_done_callback(calls.discard)
            return web.json_response({"ok": True})
        if brief.get("via") == "phone":
            line = phone_line(to=str(brief.get("to", "")))
            if not line:
                return web.json_response({"error": "No phone line is set up."}, status=503)
            t = asyncio.create_task((daily_dial if line == "daily" else sip_dial)(brief, http, failed))
            calls.add(t)
            t.add_done_callback(calls.discard)
            return web.json_response({"ok": True})
        connection = SmallWebRTCConnection(whatsapp._ice_servers)
        connection.pc.addTransceiver("audio", direction="sendrecv")
        await connection.pc.setLocalDescription(await connection.pc.createOffer())
        offer = whatsapp._filter_sdp_for_whatsapp(connection.pc.localDescription.sdp)
        body = {"messaging_product": "whatsapp", "to": brief["to"], "action": "connect", "session": {"sdp_type": "offer", "sdp": offer}}
        async with http.post(graph, json=body, headers=auth) as r:
            out = await r.json()
        if "calls" not in out:
            await connection.disconnect()
            return web.json_response(out, status=502)
        ringing[out["calls"][0]["id"]] = (connection, brief)
        return web.json_response({"ok": True})

    async def ours(body: dict) -> bool:
        """Handle webhook events of calls we placed. True if this webhook was about one."""
        mine = False
        for entry in body.get("entry", []):
            for change in entry.get("changes", []):
                for call in change.get("value", {}).get("calls", []):
                    if call.get("id") not in ringing:
                        continue
                    mine = True
                    connection, brief = ringing[call["id"]]
                    if call.get("event") == "connect":
                        await connection.pc.setRemoteDescription(RTCSessionDescription(sdp=call["session"]["sdp"], type="answer"))
                        brief["answered"] = True
                        whatsapp._ongoing_calls_map[call["id"]] = connection
                        start(connection, brief["to"], brief)
                    elif call.get("event") == "terminate":
                        del ringing[call["id"]]
                        whatsapp._ongoing_calls_map.pop(call["id"], None)
                        await connection.disconnect()
                        if not brief.get("answered"):
                            await failed(brief, "they did not pick up")
        return mine

    async def webhook(req: web.Request):
        # Already checked as coming from Meta by the main server; only it may post here.
        if req.headers.get("x-voice-secret") != SECRET["x-voice-secret"]:
            return web.json_response({}, status=401)
        try:
            body = await req.json()
            if not await ours(body):
                await client_for(body).handle_webhook_request(WhatsAppWebhookRequest(**body), on_call)
        except Exception as e:
            logger.error(f"call webhook: {e}")
            return web.json_response({"error": str(e)}, status=500)
        return web.json_response({"ok": True})

    async def daily_dialin(req: web.Request):
        # Daily's pinless dial-in webhook, checked (signature) and passed on by the main server.
        if req.headers.get("x-voice-secret") != SECRET["x-voice-secret"]:
            return web.json_response({}, status=401)
        call = dialin_call(await req.json())
        if call and os.environ.get("DAILY_API_KEY"):

            async def answer():
                try:
                    await daily_answer(call, http)
                except Exception as e:
                    logger.error(f"Daily call: {e}")

            t = asyncio.create_task(answer())
            calls.add(t)
            t.add_done_callback(calls.discard)
        return web.json_response({"ok": True})

    async def busy(req: web.Request):
        # Deploys wait while a call runs (update.sh): calls in progress and calls we placed that are still ringing.
        if req.headers.get("x-voice-secret") != SECRET["x-voice-secret"]:
            return web.json_response({}, status=401)
        live = sum(1 for t in calls if t is not listener)
        rings = sum(1 for _, brief in ringing.values() if not brief.get("answered"))
        return web.json_response({"busy": live + rings, "calls": live, "ringing": rings})

    listener = None
    app = web.Application()
    app.router.add_get("/busy", busy)
    app.router.add_post("/call", webhook)
    app.router.add_post("/dial", dial)
    app.router.add_post("/daily/dialin", daily_dialin)
    runner = web.AppRunner(app)
    await runner.setup()
    port = int(os.environ.get("AGENT_PORT", "8788"))
    await web.TCPSite(runner, "127.0.0.1", port).start()
    logger.info(f"voice agent on :{port}")
    # SIP_INBOUND=0 (the dev copy, sharing production's line): place calls only, leave incoming calls to production.
    if os.environ.get("SIP_USER") and os.environ.get("SIP_INBOUND", "1") != "0":
        listener = asyncio.create_task(sip_listen(http, calls))
        calls.add(listener)
    await asyncio.Event().wait()


if __name__ == "__main__":
    asyncio.run(main())
