#!/bin/sh
# Run by a timer on the server: fetch new code and images, restart only what changed.
set -e
cd "$(dirname "$0")/.."
git pull -q --ff-only
cd voice
TAG=$(grep -s "^TAG=" .env | cut -d= -f2); TAG=${TAG:-latest}
docker compose pull -q server agent
# Settings from git (settings/*.env): when they changed since the last start, both restart with them.
SETTINGS=$(grep -s "^SETTINGS=" .env | cut -d= -f2); SETTINGS=${SETTINGS:-prod}
want=$(cat .env "settings/$SETTINGS.env" | sha256sum | cut -c1-16)
[ "$want" = "$(cat .settings-applied 2>/dev/null)" ] && changed= || changed=1
for s in server agent; do
  running=$(docker inspect -f '{{.Image}}' "$(docker compose ps -q "$s")" 2>/dev/null || true)
  latest=$(docker image inspect -f '{{.Id}}' "ghcr.io/w1ne/pariti-$s:$TAG")
  [ "$running" = "$latest" ] && [ -z "$changed" ] || docker compose up -d --no-deps --force-recreate "$s"
done
echo "$want" > .settings-applied
# Backups to R2 (compose.yml): started once the keys are in .env, and kept running.
if grep -q "^BACKUP_NAME=" .env; then docker compose up -d backup files; fi
