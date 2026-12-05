"use client";

// Chatting with Pariti on the website: the same agent and memory as on WhatsApp.
// useChat (AI SDK) keeps the messages on screen; Pariti keeps the conversation itself, so only the newest message is sent.
// Each message Pariti sends is a text part of its answer; reply buttons come as a `data-buttons` part.
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";

const transport = new DefaultChatTransport({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ messages }) => ({ body: { messages: messages.slice(-1) } }),
});

export function Chat({ history }: { history: { who: "you" | "pariti"; text: string }[] }) {
  const initial = useMemo<UIMessage[]>(() => history.map((m, i) => ({ id: `h${i}`, role: m.who === "you" ? "user" : "assistant", parts: [{ type: "text", text: m.text }] })), [history]);
  const { messages, sendMessage, status, error } = useChat({ transport, messages: initial });
  const [text, setText] = useState("");
  const [files, setFiles] = useState<FileList | undefined>();
  const fileInput = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    const box = end.current?.parentElement; // scroll the chat, not the page
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages, status]);

  const send = (t: string) => {
    if (busy || (!t.trim() && !files?.length)) return;
    sendMessage({ text: t.trim(), files });
    setText("");
    setFiles(undefined);
    if (fileInput.current) fileInput.current.value = "";
  };

  return (
    <section className="card flex h-[70vh] flex-col p-0">
      <div className="flex-1 space-y-2 overflow-y-auto p-5">
        {messages.length === 0 && <p className="text-sm text-muted">Say hi, tell Pariti what you pay for, or attach a bill or contract.</p>}
        {messages.map((m, mi) =>
          m.parts.map((p, i) => {
            const mine = m.role === "user";
            const bubble = mine ? "ml-10 rounded-xl bg-bubble p-3" : "mr-10 rounded-xl border border-line bg-cream p-3";
            if (p.type === "text" && p.text)
              return (
                <div key={`${m.id}-${i}`} className={bubble}>
                  <p className="whitespace-pre-wrap text-sm">{p.text.replace(/\*([^*\n]+)\*/g, "$1")}</p>
                </div>
              );
            if (p.type === "file")
              return (
                <div key={`${m.id}-${i}`} className={`${bubble} text-sm text-muted`}>
                  📎 {p.filename ?? p.mediaType}
                </div>
              );
            // Reply buttons: only the newest message's buttons can be tapped.
            if (p.type === "data-buttons" && mi === messages.length - 1 && !busy)
              return (
                <div key={`${m.id}-${i}`} className="mr-10 flex flex-wrap gap-2">
                  {(p.data as string[]).map((b) => (
                    <button key={b} className="btn-quiet text-sm" onClick={() => send(b)}>
                      {b}
                    </button>
                  ))}
                </div>
              );
            return null;
          }),
        )}
        {busy && <p className="text-sm text-muted">Pariti is working…</p>}
        {error && <p className="text-sm text-rust">Something went wrong. Try again.</p>}
        <div ref={end} />
      </div>
      <form
        className="flex items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <input ref={fileInput} type="file" accept="application/pdf,image/*,audio/*" multiple hidden onChange={(e) => setFiles(e.target.files ?? undefined)} />
        <button type="button" className="btn-quiet px-3" title="Attach a bill or contract" onClick={() => fileInput.current?.click()}>
          📎{files?.length ? ` ${files.length}` : ""}
        </button>
        <textarea
          className="field mt-0 min-h-11 flex-1 resize-none"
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
        <button className="btn" disabled={busy}>
          Send
        </button>
      </form>
    </section>
  );
}
