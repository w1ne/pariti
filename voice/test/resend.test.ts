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
  assert.match(first, /sent to them again, with fresh buttons/);
  const old = out.at(-1).action.buttons[0].reply.id;
  assert.ok(out.at(-1).body.text.startsWith("*Yettel*"));
  await P.startAgain(OWNER, send);
  const fresh = out.at(-1).action.buttons[0].reply.id;
  assert.notEqual(old, fresh);
  assert.equal(await R.first({ From: OWNER, Body: "Start the calls", Reply: old, NumMedia: "0" }, send), true);
  assert.match(String(out.at(-1)), /expired/);
});

test("with nothing waiting it asks for the contract again", async () => {
  const send = Object.assign(async () => {}, {});
  assert.match(await P.startAgain("000000000000077", send), /send the contract or a bill again/);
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
