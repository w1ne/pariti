// Every call Pariti makes or takes: the record (transcript, summary, who, when) in the LibSQL file next to
// the chat memory, and the audio as a file under DATA_DIR/calls. Owner = the customer (digits); for a call to a
// business the customer is named in the call's ref (`<uuid>~<customerDigits>`), not the business.

import { mkdirSync, existsSync } from "node:fs";
import { rm, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@libsql/client";

export type Call = {
  id: string;
  owner: string;
  counterpart: string;
  direction: "in" | "out";
  kind: "whatsapp" | "phone" | "daily" | "negotiation";
  started_at: number; // ms since epoch
  duration_s: number;
  transcript: string;
  summary: string;
  outcome: unknown;
  audio_path: string;
  deal_id: number | null; // the deal a negotiation call was about (its ref), else null
};
export type CallInput = Partial<Omit<Call, "owner" | "audio_path">> & { owner: string };

const digits = (s: string) => s.replace(/\D/g, "");
const AUDIO = { ogg: "audio/ogg", mp3: "audio/mpeg", wav: "audio/wav" } as Record<string, string>;
export const safeId = (id: string) => /^[A-Za-z0-9-]{8,64}$/.test(id);

// The customer of a call: the one named in a negotiation call's ref, otherwise the person on the line.
export function ownerOf(ref: string, from: string) {
  return digits(ref.includes("~") ? ref.split("~")[1] : from);
}
// The deal of a negotiation call: its ref is `<uuid>~<customerDigits>~<dealId>` when the caller knew the deal.
export function dealOf(ref: string) {
  const n = ref.split("~")[2];
  return n && /^\d{1,9}$/.test(n) ? Number(n) : null;
}

// Who the other side of a call was, by name: the deal the call was for, else a deal with that phone number, else the
// number (a test or mock number stands in for the provider's own, so the deal comes first).
export function counterpartName(deals: { id: number; other?: string; otherPhone?: string }[], c: Pick<Call, "deal_id" | "counterpart">) {
  return (c.deal_id != null ? deals.find((d) => d.id === c.deal_id)?.other : undefined) ?? deals.find((d) => d.otherPhone && digits(d.otherPhone) === digits(c.counterpart))?.other ?? `+${c.counterpart}`;
}

export function callStore(dir: string) {
  const files = join(dir, "calls");
  mkdirSync(files, { recursive: true });
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db.execute(
    `CREATE TABLE IF NOT EXISTS calls (id TEXT PRIMARY KEY, owner TEXT NOT NULL, counterpart TEXT NOT NULL DEFAULT '', direction TEXT NOT NULL DEFAULT 'in', kind TEXT NOT NULL DEFAULT 'phone',
      started_at INTEGER NOT NULL, duration_s INTEGER NOT NULL DEFAULT 0, transcript TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '', outcome TEXT, audio_path TEXT NOT NULL DEFAULT '')`,
  ).then(() => db.execute("CREATE INDEX IF NOT EXISTS calls_owner ON calls (owner, started_at)"))
    // Added later: the deal a call was about. Nullable, so older rows stay as they are.
    .then(() => db.execute("ALTER TABLE calls ADD COLUMN deal_id INTEGER").catch((e) => { if (!/duplicate column/i.test(String(e?.message))) throw e; }));
  const row = (r: any): Call => ({ ...r, outcome: r.outcome ? JSON.parse(r.outcome) : null, started_at: Number(r.started_at), duration_s: Number(r.duration_s), deal_id: r.deal_id == null ? null : Number(r.deal_id) });

  return {
    async save(c: CallInput) {
      await ready;
      const id = c.id && safeId(c.id) ? c.id : crypto.randomUUID();
      await db.execute({
        sql: `INSERT OR REPLACE INTO calls (id, owner, counterpart, direction, kind, started_at, duration_s, transcript, summary, outcome, deal_id, audio_path)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT audio_path FROM calls WHERE id = ?), ''))`,
        args: [id, digits(c.owner), digits(c.counterpart ?? ""), c.direction === "out" ? "out" : "in", c.kind ?? "phone", c.started_at ?? Date.now(), Math.round(c.duration_s ?? 0),
          c.transcript ?? "", c.summary ?? "", c.outcome == null ? null : JSON.stringify(c.outcome), c.deal_id ?? null, id],
      });
      return id;
    },
    // The audio of a call that is already saved: the call back, or null when there is no such call.
    async attach(id: string, ext: string, data: Buffer) {
      await ready;
      if (!safeId(id) || !AUDIO[ext]) return null;
      const { rows } = await db.execute({ sql: "SELECT * FROM calls WHERE id = ?", args: [id] });
      if (!rows.length) return null;
      await writeFile(join(files, `${id}.${ext}`), data);
      await db.execute({ sql: "UPDATE calls SET audio_path = ? WHERE id = ?", args: [`${id}.${ext}`, id] });
      return { ...row(rows[0]), audio_path: `${id}.${ext}` };
    },
    async setTranscript(id: string, transcript: string) {
      await ready;
      await db.execute({ sql: "UPDATE calls SET transcript = ? WHERE id = ?", args: [transcript, id] });
    },
    // Every call since a time: the owner's pulse (admin page). No transcripts.
    async since(ms: number): Promise<{ kind: string; direction: string; started_at: number; duration_s: number }[]> {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT kind, direction, started_at, duration_s FROM calls WHERE started_at >= ?1 OR id IN (SELECT id FROM calls c WHERE started_at = (SELECT MAX(started_at) FROM calls WHERE kind = c.kind))", args: [ms] });
      return rows.map((r: any) => ({ kind: String(r.kind), direction: String(r.direction), started_at: Number(r.started_at), duration_s: Number(r.duration_s) }));
    },
    // Our own signup numbers: when each chat started and whether Google is connected (the chat memory's threads).
    // WhatsApp chats are `chat-<number>`; website visitors have a key that starts with 0.
    async chats(): Promise<{ at: number; whatsapp: boolean; google: boolean }[]> {
      await ready;
      try {
        const { rows } = await db.execute("SELECT id, createdAt, metadata FROM mastra_threads WHERE id LIKE 'chat-%'");
        return rows.map((r: any) => {
          let m: any = {};
          try { m = JSON.parse(String(r.metadata ?? "{}")); } catch {}
          return { at: Date.parse(String(r.createdAt)) || Number(r.createdAt) || 0, whatsapp: /^chat-[1-9]/.test(String(r.id)), google: !!m.google };
        });
      } catch {
        return []; // no chats yet: the memory's table does not exist
      }
    },
    async list(owner: string): Promise<Call[]> {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT * FROM calls WHERE owner = ? ORDER BY started_at DESC LIMIT 200", args: [digits(owner)] });
      return rows.map(row);
    },
    // Only the owner gets their call: anyone else gets null (the route answers 404).
    async get(id: string, owner: string): Promise<Call | null> {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT * FROM calls WHERE id = ? AND owner = ?", args: [id, digits(owner)] });
      return rows[0] ? row(rows[0]) : null;
    },
    async audio(id: string, owner: string) {
      const c = await this.get(id, owner);
      if (!c?.audio_path || !existsSync(join(files, c.audio_path))) return null;
      return { data: await readFile(join(files, c.audio_path)), type: AUDIO[c.audio_path.split(".").pop() ?? ""] ?? "application/octet-stream" };
    },
    async remove(id: string, owner: string) {
      const c = await this.get(id, owner);
      if (!c) return false;
      if (c.audio_path) await rm(join(files, c.audio_path), { force: true });
      await db.execute({ sql: "DELETE FROM calls WHERE id = ?", args: [id] });
      return true;
    },
    async removeAll(owner: string) {
      for (const c of await this.list(owner)) await this.remove(c.id, owner);
    },
  };
}
