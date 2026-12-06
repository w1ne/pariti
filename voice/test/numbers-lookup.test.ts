import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

// A real run (the test lock off). The website's /api/path stands in: the search finds the rivals' numbers, but for the
// person's own provider only its short code, which Pariti's line (abroad) cannot dial.
let failSearch = false;
const web = createServer(async (req, res) => {
  const body = await new Response(req as any, { headers: { "content-type": String(req.headers["content-type"]) } }).formData();
  res.setHeader("content-type", "application/json");
  if (String(body.get("kind")) === "search" && failSearch) return res.end(JSON.stringify({ rivals: [], own: {}, searchFailed: true }));
  if (String(body.get("kind")) === "search") return res.end(JSON.stringify({ rivals: [{ company: "Telekom", phone: "+36 1 265 9210" }], own: { phone: "1203" }, searchFailed: false }));
  res.statusCode = 500;
  res.end(JSON.stringify({ error: "unexpected" }));
});
await new Promise<void>((r) => web.listen(0, "127.0.0.1", r));
process.env.WEB_URL = `http://127.0.0.1:${(web.address() as { port: number }).port}`;
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "numbers-lookup-"));
process.env.NEGOTIATION_TEST_NUMBERS = "off";
delete process.env.MOCK_PROVIDERS;
const A = await import("../agent.ts");
const { phoneIn } = await import("../../web/lib/rivals.ts");
const { RequestContext } = await import("@mastra/core/request-context");
await A.testLockReady;

const who = "36201234597";
const VIDA = { id: 3, what: "Net 1000 otthoni internet", other: "Vidanet", amount: 9900, period: "month" as const, cost: "9 900 Ft havonta", status: "found" as const };
async function findBetterPrice(input: object) {
  const sent: string[] = [];
  const send = Object.assign(async (_to: string, body: string) => void sent.push(body), {});
  const ctx = new RequestContext();
  ctx.set("who", { from: who, send, trust: "user", spoke: () => {} });
  const text = String(await (A.toolsFor({ drive: false, gmail: false, send: false }).find_better_price as any).execute(input, { requestContext: ctx }));
  return { text, sent };
}

test("a short code only: nothing is sent, the agent is told to look the number up with web_search", async () => {
  await A.saveDeals(who, [VIDA]);
  await A.setMeta(who, { settings: { language: "English" } });
  const { text, sent } = await findBetterPrice({ deal_id: 3 });
  assert.match(text, /^NOT DONE: nothing was sent to them yet\./);
  assert.match(text, /no number it can dial for: Vidanet/);
  assert.match(text, /web_search/);
  assert.match(text, /find_better_price with deal_id 3 and numbers/);
  assert.equal(sent.length, 0, "no message to the person, and no 'I cannot call them'");
  assert.ok(A.notDone(text), "the turn goes on after it");
});

