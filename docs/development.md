# Development and testing

Three places to run Pariti, from safest to most real:

| | Where | Data | WhatsApp and phone |
|---|---|---|---|
| Local | your laptop or a Codespace | `voice/.data` on that machine | off: use `./dev chat` |
| Dev | branch `dev`, on the server | its own database | off: it never messages or calls a real person |
| Production | branch `main`, pariti.co | real users | on |

## Local

In GitHub Codespaces: Code → Codespaces → Create codespace. Every key comes from the repository's Codespaces secrets and setup runs by itself. Then:

```
./dev          # site on http://localhost:3000, agent server on http://localhost:8787
./dev chat     # talk to the agent in the terminal, as if on WhatsApp
```

On a laptop (Node 24, and `uv` for the voice agent): `./dev setup` once. It asks for a Gemini key if none is set (free at https://aistudio.google.com/apikey) and writes `voice/.env` and `web/.env.local`. Those files are not committed.

A local copy never gets the WhatsApp and phone-line keys (`META_TOKEN`, `META_PHONE_ID`, `SIP_USER`, `SIP_PASSWORD`), so it cannot answer the real number. `DEV_WHATSAPP=1 ./dev setup` copies them on purpose; do it only when production is not using the same number for the test.

Checks on your machine (real Gemini; WhatsApp and the phone line switched off, sends only logged):

```
cd voice
npx tsc -p .                                  # types; the site: cd web && npx next typegen && npx tsc --noEmit
npm test                                      # offline: negotiator, Daily webhook signature
(cd agent && python3 -m unittest test_phone)  # offline: Daily dial-in parsing, which line places a call
node --env-file=.env smoke.ts                 # routes, onboarding call into memory, weekly check-in (72 s), bill by email
DATA_DIR=/tmp/x node --env-file=.env composio-check.ts <phone digits>   # Gmail, Drive, draft, calendar via the agent; deletes what it made
node --env-file=.env inbox-check.ts <phone digits>                      # bills found in Gmail/Drive -> proposal -> yes -> draft; triggers; deletes what it made
```

## Dev (shared test copy)

Push to the `dev` branch:

```
git checkout dev
git merge main          # start from what is live
# change, commit
git push
```

- GitHub Actions builds the `:dev` images (`.github/workflows/agent.yml`). The server picks them up within two minutes. Nobody needs server access.
- Agent server: https://pariti-dev.162-19-181-210.sslip.io
- It has its own database. Gemini, Composio (Gmail, Drive, Calendar) and Clerk work.
- Dev shares production's WhatsApp number and phone line (same `META_*` and `SIP_*` keys); testers listed in `DEV_NUMBERS` reach dev. Production's server has `DEV_URL=https://pariti-dev.162-19-181-210.sslip.io` and `DEV_NUMBERS=<tester digits, comma-separated>`, and passes every Meta event whose people are all testers (messages, delivery statuses, calls either way) to dev's `/meta` unchanged, signature included. Everything else stays on production. Dev runs with `SIP_INBOUND=0`, so it places calls from the shared line but leaves incoming calls to production, and its follow-ups and check-ins only reach people in its own database. Dev never registers webhooks or changes Meta settings.
- The Daily number's calls go to one URL, set with `voice/agent/daily_setup.py dialin URL --yes` (see README). Pointed at production, production passes calls from `DEV_NUMBERS` to dev's `/daily/dialin` unchanged, signature included; dev uses the same `DAILY_API_KEY`. Pointed at dev, every call to the number reaches dev.
- Composio sends trigger events (new bills in Gmail and Drive) to one webhook per project: production's `/composio`. Production passes events of `DEV_NUMBERS` to dev, like Meta's.
- Dev's `APP_URL=https://dev.pariti.co`, so dashboard links open the dev site.
- When it works, merge `dev` into `main` (merge, never rebase).

Check what dev runs: Actions → "Agent images" → the latest run on `dev`.

## Telegram

The same agent, deals, buttons and cards as WhatsApp (`voice/telegram.ts`). A Telegram user is one person, `tg:<user id>` (stored as `tg-<user id>`, which no phone number can become).

On a laptop, with a test bot of your own from @BotFather (one poller per bot, and none while a webhook is set):

```
cd voice
# voice/.env: TELEGRAM_BOT_TOKEN=<your test bot>
TELEGRAM_POLL=1 META_TOKEN= META_PHONE_ID= SIP_USER= DAILY_API_KEY= node --env-file=.env server.ts
```

The empty keys keep the laptop away from the real WhatsApp number and phone line. Open `https://t.me/<your bot>?start=demo`.

On a server: set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`, then `node --env-file=.env scripts/telegram-webhook.ts set` (it uses `PUBLIC_URL/telegram`). `scripts/telegram-webhook.ts info` shows where the bot points; `delete` frees it for polling.

Without a phone or a bot: `node scripts/fake-telegram.ts demo | edit | busy | call-result | story | commands | no-line | poll` (and `scripts/fake-meta.ts` for WhatsApp).

## Production

A push to `main` deploys:

- the website to Cloudflare (pariti.co), `.github/workflows/deploy.yml`;
- the agent images, which the server pulls within two minutes, `voice/update.sh`.

Test on dev first. A broken `main` is what users see.

## Keys

Every key lives in the repository's secrets: Settings → Secrets and variables.

- **Actions** secrets are used by the deploys.
- **Codespaces** secrets are given to every Codespace.

GitHub never shows a secret's value, not even to the team. To change one: `gh secret set NAME -R w1ne/pariti` (add `--app codespaces` for the Codespaces copy). The server's keys are in `~/pariti/voice/.env` (production) and `~/pariti-dev/voice/.env` (dev).

| Key | For |
|---|---|
| `GEMINI_API_KEY` | chat, document checks and calls |
| `VOICE_SECRET` | the website talking to the agent server |
| `COMPOSIO_API_KEY` | Gmail, Drive and Calendar |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | website login |
| `META_TOKEN`, `META_PHONE_ID`, `META_VERIFY_TOKEN` | WhatsApp (production only) |
| `SIP_USER`, `SIP_PASSWORD`, `SIP_DOMAIN` | the Zadarma phone line (production only) |
| `DAILY_API_KEY`, `DAILY_PHONE_NUMBER` | the Daily phone number, calls in and out (`CALL_VIA=daily` makes calls out use it even when SIP is set) |
| `META_TEMPLATE` | WhatsApp template sent outside the 24-hour window (production only) |
| `CLOUDFLARE_API_TOKEN` | website deploys |

Every use of these keys is billed to the owner's accounts. Keep them out of code, chats and screenshots.

## On the server

Production and dev run side by side on 162.19.181.210:

| | Production | Dev |
|---|---|---|
| Folder | `~/pariti` (main) | `~/pariti-dev` (dev) |
| Compose project | `voice` | `pariti-dev` |
| Ports (server, voice agent) | 8787, 8788 | 8797, 8798 |
| Images | `:latest` | `:dev` |
| Update timer | `pariti-update.timer` | `pariti-dev-update.timer` |

The dev folder's `.env` sets `COMPOSE_PROJECT_NAME=pariti-dev` and `TAG=dev`. Without them, dev commands would act on production's containers.
