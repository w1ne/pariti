import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "resend-"));
delete process.env.MOCK_PROVIDERS;
delete process.env.NEGOTIATION_TEST_NUMBERS; // the test lock is on: test mode
const A = await import("../agent.ts");
const R = await import("../rich.ts");
const P = await import("../path-run.ts");
const { prepare } = await import("../path.ts");
const { RequestContext } = await import("@mastra/core/request-context");

const OWNER = "12025550100"; // +1 202 555 0100, a number reserved for fiction: a test run needs the starter's phone
const facts = { customer: "Test Customer", provider: "Yettel", service: "home internet", monthly: 9990, currency: "HUF", offers: [] };
const search = { rivals: [{ company: "Telekom" }], own: {}, searchFailed: false };

test("find_better_price with no document sends the intro again with new buttons; the old ones expire", async () => {
  await A.setMeta(OWNER, { path: { runs: { "1": prepare(OWNER, 1, facts, search, "test", Date.now(), "Yettel") }, found: [], queue: [] } });
  const out: any[] = [];
  const send = Object.assign(async (_to: string, body: string) => void out.push(body), { rich: async (_to: string, m: any) => void out.push(m) });
  const first = await P.startAgain(OWNER, send);
  assert.match(first.text, /sent to them again, with fresh buttons/);
  assert.ok(out.includes("Not started. Tap Start the calls."));
  const old = out.at(-1).action.buttons[0].reply.id;
  assert.ok(out.at(-1).body.text.startsWith("*Yettel*"));
  await P.startAgain(OWNER, send);
  const fresh = out.at(-1).action.buttons[0].reply.id;
  assert.notEqual(old, fresh);
  assert.equal(await R.first({ From: OWNER, Body: "Start the calls", Reply: old, NumMedia: "0" }, send), true);
  assert.match(String(out.at(-1)), /expired/);
});

test("with nothing waiting it points to a tracked deal (deal_id), else asks for the contract", async () => {
  const send = Object.assign(async () => {}, {});
  const r = await P.startAgain("000000000000077", send);
  assert.match(r.text, /^No calls are in progress\. .*find_better_price again with its deal_id: no document is needed\. Otherwise ask them to send the contract or a bill here\./);
  assert.equal(r.sent, false);
});

test("a note for the model in code's message is not shown in the chat history", async () => {
  await A.told(OWNER, "*Yettel* · intro", true);
  const chat = (await A.account(OWNER)).chat;
  const mine = chat.find((x) => x.text.includes("*Yettel* · intro"));
  assert.ok(mine);
  assert.ok(!mine.text.includes("Note for Pariti"));
});

test("ask_with_buttons and offer_choice refuse a button that starts calls", async () => {
  const out: unknown[] = [];
  const send = Object.assign(async (_to: string, body: string) => void out.push(body), {});
  const tools = A.toolsFor({ drive: false, gmail: false, send: false }) as Record<string, { id: string; execute?: (a: unknown, c: unknown) => Promise<unknown> }>;
  const tool = (id: string) => Object.values(tools).find((t) => t.id === id)!;
  const c = { requestContext: new RequestContext([["who", { from: "000000000000078", send }]]) };
  assert.equal(await tool("ask_with_buttons").execute!({ text: "Shall I start?", buttons: ["Start the calls", "Not now"] }, c), "FAILED: only code starts calls. Call find_better_price.");
  assert.equal(await tool("ask_with_buttons").execute!({ text: "Shall I?", buttons: ["Indítsd a hívásokat"] }, c), "FAILED: only code starts calls. Call find_better_price.");
  assert.equal(out.length, 0, "nothing was sent");
  assert.equal(await tool("ask_with_buttons").execute!({ text: "Which?", buttons: ["Yes, negotiate", "Not now"] }, c), "Sent. Do not repeat it.");
  assert.equal(await tool("offer_choice").execute!({ question: "x", offers: [{ label: "Start the calls" }] }, c), "FAILED: only code starts calls. Call find_better_price.");
});

test("a typed 'Start the calls' while one run waits is the tap on the real button", async () => {
  const owner = "12025550101";
  await A.setMeta(owner, { path: { runs: { "1": prepare(owner, 1, facts, search, "test", Date.now(), "Yettel") }, found: [], queue: [] } });
  const out: string[] = [];
  const send = Object.assign(async (_to: string, body: string) => void out.push(body), {});
  // No phone line in this test: the start is refused by the same check as the bound tap.
  assert.equal(await R.first({ From: owner, Body: "Start the calls", NumMedia: "0" }, send), true);
  assert.match(out.at(-1)!, /Calls are not available/);
  assert.equal(await R.first({ From: owner, Body: "Start the calls now", NumMedia: "0" }, send), undefined, "not the exact title: a normal turn");
});

