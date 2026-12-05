// "Call me" on /talk: passes the typed number, and who is signed in (if anyone), to the agent server, which rings it.
// The call knows that number's memory only when it is the signed-in person's own.
import { who } from "@/lib/who";

export async function POST(req: Request) {
  const base = process.env.VOICE_URL;
  const secret = process.env.VOICE_SECRET;
  if (!base || !secret) return Response.json({ error: "Phone calls are not switched on yet." }, { status: 503 });
  const { to = "" } = (await req.json().catch(() => ({}))) as { to?: string };
  const by = await who(req).catch(() => null);
  const res = await fetch(`${base}/call-me`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-voice-secret": secret },
    body: JSON.stringify({ to: String(to).replace(/[^\d+]/g, ""), ...(by && { by }) }),
  }).catch(() => null);
  if (!res) return Response.json({ error: "The phone agent is not reachable right now." }, { status: 502 });
  return Response.json(await res.json().catch(() => ({ error: "Failed." })), { status: res.status });
}
