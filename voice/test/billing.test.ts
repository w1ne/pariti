import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addMonths, billingStore, feeTerms, monthsElapsed, plan, roundMoney, stripeAmount } from "../billing.ts";
import { stripeKey, verifyStripe, stripeEvent } from "../stripe.ts";

const T = { percent: 25, months: 12, mode: "monthly" as const };
const store = () => billingStore(mkdtempSync(join(tmpdir(), "pariti-billing-")));

test("terms come from env, with defaults", () => {
  assert.deepEqual(feeTerms({}), T);
  assert.deepEqual(feeTerms({ FEE_PERCENT: "30", FEE_MONTHS: "6", FEE_MODE: "upfront" }), { percent: 30, months: 6, mode: "upfront" });
  assert.deepEqual(feeTerms({ FEE_PERCENT: "abc", FEE_MONTHS: "-1", FEE_MODE: "x" }), T);
});

test("HUF: whole forints, 25% of the saving per month", () => {
  const p = plan({ amount: 20297, newAmount: 15000, period: "month", currency: "HUF" }, T)!;
  assert.equal(p.savingsMonth, 5297);
  assert.equal(p.feeMonth, 1324); // 1324.25
  assert.equal(p.upfront, 15891); // 12 * 1324.25, rounded once
  assert.equal(stripeAmount(1324, "HUF"), 132400);
});

test("EUR: cents; year and quarter prices are converted to a month", () => {
  const y = plan({ amount: 600, newAmount: 480, period: "year", currency: "eur" }, T)!;
  assert.equal(y.savingsMonth, 10);
  assert.equal(y.feeMonth, 2.5);
  const q = plan({ amount: 100, newAmount: 90.5, period: "quarter", currency: "EUR" }, T)!;
  assert.equal(q.savingsMonth, 3.17);
  assert.equal(q.feeMonth, 0.79);
  assert.equal(stripeAmount(2.5, "EUR"), 250);
  assert.equal(roundMoney(0.005, "EUR"), 0.01);
});

test("no saving, or missing numbers, means no fee", () => {
  assert.equal(plan({ amount: 100, newAmount: 100, currency: "EUR" }, T), null);
  assert.equal(plan({ amount: 100, newAmount: 120, currency: "EUR" }, T), null);
  assert.equal(plan({ amount: 100, currency: "EUR" }, T), null);
  assert.equal(plan({ amount: 100, newAmount: 50 }, T), null);
  assert.equal(plan({ amount: 1, newAmount: 0, currency: "HUF" }, { ...T, percent: 10 }), null); // fee rounds to nothing
});

test("calendar months", () => {
  const jan31 = Date.UTC(2026, 0, 31);
  assert.equal(new Date(addMonths(jan31, 1)).toISOString().slice(0, 10), "2026-02-28");
  assert.equal(new Date(addMonths(jan31, 2)).toISOString().slice(0, 10), "2026-03-31");
  assert.equal(monthsElapsed(jan31, Date.UTC(2026, 2, 30)), 1);
});

test("monthly plan: first charge at once, one more each month, none twice, ends with the plan", async () => {
  const s = store();
  const start = Date.UTC(2026, 11, 5);
  const p = plan({ amount: 20297, newAmount: 15000, currency: "HUF" }, T)!;
  await s.createPlan("3600000005", 1, p, "ok", start);
  await s.createPlan("3600000005", 1, { ...p, feeMonth: 9999 }, "again", start + 1000); // idempotent: first terms stay
  assert.deepEqual((await s.charges("3600000005")).map((c) => [c.period, c.amount, c.status]), [["2026-12", 1324, "pending"]]);
  await s.accrue(Date.UTC(2027, 2, 6));
  assert.deepEqual((await s.charges()).map((c) => c.period).sort(), ["2026-12", "2027-01", "2027-02", "2027-03"]);
  await s.accrue(Date.UTC(2030, 0, 1));
  assert.equal((await s.charges()).length, 12);
  const v = await s.view("3600000005", Date.UTC(2027, 2, 6));
  assert.equal(v.plans[0].monthsLeft, 9);
  assert.equal(v.plans[0].totalSaved, 5297 * 3);
});

