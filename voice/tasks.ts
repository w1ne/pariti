// Durable tasks: a request of the person that the agent could not finish in one turn. A task stays until its outcome
// is reached or the person drops it. The tasks table is the visible list and says where each one stands; a Mastra
// workflow run per task (taskFlow) wakes the agent about it with backoff while it is open, and is suspended while it
// waits for someone, so a request never silently stops when a turn of the model ends without acting.

import { createClient } from "@libsql/client";
import { Agent } from "@mastra/core/agent";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";

export const TASK_STATUSES = ["open", "waiting_customer", "waiting_other_side", "done", "dropped"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskTrust = "user" | "untrusted";
export type Task = {
  id: number;
  owner: string;
  what: string; // the person's request, in their words
  status: TaskStatus;
  deal_id: number | null;
  note: string;
  attempts: number; // wakes since it was last (re)opened
  next_at: number; // ms; when it is woken next, while open (the run's own time is in its workflow)
  trust: TaskTrust; // of the turn that opened it: a task from outside content keeps that turn's tool limits
  created_at: number;
  updated_at: number;
};

// Minutes until the next wake, by attempts so far. After MAX_ATTEMPTS wakes the task goes to the person.
export const BACKOFF_MIN = [2, 10, 60, 240, 1440];
export const MAX_ATTEMPTS = BACKOFF_MIN.length;
export const backoff = (attempts: number) => BACKOFF_MIN[Math.min(attempts, BACKOFF_MIN.length - 1)] * 60_000;
export const LIVE: TaskStatus[] = ["open", "waiting_customer", "waiting_other_side"];

const digits = (s: string) => s.replace(/\D/g, "");
const row = (r: Record<string, unknown>): Task => ({
  id: Number(r.id),
  owner: String(r.owner),
  what: String(r.what),
  status: String(r.status) as TaskStatus,
  deal_id: r.deal_id == null ? null : Number(r.deal_id),
  note: String(r.note ?? ""),
  attempts: Number(r.attempts),
  next_at: Number(r.next_at),
  trust: r.trust === "untrusted" ? "untrusted" : "user",
  created_at: Number(r.created_at),
  updated_at: Number(r.updated_at),
});

// A call that code placed for a deal and whose end has not come: in progress for at most CALL_LIVE_MS (a call whose end
// never came, e.g. its process stopped, counts as lost after that).
export const CALL_LIVE_MS = 20 * 60_000;
export type PlacedCall = { ref: string; owner: string; deal_id: number | null; provider: string; placed_at: number };

export function taskStore(dir: string) {
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db.batch([
    "CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, what TEXT NOT NULL, status TEXT NOT NULL, deal_id INTEGER, note TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, trust TEXT NOT NULL DEFAULT 'user', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
    // Calls in progress, kept in the file so a restart still knows them (the server's own map is in memory).
    "CREATE TABLE IF NOT EXISTS calls_placed (ref TEXT PRIMARY KEY, owner TEXT NOT NULL, deal_id INTEGER, provider TEXT NOT NULL, placed_at INTEGER NOT NULL)",
  ]);
  const s = {
    async add(owner: string, t: { what: string; deal_id?: number | null; note?: string; status?: TaskStatus; trust?: TaskTrust }, now = Date.now()) {
      await ready;
      const r = await db.execute({
        sql: "INSERT INTO tasks (owner, what, status, deal_id, note, attempts, next_at, trust, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)",
        args: [digits(owner), t.what.trim().slice(0, 500), t.status ?? "open", t.deal_id ?? null, (t.note ?? "").slice(0, 1000), now + backoff(0), t.trust ?? "user", now, now],
      });
      return (await s.get(owner, Number(r.lastInsertRowid)))!;
    },
    async get(owner: string, id: number) {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT * FROM tasks WHERE id = ? AND owner = ?", args: [id, digits(owner)] });
      return rows[0] ? row(rows[0]) : null;
    },
    // A change by the agent. Back to open (from another status) starts the backoff again.
    async update(owner: string, id: number, c: { status?: TaskStatus; note?: string; deal_id?: number | null }, now = Date.now()) {
      const t = await s.get(owner, id);
      if (!t) return null;
      const reopen = c.status === "open" && t.status !== "open";
      const next = { ...t, ...(c.status && { status: c.status }), ...(c.note != null && { note: c.note.slice(0, 1000) }), ...(c.deal_id !== undefined && { deal_id: c.deal_id }), ...(reopen && { attempts: 0, next_at: now + backoff(0) }), updated_at: now };
      await db.execute({ sql: "UPDATE tasks SET status = ?, note = ?, deal_id = ?, attempts = ?, next_at = ?, updated_at = ? WHERE id = ? AND owner = ?", args: [next.status, next.note, next.deal_id, next.attempts, next.next_at, now, id, digits(owner)] });
      return next;
    },
    // It was woken: one more attempt, and the next wake later.
    async attempted(id: number, now = Date.now()) {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT attempts FROM tasks WHERE id = ?", args: [id] });
      const a = Number(rows[0]?.attempts ?? 0) + 1;
      await db.execute({ sql: "UPDATE tasks SET attempts = ?, next_at = ?, updated_at = ? WHERE id = ?", args: [a, now + backoff(a), now, id] });
    },
    // Tasks that are not finished (open and waiting), oldest first; with all, also done and dropped ones.
    async list(owner: string, all = false) {
      await ready;
      const { rows } = await db.execute({ sql: `SELECT * FROM tasks WHERE owner = ?${all ? "" : " AND status IN ('open', 'waiting_customer', 'waiting_other_side')"} ORDER BY id`, args: [digits(owner)] });
      return rows.map(row);
    },
    // When its run wakes it next (the run's own sleep), for the list and for kick to see a run that stalled.
    async wakeAt(id: number, at: number) {
      await ready;
      await db.execute({ sql: "UPDATE tasks SET next_at = ? WHERE id = ?", args: [at, id] });
    },
    // Code placed a call for a deal (a price run, an accept call, an approved call): its tasks wait for the result,
    // which opens them again (answered); a result that never comes opens them with lostCall.
    async calling(owner: string, deal: number, note: string, now = Date.now()) {
      for (const t of await s.list(owner)) if (t.deal_id === deal && t.status !== "waiting_other_side") await s.update(owner, t.id, { status: "waiting_other_side", note }, now);
    },
    // The call placed at `since` gave no result: what still waits for it since then is open again, with what is known.
    async lostCall(owner: string, deal: number, since: number, note: string, now = Date.now()) {
      for (const t of await s.list(owner)) if (t.deal_id === deal && t.status === "waiting_other_side" && t.updated_at <= since) await s.update(owner, t.id, { status: "open", note }, now);
    },
    // Set to wait for them in a turn in which nothing reached them: they were asked nothing, so it stays open.
    async notAsked(owner: string, ids: number[], now = Date.now()) {
      for (const id of ids) {
        const t = await s.get(owner, id);
        // Not a reopening: its tries and wake time stay, so a step that keeps failing still ends with them.
        if (t?.status === "waiting_customer")
          await db.execute({ sql: "UPDATE tasks SET status = 'open', note = ?, updated_at = ? WHERE id = ? AND owner = ?", args: [`${t.note ? `${t.note} ` : ""}(Nothing reached them in that turn, so they were not asked: still open.)`.slice(0, 1000), now, id, t.owner] });
      }
    },
    async placedCall(c: PlacedCall) {
      await ready;
      await db.execute({ sql: "INSERT OR REPLACE INTO calls_placed (ref, owner, deal_id, provider, placed_at) VALUES (?, ?, ?, ?, ?)", args: [c.ref, digits(c.owner), c.deal_id, c.provider, c.placed_at] });
    },
    async endedCall(ref: string) {
      await ready;
      await db.execute({ sql: "DELETE FROM calls_placed WHERE ref = ?", args: [ref] });
    },
    // Their calls in progress (of one deal, with deal), newest first.
    async callsInProgress(owner: string, deal?: number | null, now = Date.now()): Promise<PlacedCall[]> {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT * FROM calls_placed WHERE owner = ? AND placed_at > ? ORDER BY placed_at DESC", args: [digits(owner), now - CALL_LIVE_MS] });
      return rows
        .map((r) => ({ ref: String(r.ref), owner: String(r.owner), deal_id: r.deal_id == null ? null : Number(r.deal_id), provider: String(r.provider), placed_at: Number(r.placed_at) }))
        .filter((c) => deal == null || c.deal_id == null || c.deal_id === deal);
    },
    // Whose tasks are not finished: at a start, each gets its runs checked (kick).
    async owners() {
      await ready;
      const { rows } = await db.execute("SELECT DISTINCT owner FROM tasks WHERE status IN ('open', 'waiting_customer', 'waiting_other_side')");
      return rows.map((r) => String(r.owner));
    },
    // The other side answered (a call with them ended, they wrote back): what waited for them is open again, and the
    // turn that handles the answer decides anew where each one stands.
    // With deal: only that deal's tasks and those about no deal.
    async answered(owner: string, deal?: number, now = Date.now()) {
      for (const t of await s.list(owner)) if (t.status === "waiting_other_side" && (deal == null || t.deal_id == null || t.deal_id === deal)) await s.update(owner, t.id, { status: "open" }, now);
    },
    async dropDeal(owner: string, dealId: number, now = Date.now()) {
      await ready;
      await db.execute({ sql: "UPDATE tasks SET status = 'dropped', updated_at = ? WHERE owner = ? AND deal_id = ? AND status IN ('open', 'waiting_customer', 'waiting_other_side')", args: [now, digits(owner), dealId] });
    },
    async removeOwner(owner: string) {
      await ready;
      await db.execute({ sql: "DELETE FROM tasks WHERE owner = ?", args: [digits(owner)] });
      await db.execute({ sql: "DELETE FROM calls_placed WHERE owner = ?", args: [digits(owner)] });
    },
  };
  return s;
}
export type TaskStore = ReturnType<typeof taskStore>;

// What the agent sees about its tasks at the start of every turn.
export function taskLines(tasks: Task[]) {
  return tasks.map((t) => `#${t.id} [${t.status}]${t.deal_id != null ? ` deal #${t.deal_id}` : ""}: ${t.what}${t.note ? ` (note: ${t.note})` : ""}`).join("\n");
}

// The note that wakes the agent for a task, with where things stand now (its deal, a picked offer, recent calls):
// the wake goes on from there and never starts over what is done or under way.
export function wakeText(t: Task, state = "") {
  const note = t.note ? ` Note: ${t.note}.` : "";
  const now = state.trim() ? `\nWhere it stands now (from code):\n${state.trim()}` : "";
  if (t.attempts >= MAX_ATTEMPTS)
    return `[Task #${t.id} is still not done after ${t.attempts} tries: ${t.what}.${note}${now}\nIts status is now waiting_customer. Tell them plainly, in one short message, what is stuck and what you need from them to go on. Do not pretend it is done.]`;
  return `[Task #${t.id} is still open: ${t.what}.${note}${now}\nNobody wrote; this is their own earlier request. Go on from where it stands: do not start over a step that is done or under way (an offer they picked, a call placed). If a result that was expected never came, tell them plainly what is known and offer to try that step again. Do the next step now with your tools, then tell them briefly what you did. If it is finished, set it done with the task tool; if someone else must act first, set waiting_customer or waiting_other_side with a note.]`;
}

// --- The run of one task: wait, act, and again while it is open. ---
// Each round sleeps until `at`, then acts: one turn of the agent about the task. Then the task's status in the table
// decides: done or dropped ends the run; waiting_* suspends it until kick resumes it after something happened; open
// sleeps the backoff and acts again. After MAX_ATTEMPTS wakes the task waits for the person, who is told why.
// The runs are in Mastra's storage (LibSQL): sleeping and suspended runs survive a restart (Mastra restarts the active
// ones; kick resumes suspended ones and starts a run for a live task that has none).
const Round = z.object({ owner: z.string(), id: z.number(), at: z.number(), end: z.boolean() });
type Round = z.infer<typeof Round>;
export type TaskTurn = (owner: string, text: string, trust: TaskTrust) => Promise<unknown>;
// Mastra's recovery restarts stopped runs a few at a time, and a restarted run holds its slot until it ends: runs that
// sleep for days (follow-ups, tasks in backoff) filled every slot, and the rest were never restarted after a deploy.
// A restarted run that sleeps costs a timer, so there is no limit.
export const RECOVERY = { workflowScanIntervalMs: 20_000, workflowConcurrency: Infinity };
// An open task whose run should have woken it this long ago has a run that stopped: kick restarts it.
export const STALLED_MS = 10 * 60_000;

// backoff and leaseTtlMs (how soon a run of a stopped process is taken over) are for tests.
// state: where the task stands now, for its wake (agent.ts taskState).
export function taskFlow(store: TaskStore, d: { turn: TaskTurn; state?: (t: Task) => Promise<string>; backoff?: (attempts: number) => number; leaseTtlMs?: number }) {
  const wait = d.backoff ?? backoff;
  const act = createStep({
    id: "act",
    inputSchema: Round,
    outputSchema: Round,
    resumeSchema: z.object({}).passthrough(),
    execute: async ({ inputData, resumeData, suspend }) => {
      const { owner, id } = inputData;
      // Where the task stands now: the run follows the table.
      const settle = async (): Promise<Round> => {
        const t = await store.get(owner, id);
        if (!t || !LIVE.includes(t.status)) return { owner, id, at: 0, end: true };
        if (t.status !== "open") return (await suspend({ status: t.status })) as never;
        const at = Date.now() + wait(t.attempts);
        await store.wakeAt(id, at);
        return { owner, id, at, end: false };
      };
      const t = await store.get(owner, id);
      // Resumed after an event (its own turn already ran): no turn now; open goes on after the backoff.
      if (!t || t.status !== "open" || resumeData) return settle();
      // A call for its deal is still in progress (e.g. it outlived a restart): nothing to do but wait for its result,
      // which opens the task again (answered); a result that never comes opens it too (lostCall).
      const live = (await store.callsInProgress(owner, t.deal_id))[0];
      if (live) {
        await store.update(owner, id, { status: "waiting_other_side", note: `A call to ${live.provider} placed at ${new Date(live.placed_at).toISOString().slice(0, 16)} UTC is in progress; waiting for its result.` });
        return settle();
      }
      if (t.attempts >= MAX_ATTEMPTS) await store.update(owner, id, { status: "waiting_customer" });
      else await store.attempted(id);
      console.log(`task #${id} for …${owner.slice(-4)} ${t.attempts >= MAX_ATTEMPTS ? "goes to them after" : "woken, attempt"} ${Math.min(t.attempts + 1, MAX_ATTEMPTS)}`);
      const state = await (d.state?.(t) ?? Promise.resolve("")).catch(() => "");
      await d.turn(owner, wakeText(t, state), t.trust).catch((e) => console.error(`task #${id}:`, e instanceof Error ? e.message : e));
      return settle();
    },
  });
  const round = createWorkflow({ id: "task-round", inputSchema: Round, outputSchema: Round })
    .sleepUntil(async ({ inputData }) => new Date(inputData.at))
    .then(act)
    .commit();
  return createWorkflow({ id: "task", inputSchema: Round, outputSchema: Round, ...(d.leaseTtlMs && { options: { leaseTtlMs: d.leaseTtlMs } }) })
    .dountil(round, async ({ inputData }) => inputData.end)
    .commit();
}
export type TaskFlow = ReturnType<typeof taskFlow>;

// Every live task of this person has a run, and a suspended run whose task no longer waits goes on. Called after every
// turn and at a start; cheap (no model call). One at a time per person, so a task never gets two runs.
const ACTIVE = ["running", "waiting", "pending", "suspended"];
const kicking = new Map<string, Promise<unknown>>();
export function kick(store: TaskStore, flow: () => TaskFlow, owner: string, now = Date.now()) {
  const k = owner.replace(/\D/g, "");
  const p = (kicking.get(k) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const live = await store.list(k);
      if (!live.length) return;
      const { runs } = await flow().listWorkflowRuns({ resourceId: k });
      for (const t of live) {
        const mine = (runs as { runId: string; snapshot: any }[])
          .map((r) => ({ runId: r.runId, snap: typeof r.snapshot === "string" ? JSON.parse(r.snapshot) : r.snapshot }))
          .filter((r) => r.snap?.context?.input?.id === t.id && ACTIVE.includes(r.snap?.status));
        if (!mine.length) {
          const run = await flow().createRun({ resourceId: k });
          await run.startAsync({ inputData: { owner: k, id: t.id, at: Math.max(t.next_at, now), end: false } });
          continue;
        }
        if (t.status !== "open") continue; // still waiting: the suspended run stays suspended
        // A run of a stopped process that recovery did not take over: restart it. Mastra refuses a run that a live
        // process still holds (its lease), so this never makes a second run of one that goes on.
        if (now > t.next_at + STALLED_MS)
          for (const r of mine.filter((x) => x.snap.status === "running" || x.snap.status === "waiting")) {
            console.log(`task #${t.id}: its run stopped; restarting it`);
            const run = await flow().createRun({ runId: r.runId, resourceId: k });
            void run.restart().catch((e: unknown) => console.error(`task #${t.id} restart:`, e instanceof Error ? e.message : e));
          }
        for (const r of mine.filter((x) => x.snap.status === "suspended")) {
          const run = await flow().createRun({ runId: r.runId, resourceId: k });
          // Not awaited: a resumed run goes on to its next sleep (hours) before it settles.
          void run.resume({ resumeData: {} }).catch((e: unknown) => console.error(`task #${t.id} resume:`, e instanceof Error ? e.message : e));
        }
      }
    });
  kicking.set(k, p);
  return p.finally(() => kicking.get(k) === p && kicking.delete(k));
}

// Their account is erased: their task runs stop.
export async function stopRuns(flow: () => TaskFlow, owner: string) {
  const { runs } = await flow().listWorkflowRuns({ resourceId: owner.replace(/\D/g, "") });
  for (const r of runs as { runId: string }[]) await (await flow().createRun({ runId: r.runId })).cancel().catch(() => {});
}

// --- After a turn the person started: did they ask for something that is neither done nor a task? ---
// One cheap model call, after the reply was sent. A turn the person started is their message, their call, or their tap
// on a button or list (answered by code or by the agent). It sees what they said or tapped, what was done (tool calls
// and replies), their deals and their unfinished tasks; it names the requests left behind (opened as tasks, in their
// words, with their deal) and the changes to unfinished tasks that what they said means: go on (open), wait for them
// (waiting_customer: they postponed or said not now), dropped (they gave it up), and the deal a task is about.
// Not for turns of outside content or of Pariti's own wakes.
const STATUS_BY_CHECK = ["open", "waiting_customer", "dropped"] as const;
export const Check = z.object({
  missed: z
    .array(z.object({ what: z.string().describe("Their request, in their words"), deal_id: z.number().nullable().describe("The deal it is about, or null") }))
    .describe("Each request of theirs that this turn did not finish and that is not among their unfinished tasks. Empty when none."),
  changes: z
    .array(
      z.object({
        id: z.number().describe("The task's number"),
        status: z.enum(STATUS_BY_CHECK).nullable().describe("open: they let it go on or asked to go on. waiting_customer: they postponed it or said not now. dropped: they gave it up. null: no change"),
        deal_id: z.number().nullable().describe("The deal it is about, when the task has none yet and it is clear; else null"),
      }),
    )
    .describe("Changes to their unfinished tasks that what they said or tapped means. Empty when none."),
});
export type CheckAnswer = z.infer<typeof Check>;
export type CheckAsk = (prompt: string) => Promise<CheckAnswer>;
// since: when the turn began (a task the turn itself changed is its decision, not the check's); tap: a tap, not words.
export type TurnSeen = { owner: string; person: boolean; trust: string; said: string; did: string[]; replies: string[]; deals?: string; since?: number; tap?: boolean };

export function checkPrompt(t: TurnSeen, open: Task[]) {
  return [
    "You check the work of a personal agent that negotiates bills and contracts for a person. A turn just ended.",
    `What the person said or tapped (a message, the transcript of a call with them, or a button they tapped):\n${t.said.slice(-8000)}`,
    `What the agent and code did in the turn (tool calls with their results):\n${t.did.join("\n").slice(-6000) || "nothing"}`,
    `What they were answered:\n${t.replies.join("\n").slice(-3000) || "nothing"}`,
    `Their deals:\n${t.deals?.trim() || "none"}`,
    `Their unfinished tasks:\n${taskLines(open) || "none"}`,
    "A request is finished only when the outcome they asked for is reached; sending a link, saving a deal or saying it will be done is not the outcome. A greeting, a question that was answered, or a piece of information is not a request.",
    "missed: each request of theirs in what they said that is neither finished in this turn nor already among their unfinished tasks, with the deal it is about. changes: for their unfinished tasks, what they said or tapped means: go on (open), wait until they come back to it (waiting_customer), given up (dropped); and the deal of a task that has none, when it is clear. A task waiting_other_side waits for a result (a call in progress, an answer): leave it so, unless their own words ask to go on without waiting.",
  ].join("\n\n");
}

export async function checkTurn(store: TaskStore, ask: CheckAsk, t: TurnSeen) {
  const none = { opened: [] as Task[], changed: [] as number[] };
  if (!t.person || t.trust !== "user" || process.env.TASK_CHECK === "0" || !t.said.trim()) return none;
  const open = await store.list(t.owner);
  const a = await ask(checkPrompt(t, open));
  for (const m of a.missed.filter((x) => x.what.trim()).slice(0, 3)) none.opened.push(await store.add(t.owner, { what: m.what, deal_id: m.deal_id, note: "Opened by the check after their turn." }));
  for (const c of a.changes) {
    const was = open.find((x) => x.id === c.id);
    if (!was) continue; // only their own unfinished tasks
    // A task the turn itself changed (the agent's task tool, a call code placed) keeps that status: it knew more.
    const fresh = t.since != null && was.updated_at >= t.since;
    // What waits for the other side goes on when the result comes (answered), or when their own words ask for it: never on a tap.
    const held = was.status === "waiting_other_side" && (t.tap || (await store.callsInProgress(t.owner, was.deal_id)).length > 0);
    const status = c.status && c.status !== was.status && !fresh && !held ? c.status : undefined;
    const deal_id = was.deal_id == null && c.deal_id != null ? c.deal_id : undefined;
    if ((status || deal_id !== undefined) && (await store.update(t.owner, c.id, { status, deal_id }))) none.changed.push(c.id);
  }
  if (none.opened.length || none.changed.length) console.log(`task check for …${t.owner.replace(/\D/g, "").slice(-4)}: opened ${none.opened.map((x) => `#${x.id}`).join(", ") || "none"}, changed ${none.changed.map((x) => `#${x}`).join(", ") || "none"}`);
  return none;
}

// The check's model call, through a Mastra agent with structured output.
export function checkAsk(model: ConstructorParameters<typeof Agent>[0]["model"], providerOptions?: object): CheckAsk {
  const checker = new Agent({ id: "task-check", name: "Task check", instructions: "Answer only with the structured result.", model });
  return async (prompt) => (await checker.generate(prompt, { structuredOutput: { schema: Check }, providerOptions: providerOptions as any })).object as CheckAnswer;
}
