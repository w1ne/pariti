import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.DATA_DIR ??= mkdtempSync(join(tmpdir(), "pariti-tasks-data-"));
const { taskStore, taskFlow, kick, stopRuns, checkTurn, wakeText, backoff, MAX_ATTEMPTS, RECOVERY } = await import("../tasks.ts");
const { createStep, createWorkflow } = await import("@mastra/core/workflows");
const { z } = await import("zod");
const { Mastra } = await import("@mastra/core");
const { LibSQLStore } = await import("@mastra/libsql");

const store = (dir = mkdtempSync(join(tmpdir(), "pariti-tasks-"))) => taskStore(dir);
const A = "36201234567";
const B = "36209876543";
const MIN = 60_000;
type Store = ReturnType<typeof store>;
type Seen = { owner: string; text: string; trust: string };
// The task runs on Mastra with LibSQL in `dir`, like the server; `turn` stands in for a turn of the agent.
// Other runs that sleep for a day, as follow-ups do.
const naps = () =>
  createWorkflow({ id: "nap", inputSchema: z.object({ at: z.number() }), outputSchema: z.any(), options: { leaseTtlMs: 600 } })
    .sleepUntil(async ({ inputData }) => new Date(inputData.at))
    .then(createStep({ id: "up", inputSchema: z.any(), outputSchema: z.any(), execute: async () => ({}) }))
    .commit();
function runs(dir: string, s: Store, turn: (t: Seen, n: number) => unknown, o: { backoff?: number; leaseTtlMs?: number; state?: (t: { deal_id: number | null }) => Promise<string> } = {}) {
  const seen: Seen[] = [];
  const flow = taskFlow(s, {
    turn: async (owner, text, trust) => {
      const t = { owner, text, trust };
      seen.push(t);
      await turn(t, seen.length);
    },
    backoff: () => o.backoff ?? 30,
    state: o.state,
    leaseTtlMs: o.leaseTtlMs,
  });
  // The server's recovery settings, with shorter waits.
  const mastra = new Mastra({ storage: new LibSQLStore({ id: "t", url: `file:${dir}/pariti.db` }), workflows: { nap: naps(), taskRuns: flow }, logger: false, recovery: { ...RECOVERY, workflowScanIntervalMs: 300, workflowGraceMs: 100 } });
  const get = () => mastra.getWorkflow("taskRuns") as typeof flow;
  const status = async () => {
    const { runs } = await get().listWorkflowRuns({});
    return (runs as { snapshot: any }[]).map((r) => (typeof r.snapshot === "string" ? JSON.parse(r.snapshot) : r.snapshot).status);
  };
  return { mastra, seen, kick: (owner: string) => kick(s, get, owner), stop: (owner: string) => stopRuns(get, owner), status };
}
async function until(what: string, f: () => Promise<boolean> | boolean, ms = 10_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 20))) if (await f()) return;
  assert.fail(`timed out waiting: ${what}`);
}
const dir = () => mkdtempSync(join(tmpdir(), "pariti-taskrun-"));
const past = () => Date.now() - 10 * MIN; // a task made then is due now

test("a task belongs to its owner: add, update, list, and only live ones by default", async () => {
  const s = store();
  const t = await s.add(`+${A}`, { what: "Take the DK Hosting offer", deal_id: 3 }, 1000);
  assert.equal(t.status, "open");
  assert.equal(t.owner, A);
  assert.equal(t.next_at, 1000 + backoff(0));
  assert.equal(await s.get(B, t.id), null);
  assert.equal(await s.update(B, t.id, { status: "done" }), null);
  const u = await s.update(A, t.id, { status: "waiting_other_side", note: "Emailed them, waiting for the answer" }, 2000);
  assert.equal(u?.status, "waiting_other_side");
  assert.equal((await s.list(A))[0].note, "Emailed them, waiting for the answer");
  await s.update(A, t.id, { status: "done" });
  assert.equal((await s.list(A)).length, 0);
  assert.equal((await s.list(A, true)).length, 1);
  assert.equal((await s.list(B)).length, 0);
});

