"use client";

// What "Talk to Pariti" opens on the dashboard: a voice call in the browser (Gemini Live, as the signed-in customer:
// their memory, deals and Pariti's tools), "call my phone", and the chat. Loaded only when opened (talk-button.tsx),
// so none of it is in the dashboard's first paint. The conversation is the same as in WhatsApp.
import { useEffect, useState } from "react";
import Talk from "../talk";
import { Chat } from "./chat";

type Said = { who: "you" | "pariti"; text: string; image?: string; buttons?: string[] };

export default function ChatPanel({ close, callMe, web }: { close: () => void; callMe?: () => Promise<string>; web?: boolean }) {
  const [history, setHistory] = useState<Said[] | null>(null);
  const [calling, setCalling] = useState("");
  useEffect(() => {
    fetch("/api/account")
      .then((r) => r.json())
      .then((a) => setHistory(a.chat ?? []))
      .catch(() => setHistory([]));
  }, []);
  return (
    <div role="dialog" aria-label="Talk to Pariti" className="fixed inset-x-0 bottom-0 z-20 flex h-[85vh] flex-col rounded-t-2xl border border-(--border) bg-(--card) shadow-2xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:h-[70vh] sm:w-[26rem] sm:rounded-2xl">
      <div className="flex items-center justify-between border-b border-(--border) px-4 py-3">
        <span className="font-display font-bold">Pariti</span>
        <button onClick={close} className="px-2 text-xl leading-none text-(--muted-foreground)" aria-label="Close">
          ×
        </button>
      </div>
      <div className="space-y-2 border-b border-(--border) px-4 py-3">
        <Talk mine inline />
        {callMe && !web && (
          <button
            className="text-sm text-(--muted-foreground) underline-offset-4 hover:underline"
            disabled={calling === "…"}
            onClick={async () => {
              setCalling("…");
              setCalling(await callMe());
            }}
          >
            {calling && calling !== "…" ? calling : "or call my phone"}
          </button>
        )}
      </div>
      {history ? <Chat history={history} web={web} /> : <p className="p-4 text-sm text-(--muted-foreground)">Loading…</p>}
    </div>
  );
}
