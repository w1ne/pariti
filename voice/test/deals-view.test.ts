import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Deal } from "../agent.ts";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "deals-view-")); // not the shared voice/.data: LibSQL file locks
await import("../agent.ts"); // loads rich.ts in the order the server does
const { DEALS_COMMAND, DEMO_COMMAND, callBrief, dealCard, dealsList, sameCurrency } = await import("../rich.ts");

const deals: Deal[] = [
  { id: 1, what: "20GB mobile plan", other: "Yettel", status: "negotiating", amount: 9990, currency: "HUF", period: "month",
    offers: [{ label: "A", amount: 8490, permanent: true, lockInMonths: null, at: 1 }, { label: "B", amount: 7490, lockInMonths: 12, permanent: true, at: 1 }] },
  { id: 2, what: "home internet", other: "Telekom", status: "found", amount: 12990, currency: "HUF", period: "month" },
  { id: 3, what: "insurance", other: "Allianz", status: "agreed", amount: 8000, newAmount: 6500, currency: "HUF", period: "month" },
];

test("the deals list has offers, contracts, won, and the dashboard row", () => {
  const m = dealsList(deals, "English") as any;
  assert.equal(m.kind, "list");
  assert.deepEqual(m.sections.map((s: any) => s.title), ["Offers waiting", "Your contracts", "Won", "pariti.co"]);
  assert.deepEqual(m.sections.map((s: any) => s.rows.map((r: any) => r.id)), [["d:1"], ["d:2"], ["d:3"], ["web"]]);
  assert.match(m.sections[0].rows[0].description, /Offers: 2, best 7.490/);
  const rows = m.sections.flatMap((s: any) => s.rows);
  assert.ok(rows.length <= 10 && rows.every((r: any) => r.title.length <= 24 && (r.description ?? "").length <= 72));
});

test("at most ten rows, the dashboard row always among them", () => {
  const many: Deal[] = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, what: `plan ${i + 1}`, status: "found" }));
  const m = dealsList(many, "English") as any;
  const rows = m.sections.flatMap((s: any) => s.rows);
  assert.equal(rows.length, 10);
  assert.equal(rows.at(-1).id, "web");
});

test("a deal with offers shows See offers; a won deal shows the dashboard", () => {
  const withOffers = dealCard(deals[0], "English") as any;
  assert.equal(withOffers.buttons[0].id, "o:1");
  assert.match(withOffers.body, /Offers: 2/);
  const won = dealCard(deals[2], "English") as any;
  assert.ok(won.buttons.some((b: any) => b.id === "web"));
  assert.match(won.body, /Won: .*8.000.*6.500/);
  assert.equal((dealCard(deals[1], "English") as any).buttons[0].id, "n:2");
});

test("one command each, and Ft is HUF", () => {
  for (const s of ["deals", "Deals", "deals."]) assert.ok(DEALS_COMMAND.test(s), s);
  for (const s of ["show", "menu", "my deals", "show me my contracts", "szerződéseim"]) assert.ok(!DEALS_COMMAND.test(s), s); // these go to the agent
  assert.ok(DEMO_COMMAND.test("demo") && DEMO_COMMAND.test("demo off") && !DEMO_COMMAND.test("demo ki"));
  assert.ok(sameCurrency("Ft", "HUF") && sameCurrency("forint", "huf") && !sameCurrency("EUR", "HUF"));
});

test("the deal card shows the goal, or that it is missing; the call asks for the goal", () => {
  assert.match((dealCard(deals[1], "English") as any).body, /Goal: not set yet/);
  const yettel = { ...deals[0], target: 6500, maxPrice: 7990 };
  assert.match((dealCard(yettel, "English") as any).body, /Your goal: 6.500.*\n.*Most you want to pay: 7.990/);
  assert.match(callBrief(yettel, "English").asks[0], /^A price of 6.500.* instead of 9.990/);
  const client: Deal = { id: 9, what: "retainer", other: "Client", status: "found", amount: 400000, currency: "HUF", period: "month", income: true, target: 432000, maxPrice: 420000 };
  assert.match((dealCard(client, "English") as any).body, /Least you'd accept: 420.000/);
  assert.deepEqual(callBrief(client, "English").asks.map((a) => a.replace(/[\s  ]/g, " ")).slice(0, 2), ["A raise to 432 000 Ft from 400 000 Ft a month", "Send the new terms in writing"]);
  for (const d of [client, yettel]) assert.ok(!callBrief(d, "English").asks.join(" ").match(/420.000|7.990/), "the limit is never said on the call");
});

test("a suggested goal is marked on the card", () => {
  const d = { ...deals[0], target: 7992, maxPrice: 8991, goalSuggested: true };
  assert.match((dealCard(d, "English") as any).body, /Your goal: 7.992 Ft \(suggested\)/);
});
