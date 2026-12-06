"use client";

// The dashboard's "Talk to Pariti": a plain button; the chat and voice code (chat-panel.tsx) loads when it is tapped.
// With the web chat off (lib/flags.ts) it is a link to the chat in WhatsApp, and the chat code is not in the bundle.
import dynamic from "next/dynamic";
import { useState } from "react";
import { webChat } from "@/lib/flags";
import { wa } from "../settings/account";

const ChatPanel = webChat ? dynamic(() => import("./chat-panel"), { ssr: false, loading: () => null }) : null;

export function TalkButton({ callMe, web }: { callMe?: () => Promise<string>; web?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!ChatPanel)
    return (
      <a href={wa("Hi Pariti")} className="dashboard-button dashboard-talk">
        Talk to Pariti
      </a>
    );
  return open ? (
    <ChatPanel close={() => setOpen(false)} callMe={callMe} web={web} />
  ) : (
    <button onClick={() => setOpen(true)} className="dashboard-button dashboard-talk">
      Talk to Pariti
    </button>
  );
}
