# Operations

Running Pariti in production: what runs where, how changes ship, how data is backed up and restored, and what to do when something breaks. The keys and the server's folders, ports and timers are in [development.md](development.md#keys); how the system is built is in [system.md](system.md).

## What runs where

| Part | Production | Dev |
|---|---|---|
| Website (Cloudflare Worker) | https://pariti.co | https://dev.pariti.co |
| Agent server and voice agent (Docker on OVH server-1, 162.19.181.210) | `~/pariti/voice`, compose project `voice` | `~/pariti-dev/voice`, compose project `pariti-dev` |
| Sign-in (Clerk) | production instance, `clerk.pariti.co` | development instance |
| Database | `voice_chats` volume | `pariti-dev_chats` volume |
| Backups (R2 bucket `pariti-backups`) | `prod/` | `dev/` |
| WhatsApp number, phone lines | live | shared with production: only numbers in production's `DEV_NUMBERS` reach dev |

## Shipping a change

1. Branch from the latest `main`; merge it into `dev` (merge, never rebase) and push.
2. GitHub Actions first runs `Check` (`.github/workflows/check.yml`: types and tests of the server, site and voice agent); nothing deploys when it fails. Then it deploys dev.pariti.co and builds the `:dev` images; the dev server pulls them within two minutes (`voice/update.sh`, `pariti-dev-update.timer`).
3. Test on dev: the checks in [development.md](development.md), then the real flow in the browser or on WhatsApp from a number in `DEV_NUMBERS`.
4. Merge into `main` and push. pariti.co and the `:latest` images deploy the same way.

Deploys need no access to the server. A push to `main` deploys the website and builds the agent images (`.github/workflows/agent.yml`). On the server a timer runs `voice/update.sh` every two minutes, which pulls new images and restarts what changed. A restart waits while work runs: a call in the voice agent, or an open request or turn of the agent in the server (`GET /busy` of both, with the `VOICE_SECRET`); after 20 minutes of waiting it restarts anyway and logs it (`journalctl -u pariti-update`). The server stops by finishing its open requests (SIGTERM, `stop_grace_period`). The server also pulls `main` itself (`git pull --ff-only` in `update.sh`), so changes to `voice/compose.yml`, `litestream.yml` and the scripts reach it without anyone logging in.

Rolling back: revert the merge on `main` and push; the website and images redeploy from it. The database is not rolled back by a deploy; see restore below.

## Backups and restore

Everything a person has (conversation, memory, deals, follow-ups, calls, fees) is in one SQLite file, `pariti.db`, plus call audio next to it. Both are copied to Cloudflare R2, so losing the server loses at most a few seconds of database writes and five minutes of audio.

- `backup` (Litestream 0.3, `voice/litestream.yml`): streams every database write to `r2://pariti-backups/<BACKUP_NAME>/db` within a second, writes a full snapshot daily and keeps 30 days, so any moment in that window can be restored.
- `files` (rclone): copies every other file in the data folder (call audio, push keys) to `r2://pariti-backups/<BACKUP_NAME>/files` every 5 minutes. A deletion (a person erasing their data) is copied too.
- Both start from `voice/update.sh` once `.env` has `BACKUP_NAME` (`prod` or `dev`), `R2_ACCOUNT_ID`, `LITESTREAM_ACCESS_KEY_ID` and `LITESTREAM_SECRET_ACCESS_KEY` (an R2 token limited to Object Read & Write on `pariti-backups`).

Check that backups run:

```
cd ~/pariti/voice
docker compose ps backup files                      # both running
docker compose logs --tail 5 backup                 # "wal segment written" lines, seconds apart
docker compose run --rm backup snapshots /data/pariti.db
curl -s localhost:8787/health                         # "backups to R2 are up to date"
```

Restore (the whole data folder, to the newest state in R2):

```
cd ~/pariti/voice      # or ~/pariti-dev/voice
./restore.sh
```

It stops the server and the backups, moves the current database files into `before-restore-<time>/` in the volume (nothing is deleted), restores `pariti.db` with Litestream, copies the files back with rclone and starts everything again. To restore an earlier moment, run the Litestream step by hand with `-timestamp 2026-12-05T19:00:00Z` (see `litestream restore -h`).