test("the number the agent found goes on the run, and the message with the buttons follows", async () => {
  const { text, sent } = await findBetterPrice({ deal_id: 3, numbers: [{ company: "Vidanet Zrt.", phone: "+36 96 426 360" }] });
  assert.match(text, /^Saved as deal #3\. Sent to the customer, written by code/, text);
  assert.ok(!A.notDone(text));
  assert.ok(sent.some((x) => /Start the calls/.test(x)), JSON.stringify(sent));
  assert.ok(!sent.some((x) => /cannot call|no number yet/.test(x)), JSON.stringify(sent));
  const run = (await A.meta(who)).path!.runs["3"];
  assert.deepEqual(run.calls.map((c) => [c.company, c.phone, c.state]), [["Telekom", "+3612659210", "waiting"], ["Vidanet", "+3696426360", "waiting"]]);
});

test("the search keeps the number only: the full international one, also when the notes write it the domestic way", () => {
  const notes = "Yettel: call 1220 from a Yettel phone, or +36 20 200 0000 from abroad. Telekom: (06-1) 265 9210, 1414. Vidanet: 1203.";
  assert.equal(phoneIn(notes, "1220 (toll-free from domestic networks), +36 20 200 0000 from abroad"), "+36 20 200 0000");
  assert.equal(phoneIn(notes, "+36 1 265 9210 (24/7, from abroad as well)"), "+36 1 265 9210");
  assert.equal(phoneIn(notes, "1203"), "1203");
  assert.equal(phoneIn(notes, "+36 1 999 8888"), undefined, "a number that is not in the notes is made up");
  assert.equal(phoneIn(notes, "Call the office"), undefined);
});

test.after(() => void web.close());

test("a number written the domestic way with its area code in brackets stays whole", () => {
  assert.equal(phoneIn("Telekom: (06-1) 265 9210", "(06-1) 265 9210 (8-20)"), "06-1 265 9210");
});

test("a failed search: nothing goes to the person; the agent finds the providers and numbers, and they join the run", async () => {
  failSearch = true;
  const owner = "36201234598";
  const deal = { ...VIDA, id: 4 };
  const sent: string[] = [];
  const send = Object.assign(async (_to: string, body: string) => void sent.push(body), {});
  const ctx = new RequestContext();
  ctx.set("who", { from: owner, send, trust: "user", spoke: () => {} });
  const tool = A.toolsFor({ drive: false, gmail: false, send: false }).find_better_price as any;
  await A.saveDeals(owner, [deal]);
  await A.setMeta(owner, { settings: { language: "English" } });
  const first = String(await tool.execute({ deal_id: 4 }, { requestContext: ctx }));
  assert.match(first, /^NOT DONE: nothing was sent to them yet\./);
  assert.match(first, /web search for other providers failed/);
  assert.match(first, /up to three other companies/);
  assert.ok(A.notDone(first));
  assert.equal(sent.length, 0, "no message asking the person, and no dead end");
  const again = String(await tool.execute({ deal_id: 4, numbers: [{ company: "Vidanet", phone: "+36 96 426 360" }, { company: "Telekom", phone: "+36 1 265 9210" }, { company: "Digi", phone: "+36 1 999 1234" }] }, { requestContext: ctx }));
  assert.match(again, /^Saved as deal #4\. Sent to the customer/, again);
  const run = (await A.meta(owner)).path!.runs["4"];
  assert.deepEqual(run.calls.map((c) => [c.company, c.phone, c.state]), [["Telekom", "+3612659210", "waiting"], ["Digi", "+3619991234", "waiting"], ["Vidanet", "+3696426360", "waiting"]]);
  assert.ok(!sent.some((x) => /failed|cannot call|no number yet/i.test(x)), JSON.stringify(sent));
  failSearch = false;
});

test("a number the agent found that cannot be dialed goes back to the agent, not to the person", async () => {
  const owner = "36201234599";
  const sent: string[] = [];
  const send = Object.assign(async (_to: string, body: string) => void sent.push(body), {});
  const ctx = new RequestContext();
  ctx.set("who", { from: owner, send, trust: "user", spoke: () => {} });
  const tool = A.toolsFor({ drive: false, gmail: false, send: false }).find_better_price as any;
  await A.saveDeals(owner, [{ ...VIDA, id: 5 }]);
  assert.match(String(await tool.execute({ deal_id: 5 }, { requestContext: ctx })), /^NOT DONE/);
  const r = String(await tool.execute({ deal_id: 5, numbers: [{ company: "Vidanet", phone: "+36 1 203" }] }, { requestContext: ctx }));
  assert.match(r, /^NOT DONE: nothing was sent yet\. Vidanet: "\+36 1 203" cannot be dialed/);
  assert.equal(sent.length, 0);
  assert.match(String(await tool.execute({ deal_id: 5 }, { requestContext: ctx })), /^Saved as deal #5\. Sent to the customer/, "without numbers it sends the message with what it has");
});
