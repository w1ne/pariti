// The website chat (app/app/chat.tsx). The browser's useChat (AI SDK) posts here; the person must be signed in.
// Only the newest message goes to the agent server: Pariti keeps the conversation itself (Mastra memory).
// The server's answer is an AI SDK UI message stream, passed through unchanged.
import { auth } from "@clerk/nextjs/server";
import type { UIMessage } from "ai";
import { clerkServerOn } from "@/lib/clerk";

export async function POST(req: Request) {
  const userId = clerkServerOn() ? (await auth()).userId : null;
  if (!userId) return Response.json({ error: "Sign in first." }, { status: 401 });
  const base = process.env.VOICE_URL;
  const secret = process.env.VOICE_SECRET;
  if (!base || !secret) return Response.json({ error: "The chat is not switched on yet." }, { status: 503 });

  const { messages = [] } = (await req.json().catch(() => ({}))) as { messages?: UIMessage[] };
  const last = messages.at(-1);
  const parts = last?.role === "user" ? last.parts : [];
  const text = parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
  const files = parts.flatMap((p) => (p.type === "file" ? [{ url: p.url, mediaType: p.mediaType }] : []));

  const res = await fetch(`${base}/web/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-voice-secret": secret },
    body: JSON.stringify({ clerk: userId, text, files }),
  }).catch(() => null);
  if (!res?.ok || !res.body) return Response.json({ error: "Pariti is not reachable right now." }, { status: 502 });
  return new Response(res.body, { headers: { "Content-Type": res.headers.get("Content-Type") ?? "text/event-stream", "x-vercel-ai-ui-message-stream": "v1", "Cache-Control": "no-cache" } });
}
