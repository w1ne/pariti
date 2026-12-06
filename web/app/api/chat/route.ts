// The website chat (app/app/chat.tsx, in the dashboard's chat panel). The browser's useChat (AI SDK) posts here; the person must be signed in (lib/who.ts).
// Only the newest message goes to the agent server: Pariti keeps the conversation itself (Mastra memory).
// The server's answer is an AI SDK UI message stream, passed through unchanged.
import type { UIMessage } from "ai";
import { webChat } from "@/lib/flags";
import { signedOut, who } from "@/lib/who";

export async function POST(req: Request) {
  if (!webChat) return new Response("Not found", { status: 404 }); // the web chat is off (lib/flags.ts)
  const w = await who(req);
  if (!w) return signedOut();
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
    body: JSON.stringify({ ...w, text, files }),
  }).catch(() => null);
  if (!res?.ok || !res.body) return Response.json({ error: "Pariti is not reachable right now." }, { status: 502 });
  return new Response(res.body, { headers: { "Content-Type": res.headers.get("Content-Type") ?? "text/event-stream", "x-vercel-ai-ui-message-stream": "v1", "Cache-Control": "no-cache" } });
}
