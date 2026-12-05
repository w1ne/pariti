// The owner's pulse (GET /admin/pulse): which line places calls, whether it works, how much money is left,
// when the last call ran and what failed. Never returns a key or token. Balances come only from provider APIs
// that really have one; the rest say so plainly.

import { createHash, createHmac } from "node:crypto";
import { backupHealth } from "./health.ts";

type Env = Record<string, string | undefined>;
const get = async (url: string, headers: Record<string, string>) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  const out = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(String(out?.error?.message ?? out?.message ?? out?.error ?? out?.errors?.[0]?.long_message ?? `answered ${res.status}`).slice(0, 160));
  return out;
};

// ---- Errors: a small ring of recent error and warning lines, fed by console.error / console.warn.
const RING_MAX = 30;
const ring: { at: number; line: string }[] = [];
export const scrub = (s: string) =>
  s
    .replace(/\d{7,}/g, (d) => `…${d.slice(-4)}`) // phone numbers: last four digits only
    .replace(/(Bearer\s+|token=|key=|secret=)[^\s"']+/gi, "$1…")
    .slice(0, 240);
export function recordErrors() {
  for (const level of ["error", "warn"] as const) {
    const orig = console[level].bind(console);
    console[level] = (...a: unknown[]) => {
      orig(...a);
      ring.push({ at: Date.now(), line: scrub(a.map((x) => (x instanceof Error ? x.message : typeof x === "string" ? x : JSON.stringify(x))).join(" ")) });
      if (ring.length > RING_MAX) ring.shift();
    };
  }
}
export const recentErrors = () => ring.slice().reverse();

// ---- Calls: per kind, the last call and the last 24 hours.
export type CallRow = { kind: string; direction: string; started_at: number; duration_s: number };
export function callHealth(rows: CallRow[], now: number) {
  const kinds: Record<string, { last: { at: number; direction: string; duration_s: number; ok: boolean } | null; calls24h: number; failed24h: number }> = {};
  for (const r of rows) {
    const k = (kinds[r.kind] ??= { last: null, calls24h: 0, failed24h: 0 });
    const ok = r.duration_s > 0; // a call that never connected has no duration
    if (!k.last || r.started_at > k.last.at) k.last = { at: r.started_at, direction: r.direction, duration_s: r.duration_s, ok };
    if (now - r.started_at < 86400_000) {
      k.calls24h++;
      if (!ok) k.failed24h++;
    }
  }
  return kinds;
}

// ---- Per day counts for the last 7 days, oldest first. Days are UTC.
export function perDay(times: number[], now: number, days = 7) {
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const out = Array.from({ length: days }, (_, i) => ({ date: day(now - (days - 1 - i) * 86400_000), n: 0 }));
  for (const t of times) {
    const d = out.find((x) => x.date === day(t));
    if (d) d.n++;
  }
  return out;
}

// ---- Cloudflare Analytics (GraphQL): needs CF_ANALYTICS_TOKEN (Account Analytics:Read + Zone Analytics:Read),
// CF_ZONE_ID (pariti.co) and, for the Worker, CF_ACCOUNT_ID. Each part fails on its own and says why.
const CF = "https://api.cloudflare.com/client/v4/graphql";
async function gql(token: string, query: string, variables: object) {
  const res = await fetch(CF, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(10000) });
  const out = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || out.errors?.length) throw new Error(String(out.errors?.[0]?.message ?? `answered ${res.status}`).slice(0, 160));
  return out.data;
}
async function cloudflare(env: Env, now: number) {
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ZONE_ID)
    return { configured: false, note: "add CF_ANALYTICS_TOKEN (API token with Account Analytics:Read and Zone Analytics:Read), CF_ZONE_ID (pariti.co zone id) and CF_ACCOUNT_ID to this server's .env" };
  const t = env.CF_ANALYTICS_TOKEN;
  const from = new Date(now - 6 * 86400_000).toISOString().slice(0, 10);
  const to = new Date(now).toISOString().slice(0, 10);
  const since = new Date(now - 7 * 86400_000).toISOString();
  const zone = { zoneTag: env.CF_ZONE_ID };
  const top = (dim: string, only = "") =>
    gql(t, `query($zoneTag:String!,$since:Time!){viewer{zones(filter:{zoneTag:$zoneTag}){g:httpRequestsAdaptiveGroups(limit:8,filter:{datetime_geq:$since,requestSource:"eyeball"${only}},orderBy:[count_DESC]){count dimensions{${dim}}}}}}`, { ...zone, since }).then((d) => (d.viewer.zones[0]?.g ?? []).map((r: any) => ({ name: r.dimensions[dim] || "(none)", requests: r.count })));
  const [days, paths, countries, referrers, worker] = await Promise.allSettled([
    gql(t, `query($zoneTag:String!,$from:Date!,$to:Date!){viewer{zones(filter:{zoneTag:$zoneTag}){d:httpRequests1dGroups(limit:7,filter:{date_geq:$from,date_leq:$to},orderBy:[date_ASC]){dimensions{date} sum{requests pageViews} uniq{uniques}}}}}`, { ...zone, from, to }).then((d) =>
      (d.viewer.zones[0]?.d ?? []).map((r: any) => ({ date: r.dimensions.date, visitors: r.uniq.uniques, pageViews: r.sum.pageViews, requests: r.sum.requests })),
    ),
    top("clientRequestPath", `,edgeResponseContentTypeName:"html"`), // pages, not scripts and fonts
    top("clientCountryName"),
    top("clientRefererHost"),
    env.CF_ACCOUNT_ID
      ? gql(t, `query($acc:String!,$script:String!,$since:Time!){viewer{accounts(filter:{accountTag:$acc}){w:workersInvocationsAdaptive(limit:1,filter:{scriptName:$script,datetime_geq:$since}){sum{requests errors subrequests}}}}}`, { acc: env.CF_ACCOUNT_ID, script: env.CF_WORKER || "haggle", since }).then((d) => d.viewer.accounts[0]?.w?.[0]?.sum ?? { requests: 0, errors: 0 })
      : Promise.reject(new Error("CF_ACCOUNT_ID is not set")),
  ]);
  const v = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? { value: r.value } : { error: (r.reason as Error).message });
  return { configured: true, zone: "pariti.co (all hostnames, dev.pariti.co included)", days: v(days), paths: v(paths), countries: v(countries), referrers: v(referrers), worker: { script: env.CF_WORKER || "haggle", ...v(worker) } };
}

