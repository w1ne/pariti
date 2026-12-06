"use client";

// Chatting with Pariti on the website (chat-panel.tsx): the same agent, memory and conversation as on WhatsApp.
// useChat (AI SDK) keeps the messages on screen; Pariti keeps the conversation itself, so only the newest message is sent.
// Each message Pariti sends is a text part of its answer; reply buttons come as a `data-buttons` part.
import Talk from "../talk";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";

const transport = new DefaultChatTransport({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ messages }) => ({ body: { messages: messages.slice(-1) } }),
});

type Said = { who: "you" | "pariti"; text: string; image?: string; buttons?: string[] };

// Turn on browser notifications (Web Push): the service worker in public/sw.js shows them.
async function notifications() {
  const reg = await navigator.serviceWorker.register("/sw.js");
  if ((await Notification.requestPermission()) !== "granted") return false;
  const { key } = await (await fetch("/api/push")).json();
  const subscription = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  return (await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription }) })).ok;
}

// `web`: signed up on the website (no WhatsApp): offer notifications, since Pariti cannot write to them elsewhere.
export function Chat({ history, web = false, callMe }: { history: Said[]; web?: boolean; callMe?: () => Promise<string> }) {
  const initial = useMemo<UIMessage[]>(
    () =>
      history.map((m, i) => ({
        id: `h${i}`,
        role: m.who === "you" ? "user" : "assistant",
        parts: [
          ...(m.image ? [{ type: "file" as const, url: m.image, mediaType: "image/png" }] : []),
          ...(m.text ? [{ type: "text" as const, text: m.text }] : []),
          ...(m.buttons?.length ? [{ type: "data-buttons" as const, data: m.buttons }] : []),
        ],
      })),
    [history],
  );
  const [notify, setNotify] = useState<"off" | "on" | "unsupported">("on");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setNotify("unsupported");
    setNotify(Notification.permission === "granted" ? "on" : "off");
  }, []);
  const { messages, setMessages, sendMessage, status, error } = useChat({ transport, messages: initial });
  const [voiceLines, setVoiceLines] = useState<{ who: "you" | "pariti"; text: string }[]>([]);
  const [voiceActive, setVoiceActive] = useState(false);
  const [calling, setCalling] = useState("");
  const [options, setOptions] = useState(false);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<FileList | undefined>();
  const fileInput = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    const box = end.current?.parentElement; // scroll the chat, not the page
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages, status, voiceLines]);

  const send = (t: string) => {
    if (busy || voiceActive || (!t.trim() && !files?.length)) return;
    sendMessage({ text: t.trim(), files });
    setText("");
    setFiles(undefined);
    if (fileInput.current) fileInput.current.value = "";
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      {web && notify === "off" && (
        <div className="dashboard-notification">
          <span>Get a notification when Pariti writes to you.</span>
          <button className="dashboard-button dashboard-button-outline dashboard-button-sm" onClick={async () => setNotify((await notifications().catch(() => false)) ? "on" : "off")}>
            Turn on
          </button>
        </div>
      )}
      <div className="dashboard-chat">
        {messages.length === 0 && <p className="text-xs text-(--muted-foreground)">Say hi, tell Pariti what you pay for, or attach a bill or contract.</p>}
        {messages.map((m, mi) =>
          m.parts.map((p, i) => {
            const mine = m.role === "user";
            const bubble = mine ? "dashboard-message dashboard-message-user" : "dashboard-message";
            if (p.type === "text" && p.text)
              return (
                <div key={`${m.id}-${i}`} className={bubble}>
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{p.text.replace(/\*([^*\n]+)\*/g, "$1")}</p>
                </div>
              );
            if (p.type === "file" && !mine && p.mediaType.startsWith("image/"))
              // A card Pariti drew (voice/rich.ts).
              return <img key={`${m.id}-${i}`} src={p.url} alt="" className="dashboard-message-image" />;
            if (p.type === "file")
              return (
                <div key={`${m.id}-${i}`} className={`${bubble} text-(--muted-foreground)`}>
                  📎 {p.filename ?? p.mediaType}
                </div>
              );
            // Reply buttons: only the newest message's buttons can be tapped.
            if (p.type === "data-buttons" && mi === messages.length - 1 && !busy)
              return (
                <div key={`${m.id}-${i}`} className="dashboard-chat-replies">
                  {(p.data as string[]).map((b) => (
                    <button key={b} className="dashboard-button dashboard-button-outline dashboard-button-sm" onClick={() => send(b)}>
                      {b}
                    </button>
                  ))}
                </div>
              );
            return null;
          }),
        )}
        {busy && <p className="text-xs text-(--muted-foreground)">Pariti is working…</p>}
        {error && <p className="text-xs text-(--flow-block-ink)">Something went wrong. Try again.</p>}
        {voiceLines.map((l, i) => <div key={i} className={l.who === "you" ? "dashboard-message dashboard-message-user" : "dashboard-message"}><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{l.text}</p></div>)}
        {calling && <p role="status" className="text-xs text-(--muted-foreground)">{calling}</p>}
        <div ref={end} />
      </div>
      {callMe && !web && <div className="px-3 text-right">
        <button type="button" className="dashboard-link" aria-expanded={options} onClick={() => setOptions(!options)}>More call options</button>
        {options && <button type="button" className="dashboard-button dashboard-button-outline dashboard-button-sm ml-2" disabled={calling === "Calling…" || voiceActive || busy} onClick={async () => {
          setCalling("Calling…");
          setOptions(false);
          try { setCalling(await callMe()); } catch { setCalling("Could not request a call."); }
        }}>Ring me on WhatsApp</button>}
        {options && <p className="mt-1 pb-2 text-xs text-(--muted-foreground)">WhatsApp rings on your phone: answer it there. For a call right here, use the microphone below.</p>}
      </div>}
      <form
        className="dashboard-composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <input ref={fileInput} type="file" accept="application/pdf,image/*,audio/*" multiple hidden onChange={(e) => setFiles(e.target.files ?? undefined)} />
        <button type="button" className="dashboard-button dashboard-button-outline px-3" title="Attach a bill or contract" onClick={() => fileInput.current?.click()}>
          📎{files?.length ? ` ${files.length}` : ""}
        </button>
        <textarea
          className="dashboard-input"
          rows={1}
          placeholder="Message Pariti"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        <Talk mine inline compact disabled={busy} onActive={setVoiceActive} onLines={setVoiceLines} onComplete={(lines) => {
          setMessages((old) => [...old, ...lines.map((l): UIMessage => ({ id: crypto.randomUUID(), role: l.who === "you" ? "user" : "assistant", parts: [{ type: "text", text: l.text }] }))]);
          setVoiceLines([]);
        }} />
        <button className="dashboard-button shrink-0" disabled={busy || voiceActive}>
          Send
        </button>
      </form>
    </section>
  );
}