test("forgetting a deal drops its tasks; erasing the account removes them", async () => {
  const s = store();
  await s.add(A, { what: "Cancel the gym", deal_id: 2 });
  await s.add(A, { what: "Find a cheaper phone plan" });
  await s.dropDeal(A, 2);
  assert.deepEqual((await s.list(A)).map((t) => t.what), ["Find a cheaper phone plan"]);
  await s.removeOwner(A);
  assert.equal((await s.list(A, true)).length, 0);
});

test("a task's run acts, sleeps the backoff while it is open, acts again, and ends when it is done", async () => {
  const d = dir();
  const s = store(d);
  const task = await s.add(A, { what: "Take the DK Hosting offer" }, past());
  const r = runs(d, s, async (_t, n) => n === 2 && void (await s.update(A, task.id, { status: "done" })));
  await r.kick(A);
  await until("the run ends", async () => (await r.status()).includes("success"));
  assert.equal(r.seen.length, 2);
  assert.match(r.seen[0].text, new RegExp(`Task #${task.id} is still open: Take the DK Hosting offer`));
  assert.equal(r.seen[0].trust, "user");
  assert.equal((await s.get(A, task.id))!.attempts, 2);
  await r.kick(A); // done: no new run
  assert.deepEqual(await r.status(), ["success"]);
});

test("after the last try the task waits for the person, who is told; the run is suspended, not woken again", async () => {
  const d = dir();
  const s = store(d);
  const task = await s.add(A, { what: "Take the offer" }, past());
  const r = runs(d, s, () => {});
  await r.kick(A);
  await until("the run is suspended", async () => (await r.status()).includes("suspended"));
  assert.equal(r.seen.length, MAX_ATTEMPTS + 1);
  assert.match(r.seen.at(-1)!.text, /still not done after 5 tries/);
  assert.equal((await s.get(A, task.id))!.status, "waiting_customer");
  await r.kick(A); // still waiting: it stays suspended, nobody is woken
  await new Promise((x) => setTimeout(x, 150));
  assert.equal(r.seen.length, MAX_ATTEMPTS + 1);
  // They answer and it is open again: the run goes on, with the backoff from the start.
  const again = await s.update(A, task.id, { status: "open" });
  assert.equal(again?.attempts, 0);
  assert.equal(again?.next_at, again!.updated_at + backoff(0));
  await r.kick(A);
  await until("woken again", () => r.seen.length === MAX_ATTEMPTS + 2);
  assert.match(r.seen.at(-1)!.text, /is still open/);
  await s.update(A, task.id, { status: "dropped" }); // the run ends at its next round
});

test("waiting for the other side suspends the run; their answer resumes it, and it goes on until done", async () => {
  const d = dir();
  const s = store(d);
  const task = await s.add(A, { what: "Get the new price from the provider", trust: "untrusted" }, past());
  const r = runs(d, s, async (_t, n) => void (await s.update(A, task.id, { status: n === 1 ? "waiting_other_side" : "done" })));
  await r.kick(A);
  await until("suspended", async () => (await r.status()).includes("suspended"));
  assert.equal(r.seen.length, 1);
  assert.equal(r.seen[0].trust, "untrusted"); // a task from outside content keeps that turn's limits
  await s.answered(B); // someone else's answer changes nothing
  await r.kick(A);
  await new Promise((x) => setTimeout(x, 150));
  assert.equal(r.seen.length, 1);
  await s.answered(A);
  assert.equal((await s.get(A, task.id))!.status, "open");
  await r.kick(A);
  await until("the run ends", async () => (await r.status()).includes("success"));
  assert.equal(r.seen.length, 2);
  assert.equal((await s.list(A, true)).length, 1);
});

test("a suspended run is resumed after a restart, from storage", async () => {
  const d = dir();
  const s = store(d);
  const task = await s.add(A, { what: "Cancel the gym" }, past());
  const before = runs(d, s, async () => void (await s.update(A, task.id, { status: "waiting_customer" })));
  await before.kick(A);
  await until("suspended", async () => (await before.status()).includes("suspended"));
  // A new process: a new Mastra and store on the same file.
  const s2 = store(d);
  const after = runs(d, s2, async () => void (await s2.update(A, task.id, { status: "done" })));
  await s2.update(A, task.id, { status: "open" }); // they answered
  await after.kick(A);
  await until("the run ends", async () => (await after.status()).includes("success"));
  assert.equal(before.seen.length, 1);
  assert.equal(after.seen.length, 1);
});

