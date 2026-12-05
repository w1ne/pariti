#!/bin/sh
# Run by a timer on the server: fetch new code and images, restart only what changed.
# A restart waits while a call or a turn of the agent runs (GET /busy of both), at most 20 minutes.
set -e
cd "$(dirname "$0")/.."
git pull -q --ff-only
cd voice
val() { grep -s "^$1=" .env | cut -d= -f2- || true; }
TAG=$(val TAG); TAG=${TAG:-latest}
PORT=$(val PORT); PORT=${PORT:-8787}
AGENT_PORT=$(val AGENT_PORT); AGENT_PORT=${AGENT_PORT:-8788}
docker compose pull -q server agent
# Settings from git (settings/*.env): when they changed since the last start, both restart with them.
SETTINGS=$(val SETTINGS); SETTINGS=${SETTINGS:-prod}
want=$(cat .env "settings/$SETTINGS.env" | sha256sum | cut -c1-16)
[ "$want" = "$(cat .settings-applied 2>/dev/null)" ] && changed= || changed=1
stale=
for s in server agent; do
  running=$(docker inspect -f '{{.Image}}' "$(docker compose ps -q "$s")" 2>/dev/null || true)
  latest=$(docker image inspect -f '{{.Id}}' "ghcr.io/w1ne/pariti-$s:$TAG")
  [ "$running" = "$latest" ] && [ -z "$changed" ] || stale="$stale $s"
done
# Backups to R2 (compose.yml): started once the keys are in .env, and kept running.
if grep -q "^BACKUP_NAME=" .env; then docker compose up -d backup files; fi
if [ -z "$stale" ]; then echo "$want" > .settings-applied; rm -f .update-waiting; exit 0; fi

# How much work runs: calls (voice agent) and open requests and turns (server). A copy that does not answer counts as idle.
busy() { printf "x-voice-secret: %s" "$(val VOICE_SECRET)" | curl -sf -m 5 -H @- "http://127.0.0.1:$1/busy" | grep -o '"busy": *[0-9]*' | grep -o '[0-9]*$' || true; }
work=$(( $(busy "$PORT" | grep . || echo 0) + $(busy "$AGENT_PORT" | grep . || echo 0) ))
now=$(date +%s)
[ -s .update-waiting ] || echo "$now" > .update-waiting
waited=$(( now - $(cat .update-waiting) ))
if [ "$work" -gt 0 ]; then
  if [ "$waited" -lt 1200 ]; then echo "update of$stale waits: $work running, waiting ${waited}s"; exit 0; fi
  echo "update of$stale: still $work running after ${waited}s, replacing anyway"
fi
echo "update of$stale: replacing (waited ${waited}s)"
for s in $stale; do docker compose up -d --no-deps --force-recreate "$s"; done # one at a time: neither waits on the other
echo "$want" > .settings-applied
rm -f .update-waiting
# Done when the new copies answer again.
for s in $stale; do
  port=$PORT; [ "$s" = agent ] && port=$AGENT_PORT
  i=0
  until [ "$(curl -s -o /dev/null -m 3 -w '%{http_code}' "http://127.0.0.1:$port/busy")" != 000 ] || [ $i -ge 60 ]; do i=$((i + 1)); sleep 1; done
  [ $i -lt 60 ] && echo "$s answers again after ${i}s" || echo "$s does not answer after 60s"
done
