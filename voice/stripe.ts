// Stripe over its REST API (fetch, no SDK). Off unless STRIPE_SECRET_KEY is set: then nothing is sent and charges stay pending.
// Secret (sk_) or restricted (rk_) keys. Test keys only outside production: a live key is refused unless APP_URL is https://pariti.co.

import { createHmac, timingSafeEqual } from "node:crypto";
import { stripeAmount, type BillingStore } from "./billing.ts";

type Env = Record<string, string | undefined>;
export function stripeKey(env: Env = process.env): string | null {
  const k = env.STRIPE_SECRET_KEY?.trim();
  if (!k) return null;
  if (!/^[sr]k_(test|live)_/.test(k)) throw new Error("STRIPE_SECRET_KEY is not a secret or restricted key (sk_test_, sk_live_, rk_test_ or rk_live_).");
  if (/^[sr]k_live_/.test(k)) {
    let host = "";
    try {
      host = new URL(env.APP_URL ?? "").hostname;
    } catch {}
    if (host !== "pariti.co") throw new Error("Refusing a live key: only production (APP_URL=https://pariti.co) may use a live Stripe key.");
  }
  return k;
}
// Configured and safe to use, or null (and why, once, in the log).
let warned = false;
export function stripeOn(env: Env = process.env) {
  try {
    return stripeKey(env);
  } catch (e) {
    if (!warned) (warned = true), console.error("stripe:", (e as Error).message);
    return null;
  }
}

