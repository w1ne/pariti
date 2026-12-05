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