// A process that starts `napping` day-long runs, acts once on the task, starts its sleep, and dies.
async function crashAfterFirstWake(d: string, napping = 0) {
  const child = `
    const { taskStore, taskFlow, kick } = await import(${JSON.stringify(new URL("../tasks.ts", import.meta.url).pathname)});
    const { Mastra } = await import("@mastra/core");
    const { LibSQLStore } = await import("@mastra/libsql");
    const { createStep, createWorkflow } = await import("@mastra/core/workflows");
    const { z } = await import("zod");
    const nap = (${naps.toString()})();
    const s = taskStore(${JSON.stringify(d)});
    const flow = taskFlow(s, { turn: async () => { setTimeout(() => process.exit(0), 300); }, backoff: () => 2000, leaseTtlMs: 600 });
    const m = new Mastra({ storage: new LibSQLStore({ id: "t", url: "file:${d}/pariti.db" }), workflows: { nap, taskRuns: flow }, logger: false });
    for (let i = 0; i < ${napping}; i++) await (await m.getWorkflow("nap").createRun()).startAsync({ inputData: { at: Date.now() + 86400000 } });
    await kick(s, () => m.getWorkflow("taskRuns"), "${A}");
    setTimeout(() => process.exit(1), 10000);`;
  const { execFileSync } = await import("node:child_process");
  execFileSync(process.execPath, ["--input-type=module", "-e", child], { cwd: new URL("..", import.meta.url).pathname, stdio: "inherit" });
}

test("a run sleeping when its process stopped is taken over and goes on at the next round, also among many sleeping runs", async () => {
  // Many: more than Mastra restarts at once by default (5); each sleeping run held its slot, and the task's run was never
  // restarted after a deploy (dev, 2026-12-06).
  for (const napping of [0, 8]) {
    const d = dir();
    const s = store(d);
    const task = await s.add(A, { what: "Find a cheaper phone plan" }, past());
    await crashAfterFirstWake(d, napping);
    assert.equal((await s.get(A, task.id))!.attempts, 1);
    const after = runs(d, s, async () => void (await s.update(A, task.id, { status: "done" })), { leaseTtlMs: 600 });
    await after.mastra.startWorkers();
    void after.mastra.restartAllActiveWorkflowRuns();
    await until(`the run ends (${napping} other runs sleep)`, async () => (await after.status()).includes("success"), 20_000);
    assert.equal(after.seen.length, 1);
    assert.equal((await s.get(A, task.id))!.attempts, 2);
    await after.mastra.stopWorkers();
    const nap = after.mastra.getWorkflow("nap");
    for (const r of (await nap.listWorkflowRuns({})).runs) await (await nap.createRun({ runId: r.runId })).cancel(); // their day-long sleeps
  }
});

test("a run that stopped and that recovery did not take over is restarted by the next kick, never twice", async () => {
  const d = dir();
  const s = store(d);
  const task = await s.add(A, { what: "Take the DK Hosting offer" }, past());
  await crashAfterFirstWake(d);
  const after = runs(d, s, async () => void (await s.update(A, task.id, { status: "done" })), { leaseTtlMs: 600 });
  // No recovery here (no workers, no restart at start). Its wake time has not passed: kick leaves it alone.
  await new Promise((x) => setTimeout(x, 1000)); // the dead process's lease runs out
  await after.kick(A);
  await new Promise((x) => setTimeout(x, 300));
  assert.equal(after.seen.length, 0);
  // Long past its wake time: the run stopped, and kick restarts it, once, however often it is called.
  const { createClient } = await import("@libsql/client");
  await createClient({ url: `file:${d}/pariti.db` }).execute("UPDATE tasks SET next_at = 0");
  await Promise.all([after.kick(A), after.kick(A)]);
  await until("the run ends", async () => (await after.status()).includes("success"));
  assert.equal(after.seen.length, 1);
  assert.equal((await after.status()).length, 1);
});

test("a task made before runs existed gets one; a task never gets two", async () => {
  const d = dir();
  const s = store(d);
  const t = await s.add(A, { what: "Old task" }, past());
  const r = runs(d, s, async () => void (await s.update(A, t.id, { status: "done" })));
  await Promise.all([r.kick(A), r.kick(A), r.kick(`+${A}`)]);
  await until("the run ends", async () => (await r.status()).includes("success"));
  assert.equal((await r.status()).length, 1);
  assert.equal(r.seen.length, 1);
});

