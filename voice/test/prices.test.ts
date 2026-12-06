import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clean, dealRows, normaliseProvider, priceStore, summarise } from "../prices.ts";

const NOW = Date.UTC(2026, 11, 5, 12);
const store = () => priceStore(mkdtempSync(join(tmpdir(), "prices-")));

test("provider names are normalised: case, spaces, company suffixes", () => {
  assert.equal(normaliseProvider("  Yettel Magyarország Zrt. "), "yettel magyarország");
  assert.equal(normaliseProvider("ACME Telecom GmbH"), "acme telecom");
  assert.equal(normaliseProvider("Foo Ltd."), "foo");
  assert.equal(normaliseProvider("One"), "one");
});

test("the same price on the same day is stored once; a new day or kind is a new row", async () => {
  const s = store();
  const p = { provider: "Yettel Zrt.", plan: "20GB mobile", price: 24, currency: "eur", kind: "accepted" };
  assert.equal(await s.record(p, NOW), true);
  assert.equal(await s.record({ ...p, provider: "yettel" }, NOW + 3600_000), false);
  assert.equal(await s.record(p, NOW + 86400_000), true);
  assert.equal(await s.record({ ...p, kind: "offer" }, NOW), true);
  assert.equal((await s.pulse()).count, 3);
});

test("a deal's prices are recorded once each, however often it is saved", async () => {
  const s = store();
  const deal = { id: 7, what: "mobile plan", other: "Yettel", amount: 9990, newAmount: 7990, currency: "HUF", status: "agreed", agreedAt: NOW, offers: [{ label: "Plan A", amount: 8490, at: NOW }] };
  assert.equal(await s.recordDeal(deal, NOW), 3);
  assert.equal(await s.recordDeal(deal, NOW + 1000), 0);
  const b = await s.benchmarks({ provider: "yettel" }, NOW);
  assert.deepEqual(b.rows.map((r) => r.kind).sort(), ["accepted", "current", "offer"]);
  assert.equal(b.rows[0].country, "HU");
  assert.deepEqual(dealRows({ ...deal, demo: true }, NOW), []);
  assert.deepEqual(dealRows({ ...deal, what: "flat lease" }, NOW), []);
});

test("a price run's offers go under the company that made them, and a test call's offer is no price", () => {
  const deal = { id: 8, what: "home internet", other: "Telekom", currency: "HUF", offers: [
    { label: "Yettel: Net 1000", company: "Yettel", amount: 6990, at: NOW },
    { label: "Telekom", company: "Telekom", amount: 8500, at: NOW },
    { label: "One", company: "One", amount: 5000, at: NOW, test: true },
  ] };
  assert.deepEqual(dealRows(deal, NOW).map((r) => [r.provider, r.price]), [["yettel", 6990], ["telekom", 8500]]);
});

test("nothing personal is stored: unknown fields are dropped, digits and emails leave the plan, bad prices are refused", async () => {
  const s = store();
  const r = clean({ provider: "Telekom", plan: "plan for anna@x.com +36 20 123 4567 ok", price: 10, currency: "EUR", kind: "offer", phone: "+36201234567", name: "Anna", email: "a@b.c", dealId: 3, account: "123456789" }, NOW)!;
  assert.equal(r.plan, "plan for ok");
  assert.deepEqual(Object.keys(r).sort(), ["at", "category", "country", "currency", "id", "kind", "period", "plan", "price", "provider", "source"]);
  assert.equal(JSON.stringify(r).includes("Anna"), false);
  assert.equal(await s.record({ provider: "X", price: -1, currency: "EUR", kind: "offer" }), false);
  assert.equal(await s.record({ provider: "", price: 5, currency: "EUR", kind: "offer" }), false);
  assert.equal(await s.record({ provider: "X", price: 5, currency: "EUR", kind: "secret" }), false);
});

test("summary: min and median per kind and currency, per month, last 180 days only", async () => {
  const s = store();
  for (const [price, kind] of [[20, "accepted"], [30, "accepted"], [50, "accepted"], [240, "accepted"]] as const)
    await s.record({ provider: "One", plan: `p${price}`, price, currency: "EUR", kind, period: price === 240 ? "year" : "month", category: "mobile" }, NOW);
  await s.record({ provider: "One", plan: "old", price: 1, currency: "EUR", kind: "accepted", at: NOW - 200 * 86400_000, category: "mobile" }, NOW);
  const b = await s.benchmarks({ category: "mobile", limit: 2 }, NOW);
  assert.equal(b.rows.length, 2);
  assert.deepEqual(b.summary, [{ kind: "accepted", currency: "EUR", n: 4, min: 20, median: 25 }]);
  assert.deepEqual(summarise([]), []);
  assert.deepEqual((await s.brief("one", "mobile", NOW)).length, 4);
});
