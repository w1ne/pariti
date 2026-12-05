import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { backupHealth } from "../health.ts";

// A stand-in for Litestream's /metrics: shadow (read) and replica (uploaded) positions.
let pos = { read: 100, sent: 100 };
const server = createServer((_q, r) =>
  r.end(`litestream_shadow_wal_index{db="d"} 1\nlitestream_shadow_wal_size{db="d"} ${pos.read}\nlitestream_replica_wal_index{db="d",name="s3"} 1\nlitestream_replica_wal_offset{db="d",name="s3"} ${pos.sent}\nlitestream_sync_error_count{db="d"} 0\n`),
);
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const env = { BACKUP_NAME: "test", LITESTREAM_PORT: String((server.address() as AddressInfo).port) };
const min = 60_000;

test("backups: off without BACKUP_NAME, down without Litestream", async () => {
  assert.equal((await backupHealth({})).ok, true);
  assert.deepEqual(await backupHealth({ BACKUP_NAME: "x", LITESTREAM_PORT: "1" }), { ok: false, detail: "Litestream is not running" });
});

test("backups: uploads trailing but moving are fine; uploads standing still while the database moves alert after 5 min", async () => {
  let t = 0;
  for (let i = 0; i < 5; i++) {
    pos = { read: pos.read + 1000, sent: pos.sent + 900 }; // always behind, always moving
    assert.equal((await backupHealth(env, (t += 5 * min))).ok, true);
  }
  pos = { read: pos.read + 1000, sent: pos.sent }; // upload stops
  assert.equal((await backupHealth(env, (t += 5 * min))).ok, true); // first sight: not yet
  pos = { ...pos, read: pos.read + 1000 };
  const h = await backupHealth(env, (t += 6 * min));
  assert.equal(h.ok, false);
  assert.match(h.detail, /not moved for 6 min/);
  pos = { ...pos, sent: pos.sent + 5000 }; // upload resumes
  assert.equal((await backupHealth(env, (t += 5 * min))).ok, true);
  assert.equal((await backupHealth(env, (t += 5 * min))).ok, true); // nothing new written: idle, fine
  server.close();
});
