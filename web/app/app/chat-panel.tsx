"use client";

// What "Talk to Pariti" opens on the dashboard: a voice call in the browser (Gemini Live, as the signed-in customer:
// their memory, deals and Pariti's tools), "call my phone", and the chat. Loaded only when opened (talk-button.tsx),
// so none of it is in the dashboard's first paint. The conversation is the same as in WhatsApp.
import { useEffect, useState } from "react";
import { Chat } from "./chat";

type Said = { who: "you" | "pariti"; text: string; image?: string; buttons?: string[] };

export default function ChatPanel({ close, callMe, web }: { close: () => void; callMe?: () => Promise<string>; web?: boolean }) {
  const [history, setHistory] = useState<Said[] | null>(null);
  useEffect(() => {
    fetch("/api/account")
      .then((r) => r.json())
      .then((a) => setHistory(a.chat ?? []))
      .catch(() => setHistory([]));
  }, []);
  return (
    <div role="dialog" aria-label="Talk to Pariti" className="dashboard-panel fixed inset-x-0 bottom-0 z-20 flex h-[85dvh] flex-col rounded-t-lg sm:inset-x-auto sm:bottom-5 sm:right-5 sm:h-[70vh] sm:w-[26rem] sm:rounded-lg">
      <div className="dashboard-panel-head">
        <span className="font-display text-sm font-bold">Pariti</span>
        <button onClick={close} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-xl leading-none text-(--muted-foreground) hover:bg-(--accent)" aria-label="Close">
          ×
        </button>
      </div>
      {history ? <Chat history={history} web={web} callMe={callMe} /> : <p className="p-5 text-xs text-(--muted-foreground)">Loading…</p>}
    </div>
  );
}
