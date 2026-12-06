import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "drain-"));
const { hold, turns, otherSideEnded, acceptCallEnded } = await import("../agent.ts");

// Deploys wait while /busy counts work (update.sh). A call's result is on its way to a turn from the moment it arrives:
// a restart in between lost the result of an accept call on dev (2026-12-06).
test("work held for deploys counts in /busy until it settles", async () => {
  let done!: () => void;
  const p = hold(new Promise<void>((r) => (done = r)));
  assert.equal(turns(), 1);
  done();
  await p;
  assert.equal(turns(), 0);
});

test("a call's result counts as work from the moment it arrives, before its turn is queued", async () => {
  const a = otherSideEnded("+36201234567", "The call ended.");
  const b = acceptCallEnded("+36201234568", "DK Hosting", "Plan S", "The call ended.");
  assert.equal(turns(), 2);
  await Promise.allSettled([a, b]); // no server here (no way to reach them): the turns fail, and the work is over
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(turns(), 0);
});

// The state a task's wake sees, from code: the deal, the offer they picked, and the deal's recent calls with results.
test("a task's state names its deal, the offer they picked and a recent call, by the deal's provider", async () => {
  const A = await import("../agent.ts");
  const who = "+36201234599";
  await A.saveDeals(who, [{ id: 3, what: "web hosting", other: "DK Hosting", status: "negotiating", offers: [{ label: "A 23 920 HUF", amount: 23920, at: 1 }] }]);
  await A.setMeta(who, { rich: { accepting: { deal: 3, label: "A 23 920 HUF", at: Date.UTC(2026, 11, 6, 1, 43) } } });
  await A.calls.save({ id: "call-dk-hosting-1", owner: "36201234599", counterpart: "36000000000", direction: "out", kind: "negotiation", deal_id: 3, started_at: Date.now() - 60_000, duration_s: 90, transcript: "", summary: "" });
  const s = await A.taskState({ owner: "36201234599", deal_id: 3 });
  assert.match(s, /#3 web hosting with DK Hosting: negotiating; offers: A 23 920 HUF/);
  assert.match(s, /They picked the offer A 23 920 HUF for deal #3 at 2026-12-06T01:43 UTC/);
  assert.match(s, /A call to DK Hosting at .* for deal #3: no result was recorded/);
});

test("the recording message names the provider of the call's deal, not the mock or test number", async () => {
  const { counterpartName } = await import("../calls.ts");
  const deals = [{ id: 3, other: "DK Hosting" }, { id: 4, other: "Telekom", otherPhone: "+36 1 234 5678" }];
  assert.equal(counterpartName(deals, { deal_id: 3, counterpart: "36000000000" }), "DK Hosting");
  assert.equal(counterpartName(deals, { deal_id: null, counterpart: "3612345678" }), "Telekom");
  assert.equal(counterpartName(deals, { deal_id: null, counterpart: "36000000000" }), "+36000000000");
});

test("a call code placed for a deal: its tasks wait; when its result never comes, they open again saying so", async () => {
  const A = await import("../agent.ts");
  const who = "36201234598";
  await A.saveDeals(who, [{ id: 3, what: "web hosting", other: "DK Hosting", status: "negotiating" }]);
  const t = await A.tasks.add(who, { what: "Take the offer A", deal_id: 3 });
  const placed = Date.now() - 21 * 60_000; // placed 21 minutes ago: its check (after 20) is due at once
  await A.callPlaced(who, 3, placed);
  const until = async (f: () => Promise<boolean>) => {
    for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (await f()) return;
    assert.fail("timed out");
  };
  await until(async () => (await A.tasks.get(who, t.id))!.status === "open");
  assert.match((await A.tasks.get(who, t.id))!.note, /call to DK Hosting for deal #3 placed at .* gave no result/);
  // Their runs sleep for minutes: stop them, this is a test.
  for (const w of ["taskRuns", "followUp"] as const) {
    const f = A.mastra.getWorkflow(w) as any;
    for (const r of (await f.listWorkflowRuns({})).runs) await (await f.createRun({ runId: r.runId })).cancel().catch(() => {});
  }
});
