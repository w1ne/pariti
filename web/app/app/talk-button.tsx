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
    <button onClick={() => setOpen(true)} className="dashboard-button dashboard-talk">
      Talk to Pariti
    </button>
  );
}
