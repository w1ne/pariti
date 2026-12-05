// /health: is the database answering, and are the backups to R2 keeping up (compose.yml `backup`)?
// Litestream's metrics give how far it has read the database (shadow WAL) and how far it has uploaded (replica).
// Uploads trailing the reads for more than five minutes, or no Litestream at all, means backups have stopped.

const LAG_LIMIT = 5 * 60_000;
let behindSince: number | null = null;

const metric = (text: string, name: string) => Number(text.match(new RegExp(`^${name}\\{[^}]*\\} (\\S+)`, "m"))?.[1] ?? NaN);

export async function backupHealth(env: Record<string, string | undefined> = process.env, now = Date.now()) {
  if (!env.BACKUP_NAME) return { ok: true, detail: "backups are off on this server (no BACKUP_NAME)" };
  const text = await fetch(`http://127.0.0.1:${env.LITESTREAM_PORT || 8789}/metrics`, { signal: AbortSignal.timeout(3000) })
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
  if (!text) return { ok: false, detail: "Litestream is not running" };
  const read = [metric(text, "litestream_shadow_wal_index"), metric(text, "litestream_shadow_wal_size")];
  const sent = [metric(text, "litestream_replica_wal_index"), metric(text, "litestream_replica_wal_offset")];
  // Right after a start Litestream has no position yet; the server writes every few seconds, so that soon changes.
  const behind = [...read, ...sent].some(Number.isNaN) || sent[0] < read[0] || (sent[0] === read[0] && sent[1] < read[1]);
  behindSince = behind ? (behindSince ?? now) : null;
  const lag = behindSince ? now - behindSince : 0;
  return lag > LAG_LIMIT
    ? { ok: false, detail: `backups to R2 are ${Math.round(lag / 60_000)} min behind; errors: ${metric(text, "litestream_sync_error_count")}` }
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
