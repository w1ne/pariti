// Short dashboard links for chat messages: /l/<code> instead of a long sign-in token. A code stands for one
// person for 7 days; each open gets a fresh 10-minute Clerk sign-in token (agent.ts dashboardLink, server.ts /link).

import { randomBytes } from "node:crypto";
import { createClient } from "@libsql/client";

const ABC = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const LINK_DAYS = 7;

export function linkStore(dir: string) {
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db.execute("CREATE TABLE IF NOT EXISTS links (code TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL)");
  return {
    async create(owner: string, now = Date.now()) {
      await ready;
      const code = [...randomBytes(10)].map((b) => ABC[b % ABC.length]).join("");
      await db.execute({ sql: "INSERT INTO links (code, owner, expires) VALUES (?, ?, ?)", args: [code, owner, now + LINK_DAYS * 86400_000] });
      await db.execute({ sql: "DELETE FROM links WHERE expires < ?", args: [now] });
      return code;
    },
    // The owner of a code that has not expired, else null.
    async owner(code: string, now = Date.now()) {
      if (!/^[A-Za-z0-9]{10}$/.test(code)) return null;
      await ready;
      const { rows } = await db.execute({ sql: "SELECT owner FROM links WHERE code = ? AND expires >= ?", args: [code, now] });
      return rows[0] ? String(rows[0].owner) : null;
    },
  };
}
