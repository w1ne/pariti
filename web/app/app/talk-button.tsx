"use client";

// The dashboard's "Talk to Pariti": a plain button; the chat and voice code (chat-panel.tsx) loads when it is tapped.
import dynamic from "next/dynamic";
import { useState } from "react";

const ChatPanel = dynamic(() => import("./chat-panel"), { ssr: false, loading: () => null });

export function TalkButton({ callMe, web }: { callMe?: () => Promise<string>; web?: boolean }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <ChatPanel close={() => setOpen(false)} callMe={callMe} web={web} />
  ) : (
    <button onClick={() => setOpen(true)} className="fixed bottom-5 right-5 z-10 inline-flex h-12 items-center rounded-full bg-(--primary) px-5 font-medium text-(--primary-foreground) shadow-lg">
      Talk to Pariti
    </button>
  );
}
