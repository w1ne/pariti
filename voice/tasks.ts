// Durable tasks: a request of the person that the agent could not finish in one turn. A task stays until its outcome
// is reached or the person drops it. Open tasks are woken by a loop in the server (runDue, every minute) with backoff,
// so a request never silently stops when a turn of the model ends without acting. waiting_* says who must act next.

import { createClient } from "@libsql/client";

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
  attempts: number; // wakes by the loop since it was last (re)opened
  next_at: number; // ms; when the loop wakes it next, while open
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

export function taskStore(dir: string) {
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db.execute(
    "CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, what TEXT NOT NULL, status TEXT NOT NULL, deal_id INTEGER, note TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, trust TEXT NOT NULL DEFAULT 'user', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  );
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
    // The loop woke it: one more attempt, and the next wake later.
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
    // Open tasks whose time came, oldest first.
    async due(now = Date.now()) {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT * FROM tasks WHERE status = 'open' AND next_at <= ? ORDER BY next_at, id", args: [now] });
      return rows.map(row);
    },
    async dropDeal(owner: string, dealId: number, now = Date.now()) {
      await ready;
      await db.execute({ sql: "UPDATE tasks SET status = 'dropped', updated_at = ? WHERE owner = ? AND deal_id = ? AND status IN ('open', 'waiting_customer', 'waiting_other_side')", args: [now, digits(owner), dealId] });
    },
    async removeOwner(owner: string) {
      await ready;
      await db.execute({ sql: "DELETE FROM tasks WHERE owner = ?", args: [digits(owner)] });
    },
  };
  return s;
}
export type TaskStore = ReturnType<typeof taskStore>;

// What the agent sees about its tasks at the start of every turn.
export function taskLines(tasks: Task[]) {
  return tasks.map((t) => `#${t.id} [${t.status}]${t.deal_id != null ? ` deal #${t.deal_id}` : ""}: ${t.what}${t.note ? ` (note: ${t.note})` : ""}`).join("\n");
}

// The note that wakes the agent for a task.
export function wakeText(t: Task) {
  const note = t.note ? ` Note: ${t.note}.` : "";
  if (t.attempts >= MAX_ATTEMPTS)
    return `[Task #${t.id} is still not done after ${t.attempts} tries: ${t.what}.${note} Its status is now waiting_customer. Tell them plainly, in one short message, what is stuck and what you need from them to go on. Do not pretend it is done.]`;
  return `[Task #${t.id} is still open: ${t.what}.${note} Nobody wrote; this is their own earlier request. Do the next step now with your tools, then tell them briefly what you did. If it is finished, set it done with the task tool; if someone else must act first, set waiting_customer or waiting_other_side with a note.]`;
}

// One pass of the loop: wake every open task that is due, at most one per person, never while a turn of that person
// runs (their turn sees the task anyway). After MAX_ATTEMPTS wakes the task waits for the person, who is told why.
type Deps = { turn: (owner: string, text: string, trust: TaskTrust) => Promise<unknown>; busy: (owner: string) => boolean };
const running = new Set<string>();
export async function runDue(store: TaskStore, d: Deps, now = Date.now()) {
  const started: Promise<unknown>[] = [];
  for (const t of await store.due(now)) {
    if (running.has(t.owner) || d.busy(t.owner)) continue;
    running.add(t.owner);
    if (t.attempts >= MAX_ATTEMPTS) await store.update(t.owner, t.id, { status: "waiting_customer" }, now);
    else await store.attempted(t.id, now);
    const text = wakeText(t);
    console.log(`task #${t.id} for …${t.owner.slice(-4)} ${t.attempts >= MAX_ATTEMPTS ? "goes to them after" : "woken, attempt"} ${Math.min(t.attempts + 1, MAX_ATTEMPTS)}`);
    started.push(
      Promise.resolve()
        .then(() => d.turn(t.owner, text, t.trust))
        .catch((e) => console.error(`task #${t.id}:`, e instanceof Error ? e.message : e))
        .finally(() => running.delete(t.owner)),
    );
  }
  return started;
}
