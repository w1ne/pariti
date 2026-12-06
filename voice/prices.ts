// Price intelligence: every price Pariti learns (what someone pays, an offer, a price accepted or refused, a
// competitor's published price) goes into one shared table, anonymised by construction: the columns hold no phone
// number, name, email, account number, address or deal id. Pariti reads it back as a benchmark in the next negotiation.

import { createHash } from "node:crypto";
import { createClient } from "@libsql/client";

export const CATEGORIES = ["broadband", "mobile", "energy", "insurance", "tv", "other"] as const;
export const KINDS = ["current", "offer", "accepted", "refused", "market"] as const;
export const SOURCES = ["deal", "call", "research", "document"] as const;
export const PERIODS = ["month", "year", "once"] as const;
export type PriceRow = { id: string; provider: string; category: (typeof CATEGORIES)[number]; plan: string; price: number; currency: string; period: (typeof PERIODS)[number]; country: string; kind: (typeof KINDS)[number]; at: number; source: (typeof SOURCES)[number] };
const DAY = 86400_000;
export const WINDOW_DAYS = 180;

// "Yettel Magyarország Zrt." -> "yettel magyarország"
const SUFFIX = /\s+(zrt|nyrt|kft|bt|rt|ltd|llc|gmbh|inc|plc|ag|sa|bv|spa|srl|co|corp|limited)$/i;
export function normaliseProvider(s: unknown) {
  let p = String(s ?? "").toLowerCase().replace(/[.,]+/g, " ").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3 && SUFFIX.test(p); i++) p = p.replace(SUFFIX, "").trim();
  return p.slice(0, 60);
}
// A plan is a short product description: emails and long digit runs (phones, accounts) are dropped.
export const cleanPlan = (s: unknown) =>
  String(s ?? "").replace(/\S+@\S+/g, " ").replace(/\+?\d[\d\s\-/]{5,}\d/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
export function categoryOf(text: string): PriceRow["category"] {
  const t = text.toLowerCase();
  if (/mobile|mobil|\bsim\b|phone plan|postpaid|prepaid|gsm/.test(t)) return "mobile";
  if (/internet|broadband|fiber|fibre|wifi|dsl|optical/.test(t)) return "broadband";
  if (/electric|energy|\bgas\b|áram|gáz|power|utility/.test(t)) return "energy";
  if (/insurance|biztosít/.test(t)) return "insurance";
  if (/\btv\b|television|cable|streaming/.test(t)) return "tv";
  return "other";
}
const COUNTRY: Record<string, string> = { HUF: "HU" };

// Only schema fields survive; anything else (phone, name, email, deal id...) is dropped. Null: not a usable price.
export function clean(x: any, now = Date.now()): PriceRow | null {
  const provider = normaliseProvider(x?.provider);
  const price = Number(x?.price);
  const currency = String(x?.currency ?? "").trim().toUpperCase();
  const kind = KINDS.includes(x?.kind) ? x.kind : null;
  if (!provider || !kind || !Number.isFinite(price) || price <= 0 || !/^[A-Z]{3}$/.test(currency)) return null;
  const plan = cleanPlan(x?.plan);
  const category = CATEGORIES.includes(x?.category) ? x.category : categoryOf(`${plan} ${provider}`);
  const period = PERIODS.includes(x?.period) ? x.period : "month";
  const country = /^[A-Za-z]{2}$/.test(String(x?.country ?? "")) ? String(x.country).toUpperCase() : (COUNTRY[currency] ?? "");
  const source = SOURCES.includes(x?.source) ? x.source : "research";
  const at = Number.isFinite(Number(x?.at)) && Number(x.at) > 0 ? Number(x.at) : now;
  // One row per provider, plan, price, kind and day. A current price does not change by the day, so it counts once a month.
  const bucket = kind === "current" ? Math.floor(at / (30 * DAY)) : Math.floor(at / DAY);
  const id = createHash("sha256").update([provider, plan.toLowerCase(), price, currency, period, kind, bucket].join("|")).digest("hex").slice(0, 24);
  return { id, provider, category, plan, price, currency, period, country, kind, at, source };
}

// The prices a deal holds: what they pay, every offer, the agreed price, and the offers refused when there was no deal.
// Demo deals, offers of test calls, deals with no business or currency, and deals of no recognisable kind give nothing (a landlord may be a person).
export function dealRows(d: any, now = Date.now()): PriceRow[] {
  if (d?.demo || !d?.other || !d.currency) return [];
  const base = { provider: d.other, plan: d.what, category: categoryOf(`${d.what} ${d.other}`), currency: d.currency, period: d.period ?? "month", source: "deal" };
  const out = [
    d.amount != null && { ...base, price: d.amount, kind: "current" },
    // An offer goes under the company that made it (a price run calls other providers too); a test call's offer is no price.
    ...(d.offers ?? []).map((o: any) => o.amount != null && !o.test && { ...base, provider: o.company || d.other, plan: o.label || d.what, price: o.amount, kind: d.status === "no_deal" ? "refused" : "offer", at: o.at }),
    d.newAmount != null && { ...base, price: d.newAmount, kind: d.status === "agreed" ? "accepted" : "offer", at: d.status === "agreed" ? d.agreedAt : undefined },
  ];
  return out.flatMap((x) => (x ? [clean(x, now)] : [])).filter((r): r is PriceRow => !!r && r.category !== "other");
}

const monthly = (r: Pick<PriceRow, "price" | "period">) => (r.period === "year" ? r.price / 12 : r.price);
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
// Per kind and currency, per month (yearly prices divided by 12; one-off prices left out): how many, lowest, median.
export function summarise(rows: PriceRow[]) {
  const g = new Map<string, number[]>();
  for (const r of rows) if (r.period !== "once") g.set(`${r.kind}|${r.currency}`, [...(g.get(`${r.kind}|${r.currency}`) ?? []), monthly(r)]);
  return [...g].map(([k, v]) => ({ kind: k.split("|")[0], currency: k.split("|")[1], n: v.length, min: Math.round(Math.min(...v) * 100) / 100, median: Math.round(median(v) * 100) / 100 }));
}
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const VERB: Record<string, string> = { current: "pays", offer: "was offered", accepted: "accepted", refused: "refused", market: "can get" };
// Short facts for the agent and the call brief. Nothing says who the other customer was: the table does not know.
export function lines(rows: PriceRow[], n = 4) {
  return rows.slice(0, n).map((r) => `${r.provider}${r.plan ? ` (${r.plan})` : ""}: a customer ${VERB[r.kind]} ${r.price} ${r.currency}/${r.period} on ${day(r.at)}`);
}

export function priceStore(dir: string) {
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db
    .execute(`CREATE TABLE IF NOT EXISTS prices (id TEXT PRIMARY KEY, provider TEXT NOT NULL, category TEXT NOT NULL, plan TEXT NOT NULL DEFAULT '', price REAL NOT NULL, currency TEXT NOT NULL, period TEXT NOT NULL, country TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, at INTEGER NOT NULL, source TEXT NOT NULL)`)
    .then(() => db.execute("CREATE INDEX IF NOT EXISTS prices_provider ON prices (provider, at)"));
  const self = {
    // Stores one price; true when it was new. Anything not in the schema is ignored.
    async record(x: unknown, now = Date.now()) {
      const r = clean(x, now);
      if (!r) return false;
      await ready;
      const res = await db.execute({ sql: "INSERT OR IGNORE INTO prices (id, provider, category, plan, price, currency, period, country, kind, at, source) VALUES (?,?,?,?,?,?,?,?,?,?,?)", args: [r.id, r.provider, r.category, r.plan, r.price, r.currency, r.period, r.country, r.kind, r.at, r.source] });
      return res.rowsAffected > 0;
    },
    async recordDeal(d: unknown, now = Date.now()) {
      let n = 0;
      for (const r of dealRows(d, now)) if (await self.record(r, now)) n++;
      return n;
    },
    // Recent rows (newest first) and the summary over the last 180 days. A provider matches by its normalised name.
    async benchmarks(f: { provider?: string; category?: string; country?: string; limit?: number } = {}, now = Date.now()) {
      await ready;
      const where = ["at >= ?"];
      const args: (string | number)[] = [now - WINDOW_DAYS * DAY];
      const provider = f.provider ? normaliseProvider(f.provider) : "";
      if (provider) (where.push("provider = ?"), args.push(provider));
      if (f.category && (CATEGORIES as readonly string[]).includes(f.category)) (where.push("category = ?"), args.push(f.category));
      if (f.country && /^[A-Za-z]{2}$/.test(f.country)) (where.push("country = ?"), args.push(f.country.toUpperCase()));
      const { rows } = await db.execute({ sql: `SELECT * FROM prices WHERE ${where.join(" AND ")} ORDER BY at DESC LIMIT ?`, args: [...args, 500] });
      const all = rows.map((r) => ({ ...(r as any) }) as PriceRow);
      return { rows: all.slice(0, Math.min(Math.max(f.limit ?? 10, 1), 50)), summary: summarise(all) };
    },
    // For the owner's pulse: how many prices and which providers.
    async pulse() {
      await ready;
      const { rows } = await db.execute("SELECT provider, COUNT(*) AS n FROM prices GROUP BY provider ORDER BY n DESC");
      return { count: rows.reduce((s, r) => s + Number(r.n), 0), providers: rows.map((r) => String(r.provider)) };
    },
    // The benchmark lines for a negotiation brief: that provider's offers and accepted prices first, else the category's.
    async brief(provider: string, category?: string, now = Date.now()) {
      const useful = (rows: PriceRow[]) => rows.filter((r) => r.kind !== "current");
      const mine = useful((await self.benchmarks({ provider, limit: 20 }, now)).rows);
      const rows = mine.length || !category ? mine : useful((await self.benchmarks({ category, limit: 20 }, now)).rows);
      return lines(rows, 4);
    },
  };
  return self;
}
