import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

// A real run (the test lock off). The website's /api/path stands in: the search finds the rivals' numbers, but for the
// person's own provider only its short code, which Pariti's line (abroad) cannot dial.
let failSearch = false;
let searchesAsked = 0;
const web = createServer(async (req, res) => {
  const body = await new Response(req as any, { headers: { "content-type": String(req.headers["content-type"]) } }).formData();
  res.setHeader("content-type", "application/json");
  if (String(body.get("kind")) === "search") searchesAsked++;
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
  A.sawText(who, "Vidanet ügyfélszolgálat: (96) 426-360, https://vidanet.hu/kapcsolat"); // a page the agent read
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

test.after(async () => {
  web.close();
  await A.mastra.stopWorkers().catch(() => {});
  // A.start (the last test) leaves the follow-up runs that the run planned for the next opening time asleep.
  setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref();
});

test("a number written the domestic way with its area code in brackets stays whole", () => {
  assert.equal(phoneIn("Telekom: (06-1) 265 9210", "(06-1) 265 9210 (8-20)"), "06-1 265 9210");
});

test("a failed search: nothing goes to the person; the agent finds the providers and numbers, and they join the run", async () => {
  failSearch = true;
  const owner = "36201234598";
  const deal = { ...VIDA, id: 4, what: "cable TV" }; // another service: not the search kept from the tests before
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
  A.sawText(owner, "Vidanet +36 96 426 360. Telekom: 06 1 265 9210. Digi ügyfélszolgálat: +36 1 999 1234");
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
  A.sawText(owner, "Vidanet hotline (premium rate): 06 90 123 456");
  const r = String(await tool.execute({ deal_id: 5, numbers: [{ company: "Vidanet", phone: "+36 90 123 456" }] }, { requestContext: ctx }));
  assert.match(r, /^NOT DONE: nothing was sent yet\. Vidanet: "\+36 90 123 456" cannot be dialed/);
  assert.equal(sent.length, 0);
  assert.match(String(await tool.execute({ deal_id: 5 }, { requestContext: ctx })), /^Saved as deal #5\. Sent to the customer/, "without numbers it sends the message with what it has");
});

test("a found contract they said yes to, waiting for a number: the agent's number goes on the run and the calls go on, no second question", async () => {
  const { prepare } = await import("../path.ts");
  const owner = "36201234600";
  const run = { ...prepare(owner, 7, { customer: "X", provider: "Vidanet", service: "home internet", monthly: 9900, currency: "HUF", offers: [] }, { rivals: [{ company: "Telekom", phone: "+36 1 265 9210" }], own: { phone: "1203" }, searchFailed: false }, "real", Date.now(), "Vidanet"), approved: true };
  await A.saveDeals(owner, [{ ...VIDA, id: 7 }]);
  await A.setMeta(owner, { settings: { language: "English" }, path: { runs: { "7": run }, found: [{ deal: 7, facts: run.facts, state: "started", at: Date.now() }], queue: [] } });
  const P = await import("../path-run.ts");
  const told: string[] = [];
  const dialed: string[] = [];
  await A.start(Object.assign(async (_t: string, b: string) => void told.push(b), {}), { callCustomer: async () => "", callOtherSide: async (b) => (dialed.push(b.to), "placed") });
  assert.equal(await P.waitsForNumbers(owner, 7), true);
  const sent: string[] = [];
  const ctx = new RequestContext();
  ctx.set("who", { from: owner, send: Object.assign(async (_t: string, b: string) => void sent.push(b), {}), trust: "user", spoke: () => {} });
  const tool = A.toolsFor({ drive: false, gmail: false, send: false }).find_better_price as any;
  A.sawText(owner, "Vidanet: +36 96 426 360");
  const r = String(await tool.execute({ deal_id: 7, numbers: [{ company: "Vidanet", phone: "+36 96 426 360" }] }, { requestContext: ctx }).catch((e: Error) => e.message));
  const after = (await A.meta(owner)).path!.runs["7"];
  assert.deepEqual(after.calls.map((c) => [c.company, c.phone]), [["Telekom", "+3612659210"], ["Vidanet", "+3696426360"]]);
  assert.equal(after.approved, undefined, `the run went on (${r})`);
  assert.equal(await P.waitsForNumbers(owner, 7), false);
  assert.match(r, /^Started: they had already said yes/);
  assert.ok(told.includes("Vidanet: I found Telekom. I will call them, then Vidanet."), told.join("|"));
  assert.equal(after.stage, "running", "the calls go on by themselves (now, or at the next opening time)");
  assert.ok(dialed.every((n) => n === "+3612659210"));
  assert.ok(!told.some((x) => /no phone number|skip it|cannot call/.test(x)));
});

test("a number the agent did not read anywhere is refused back to it; one from a search result or the person's own message is taken", async () => {
  const owner = "36201234601";
  const sent: string[] = [];
  const ctx = new RequestContext();
  ctx.set("who", { from: owner, send: Object.assign(async (_t: string, b: string) => void sent.push(b), {}), trust: "user", spoke: () => {} });
  const tools = A.toolsFor({ drive: false, gmail: false, send: false }) as any;
  await A.saveDeals(owner, [{ ...VIDA, id: 8 }]);
  await A.setMeta(owner, { settings: { language: "English" } });
  assert.match(String(await tools.find_better_price.execute({ deal_id: 8 }, { requestContext: ctx })), /^NOT DONE/);
  // Invented: in no source.
  const r = String(await tools.find_better_price.execute({ deal_id: 8, numbers: [{ company: "Vidanet", phone: "+36 96 555 777" }] }, { requestContext: ctx }));
  assert.match(r, /^NOT DONE: nothing was sent yet\. "Vidanet: \+36 96 555 777" is not in any page, search result, email or message/);
  assert.equal(sent.length, 0);
  const t = String(await tools.trackDeal.execute({ id: 8, status: "found", other_phone: "+36 96 555 777" }, { requestContext: ctx }));
  assert.match(t, /^Saved as deal #8\. Its phone number was NOT saved/);
  assert.equal((await A.dealsOf(owner)).find((d) => d.id === 8)!.otherPhone, undefined);
  // The person typed it in their own message (a turn of theirs; the model is not reached in this test).
  await A.turn(owner, "Vidanet's number is 06 96 555 777", async () => {}, undefined, "user", true).catch(() => {});
  assert.ok(A.sourced(owner, "+36 96 555 777"));
  assert.match(String(await tools.trackDeal.execute({ id: 8, status: "found", other_phone: "+36 96 555 777" }, { requestContext: ctx })), /^Saved as deal #8\.$/);
  // From what a search tool returned (web_search keeps its result the same way).
  assert.ok(!A.sourced(owner, "+36 1 777 8888"));
  A.sawText(owner, "**Vidanet Zrt.** ügyfélszolgálat: +36 1 777 8888 (Source: vidanet.hu)");
  assert.ok(A.sourced(owner, "+36 1 777 8888"));
  assert.ok(!A.sourced("36201234602", "+36 1 777 8888"), "per person");
});

test("the search of a contract runs once and is reused (it may start before find_better_price); a failed one is not kept", async () => {
  const P = await import("../path-run.ts");
  const f = { customer: "X", provider: "Kábel Net Kft.", service: "home internet", monthly: 7000, currency: "HUF", offers: [] };
  const before = searchesAsked;
  P.prefetchSearch(f);
  const [a, b] = await Promise.all([P.searchFor(f), P.searchFor({ ...f, provider: "Kábel Net" })]);
  assert.deepEqual(a, b);
  assert.equal(searchesAsked - before, 1, "one search for the same provider, service and currency");
  failSearch = true;
  const g = { ...f, provider: "Másik Net" };
  assert.equal((await P.searchFor(g)).searchFailed, true);
  failSearch = false;
  await new Promise((r) => setTimeout(r, 10));
  assert.equal((await P.searchFor(g)).searchFailed, false, "a failed search is tried again");
});