On a new server: install Docker, clone the repository to `~/pariti`, write `voice/.env` (below), run `./restore.sh`, then `docker compose up -d` and point the website's `VOICE_URL`, the Meta webhook and the Daily dial-in at it.

The server's `voice/.env` is the only readable copy of the production keys: GitHub secrets can be written but never read back. Keep a copy of it in the owner's password manager, and update that copy when a key changes.

Restore drill (dev, 2026-12-05): 127 messages, 20 threads, 16 calls and 17 recordings before and after, newest message identical. Repeat it on dev after changing anything in the backup setup.

## Watching it

- Health check: `GET <agent server>/health` answers 200 when the database answers and the backups keep up, 503 otherwise, with the reason (`voice/health.ts`). Backups count as stopped when Litestream is not running, or when the database keeps changing but the upload position has not moved for more than 5 minutes. If the backup container stops, `update.sh` starts it again within a minute.
- Alerts: the production Worker checks production's `/health` every 5 minutes from Cloudflare (`web/worker.ts` `scheduled`, cron in `wrangler.jsonc`), so it also notices when the whole server is gone. On a problem it emails `ALERT_EMAIL` (a Worker secret: `npx wrangler secret put ALERT_EMAIL`) from hello@pariti.co, again every hour while it lasts, and once more when it is fixed. Each check is in the Worker's logs.
- Pulse, `https://pariti.co/admin` (owner only): phone lines and balances, WhatsApp number quality, sign-ups, site traffic, recent call health, with alerts at the top.
- `docker compose logs -f server` on the server for the agent.
- Cloudflare dashboard → Workers → `haggle` → Logs for the website.

- Price table backfill (once, after the `prices` table first ships): `cd voice && DATA_DIR=<dir with pariti.db> node prices-backfill.ts` walks every person's saved deals and records their prices (safe to repeat: each price is stored once). Run it on a copy of the database or on the server by hand; nothing runs it automatically.

## When something breaks

| Symptom | Look at | Usual fix |
|---|---|---|
| Alert email "Pariti is not healthy" | the reason in the email; `curl <server>/health` | the rows below |
| Backups stopped | `docker compose ps backup`, `logs backup` | `docker compose up -d backup`; check the R2 key in `.env` |
| Dashboard stays on "Loading…" | `docker compose ps` and `logs server` | the server is restarting or down: `docker compose up -d server` |
| Sign-in fails on pariti.co | the Clerk keys: the Worker's publishable and secret keys must both be production (`CLERK_LIVE_*` secrets) | rerun the deploy of `main` |
| No WhatsApp replies | Pulse (number status, quality); `logs server` for Meta errors | outside the 24-hour window a template is needed (`META_TEMPLATE`) |
| Lost or damaged data | the backup checks above | `./restore.sh` |

## Setting up a server

Agent, on a server with a public address:

```
cd voice
cp .env.example .env         # Meta, Gemini, SIP, Daily and Google settings, PUBLIC_URL, VOICE_SECRET
docker compose up -d                    # images built from main by GitHub Actions
docker compose --profile caddy up -d    # also serve HTTPS with Caddy: set PUBLIC_HOST, needs free ports 80/443
```

Point the Meta app's webhook at `PUBLIC_URL/meta` and subscribe to `messages` and `calls`. Set the website's `VOICE_URL` secret to `PUBLIC_URL`.

Daily number: with `DAILY_API_KEY` and `DAILY_PHONE_NUMBER` in `.env`, send calls to the number to this server (one URL per number; dev first, then production):

```
cd voice/agent
python3 daily_setup.py show                                                   # our numbers and where calls go
python3 daily_setup.py dialin https://pariti.162-19-181-210.sslip.io/daily/dialin          # dry run
python3 daily_setup.py dialin https://pariti.162-19-181-210.sslip.io/daily/dialin --yes
```

Email in: in Cloudflare, pariti.co → Email Routing → Settings: turn on Subaddressing; Routing rules → Custom address `bills@pariti.co` → action "Send to a Worker" → `haggle`. Then `bills+<anything>@pariti.co` reaches the Worker's `email()` handler.