test("erasing their account stops their task runs", async () => {
  const d = dir();
  const s = store(d);
  const t = await s.add(A, { what: "Cancel the gym" }, past());
  const r = runs(d, s, async () => void (await s.update(A, t.id, { status: "waiting_customer" })));
  await r.kick(A);
  await until("suspended", async () => (await r.status()).includes("suspended"));
  await s.removeOwner(A);
  await r.stop(A);
  assert.deepEqual(await r.status(), ["canceled"]);
});

// --- The completion check after a turn the person started. ---
const seenTurn = (o: Partial<Parameters<typeof checkTurn>[2]> = {}) => ({ owner: A, person: true, trust: "user", said: "Take over DK Hosting, why are you waiting?", did: ['track_deal({"id":3}) -> "Saved."'], replies: ["Updated your DK Hosting deal."], deals: "#3 web hosting with DK Hosting: negotiating", ...o });
type Answer = { missed: { what: string; deal_id: number | null }[]; changes: { id: number; status: "open" | "waiting_customer" | "dropped" | null; deal_id: number | null }[] };
function asker(answer: Partial<Answer>) {
  const prompts: string[] = [];
  return { prompts, ask: async (p: string) => (prompts.push(p), { missed: [], changes: [], ...answer }) };
}

test("the check opens a task for a request the turn left behind, in their words, with its deal", async () => {
  const s = store();
  const a = asker({ missed: [{ what: "Take over DK Hosting", deal_id: 3 }] });
  const r = await checkTurn(s, a.ask, seenTurn());
  assert.equal(r.opened.length, 1);
  const [t] = await s.list(A);
  assert.equal(t.what, "Take over DK Hosting");
  assert.equal(t.status, "open");
  assert.equal(t.deal_id, 3);
  assert.match(a.prompts[0], /Take over DK Hosting, why are you waiting\?/);
  assert.match(a.prompts[0], /track_deal/);
  assert.match(a.prompts[0], /Updated your DK Hosting deal/);
  assert.match(a.prompts[0], /#3 web hosting with DK Hosting: negotiating/); // it sees their deals
});

test("the check opens nothing when the model finds nothing left, and sees the open tasks", async () => {
  const s = store();
  await s.add(A, { what: "Cancel the gym" });
  const a = asker({});
  const r = await checkTurn(s, a.ask, seenTurn());
  assert.equal(r.opened.length, 0);
  assert.equal((await s.list(A)).length, 1);
  assert.match(a.prompts[0], /Cancel the gym/);
});

test("the check changes their unfinished tasks as they said: go on, wait for them, drop; links a deal; only theirs", async () => {
  const s = store();
  const w = await s.add(A, { what: "Take the DK Hosting offer", status: "waiting_customer" });
  const later = await s.add(A, { what: "Find a cheaper phone plan" });
  const gone = await s.add(A, { what: "Cancel the gym", deal_id: 2 });
  const other = await s.add(B, { what: "Not theirs", status: "waiting_customer" });
  const r = await checkTurn(
    s,
    asker({
      changes: [
        { id: w.id, status: "open", deal_id: 3 },
        { id: later.id, status: "waiting_customer", deal_id: null },
        { id: gone.id, status: "dropped", deal_id: 7 }, // a task that has a deal keeps it
        { id: other.id, status: "open", deal_id: null },
        { id: 999, status: "dropped", deal_id: null },
      ],
    }).ask,
    seenTurn(),
  );
  assert.deepEqual(r.changed, [w.id, later.id, gone.id]);
  assert.equal((await s.get(A, w.id))!.status, "open");
  assert.equal((await s.get(A, w.id))!.deal_id, 3);
  assert.equal((await s.get(A, later.id))!.status, "waiting_customer");
  assert.equal((await s.get(A, gone.id))!.status, "dropped");
  assert.equal((await s.get(A, gone.id))!.deal_id, 2);
  assert.equal((await s.get(B, other.id))!.status, "waiting_customer");
});

test("a tap answered by code counts as their own turn: 'Not now' on a card lets the check put the task to wait for them", async () => {
  const s = store();
  const t = await s.add(A, { what: "Take over DK Hosting", deal_id: 3 });
  const { tapSaid } = await import("../whatsapp.ts");
  const said = tapSaid({ Body: "Not now", Reply: "a:7:no" }, { pending: { "7": { kind: "path", deal: 3 } } });
  assert.equal(said, "[They tapped “Not now” (a button of Pariti's \"path\" message about deal #3)]");
  assert.match(tapSaid({ Body: "See offers", Reply: "o:3" }), /about deal #3/);
  const a = asker({ changes: [{ id: t.id, status: "waiting_customer", deal_id: null }] });
  await checkTurn(s, a.ask, seenTurn({ said, did: [], replies: ["OK. I'll leave it for now."] }));
  assert.match(a.prompts[0], /Not now/);
  assert.match(a.prompts[0], /I'll leave it for now/);
  assert.equal((await s.get(A, t.id))!.status, "waiting_customer");
});

test("the check never moves a task out of waiting for a call: the approval tap that placed it (dev, 2026-12-06 03:04)", async () => {
  const s = store();
  const t = await s.add(A, { what: "Call FlexMobil instead of writing", deal_id: 6 }, 0);
  // They tap Approve on the call; code places it and the task waits for the result. The check then wants it open.
  const since = Date.now();
  await s.placedCall({ ref: "ref-flex-1", owner: A, deal_id: 6, provider: "FlexMobil Kft.", placed_at: since });
  await s.calling(A, 6, "A call to FlexMobil Kft. for deal #6 was placed at 03:04 UTC; waiting for its result.");
  const wantsOpen = asker({ changes: [{ id: t.id, status: "open", deal_id: null }] });
  await checkTurn(s, wantsOpen.ask, seenTurn({ said: "[They tapped “Approve call” (a button of Pariti's \"call\" message about deal #6)]", tap: true, since }));
  assert.equal((await s.get(A, t.id))!.status, "waiting_other_side");
  // A later message of theirs while the call is in progress: still waiting for it.
  await checkTurn(s, wantsOpen.ask, seenTurn({ said: "ok thanks", since: Date.now() + 1 }));
  assert.equal((await s.get(A, t.id))!.status, "waiting_other_side");
  // Their own words, with no call in progress any more: they may let it go on.
  await s.endedCall("ref-flex-1");
  await checkTurn(s, wantsOpen.ask, seenTurn({ said: "Forget the call, write to them after all", since: Date.now() + 2 }));
  assert.equal((await s.get(A, t.id))!.status, "open");
  // A tap alone never does.
  await s.update(A, t.id, { status: "waiting_other_side" }, 0);
  await checkTurn(s, wantsOpen.ask, seenTurn({ said: "[They tapped “OK”]", tap: true, since: Date.now() + 3 }));
  assert.equal((await s.get(A, t.id))!.status, "waiting_other_side");
});

test("after a restart with a call in progress, the wake does nothing but wait; the call's result lets the task go on", async () => {
  const d = dir();
  const s = store(d);
  const t = await s.add(A, { what: "Call FlexMobil instead of writing", deal_id: 6 }, past());
  await s.placedCall({ ref: "ref-flex-2", owner: A, deal_id: 6, provider: "FlexMobil Kft.", placed_at: Date.now() - 20_000 });
  // The new process: its start pass finds the open task.
  const r = runs(d, s, async () => void (await s.update(A, t.id, { status: "done" })));
  await r.kick(A);
  await until("waiting for the call", async () => (await r.status()).includes("suspended"));
  assert.equal(r.seen.length, 0); // no turn: no false "the call did not start"
  assert.equal((await s.get(A, t.id))!.status, "waiting_other_side");
  assert.match((await s.get(A, t.id))!.note, /call to FlexMobil Kft\. placed at .* is in progress/);
  // The call ends and its result arrives (server.ts call_ended, then the result's turn): the task goes on.
  await s.endedCall("ref-flex-2");
  await s.answered(A, 6);
  await r.kick(A);
  await until("the run ends", async () => (await r.status()).includes("success"));
  assert.equal(r.seen.length, 1);
});

test("the check never runs for turns of outside content, Pariti's own wakes, or with TASK_CHECK=0", async () => {
  const s = store();
  const a = asker({ missed: [{ what: "Something", deal_id: null }] });
  await checkTurn(s, a.ask, seenTurn({ trust: "untrusted" })); // an email, a Drive file, the other side's call
  await checkTurn(s, a.ask, seenTurn({ trust: "memory" }));
  await checkTurn(s, a.ask, seenTurn({ person: false })); // a follow-up or a task wake
  process.env.TASK_CHECK = "0";
  try {
    await checkTurn(s, a.ask, seenTurn());
  } finally {
    delete process.env.TASK_CHECK;
  }
  assert.equal(a.prompts.length, 0);
  assert.equal((await s.list(A)).length, 0);
});

// --- Calls that code places for a deal. ---
test("a call placed for a deal puts its tasks to wait; its result opens them again; a result that never came opens them saying so", async () => {
  const s = store();
  const t = await s.add(A, { what: "Take the 23 920 HUF offer", deal_id: 3 }, 0);
  const other = await s.add(A, { what: "Cancel the gym", deal_id: 2 }, 0);
  await s.calling(A, 3, "A call to DK Hosting for deal #3 was placed at 01:43 UTC; waiting for its result.", 1000);
  assert.equal((await s.get(A, t.id))!.status, "waiting_other_side");
  assert.match((await s.get(A, t.id))!.note, /placed at 01:43/);
  assert.equal((await s.get(A, other.id))!.status, "open");
  // The result of a call for another deal does not touch it.
  await s.answered(A, 2, 2000);
  assert.equal((await s.get(A, t.id))!.status, "waiting_other_side");
  await s.answered(A, 3, 2000);
  assert.equal((await s.get(A, t.id))!.status, "open");
  // Placed again; the result is lost. The check after the call opens it with what is known.
  await s.calling(A, 3, "placed again", 3000);
  await s.lostCall(A, 3, 3000, "The call to DK Hosting placed at 01:43 UTC gave no result.", 4000);
  assert.equal((await s.get(A, t.id))!.status, "open");
  assert.match((await s.get(A, t.id))!.note, /gave no result/);
  // A task that moved on after the call (its result came and the agent set it again) is left alone.
  await s.calling(A, 3, "placed", 5000);
  await s.update(A, t.id, { status: "waiting_other_side", note: "emailed them" }, 6000);
  await s.lostCall(A, 3, 5000, "no result", 7000);
  assert.equal((await s.get(A, t.id))!.note, "emailed them");
});

test("a task set to wait for them in a turn that reached them with nothing stays open, keeping its tries", async () => {
  const s = store();
  const t = await s.add(A, { what: "Get a better price from NetHome", deal_id: 5 }, 0);
  await s.attempted(t.id, 1000);
  await s.update(A, t.id, { status: "waiting_customer", note: "waiting for their approval of the draft" }, 2000);
  const done = await s.add(A, { what: "Other" }, 0);
  await s.update(A, done.id, { status: "done" });
  await s.notAsked(A, [t.id, done.id], 3000);
  const after = (await s.get(A, t.id))!;
  assert.equal(after.status, "open");
  assert.equal(after.attempts, 1); // not a reopening: a step that keeps failing still ends with them after the last try
  assert.match(after.note, /not asked/);
  assert.equal((await s.get(A, done.id))!.status, "done");
});

test("a task's wake says where it stands now (its deal, a picked offer, a call), so it goes on and does not start over", async () => {
  const d = dir();
  const s = store(d);
  const task = await s.add(A, { what: "Take over DK Hosting", deal_id: 3 }, past());
  const r = runs(d, s, async () => void (await s.update(A, task.id, { status: "done" })), {
    state: async (t) => `Deal: #${t.deal_id} hosting with DK Hosting: negotiating\nThey picked the offer A 23 920 HUF for deal #3 at 01:43 UTC.`,
  });
  await r.kick(A);
  await until("woken", () => r.seen.length === 1);
  assert.match(r.seen[0].text, /Where it stands now \(from code\):\nDeal: #3 hosting with DK Hosting/);
  assert.match(r.seen[0].text, /They picked the offer A 23 920 HUF/);
  assert.match(r.seen[0].text, /do not start over/);
  assert.match(wakeText({ ...task, attempts: MAX_ATTEMPTS }, "x"), /Where it stands now[\s\S]*waiting_customer/);
});
