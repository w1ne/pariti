// A short dashboard link from the chat (voice/links.ts). The agent server says whose it is and until when; the site
// keeps that in a signed cookie (lib/session.ts) and opens the dashboard, which it renders on the server. No Clerk on the way.
import { sessionCookie, signSession } from "@/lib/session";

// The code is a credential: never in a Referer, never cached.
const headers = { "referrer-policy": "no-referrer", "cache-control": "private, no-store" };

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const base = process.env.VOICE_URL;
  const secret = process.env.VOICE_SECRET;
  const res = base && secret && /^[A-Za-z0-9]{10}$/.test(code) ? await fetch(`${base}/link/${code}/owner`, { headers: { "x-voice-secret": secret } }).catch(() => null) : null;
  const { owner, expires } = res?.ok ? ((await res.json()) as { owner?: string; expires?: number }) : {};
  if (secret && owner && expires && expires > Date.now()) {
    // Same origin, fixed path: no open redirect.
    return new Response(null, { status: 303, headers: { ...headers, location: "/app", "set-cookie": sessionCookie(await signSession(owner, expires, secret), expires) } });
  }
  return new Response("This link has expired. Write *dashboard* to Pariti on WhatsApp for a new one.", {
    status: 404,
    headers: { ...headers, "content-type": "text/plain; charset=utf-8" },
  });
}