test("a typed 'How is it going?' during a running run gets the status from code and no turn; with no running run, the turn", async () => {
  const owner = "12025550102";
  const run = prepare(owner, 1, facts, { rivals: [{ company: "Telekom" }, { company: "One" }], own: {}, searchFailed: false }, "test", Date.now(), "Yettel");
  run.stage = "running";
  run.calls[0] = { ...run.calls[0], state: "done", tries: 1, offers: [{ company: "Telekom", plan: "", monthly: 8500, currency: "HUF", loyaltyMonths: 12 }] };
  run.calls[1] = { ...run.calls[1], state: "calling", tries: 1, since: Date.now() };
  await A.setMeta(owner, { lastLang: "English", path: { runs: { "1": run }, found: [], queue: [] } });
  const out: string[] = [];
  const send = Object.assign(async (_to: string, body: string) => void out.push(body), {});
  assert.equal(await R.first({ From: owner, Body: "How is it going?", NumMedia: "0" }, send), true);
  assert.equal(out.at(-1), "Calls for Yettel: 1 of 3 done.\n✅ Telekom: 8 500 HUF each month, 12 months loyalty\n📞 One: calling now\n⏳ Yettel: after the other calls\nYou get every offer side by side when the calls end.");
  assert.equal(await R.first({ From: "000000000000079", Body: "How is it going?", NumMedia: "0" }, send), undefined, "no running run: the normal turn");
  assert.equal(await R.first({ From: owner, Body: "How is it going with Telekom?", NumMedia: "0" }, send), undefined, "not an exact phrase: the model");
});

test("a call of a price run sends no recording or link message by itself; other calls do", async () => {
  const owner = "12025550103";
  const at = Date.now();
  const run = prepare(owner, 4, facts, search, "test", at, "Yettel");
  run.stage = "done";
  await A.setMeta(owner, { path: { runs: { "4": run }, found: [], queue: [] } });
  assert.equal(await P.isRunCall(owner, 4, at + 1000), true);
  assert.equal(await P.isRunCall(owner, 4, at - 60_000), false, "a call before the run");
  assert.equal(await P.isRunCall(owner, 5, at + 1000), false, "another deal");
  assert.equal(await P.isRunCall(owner, null, at + 1000), false);
});

test("a clear yes typed after the Start the calls message starts it like the tap; with nothing waiting it does nothing", async () => {
  const who = "12025550111";
  await A.setMeta(who, { path: { runs: { "1": prepare(who, 1, facts, search, "test", Date.now(), "Yettel") }, found: [], queue: [] } });
  const out: any[] = [];
  const send = Object.assign(async (_to: string, body: string) => void out.push(body), { rich: async (_to: string, m: any) => void out.push(m) });
  await P.startAgain(who, send); // the message with [Start the calls] [Not now]
  const phone = { callCustomer: async () => "", callOtherSide: async () => "" };
  // The tap's own code runs, up to the start of the run, which tells them through the chat channel (none in this test).
  await assert.rejects(R.typedYes(who, send, phone), /The chat is not started/);
  assert.equal(await R.typedYes(who, send, phone), false, "the yes is used once; nothing else waits");
  assert.equal(await R.typedYes("12025550112", send, phone), false);
});

test("the greeting's Gmail link is one tap: a button that opens it, with the agent's text above", async () => {
  process.env.GOOGLE_CLIENT_ID ||= "test-client";
  process.env.GOOGLE_CLIENT_SECRET ||= "test-secret";
  const out: any[] = [];
  const send = Object.assign(async (_to: string, body: string) => void out.push(body), { rich: async (_to: string, m: any) => void out.push(m) });
  const tools = A.toolsFor({ drive: false, gmail: false, send: false }) as Record<string, { id: string; execute?: (a: unknown, c: unknown) => Promise<unknown> }>;
  const c = { requestContext: new RequestContext([["who", { from: "12025550113", send }]]) };
  const r = await Object.values(tools).find((t) => t.id === "connect_google")!.execute!({ gmail: true, text: "Hi, I'm Pariti." }, c);
  assert.match(String(r), /^Sent, with the button/);
  assert.equal(out.length, 1);
  assert.equal(out[0].type, "cta_url");
  assert.equal(out[0].action.parameters.display_text, "Find my bills");
  assert.match(out[0].action.parameters.url, /gmail=1/);
  assert.ok(out[0].body.text.startsWith("Hi, I'm Pariti.\n\n"));
});
