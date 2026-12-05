// /health: is the database answering, and are the backups to R2 keeping up (compose.yml `backup`)?
// Litestream's metrics give how far it has read the database (shadow WAL) and how far it has uploaded (replica).
// Backups have stopped when Litestream is not running, or when the database moved on between two checks
// but the upload position did not, for more than five minutes. (The server writes every few seconds, and
// Litestream uploads every second, so a healthy upload position always moves between checks.)

const LAG_LIMIT = 5 * 60_000;
let last: { read: string; sent: string } | null = null;
let stuckSince: number | null = null;

const metric = (text: string, name: string) => text.match(new RegExp(`^${name}\\{[^}]*\\} (\\S+)`, "m"))?.[1] ?? "";

export async function backupHealth(env: Record<string, string | undefined> = process.env, now = Date.now()) {
  if (!env.BACKUP_NAME) return { ok: true, detail: "backups are off on this server (no BACKUP_NAME)" };
  const text = await fetch(`http://127.0.0.1:${env.LITESTREAM_PORT || 8789}/metrics`, { signal: AbortSignal.timeout(3000) })
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
  if (!text) return { ok: false, detail: "Litestream is not running" };
  const read = `${metric(text, "litestream_shadow_wal_index")}:${metric(text, "litestream_shadow_wal_size")}`;
  const sent = `${metric(text, "litestream_replica_wal_index")}:${metric(text, "litestream_replica_wal_offset")}`;
  const stuck = last !== null && sent === last.sent && read !== last.read;
  stuckSince = stuck ? (stuckSince ?? now) : null;
  last = { read, sent };
  const lag = stuckSince ? now - stuckSince : 0;
  return lag > LAG_LIMIT
    ? { ok: false, detail: `uploads to R2 have not moved for ${Math.round(lag / 60_000)} min; errors: ${metric(text, "litestream_sync_error_count") || "?"}` }
    : { ok: true, detail: "backups to R2 are up to date" };
}

export async function health(db: () => Promise<unknown>) {
  const database = await db().then(
    () => ({ ok: true, detail: "answers" }),
    (e) => ({ ok: false, detail: e instanceof Error ? e.message : "fails" }),
  );
  const backup = await backupHealth();
  return { ok: database.ok && backup.ok, database, backup };
}
