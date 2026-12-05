// Pariti's fee: a success fee. Free unless it saves money; then FEE_PERCENT % of the saving for FEE_MONTHS months.
// The saving is amount - new_amount per period, worked out here in code (never by the model), once the customer accepted the new price.
// Monthly (default): one charge per month while the plan runs, the first at acceptance. Upfront: the whole fee once.
// Tables in the same LibSQL file as the chat memory: fee_plans (one per won deal), charges, stripe_customers.

import { createClient } from "@libsql/client";

type Env = Record<string, string | undefined>;

// ---- Terms and the math. ----
export type Terms = { percent: number; months: number; mode: "monthly" | "upfront" };
export function feeTerms(env: Env = process.env): Terms {
  const pct = Number(env.FEE_PERCENT);
  const mo = Number(env.FEE_MONTHS);
  return {
    percent: Number.isFinite(pct) && pct > 0 && pct <= 100 ? pct : 25,
    months: Number.isInteger(mo) && mo > 0 && mo <= 120 ? mo : 12,
    mode: env.FEE_MODE === "upfront" ? "upfront" : "monthly",
  };
}

export const PERIOD_MONTHS = { month: 1, quarter: 3, year: 12 } as const;
// Decimals we charge in. HUF has none for us (whole forints); Stripe's own zero-decimal currencies likewise.
const NO_DECIMALS = new Set(["HUF", "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);
export const roundMoney = (n: number, currency: string) => (NO_DECIMALS.has(currency.toUpperCase()) ? Math.round(n) : Math.round(n * 100) / 100);
// Stripe amounts are in the smallest unit. HUF is a two-decimal currency at Stripe even though we charge whole forints.
export const stripeAmount = (n: number, currency: string) => {
  const c = currency.toUpperCase();
  return NO_DECIMALS.has(c) && c !== "HUF" ? Math.round(n) : Math.round(n * 100);
};

export type Priced = { amount?: number; newAmount?: number; period?: string; currency?: string };
export type FeePlan = { savingsMonth: number; feeMonth: number; upfront: number; months: number; percent: number; mode: Terms["mode"]; currency: string };
// null: no saving (or not enough numbers), so no fee.
export function plan(d: Priced, t: Terms): FeePlan | null {
  const currency = (d.currency ?? "").toUpperCase();
  const per = PERIOD_MONTHS[(d.period ?? "month") as keyof typeof PERIOD_MONTHS];
  if (!per || !/^[A-Z]{3}$/.test(currency) || d.amount == null || d.newAmount == null) return null;
  const saved = d.amount - d.newAmount;
  if (!(saved > 0) || !Number.isFinite(saved)) return null;
  const monthly = saved / per;
  const fee = (monthly * t.percent) / 100;
  const p: FeePlan = { savingsMonth: roundMoney(monthly, currency), feeMonth: roundMoney(fee, currency), upfront: roundMoney(fee * t.months, currency), months: t.months, percent: t.percent, mode: t.mode, currency };
  return (t.mode === "upfront" ? p.upfront : p.feeMonth) > 0 ? p : null;
}

// Calendar months, UTC. Day 31 + 1 month = the last day of the next month.
export function addMonths(ms: number, n: number) {
  const d = new Date(ms);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}
export const monthsElapsed = (start: number, now: number) => {
  let n = 0;
  while (addMonths(start, n + 1) <= now) n++;
  return n;
};
export const periodLabel = (ms: number) => new Date(ms).toISOString().slice(0, 7); // 2026-12

// ---- Store. ----
export type Charge = { id: string; owner: string; deal_id: number; period: string; amount: number; currency: string; status: "pending" | "paid" | "failed" | "waived"; stripe_payment_intent: string; stripe_session: string; error: string; created_at: number; paid_at: number | null };
export type StoredPlan = FeePlan & { owner: string; dealId: number; startedAt: number; evidence: string; active: boolean };

export function billingStore(dir: string) {
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = (async () => {
    await db.execute(`CREATE TABLE IF NOT EXISTS fee_plans (owner TEXT NOT NULL, deal_id INTEGER NOT NULL, started_at INTEGER NOT NULL, percent REAL NOT NULL, months INTEGER NOT NULL, mode TEXT NOT NULL,
      currency TEXT NOT NULL, savings_month REAL NOT NULL, fee_month REAL NOT NULL, upfront REAL NOT NULL, evidence TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (owner, deal_id))`);
    await db.execute(`CREATE TABLE IF NOT EXISTS charges (id TEXT PRIMARY KEY, owner TEXT NOT NULL, deal_id INTEGER NOT NULL, period TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', stripe_payment_intent TEXT NOT NULL DEFAULT '', stripe_session TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, paid_at INTEGER,
      UNIQUE (owner, deal_id, period))`);
    await db.execute(`CREATE TABLE IF NOT EXISTS stripe_customers (owner TEXT PRIMARY KEY, customer TEXT NOT NULL, payment_method TEXT NOT NULL DEFAULT '', link_sent_at INTEGER)`);
  })();
  const num = (r: any) => ({ ...r, created_at: Number(r.created_at), paid_at: r.paid_at == null ? null : Number(r.paid_at), amount: Number(r.amount), deal_id: Number(r.deal_id) }) as Charge;
  const planRow = (r: any): StoredPlan => ({ owner: String(r.owner), dealId: Number(r.deal_id), startedAt: Number(r.started_at), percent: Number(r.percent), months: Number(r.months), mode: r.mode, currency: String(r.currency), savingsMonth: Number(r.savings_month), feeMonth: Number(r.fee_month), upfront: Number(r.upfront), evidence: String(r.evidence), active: !!Number(r.active) });
  const q = async (sql: string, args: any[] = []) => (await ready, (await db.execute({ sql, args })).rows as any[]);

  const s = {
    // The plan for a won deal. Once per deal: a second call returns the first (the fee never changes after acceptance).
    async createPlan(owner: string, dealId: number, p: FeePlan, evidence: string, now = Date.now()): Promise<StoredPlan> {
      await ready;
      await db.execute({
        sql: `INSERT OR IGNORE INTO fee_plans (owner, deal_id, started_at, percent, months, mode, currency, savings_month, fee_month, upfront, evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        args: [owner, dealId, now, p.percent, p.months, p.mode, p.currency, p.savingsMonth, p.feeMonth, p.upfront, evidence],
      });
      await s.accrue(now);
      return (await s.plan(owner, dealId))!;
    },
    async plan(owner: string, dealId: number) {
      const r = (await q("SELECT * FROM fee_plans WHERE owner = ? AND deal_id = ?", [owner, dealId]))[0];
      return r ? planRow(r) : null;
    },
    async plans(owner?: string) {
      return (await q(owner ? "SELECT * FROM fee_plans WHERE owner = ?" : "SELECT * FROM fee_plans", owner ? [owner] : [])).map(planRow);
    },
    async endPlan(owner: string, dealId: number) {
      await q("UPDATE fee_plans SET active = 0 WHERE owner = ? AND deal_id = ?", [owner, dealId]);
    },
    // They deleted their account: plans end (their accepting words cleared), unpaid charges and the Stripe link go.
    // Paid charges stay, for the accounts. Returns their Stripe customer, for stripe.ts to delete.
    async forget(owner: string) {
      const cust = await s.customer(owner);
      await q("UPDATE fee_plans SET active = 0, evidence = '' WHERE owner = ?", [owner]);
      await q("DELETE FROM charges WHERE owner = ? AND status != 'paid'", [owner]);
      await q("DELETE FROM stripe_customers WHERE owner = ?", [owner]);
      return cust?.customer ?? null;
    },
    // Creates every charge that has come due: monthly plans one per month from acceptance (the first at once), upfront plans one.
    async accrue(now = Date.now()) {
      for (const p of (await s.plans()).filter((x) => x.active)) {
        const periods = p.mode === "upfront" ? [{ period: "upfront", amount: p.upfront, at: p.startedAt }] : Array.from({ length: p.months }, (_, k) => ({ period: periodLabel(addMonths(p.startedAt, k)), amount: p.feeMonth, at: addMonths(p.startedAt, k) }));
        for (const x of periods.filter((x) => x.at <= now && x.amount > 0))
          await q("INSERT OR IGNORE INTO charges (id, owner, deal_id, period, amount, currency, created_at) VALUES (?,?,?,?,?,?,?)", [crypto.randomUUID(), p.owner, p.dealId, x.period, x.amount, p.currency, now]);
      }
    },
    async charges(owner?: string): Promise<Charge[]> {
      return (await q(owner ? "SELECT * FROM charges WHERE owner = ? ORDER BY created_at DESC, period DESC" : "SELECT * FROM charges ORDER BY created_at DESC, period DESC", owner ? [owner] : [])).map(num);
    },
    async charge(id: string) {
      const r = (await q("SELECT * FROM charges WHERE id = ?", [id]))[0];
      return r ? num(r) : null;
    },
    async setCharge(id: string, f: Partial<Pick<Charge, "status" | "stripe_payment_intent" | "stripe_session" | "error">>) {
      const keys = Object.keys(f) as (keyof typeof f)[];
      if (!keys.length) return;
      await q(`UPDATE charges SET ${keys.map((k) => `${k} = ?`).join(", ")}${f.status === "paid" ? ", paid_at = " + Date.now() : ""} WHERE id = ?`, [...keys.map((k) => f[k]), id]);
    },
    async customer(owner: string) {
      const r = (await q("SELECT * FROM stripe_customers WHERE owner = ?", [owner]))[0];
      return r ? { customer: String(r.customer), paymentMethod: String(r.payment_method), linkSentAt: r.link_sent_at == null ? null : Number(r.link_sent_at) } : null;
    },
    async setCustomer(owner: string, customer: string, paymentMethod?: string) {
      await q(`INSERT INTO stripe_customers (owner, customer, payment_method) VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET customer = excluded.customer, payment_method = CASE WHEN excluded.payment_method != '' THEN excluded.payment_method ELSE payment_method END`, [owner, customer, paymentMethod ?? ""]);
    },
    async ownerOfCustomer(customer: string) {
      return String((await q("SELECT owner FROM stripe_customers WHERE customer = ?", [customer]))[0]?.owner ?? "") || null;
    },
    async linkSent(owner: string, now = Date.now()) {
      await q("UPDATE stripe_customers SET link_sent_at = ? WHERE owner = ?", [now, owner]);
    },
    // What the dashboard shows for one person: per deal, and the list of charges.
    async view(owner: string, now = Date.now()) {
      const [plans, charges, cust] = await Promise.all([s.plans(owner), s.charges(owner), s.customer(owner)]);
      return {
        card: !!cust?.paymentMethod,
        plans: plans.map((p) => {
          const el = monthsElapsed(p.startedAt, now);
          return { dealId: p.dealId, currency: p.currency, percent: p.percent, months: p.months, mode: p.mode, savingsMonth: p.savingsMonth, feeMonth: p.mode === "upfront" ? roundMoney(p.upfront / p.months, p.currency) : p.feeMonth, upfront: p.upfront, monthsLeft: p.active ? Math.max(0, p.months - el) : 0, totalSaved: roundMoney(p.savingsMonth * el, p.currency), active: p.active };
        }),
        charges: charges.map(({ id, deal_id, period, amount, currency, status, created_at, paid_at }) => ({ id, dealId: deal_id, period, amount, currency, status, createdAt: created_at, paidAt: paid_at })),
      };
    },
    // The owner's totals, per currency.
    async summary(now = Date.now()) {
      const [plans, charges] = await Promise.all([s.plans(), s.charges()]);
      const by: Record<string, { saved: number; feesPending: number; feesPaid: number; feesFailed: number; wonDeals: number }> = {};
      const row = (c: string) => (by[c] ??= { saved: 0, feesPending: 0, feesPaid: 0, feesFailed: 0, wonDeals: 0 });
      for (const p of plans) {
        row(p.currency).wonDeals++;
        row(p.currency).saved += p.savingsMonth * monthsElapsed(p.startedAt, now);
      }
      for (const c of charges) {
        const r = row(c.currency);
        if (c.status === "pending") r.feesPending += c.amount;
        else if (c.status === "paid") r.feesPaid += c.amount;
        else if (c.status === "failed") r.feesFailed += c.amount;
      }
      return { terms: feeTerms(), byCurrency: by, charges: charges.length, cardsSaved: Number((await q("SELECT COUNT(*) AS n FROM stripe_customers WHERE payment_method != ''"))[0].n) };
    },
  };
  return s;
}
export type BillingStore = ReturnType<typeof billingStore>;
