import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "reset-"));
const A = await import("../agent.ts");
const P = await import("../path-run.ts");
const { prepare, recentRun, emptyState } = await import("../path.ts");

const OWNER = "12025550104"; // +1 202 555 0104: a number reserved for fiction
const facts = { customer: "Test Customer", provider: "Yettel", service: "home internet", monthly: 9990, currency: "HUF", offers: [] };
const search = { rivals: [{ company: "Telekom", phone: "+36 1 000 0001" }], own: { phone: "+36 1 000 0009" }, searchFailed: false };

test("Clear everything removes deals, memory, price runs and buttons, and keeps the account's settings and connections", async () => {
  const run = prepare(OWNER, 3, facts, search, "test", Date.now(), "Yettel");
  run.stage = "running";
  run.calls[0] = { ...run.calls[0], state: "calling", tries: 1, tag: "3.0.1.1", since: Date.now() };
  await A.setMeta(OWNER, {
    settings: { voice: "Puck", language: "Hungarian" },
    google: "someone@example.com",
    lastLang: "English",
    path: { runs: { "3": run }, found: [{ deal: 3, facts, state: "started", at: Date.now() }], queue: [] },
  });
  const mail = await A.mailId(OWNER);
  await A.voiceAct(OWNER, "track_deal", { id: 3, status: "negotiating", other_side: "Yettel", what: "home internet", amount: 9990, currency: "HUF", period: "month" }, Object.assign(async () => {}, {}));
  await A.voiceAct(OWNER, "remember", { fact: "Pays Yettel for home internet" }, Object.assign(async () => {}, {}));
  const oldIds = (await A.profile(OWNER)).deals!.map((d) => d.id);
  assert.ok(oldIds.length > 0);
  const before = (await A.meta(OWNER)).path!;
  assert.ok(recentRun(before, { facts }, Date.now()), "before: the contract counts as negotiated");

  await A.changeAccount(OWNER, { reset: true });

  const m = await A.meta(OWNER);
  assert.equal(m.path, undefined);
  assert.equal(m.rich, undefined);
  assert.deepEqual(m.settings, { voice: "Puck", language: "Hungarian" });
  assert.equal(m.google, "someone@example.com");
  assert.equal(m.mail, mail, "the forwarding address stays");
  assert.equal(m.lastLang, "English");
  const p = await A.profile(OWNER);
  assert.deepEqual(p.deals ?? [], []);
  assert.deepEqual(p.facts ?? [], []);
  assert.equal(recentRun(m.path ?? emptyState(), { facts }, Date.now()), undefined, "after: the same contract is new again");
  assert.ok((await A.newDealId(OWNER, [])) > Math.max(...oldIds), "a new deal never takes the id of a removed one");
});

test("a late result of a call of a removed run writes nothing", async () => {
  assert.equal(await P.pathEnded(OWNER, "3.0.1.1", { reached_person: true, offers: [{ plan: "x", monthly_price: 8000, currency: "HUF" }] }), false);
  assert.equal((await A.meta(OWNER)).path, undefined);
  assert.deepEqual((await A.profile(OWNER)).deals ?? [], []);
  assert.ok((A.resetAt(OWNER) ?? 0) > 0, "server.ts drops what a call placed before the reset reports");
});