// ---- Zadarma: signed API (https://zadarma.com/en/support/api/). Signature = base64(hex(hmac_sha1(secret, path + params + md5(params)))).
export function zadarmaAuth(key: string, secret: string, path: string, params = "") {
  const sign = Buffer.from(createHmac("sha1", secret).update(path + params + createHash("md5").update(params).digest("hex")).digest("hex")).toString("base64");
  return `${key}:${sign}`;
}
async function zadarma(env: Env) {
  const user = env.SIP_USER;
  if (!user) return { provider: "Zadarma", role: "SIP phone line", configured: false, note: "SIP_USER is not set on this server" };
  const base = { provider: "Zadarma", role: "SIP phone line", configured: true, sip_user: user, sip_domain: env.SIP_DOMAIN || "sip.zadarma.com" };
  if (!env.ZADARMA_KEY || !env.ZADARMA_SECRET) return { ...base, balance: null, note: "no balance: add ZADARMA_KEY and ZADARMA_SECRET (zadarma.com > Settings > API) to this server's .env" };
  const call = (path: string) => get(`https://api.zadarma.com${path}`, { Authorization: zadarmaAuth(env.ZADARMA_KEY!, env.ZADARMA_SECRET!, path) });
  const [bal, sip] = await Promise.allSettled([call("/v1/info/balance/"), call("/v1/sip/")]);
  const b = bal.status === "fulfilled" ? bal.value : null;
  const sips = sip.status === "fulfilled" ? (sip.value.sips ?? []) : [];
  const mine = sips.find((s: any) => String(s.id) === user || String(s.display_name) === user);
  return {
    ...base,
    balance: b && b.status === "success" ? { amount: Number(b.balance), currency: b.currency ?? "" } : null,
    ...(bal.status === "rejected" ? { error: bal.reason.message } : b && b.status !== "success" ? { error: String(b.message ?? "balance request failed") } : {}),
    ...(mine ? { sip_line: { id: String(mine.id), caller_id: mine.callerid ?? undefined, lines: mine.lines ?? undefined } } : {}),
  };
}

// ---- Daily: purchased phone numbers. Its REST API has no balance or usage endpoint.
async function daily(env: Env) {
  if (!env.DAILY_API_KEY) return { provider: "Daily", role: "phone number (in and out)", configured: false, note: "DAILY_API_KEY is not set on this server" };
  const base = { provider: "Daily", role: "phone number (in and out)", configured: true, balance: null, note: "no balance API (see dashboard.daily.co > Billing)" };
  try {
    const out = await get("https://api.daily.co/v1/purchased-phone-numbers", { Authorization: `Bearer ${env.DAILY_API_KEY}` });
    return { ...base, numbers: (out.data ?? []).map((n: any) => ({ number: n.number, status: n.status, verified: !!n.verified })) };
  } catch (e) {
    return { ...base, error: (e as Error).message };
  }
}