test("a deleted account: plans end with their words cleared, unpaid charges and the Stripe link go, paid charges stay", async () => {
  const s = store();
  const start = Date.UTC(2026, 0, 5);
  await s.createPlan("3600000006", 1, plan({ amount: 100, newAmount: 80, currency: "EUR" }, T)!, "yes, take it", start);
  await s.accrue(Date.UTC(2026, 1, 6));
  const [feb, jan] = await s.charges("3600000006");
  await s.setCharge(jan.id, { status: "paid" });
  await s.setCustomer("3600000006", "cus_test", "pm_test");
  await s.createPlan("3600000007", 1, plan({ amount: 100, newAmount: 80, currency: "EUR" }, T)!, "ok", start); // someone else
  assert.equal(await s.forget("3600000006"), "cus_test");
  assert.deepEqual((await s.charges("3600000006")).map((c) => [c.id, c.status]), [[jan.id, "paid"]]);
  assert.ok(feb.status === "pending");
  assert.equal(await s.customer("3600000006"), null);
  const [p] = await s.plans("3600000006");
  assert.equal(p.active, false);
  assert.equal(p.evidence, "");
  await s.accrue(Date.UTC(2026, 6, 6));
  assert.equal((await s.charges("3600000006")).length, 1);
  assert.equal((await s.plans("3600000007"))[0].active, true);
  assert.equal(await s.forget("3600000006"), null);
});

test("upfront plan is one charge; an ended plan makes no more", async () => {
  const s = store();
  const start = Date.UTC(2026, 0, 1);
  await s.createPlan("a", 1, plan({ amount: 100, newAmount: 80, currency: "EUR" }, { ...T, mode: "upfront" })!, "ok", start);
  assert.deepEqual((await s.charges("a")).map((c) => [c.period, c.amount]), [["upfront", 60]]);
  await s.createPlan("b", 2, plan({ amount: 100, newAmount: 80, currency: "EUR" }, T)!, "ok", start);
  await s.endPlan("b", 2);
  await s.accrue(Date.UTC(2026, 5, 1));
  assert.equal((await s.charges("b")).length, 1);
  const sum = await s.summary(Date.UTC(2026, 5, 1));
  assert.equal(sum.byCurrency.EUR.feesPending, 65);
});

test("Stripe: live key refused off production, signature checked", () => {
  assert.equal(stripeKey({}), null);
  assert.equal(stripeKey({ STRIPE_SECRET_KEY: "sk_test_x" }), "sk_test_x");
  assert.throws(() => stripeKey({ STRIPE_SECRET_KEY: "sk_live_x", APP_URL: "https://dev.pariti.co" }), /Refusing/);
  assert.throws(() => stripeKey({ STRIPE_SECRET_KEY: "sk_live_x" }), /Refusing/);
  assert.equal(stripeKey({ STRIPE_SECRET_KEY: "sk_live_x", APP_URL: "https://pariti.co" }), "sk_live_x");
  assert.equal(stripeKey({ STRIPE_SECRET_KEY: "rk_live_x", APP_URL: "https://pariti.co" }), "rk_live_x");
  assert.throws(() => stripeKey({ STRIPE_SECRET_KEY: "rk_live_x", APP_URL: "https://dev.pariti.co" }), /Refusing/);
  assert.equal(stripeKey({ STRIPE_SECRET_KEY: "rk_test_x" }), "rk_test_x");
  assert.throws(() => stripeKey({ STRIPE_SECRET_KEY: "pk_test_x" }));
  const raw = '{"a":1}';
  const t = 1_800_000_000;
  const sig = createHmac("sha256", "whsec").update(`${t}.${raw}`).digest("hex");
  assert.ok(verifyStripe(raw, `t=${t},v1=${sig}`, "whsec", t * 1000));
  assert.ok(!verifyStripe(raw + " ", `t=${t},v1=${sig}`, "whsec", t * 1000));
  assert.ok(!verifyStripe(raw, `t=${t},v1=${sig}`, "whsec", (t + 1000) * 1000));
  assert.ok(!verifyStripe(raw, undefined, "whsec"));
});

test("webhook updates charges", async () => {
  const s = store();
  await s.createPlan("a", 1, plan({ amount: 100, newAmount: 80, currency: "EUR" }, T)!, "ok", Date.now());
  const [c] = await s.charges("a");
  await stripeEvent(s, { type: "payment_intent.payment_failed", data: { object: { id: "pi_1", metadata: { charge_id: c.id }, last_payment_error: { message: "card declined" } } } });
  assert.equal((await s.charge(c.id))!.status, "failed");
  await stripeEvent(s, { type: "payment_intent.succeeded", data: { object: { id: "pi_2", metadata: { charge_id: c.id } } } });
  const after = (await s.charge(c.id))!;
  assert.equal(after.status, "paid");
  assert.ok(after.paid_at);
});