const form = (o: Record<string, any>, prefix = ""): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) => (v == null ? [] : typeof v === "object" ? form(v, prefix ? `${prefix}[${k}]` : k) : [[prefix ? `${prefix}[${k}]` : k, String(v)] as [string, string]]));
async function call(method: "GET" | "POST" | "DELETE", path: string, params: Record<string, any> = {}, idempotency?: string) {
  const key = stripeKey()!;
  const qs = new URLSearchParams(form(params)).toString();
  const res = await fetch(`https://api.stripe.com/v1${path}${method === "GET" && qs ? `?${qs}` : ""}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...(idempotency ? { "Idempotency-Key": idempotency } : {}) },
    body: method === "POST" ? qs : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const out = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw Object.assign(new Error(String(out?.error?.message ?? `Stripe answered ${res.status}`)), { stripe: out?.error });
  return out;
}

const SITE = () => process.env.APP_URL || process.env.WEB_URL || "https://pariti.co";

async function customerOf(b: BillingStore, owner: string) {
  const known = await b.customer(owner);
  if (known) return known.customer;
  const c = await call("POST", "/customers", { description: `Pariti ${owner}`, metadata: { owner } });
  await b.setCustomer(owner, c.id);
  return c.id as string;
}

// An account deleted: the customer and its saved cards go at Stripe too. Payments already made stay there.
export async function deleteCustomer(customer: string) {
  if (stripeOn()) await call("DELETE", `/customers/${encodeURIComponent(customer)}`);
}

// The link the customer opens to save a card (monthly) or to pay the fee now (upfront). Null when Stripe is off.
export async function checkoutLink(b: BillingStore, owner: string, upfrontCharge?: { id: string; amount: number; currency: string; what: string }) {
  if (!stripeOn()) return null;
  const customer = await customerOf(b, owner);
  const common = { customer, success_url: `${SITE()}/app?billing=ok`, cancel_url: `${SITE()}/app?billing=cancelled`, payment_method_types: { 0: "card" }, metadata: { owner } };
  const s = upfrontCharge
    ? await call("POST", "/checkout/sessions", {
        ...common,
        mode: "payment",
        metadata: { owner, charge_id: upfrontCharge.id },
        payment_intent_data: { setup_future_usage: "off_session", metadata: { owner, charge_id: upfrontCharge.id } },
        line_items: { 0: { quantity: 1, price_data: { currency: upfrontCharge.currency.toLowerCase(), unit_amount: stripeAmount(upfrontCharge.amount, upfrontCharge.currency), product_data: { name: `Pariti fee: ${upfrontCharge.what}` } } } },
      }, `checkout-${upfrontCharge.id}`)
    : await call("POST", "/checkout/sessions", { ...common, mode: "setup" });
  if (upfrontCharge) await b.setCharge(upfrontCharge.id, { stripe_session: s.id });
  await b.linkSent(owner);
  return s.url as string;
}

// Daily job: create what came due, charge each pending charge of a person with a saved card, off-session.
export async function runBilling(b: BillingStore, now = Date.now()) {
  await b.accrue(now);
  const pending = (await b.charges()).filter((c) => c.status === "pending");
  if (!pending.length) return { charged: 0, waiting: 0 };
  if (!stripeOn()) {
    console.log(`billing: ${pending.length} charge(s) pending, Stripe is off (no STRIPE_SECRET_KEY): nothing sent`);
    return { charged: 0, waiting: pending.length };
  }
  let charged = 0, waiting = 0;
  for (const c of pending) {
    const cust = await b.customer(c.owner);
    if (!cust?.paymentMethod) {
      waiting++;
      continue;
    }
    if (c.stripe_payment_intent) continue; // already created: the webhook settles it
    try {
      const pi = await call("POST", "/payment_intents", {
        amount: stripeAmount(c.amount, c.currency), currency: c.currency.toLowerCase(), customer: cust.customer, payment_method: cust.paymentMethod,
        off_session: true, confirm: true, description: `Pariti fee ${c.period}, deal ${c.deal_id}`, metadata: { owner: c.owner, charge_id: c.id },
      }, `charge-${c.id}`);
      await b.setCharge(c.id, { stripe_payment_intent: pi.id, ...(pi.status === "succeeded" ? { status: "paid" as const } : {}) });
      charged++;
    } catch (e: any) {
      const pi = e.stripe?.payment_intent?.id;
      await b.setCharge(c.id, { status: "failed", error: String(e.message).slice(0, 200), ...(pi ? { stripe_payment_intent: pi } : {}) });
      console.error(`billing: charge ${c.id} failed: ${e.message}`);
    }
  }
  return { charged, waiting };
}

// ---- Webhook: /stripe/webhook, signed with STRIPE_WEBHOOK_SECRET (Stripe-Signature: t=...,v1=...). ----
export function verifyStripe(raw: string, header: string | undefined, secret: string, now = Date.now(), tolerance = 300): boolean {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(now / 1000 - t) > tolerance) return false;
  const want = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return header.split(",").filter((p) => p.startsWith("v1=")).some((p) => {
    const got = p.slice(3);
    return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
  });
}
export async function stripeEvent(b: BillingStore, e: any) {
  const o = e?.data?.object ?? {};
  const owner = String(o.metadata?.owner ?? "");
  if (e.type === "checkout.session.completed") {
    if (!owner) return;
    if (o.customer) await b.setCustomer(owner, o.customer);
    let pm = "";
    if (o.mode === "setup" && o.setup_intent) pm = (await call("GET", `/setup_intents/${o.setup_intent}`)).payment_method ?? "";
    if (o.mode === "payment" && o.payment_intent) {
      const pi = await call("GET", `/payment_intents/${o.payment_intent}`);
      pm = pi.payment_method ?? "";
      if (o.metadata?.charge_id && o.payment_status === "paid") await b.setCharge(o.metadata.charge_id, { status: "paid", stripe_payment_intent: pi.id });
    }
    if (pm && o.customer) await b.setCustomer(owner, o.customer, pm);
  } else if (e.type === "payment_intent.succeeded" && o.metadata?.charge_id) {
    await b.setCharge(o.metadata.charge_id, { status: "paid", stripe_payment_intent: o.id });
  } else if (e.type === "payment_intent.payment_failed" && o.metadata?.charge_id) {
    await b.setCharge(o.metadata.charge_id, { status: "failed", error: String(o.last_payment_error?.message ?? "payment failed").slice(0, 200), stripe_payment_intent: o.id });
  }
}
