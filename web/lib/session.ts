// The dashboard link's session (app/l/[code]): a signed cookie that stands for one WhatsApp number until the link
// expires. It replaces the Clerk sign-in the link used to make, so opening the dashboard needs no Clerk script.
// Value: v1.<owner digits>.<expiry ms>.<HMAC-SHA256, base64url>. The key is derived from VOICE_SECRET.
// Plain WebCrypto, so it runs in the Worker, in proxy.ts and in node --test.

export const LINK_COOKIE = "pariti_link";

const enc = new TextEncoder();
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function key(secret: string) {
  // A key of its own, so a cookie signature is never valid as anything else signed with VOICE_SECRET.
  const root = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derived = await crypto.subtle.sign("HMAC", root, enc.encode("pariti link session v1"));
  return crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSession(owner: string, expires: number, secret: string) {
  if (!/^\d{8,15}$/.test(owner)) throw new Error("bad owner");
  const body = `v1.${owner}.${Math.floor(expires)}`;
  return `${body}.${b64url(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(body)))}`;
}

// The owner's number, or null when the value is missing, forged, malformed or expired.
export async function verifySession(value: string | undefined, secret: string | undefined, now = Date.now()) {
  if (!value || !secret) return null;
  const m = value.match(/^v1\.(\d{8,15})\.(\d{1,15})\.([A-Za-z0-9_-]{43})$/);
  if (!m || Number(m[2]) <= now) return null;
  const expected = await signSession(m[1], Number(m[2]), secret);
  // Compare as HMACs of both, so the comparison takes the same time whatever differs.
  const k = await key(secret);
  const [a, b] = await Promise.all([expected, value].map((v) => crypto.subtle.sign("HMAC", k, enc.encode(v))));
  return b64url(a) === b64url(b) ? m[1] : null;
}

// The Set-Cookie header: httpOnly (not readable by page scripts), Secure, SameSite=Lax, gone when the link expires.
export function sessionCookie(value: string, expires: number, now = Date.now()) {
  const maxAge = Math.max(0, Math.floor((expires - now) / 1000));
  return `${LINK_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
export const clearSessionCookie = () => `${LINK_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

// A state-changing request made with the cookie must come from this site's own pages (CSRF).
// Browsers send Sec-Fetch-Site; older ones only Origin.
export function sameOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  return !!origin && origin === new URL(req.url).origin;
}

// Who is asking, from the link cookie or else the Clerk sign-in (lib/who.ts passes both in). The link comes first: it was
// opened on purpose, and a valid one needs no Clerk call. A state-changing request on the cookie must pass sameOrigin.
export type Who = { owner: string } | { clerk: string };
export async function identify(o: { req?: Request; cookie?: string; secret?: string; clerk: () => Promise<string | null>; now?: number }): Promise<Who | null> {
  const owner = await verifySession(o.cookie, o.secret, o.now);
  if (owner) {
    const changes = !!o.req && !["GET", "HEAD"].includes(o.req.method);
    return changes && !sameOrigin(o.req!) ? null : { owner };
  }
  const clerk = await o.clerk();
  return clerk ? { clerk } : null;
}
