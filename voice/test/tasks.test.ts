import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.DATA_DIR ??= mkdtempSync(join(tmpdir(), "pariti-tasks-data-"));
const { taskStore, runDue, backoff, MAX_ATTEMPTS } = await import("../tasks.ts");

const store = () => taskStore(mkdtempSync(join(tmpdir(), "pariti-tasks-")));
const A = "36201234567";
const B = "36209876543";
const MIN = 60_000;
// A turn that records what woke whom, and finishes when told.
function turns() {
  const seen: { owner: string; text: string; trust: string }[] = [];
  return { seen, turn: async (owner: string, text: string, trust: string) => void seen.push({ owner, text, trust }) };
}
const pass = async (s: ReturnType<typeof store>, t: ReturnType<typeof turns>, now: number, busy = (_: string) => false) => Promise.all(await runDue(s, { turn: t.turn, busy }, now));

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

test("the loop wakes open tasks that are due, and nothing else", async () => {
  const s = store();
  const now = 1_000_000;
  const due = await s.add(A, { what: "Take the offer" }, now - 5 * MIN);
  await s.add(B, { what: "Not yet" }, now); // due in 2 minutes
  const waiting = await s.add(A, { what: "Waits for them" }, now - 5 * MIN);
  await s.update(A, waiting.id, { status: "waiting_customer" });
  const t = turns();
  await pass(s, t, now);
  assert.equal(t.seen.length, 1);
  assert.equal(t.seen[0].owner, A);
  assert.match(t.seen[0].text, new RegExp(`Task #${due.id} is still open: Take the offer`));
  assert.equal(t.seen[0].trust, "user");
});

test("backoff grows with each wake; after the last try it waits for the person, who is told", async () => {
  const s = store();
  let now = 0;
  const task = await s.add(A, { what: "Take the offer" }, now);
  const t = turns();
  const gaps: number[] = [];
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    now = (await s.get(A, task.id))!.next_at;
    await pass(s, t, now - 1); // not yet due
    assert.equal(t.seen.length, i);
    await pass(s, t, now);
    assert.equal(t.seen.length, i + 1);
    const next = (await s.get(A, task.id))!;
    assert.equal(next.attempts, i + 1);
    gaps.push(next.next_at - now);
  }
  assert.ok(gaps.every((g, i) => i === 0 || g >= gaps[i - 1]), `gaps grow: ${gaps}`);
  await pass(s, t, (await s.get(A, task.id))!.next_at);
  assert.equal((await s.get(A, task.id))!.status, "waiting_customer");
  assert.match(t.seen.at(-1)!.text, /still not done after 5 tries/);
  await pass(s, t, now + 365 * 86400_000);
  assert.equal(t.seen.length, MAX_ATTEMPTS + 1); // waiting: never woken again by the loop
  // They answer and it is open again: the backoff starts over.
  const r = await s.update(A, task.id, { status: "open" }, now);
  assert.equal(r?.attempts, 0);
  assert.equal(r?.next_at, now + backoff(0));
});

test("never two turns for the same person: one task per pass, none while their turn runs", async () => {
  const s = store();
  const now = 10 * MIN;
  await s.add(A, { what: "First" }, 0);
  await s.add(A, { what: "Second" }, 0);
  await s.add(B, { what: "Theirs" }, 0);
  const t = turns();
  await pass(s, t, now, (o) => o === B); // B is in a turn
  assert.deepEqual(t.seen.map((x) => x.owner), [A]);
  // A task turn still running: a later pass does not start another one for that person, even for another task.
  const s2 = store();
  await s2.add(A, { what: "Slow one" }, 0);
  let finish!: () => void;
  const started = await runDue(s2, { turn: () => new Promise<void>((r) => (finish = r)), busy: () => false }, now);
  assert.equal(started.length, 1);
  await s2.add(A, { what: "Another" }, 0);
  const again = turns();
  await pass(s2, again, now + 1);
  assert.equal(again.seen.length, 0);
  finish();
  await Promise.all(started);
  await pass(s2, again, now + 2);
  assert.deepEqual(again.seen.map((x) => x.text.includes("Another")), [true]);
});

test("a task opened by outside content keeps that turn's limits", async () => {
  const s = store();
  await s.add(A, { what: "Reply to the provider", trust: "untrusted" }, 0);
  const t = turns();
  await pass(s, t, 10 * MIN);
  assert.equal(t.seen[0].trust, "untrusted");
});
