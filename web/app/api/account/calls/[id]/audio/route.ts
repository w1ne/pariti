// A call's recording for the signed-in person: the agent server checks the call is theirs (404 otherwise).
// The browser never sees VOICE_SECRET.
import { signedOut, who, whoQuery } from "@/lib/who";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const w = await who(req);
  if (!w) return signedOut();
  const base = process.env.VOICE_URL;
  const secret = process.env.VOICE_SECRET;
  if (!base || !secret) return Response.json({ error: "Not switched on yet." }, { status: 503 });
  const { id } = await params;
  const res = await fetch(`${base}/account/calls/${encodeURIComponent(id)}/audio?${whoQuery(w)}`, { headers: { "x-voice-secret": secret } }).catch(() => null);
  if (!res?.ok) return Response.json({}, { status: res?.status === 404 ? 404 : 502 });
  return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") ?? "audio/ogg", "cache-control": "private, no-store" } });
}
