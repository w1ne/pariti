# Operations

Running Pariti in production. Shipping a change: [development.md](development.md#branches-and-deploy). Architecture: [system.md](system.md).

## What runs where

| Part | Production | Dev |
|---|---|---|
| Website (Cloudflare Worker) | https://pariti.co, Worker `haggle` | https://dev.pariti.co, Worker `pariti-dev` |
| Agent server and voice agent (Docker, one OVH server) | `~/pariti/voice`, compose project `voice`, ports 8787, 8788 | `~/pariti-dev/voice`, project `pariti-dev`, ports 8797, 8798 |
| Updates | `pariti-update.timer` runs `voice/update.sh` every two minutes | `pariti-dev-update.timer` |
| Sign-in | Clerk production instance, `clerk.pariti.co` | Clerk development instance |
| Database volume | `voice_chats` | `pariti-dev_chats` |
| Backups | R2 bucket `pariti-backups`, folder `prod/` | `dev/` |

`update.sh` pulls git (`--ff-only`) and the images, restarts only what changed (also when `settings/*.env` or `.env` changed), and waits while a call or a turn of the agent runs (`GET /busy`, with `VOICE_SECRET`), at most 20 minutes. Its log: `journalctl -u pariti-update`. The server finishes open requests on SIGTERM (`stop_grace_period`).

## Backups and restore

Everything a person has is in `pariti.db` plus call audio next to it, both copied to Cloudflare R2.

- `backup` (Litestream, `voice/litestream.yml`): every write within a second, a snapshot daily, 30 days kept. Any moment in that window can be restored.
- `files` (rclone): everything else in the data folder (call audio, push keys) every 5 minutes. Deletions are copied too.
- Both start from `update.sh` once the server's `.env` has `BACKUP_NAME` (`prod` or `dev`), `R2_ACCOUNT_ID`, `LITESTREAM_ACCESS_KEY_ID` and `LITESTREAM_SECRET_ACCESS_KEY` (an R2 token limited to `pariti-backups`).

Check:

```
cd ~/pariti/voice
docker compose ps backup files
docker compose logs --tail 5 backup                 # "wal segment written", seconds apart
docker compose run --rm backup snapshots /data/pariti.db
curl -s localhost:8787/health
```

Restore the whole data folder to the newest state in R2:

```
cd ~/pariti/voice      # or ~/pariti-dev/voice
./restore.sh
```

It stops the server and backups, moves the current files into `before-restore-<time>/` in the volume (nothing is deleted), restores the database with Litestream, copies the files back with rclone and starts everything. For an earlier moment run the Litestream step by hand with `-timestamp` (`litestream restore -h`).

A restore drill on dev (5 December 2026) matched message, thread, call and recording counts before and after. Repeat it after changing the backup setup.

New server: install Docker, clone the repository to `~/pariti`, set `SERVER_ENV` and run `server-env.yml` ([development.md](development.md#settings-and-secrets)), run `./restore.sh`, then `docker compose up -d`. Point the site's `VOICE_URL`, the Meta webhook (`PUBLIC_URL/meta`, subscribe to `messages` and `calls`) and the Daily dial-in at it. Serving HTTPS: `docker compose --profile caddy up -d` with `PUBLIC_HOST` set and ports 80 and 443 free.

## Watching it

- `GET /health` of the agent server: 200 when the database answers and backups keep up, 503 with the reason otherwise (`voice/health.ts`). Backups count as stopped when Litestream is not running or the upload position has not moved for 5 minutes while the database changes.
- Alerts: the production Worker checks `/health` every 5 minutes (`web/worker.ts`, cron in `wrangler.jsonc`) and emails `ALERT_EMAIL` (a Worker secret) from hello@pariti.co, again hourly while it lasts and once when fixed.
- Pulse, https://pariti.co/admin (owner only, `ADMIN_EMAILS`): phone lines and balances, WhatsApp number quality, sign-ups, call health, alerts.
- Logs: `docker compose logs -f server` (and `agent`) on the server; Cloudflare dashboard, Workers, `haggle`, Logs for the site.
- Owner billing totals: `/admin/billing` on the server.

## Setup that lives outside git

- Email in: in Cloudflare, pariti.co, Email Routing: turn on subaddressing and add a custom address `bills@pariti.co` with the action "Send to a Worker" `haggle`.
- Daily number: `cd voice/agent && python3 daily_setup.py show` lists our numbers and where calls go; `daily_setup.py dialin <URL>/daily/dialin --yes` points a number at a server (without `--yes` it is a dry run). One URL per number: when it points at production, production passes tester calls to dev.
- Price table backfill (once, if the `prices` table is rebuilt): `cd voice && DATA_DIR=<dir with pariti.db> node prices-backfill.ts`. Safe to repeat.

## When something breaks

| Symptom | Look at | Usual fix |
|---|---|---|
| Alert email "not healthy" | the reason in the email; `curl <server>/health` | the rows below |
| Backups stopped | `docker compose ps backup`, `logs backup` | `docker compose up -d backup`; check the R2 key in `SERVER_ENV` |
| Dashboard stays on "Loading" | `docker compose ps`, `logs server` | `docker compose up -d server` |
| Sign-in fails on pariti.co | The Worker's Clerk publishable and secret keys must both be production (`CLERK_LIVE_*`) | Rerun the `Deploy` of `main` |
| No WhatsApp replies | Pulse (number status and quality); `logs server` for Meta errors | Outside the 24-hour window a template is needed (`META_TEMPLATE`) |
| A setting did not apply | `.settings-applied` and `journalctl -u pariti-update` | Wait two minutes; check the push reached the branch |
| Server keys changed but not applied | the `Server keys` run in GitHub Actions | `gh workflow run server-env.yml --ref main` |
| Lost or damaged data | the backup checks above | `./restore.sh` |
| Wrong containers touched | the dev folder's `.env` lacks `COMPOSE_PROJECT_NAME` and `TAG` | set them ([development.md](development.md#server-layout)) |

Never kill processes on the server by pattern; stop containers with `docker compose`.
