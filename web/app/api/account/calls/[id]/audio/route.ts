// A call's recording for the signed-in person: the agent server checks the call is theirs (404 otherwise).
// The browser never sees VOICE_SECRET.
import { auth } from "@clerk/nextjs/server";
import { clerkServerOn } from "@/lib/clerk";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = clerkServerOn() ? (await auth()).userId : null;
  if (!userId) return Response.json({ error: "Sign in first." }, { status: 401 });
  const base = process.env.VOICE_URL;
  const secret = process.env.VOICE_SECRET;
  if (!base || !secret) return Response.json({ error: "Not switched on yet." }, { status: 503 });
  const { id } = await params;
  const res = await fetch(`${base}/account/calls/${encodeURIComponent(id)}/audio?clerk=${encodeURIComponent(userId)}`, { headers: { "x-voice-secret": secret } }).catch(() => null);
  if (!res?.ok) return Response.json({}, { status: res?.status === 404 ? 404 : 502 });
  return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") ?? "audio/ogg", "cache-control": "private, no-store" } });
}
