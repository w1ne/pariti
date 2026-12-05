// Short dashboard links for chat messages: /l/<code> instead of a long sign-in token. A code stands for one
// person for 7 days; the website keeps it in a signed cookie (web/app/l, server.ts /link/:code/owner).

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
    // The owner of a code that has not expired, and when it expires; else null.
    async get(code: string, now = Date.now()) {
      if (!/^[A-Za-z0-9]{10}$/.test(code)) return null;
      await ready;
      const { rows } = await db.execute({ sql: "SELECT owner, expires FROM links WHERE code = ? AND expires >= ?", args: [code, now] });
      return rows[0] ? { owner: String(rows[0].owner), expires: Number(rows[0].expires) } : null;
    },
    // Their account was deleted: their links stop working.
    async removeOwner(owner: string) {
      await ready;
      await db.execute({ sql: "DELETE FROM links WHERE owner = ?", args: [owner] });
    },
    async owner(code: string, now = Date.now()) {
      return (await this.get(code, now))?.owner ?? null;
    },
  };
}
