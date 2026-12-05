// A short dashboard link from the chat (voice/links.ts): the agent server signs the person in with a fresh token.
import { redirect } from "next/navigation";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const base = process.env.VOICE_URL;
  const secret = process.env.VOICE_SECRET;
  const res = base && secret ? await fetch(`${base}/link/${encodeURIComponent(code)}`, { headers: { "x-voice-secret": secret } }).catch(() => null) : null;
  const { url } = res?.ok ? ((await res.json()) as { url?: string }) : {};
  if (url) redirect(url);
  return new Response("This link has expired. Write *dashboard* to Pariti on WhatsApp for a new one.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
}
