// Demo redirects, set on the website's /admin page: every call Pariti places to a business for this person rings
// one number instead (server.ts callOtherSide), whatever number the call was for. For demos: someone on that phone
// plays the provider. Their deals' prices are not real, so the price table skips them (agent.ts, path-run.ts).

import { createClient } from "@libsql/client";
import { callableNumber } from "./numbers.ts";

const digits = (s: string) => s.replace(/\D/g, "");

export function redirectStore(dir: string) {
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db.execute("CREATE TABLE IF NOT EXISTS call_redirects (owner TEXT PRIMARY KEY, number TEXT NOT NULL, at INTEGER NOT NULL)");
  return {
    async list() {
      await ready;
      const { rows } = await db.execute("SELECT owner, number, at FROM call_redirects ORDER BY at DESC");
      return rows.map((r) => ({ owner: String(r.owner), number: String(r.number), at: Number(r.at) }));
    },
    // The number this person's calls to businesses ring instead, or null.
    async of(owner: string) {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT number FROM call_redirects WHERE owner = ?", args: [digits(owner)] });
      return rows[0] ? String(rows[0].number) : null;
    },
    // Set it (owner: their phone number as typed; number: the phone to ring). An error text when either is not a number we may use.
    async set(owner: string, number: string, now = Date.now()) {
      const o = callableNumber(owner.trim().startsWith("+") ? owner : "+" + digits(owner));
      const n = callableNumber(number);
      if (!o) return "The user is their phone number with the country code, like +36 20 123 4567.";
      if (!n) return "That number cannot be called (it needs the country code, and premium-rate numbers are refused).";
      await ready;
      await db.execute({ sql: "INSERT INTO call_redirects (owner, number, at) VALUES (?, ?, ?) ON CONFLICT(owner) DO UPDATE SET number = excluded.number, at = excluded.at", args: [digits(o), n, now] });
      return null;
    },
    async remove(owner: string) {
      await ready;
      await db.execute({ sql: "DELETE FROM call_redirects WHERE owner = ?", args: [digits(owner)] });
    },
  };
}
