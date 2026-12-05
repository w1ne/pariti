"use client";

import { useEffect, useRef, useState } from "react";
import { GoogleGenAI, type LiveServerMessage, type Session } from "@google/genai";

// A voice conversation with the agent: microphone in, speech out, straight from the browser.
// `mine`: the signed-in person's own call (on /app), with their memory and Pariti's tools; the agent server runs each
// tool call (/api/talk/tool), and the transcript goes into their chat when the call ends.

type Line = { who: "you" | "pariti"; text: string };

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// `inline`: the buttons in place (the dashboard's chat panel), not floating at the bottom of the page; with mute.
export default function Talk({ context = "", mine = false, inline = false, compact = false, disabled = false, onActive, onLines, onComplete }: { context?: string; mine?: boolean; inline?: boolean; compact?: boolean; disabled?: boolean; onActive?: (active: boolean) => void; onLines?: (lines: Line[]) => void; onComplete?: (lines: Line[]) => void }) {
  const [state, setState] = useState<"idle" | "starting" | "live">("idle");
  const [muted, setMuted] = useState(false);
  const mute = useRef(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState("");
  const stop = useRef<() => void>(() => {});
  const said = useRef<Line[]>([]); // the conversation so far, for the end of the session
  const [phone, setPhone] = useState("");
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => () => stop.current(), []);

  async function callMe() {
    setNote("Calling…");
    const res = await fetch("/api/callme", { method: "POST", body: JSON.stringify({ to: phone }) });
    const r = await res.json().catch(() => ({ error: "Failed." }));
    setNote(r.error ?? "Your phone will ring in a few seconds.");
  }

  const tool = async (name: string, args: object) =>
    (await (await fetch("/api/talk/tool", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, args }) })).json()) as { result: string; hangup?: boolean };

  async function start() {
    setState("starting");
    onActive?.(true);
    setError("");
    setLines([]);
    let mic: MediaStream | undefined;
    let input: AudioContext | undefined;
    let output: AudioContext | undefined;
    let session: Session | undefined;
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      mic?.getTracks().forEach((t) => t.stop());
      input?.close().catch(() => {});
      output?.close().catch(() => {});
      const current = session;
      session = undefined;
      current?.close();
      setState("idle");
      mute.current = false;
      setMuted(false);
      // The visitor may have given their WhatsApp number: then Pariti keeps the conversation for that chat.
      const t = said.current.map((l) => `${l.who === "you" ? "Them" : "Pariti"}: ${l.text}`).join("\n");
      onComplete?.(said.current.map(l => ({...l})));
      onActive?.(false);
      said.current = [];
      if (mine) {
        if (t) tool("call_ended", { transcript: t }).catch(() => {});
      } else if (/\d|plus|twenty|thirty|harminc|húsz/i.test(t))
        fetch("/api/talk/end", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcript: t }) }).catch(() => {});
    };
    stop.current = end;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (ended) { mic.getTracks().forEach(t => t.stop()); return; }
      const res = await fetch("/api/voice", { method: "POST", body: JSON.stringify({ context, mine }) });
      const pass = await res.json();
      if (ended) return;
      if (pass.error) throw new Error(pass.error);

      output = new AudioContext({ sampleRate: 24000 });
      let next = 0;
      let playing: AudioBufferSourceNode[] = [];
      const play = (pcm: Int16Array) => {
        const buf = output!.createBuffer(1, pcm.length, 24000);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
        const src = output!.createBufferSource();
        src.buffer = buf;
        src.connect(output!.destination);
        next = Math.max(next, output!.currentTime);
        src.start(next);
        next += buf.duration;
        playing.push(src);
        src.onended = () => (playing = playing.filter((p) => p !== src));
      };
      const say = (who: Line["who"], text: string) => {
        const last = said.current[said.current.length - 1];
        if (last?.who === who) last.text += text;
        else said.current.push({ who, text });
        onLines?.(said.current.map(l => ({...l})));
        setLines((l) => {
          const last = l[l.length - 1];
          return last?.who === who ? [...l.slice(0, -1), { who, text: last.text + text }] : [...l, { who, text }];
        });
      };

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
            // Pariti's tools: run by the agent server, the answers go back into the call. report_outcome hangs up.
            if (m.toolCall?.functionCalls?.length) {
              const calls = m.toolCall.functionCalls;
              Promise.all(calls.map((f) => tool(f.name ?? "", f.args ?? {}).catch(() => ({ result: "Failed.", hangup: false }))))
                .then((out) => {
                  session?.sendToolResponse({ functionResponses: calls.map((f, i) => ({ id: f.id, name: f.name, response: { result: out[i].result } })) });
                  if (out.some((o) => o.hangup)) setTimeout(() => stop.current(), 4000); // let the goodbye finish
                })
                .catch(() => {});
            }
            if (c?.inputTranscription?.text) say("you", c.inputTranscription.text);
            if (c?.outputTranscription?.text) say("pariti", c.outputTranscription.text);
          },
          onerror: () => { setError("The voice connection dropped."); end(); },
          onclose: () => end(),
        },
      });

      if (ended) { session?.close(); return; }
      input = new AudioContext({ sampleRate: 16000 });
      const node = input.createScriptProcessor(2048, 1, 1);
      node.onaudioprocess = (e) => {
        if (mute.current) return;
        const f = e.inputBuffer.getChannelData(0);
        const pcm = new Int16Array(f.length);
        for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-1, Math.min(1, f[i])) * 32767;
        session?.sendRealtimeInput({ audio: { data: b64(new Uint8Array(pcm.buffer)), mimeType: "audio/pcm;rate=16000" } });
      };
      input.createMediaStreamSource(mic).connect(node);
      node.connect(input.destination);

      session.sendRealtimeInput({ text: "The customer has just opened the line. Start speaking now." });
      setState("live");
    } catch (e) {
      end();
      setError(e instanceof Error ? e.message : "Could not start voice.");
    }
  }

  if (compact)
    return <div className="relative shrink-0 flex items-center gap-1">
      {error && <span role="alert" className="absolute bottom-full right-0 mb-2 w-52 rounded-lg border border-line bg-paper p-2 text-xs text-rust">{error}</span>}
      {state === "live" && <button type="button" aria-label={muted ? "Unmute" : "Mute"} className="btn-quiet px-2 text-xs" onClick={() => setMuted((mute.current = !mute.current))}>{muted ? "Unmute" : "Mute"}</button>}
      <button type="button" aria-label={state === "idle" ? "Start voice call" : "End call"} title={state === "idle" ? "Start voice call" : "End call"} disabled={disabled && state === "idle"} onClick={() => state === "idle" ? start() : stop.current()} className={`inline-flex h-11 min-w-11 items-center justify-center rounded-full border border-line px-2 ${state !== "idle" ? "bg-clay text-cream" : "text-ink"}`}>
        {state === "starting" ? <span className="text-xs">Connecting…</span> : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 3a2 2 0 0 1-.6 2.1l-1.3 1.3a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.6l3 .5a2 2 0 0 1 1.9 2.2Z"/>{state === "live" && <path d="m3 3 18 18"/>}</svg>}
      </button>
    </div>;

  if (inline)
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => (state === "idle" ? start() : stop.current())}
            disabled={state === "starting"}
            className="inline-flex h-10 items-center rounded-md bg-(--primary) px-4 text-sm font-medium text-(--primary-foreground) disabled:opacity-50"
          >
            {state === "idle" ? "Voice call" : state === "starting" ? "Connecting…" : "End call"}
          </button>
          {state === "live" && (
            <button onClick={() => setMuted((mute.current = !mute.current))} className="inline-flex h-10 items-center rounded-md border border-(--border) px-4 text-sm font-medium">
              {muted ? "Unmute" : "Mute"}
            </button>
          )}
        </div>
        {state === "live" && <p className="text-xs text-(--muted-foreground)">In your browser. Not recorded; what you say goes into this chat.</p>}
        {error && <p className="text-sm text-rust">{error}</p>}
        {state === "live" && lines.length > 0 && (
          <div className="max-h-32 overflow-y-auto text-sm">
            {lines.slice(-4).map((l, i) => (
              <p key={i} className={l.who === "you" ? "text-(--muted-foreground)" : ""}>
                {l.text}
              </p>
            ))}
          </div>
        )}
      </div>
    );

  return (
    <div className="fixed bottom-5 right-5 z-50 flex max-w-sm flex-col items-end gap-3">
      {state === "live" && lines.length > 0 && (
        <div className="max-h-72 w-80 overflow-y-auto rounded-2xl border-[1.5px] border-line bg-paper p-4 text-sm leading-relaxed text-ink shadow-[0_10px_30px_rgba(31,61,54,0.15)]">
          {lines.slice(-6).map((l, i) => (
            <p key={i} className={l.who === "you" ? "mt-2 text-muted" : "mt-2 text-ink"}>
              {l.text}
            </p>
          ))}
        </div>
      )}
      {error && <p className="rounded-xl border border-line bg-paper px-3 py-2 text-sm text-rust">{error}</p>}
      {asking && state === "idle" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            callMe();
          }}
          className="flex w-80 flex-col gap-2 rounded-2xl border-[1.5px] border-line bg-paper p-4 text-ink shadow-[0_10px_30px_rgba(31,61,54,0.15)]"
        >
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+36 20 123 4567"
            inputMode="tel"
            className="rounded-xl border-[1.5px] border-line bg-transparent px-3 py-2 text-sm outline-none placeholder:text-faint focus:border-ink"
          />
          <button className="min-h-11 rounded-full bg-ink px-3 py-2 text-sm font-semibold text-cream hover:bg-ink-deep">Call me</button>
          {note && <p className="text-sm text-muted">{note}</p>}
        </form>
      )}
      {state === "idle" && !mine && (
        <button onClick={() => setAsking(!asking)} className="rounded-full bg-cream/90 px-2 text-sm text-ink underline-offset-4 hover:underline">
          or get a phone call
        </button>
      )}
      <button
        onClick={() => (state === "idle" ? start() : stop.current())}
        disabled={state === "starting"}
        className={`min-h-11 rounded-full px-5 py-3 text-sm font-semibold shadow-[0_10px_30px_rgba(31,61,54,0.25)] transition ${
          state === "live" ? "bg-clay text-cream hover:bg-rust" : "bg-ink text-cream hover:bg-ink-deep"
        }`}
      >
        {state === "idle" ? "Talk to Pariti" : state === "starting" ? "Connecting…" : "End call"}
      </button>
    </div>
  );
}
