import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

// The website's /api/path stands in for the search; reading a document must not be needed for a tracked deal.
const asked: string[] = [];
const web = createServer(async (req, res) => {
  const body = await new Response(req as any, { headers: { "content-type": String(req.headers["content-type"]) } }).formData();
  const kind = String(body.get("kind"));
  asked.push(kind);
  res.setHeader("content-type", "application/json");
  if (kind === "search") return res.end(JSON.stringify({ rivals: [{ company: "Rival Mobil", phone: "+36 1 555 0300" }], own: { phone: "+36 1 555 0200" }, searchFailed: false }));
  res.statusCode = 500;
  res.end(JSON.stringify({ error: `unexpected ${kind}` }));
});
await new Promise<void>((r) => web.listen(0, "127.0.0.1", r));
process.env.WEB_URL = `http://127.0.0.1:${(web.address() as { port: number }).port}`;
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "find-price-deal-"));
const A = await import("../agent.ts");
const { RequestContext } = await import("@mastra/core/request-context");

const who = "36201234596";
// Deal #6 as the agent saved it on dev (2026-12-06), from a pasted contract: provider, price, period month.
const FLEX = { id: 6, what: "30 GB mobil előfizetés", other: "FlexMobil Kft.", otherPhone: "+36 1 555 0200", amount: 8990, period: "month" as const, cost: "8 990 Ft havonta", status: "negotiating" as const };

async function findBetterPrice(input: object) {
  const sent: { body: string; buttons?: string[] }[] = [];
  const send = Object.assign(async (_to: string, body: string, buttons?: string[]) => void sent.push({ body, buttons }), {});
  const ctx = new RequestContext();
  ctx.set("who", { from: who, send, trust: "user", spoke: () => {} });
  const tool = A.toolsFor({ drive: false, gmail: false, send: false }).find_better_price as any;
  const text = String(await tool.execute(input, { requestContext: ctx }));
  return { text, sent };
}

test("find_better_price with a tracked deal goes the way of a read bill, up to the Start the calls card", async () => {
  await A.saveDeals(who, [FLEX]);
  await A.setMeta(who, { settings: { language: "English" } });
  const { text, sent } = await findBetterPrice({ deal_id: 6 });
  assert.match(text, /^Saved as deal #6\. Sent to the customer, written by code/, text);
  assert.deepEqual(asked, ["search"]); // no reading of a document
  const card = sent.at(-1)!;
  assert.match(card.body, /FlexMobil Kft\./);
  assert.match(card.body, /8 990 HUF/);
  assert.match(card.body, /Start the calls/i, JSON.stringify(sent)); // as a numbered choice: this test's send has no buttons
  const deals = await A.dealsOf(who);
  assert.equal(deals.length, 1); // the same deal, not a new one
  assert.equal(deals[0].other, "FlexMobil Kft.");
  assert.equal(deals[0].amount, 8990);
  assert.equal(deals[0].currency, "HUF"); // from "Ft" in what they pay
});

test("find_better_price never says no call is in progress while one is (also after a restart); the wake's state names it", async () => {
  await A.tasks.placedCall({ ref: "ref-flex-3", owner: who, deal_id: 6, provider: "FlexMobil Kft.", placed_at: Date.now() - 60_000 });
  for (const input of [{}, { deal_id: 6 }]) {
    const { text, sent } = await findBetterPrice(input);
    assert.match(text, /^Not started: A call to FlexMobil Kft\. for deal #6 placed at .* is in progress/, text);
    assert.doesNotMatch(text, /No calls are in progress/);
    assert.equal(sent.length, 0);
  }
  assert.match(await A.taskState({ owner: who, deal_id: 6 }), /A call to FlexMobil Kft\. for deal #6 placed at .* is in progress/);
  await A.tasks.endedCall("ref-flex-3");
});

test("find_better_price says exactly what a deal lacks, and never asks for an uploaded bill", async () => {
  await A.saveDeals(who, [{ id: 7, what: "gym", other: "FitPlus", status: "found" }]);
  const { text, sent } = await findBetterPrice({ deal_id: 7 });
  assert.match(text, /deal #7 has no price saved as a number \(amount\)\. Save it with track_deal, then call find_better_price with deal_id 7 again\. No document is needed\./);
  assert.equal(sent.length, 0);
  assert.match((await findBetterPrice({ deal_id: 99 })).text, /no deal #99/);
  const yearly = A.dealFacts({ id: 8, what: "insurance", status: "found", amount: 120, period: "year", currency: "EUR", other: "Allianz" });
  assert.equal(typeof yearly === "object" && yearly.monthly, 10); // a yearly price counts per month
  web.close();
});
