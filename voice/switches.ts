// Switches the owner flips on the website's /admin page, kept in the database so they outlast restarts.
// test_lock: "on" or "off" (numbers.ts testLockOn); not set, the server's NEGOTIATION_TEST_NUMBERS decides.

import { createClient } from "@libsql/client";

export function switchStore(dir: string) {
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db.execute("CREATE TABLE IF NOT EXISTS switches (name TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL)");
  return {
    async get(name: string) {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT value, at FROM switches WHERE name = ?", args: [name] });
      return rows[0] ? { value: String(rows[0].value), at: Number(rows[0].at) } : null;
    },
    async set(name: string, value: string, now = Date.now()) {
      await ready;
      await db.execute({ sql: "INSERT INTO switches (name, value, at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value, at = excluded.at", args: [name, value, now] });
    },
  };
}