// ---- Meta: the WhatsApp number, with its quality and messaging limit. Meta bills by invoice or prepaid credit, no API.
async function whatsapp(env: Env) {
  if (!env.META_TOKEN || !env.META_PHONE_ID) return { provider: "Meta WhatsApp Cloud API", role: "WhatsApp number", configured: false, note: "META_TOKEN / META_PHONE_ID are not set on this server" };
  const base = { provider: "Meta WhatsApp Cloud API", role: "WhatsApp number", configured: true, balance: null, note: "no balance API (business.facebook.com > Billing)" };
  const version = env.META_GRAPH_VERSION ? `/${env.META_GRAPH_VERSION}` : "";
  try {
    const o = await get(`https://graph.facebook.com${version}/${env.META_PHONE_ID}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier,status,name_status,throughput`, { Authorization: `Bearer ${env.META_TOKEN}` });
    return { ...base, number: o.display_phone_number, name: o.verified_name, status: o.status, quality: o.quality_rating, messaging_limit: o.messaging_limit_tier, name_status: o.name_status };
  } catch (e) {
    return { ...base, error: (e as Error).message };
  }
}

// ---- Users: Clerk's count and who was active in the last 24 hours.
async function users(env: Env, now: number) {
  if (!env.CLERK_SECRET_KEY) return { configured: false };
  const h = { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` };
  try {
    const [count, recent, newest] = await Promise.all([get("https://api.clerk.com/v1/users/count", h), get("https://api.clerk.com/v1/users?order_by=-last_active_at&limit=100", h), get("https://api.clerk.com/v1/users?order_by=-created_at&limit=500", h)]);
    return {
      total: Number(count.total_count),
      active24h: (Array.isArray(recent) ? recent : []).filter((u: any) => now - Number(u.last_active_at ?? 0) < 86400_000).length,
      createdPerDay: perDay((Array.isArray(newest) ? newest : []).map((u: any) => Number(u.created_at)), now),
    };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

const NO_API = (provider: string, role: string, configured: boolean, where: string) => ({ provider, role, configured, balance: null, note: `no balance API (${where})` });

// The alert goes first on the page: a balance below ALERT_BALANCE (default 5).
export function alerts(lines: { provider: string; balance?: { amount: number; currency: string } | null }[], threshold: number) {
  return lines.filter((l) => l.balance && l.balance.amount < threshold).map((l) => `${l.provider} balance is ${l.balance!.amount} ${l.balance!.currency}, below ${threshold}`);
}

export type Chat = { at: number; whatsapp: boolean; google: boolean };
export function funnel(rows: CallRow[], chats: Chat[], now: number) {
  return {
    callsPerDay: perDay(rows.map((r) => r.started_at), now),
    whatsappFirstMessagesPerDay: perDay(chats.filter((c) => c.whatsapp).map((c) => c.at), now),
    whatsappChats: chats.filter((c) => c.whatsapp).length,
    googleConnected: chats.filter((c) => c.google).length,
  };
}

export async function pulse(env: Env, rows: CallRow[], chats: Chat[] = [], now = Date.now()) {
  const [zad, dai, wa, usr, site, backup] = await Promise.all([zadarma(env), daily(env), whatsapp(env), users(env, now), cloudflare(env, now), backupHealth(env, now)]);
  const lines = [wa, zad, dai];
  const threshold = Number(env.ALERT_BALANCE ?? 5) || 5;
  return {
    at: now,
    alerts: [...(backup.ok ? [] : [`Backups: ${backup.detail}`]), ...alerts(lines as any, threshold)],
    backup,
    lines,
    other: [
      NO_API("Gemini", "chat, documents and call voice", !!env.GEMINI_API_KEY, "aistudio.google.com > billing"),
      NO_API("Composio", "Gmail, Drive, Calendar", !!env.COMPOSIO_API_KEY, "platform.composio.dev > billing"),
    ],
    calls: callHealth(rows, now),
    errors: recentErrors().map((e) => ({ at: e.at, line: e.line })),
    users: usr,
    funnel: funnel(rows, chats, now),
    site,
  };
}

// Cached for a minute; a balance below the threshold is logged once per refresh.
let cache: { at: number; value: Awaited<ReturnType<typeof pulse>> } | null = null;
export async function cachedPulse(env: Env, rows: () => Promise<CallRow[]>, chats: () => Promise<Chat[]>) {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  const value = await pulse(env, await rows(), await chats());
  for (const a of value.alerts) console.warn(`pulse alert: ${a}`);
  cache = { at: Date.now(), value };
  return value;
}
