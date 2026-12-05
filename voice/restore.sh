#!/bin/sh
# Rebuild the data folder from the R2 backup: the database (compose.yml `backup`) and the other files (`files`).
# Run on the server. The current database files are kept in the data volume under before-restore-<time>/.
set -e
cd "$(dirname "$0")"
name=$(grep -s "^BACKUP_NAME=" .env | cut -d= -f2)
[ -n "$name" ] || { echo "No BACKUP_NAME in .env: backups are not set up here."; exit 1; }
docker compose stop server backup files
keep="before-restore-$(date +%Y%m%d-%H%M%S)"
docker compose run --rm --no-deps --entrypoint sh backup -c "mkdir -p /data/$keep; for f in pariti.db pariti.db-wal pariti.db-shm; do [ ! -f /data/\$f ] || mv /data/\$f /data/$keep/; done"
docker compose run --rm --no-deps backup restore -o /data/pariti.db /data/pariti.db
docker compose run --rm --no-deps --entrypoint sh backup -c "rm -f /data/pariti.db.tmp-*"
docker compose run --rm --no-deps --entrypoint rclone files copy "r2:pariti-backups/$name/files" /data
docker compose up -d server backup files
echo "Restored from R2 ($name). The old database files are in the data volume under $keep/."
