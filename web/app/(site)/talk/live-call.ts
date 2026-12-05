import { GoogleGenAI, type LiveConnectConfig, type LiveServerMessage, type Session } from "@google/genai";

// One voice session in the browser: microphone in, speech out. Copied from ../talk.tsx, plus the
// report_outcome tool call. "agent" is Pariti; "them" is the person at the microphone.

export type Who = "agent" | "them";
export type Pass = { token: string; model: string; config: LiveConnectConfig };
type Events = {
  startText?: string; // sent to the model when the call starts; leave out when the person speaks first
  onText: (who: Who, text: string) => void;
  onReport: (args: Record<string, unknown>) => void;
  onEnd: () => void; // called once, however the call ends
  onError: (message: string) => void;
};

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Starts the call and returns the function that ends it.
export async function startCall(pass: Pass, ev: Events): Promise<() => void> {
  let mic: MediaStream | undefined;
  let input: AudioContext | undefined;
  let output: AudioContext | undefined;
  let session: Session | undefined;
  let ended = false;
  let started = false; // onEnd is only for a call that started
  let next = 0;
  let playing: AudioBufferSourceNode[] = [];

  const end = () => {
    if (ended) return;
    ended = true;
    mic?.getTracks().forEach((t) => t.stop());
    input?.close().catch(() => {});
    output?.close().catch(() => {});
    session?.close();
    session = undefined;
    if (started) ev.onEnd();
  };

  const play = (pcm: Int16Array) => {
    if (!output) return;
    const buf = output.createBuffer(1, pcm.length, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
    const src = output.createBufferSource();
    src.buffer = buf;
    src.connect(output.destination);
    next = Math.max(next, output.currentTime);
    src.start(next);
    next += buf.duration;
    playing.push(src);
    src.onended = () => (playing = playing.filter((p) => p !== src));
  };

  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => {
      throw new Error("The microphone is blocked. Allow it in the browser and try again.");
    });
    output = new AudioContext({ sampleRate: 24000 });

    const ai = new GoogleGenAI({ apiKey: pass.token, httpOptions: { apiVersion: "v1alpha" } });
    session = await ai.live.connect({
      model: pass.model,
      config: pass.config,
      callbacks: {
        onmessage(m: LiveServerMessage) {
          const c = m.serverContent;
          if (c?.interrupted) {
            playing.forEach((p) => p.stop());
            playing = [];
            next = 0;
          }
          for (const p of c?.modelTurn?.parts ?? []) {
            if (!p.inlineData?.data) continue;
            const raw = Uint8Array.from(atob(p.inlineData.data), (ch) => ch.charCodeAt(0));
            play(new Int16Array(raw.buffer, 0, raw.length >> 1));
          }
          if (c?.inputTranscription?.text) ev.onText("them", c.inputTranscription.text);
          if (c?.outputTranscription?.text) ev.onText("agent", c.outputTranscription.text);

          for (const f of m.toolCall?.functionCalls ?? []) {
            session?.sendToolResponse({ functionResponses: [{ id: f.id, name: f.name, response: { ok: true } }] });
            if (f.name !== "report_outcome") continue;
            ev.onReport(f.args ?? {});
            // Let the last words play, then hang up.
            const left = output ? Math.max(0, next - output.currentTime) : 0;
            setTimeout(end, Math.min(8000, left * 1000 + 1500));
          }
        },
        onerror: () => ev.onError("The voice connection dropped."),
        onclose: () => end(),
      },
    });

    input = new AudioContext({ sampleRate: 16000 });
    const node = input.createScriptProcessor(2048, 1, 1);
    node.onaudioprocess = (e) => {
      const f = e.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-1, Math.min(1, f[i])) * 32767;
      session?.sendRealtimeInput({ audio: { data: b64(new Uint8Array(pcm.buffer)), mimeType: "audio/pcm;rate=16000" } });
    };
    input.createMediaStreamSource(mic).connect(node);
    node.connect(input.destination);

    if (ended) throw new Error("The voice connection closed at once.");
    if (ev.startText) session.sendRealtimeInput({ text: ev.startText });
    started = true;
  } catch (e) {
    end(); // releases the microphone; not started, so no onEnd
    throw e instanceof Error ? e : new Error("Could not start the call.");
  }
  return end;
}
