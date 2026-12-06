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
- It has its own database. Gemini, Google sign-in (Drive) and Clerk work.
- Dev shares production's WhatsApp number and phone line (same `META_*` and `SIP_*` keys); testers listed in `DEV_NUMBERS` reach dev. Production's server has `DEV_URL=https://pariti-dev.162-19-181-210.sslip.io` and `DEV_NUMBERS=<tester digits, comma-separated>`, and passes every Meta event whose people are all testers (messages, delivery statuses, calls either way) to dev's `/meta` unchanged, signature included. Everything else stays on production. Dev runs with `SIP_INBOUND=0`, so it places calls from the shared line but leaves incoming calls to production, and its follow-ups and check-ins only reach people in its own database. Dev never registers webhooks or changes Meta settings.
- The Daily number's calls go to one URL, set with `voice/agent/daily_setup.py dialin URL --yes` (see README). Pointed at production, production passes calls from `DEV_NUMBERS` to dev's `/daily/dialin` unchanged, signature included; dev uses the same `DAILY_API_KEY`. Pointed at dev, every call to the number reaches dev.
- Every call (WhatsApp, SIP, Daily, negotiation) is recorded in `converse()` (agent/bot.py, Ogg/Opus via `agent/recording.py`) and stored by the server (`voice/calls.ts`): the record in the `calls` table of `DATA_DIR/pariti.db`, the audio in `DATA_DIR/calls/<id>.ogg`. `call_ended` carries the record; the audio follows to `POST /voice/recording?id=&ext=`. The dashboard lists calls from `/account` and plays audio through `web/app/api/account/calls/[id]/audio`; a negotiation call belongs to the customer named in its ref.
- Dev's `APP_URL=https://dev.pariti.co`, so dashboard links open the dev site.
- The dashboard link (`/l/<code>`, `voice/links.ts`) no longer signs into Clerk. The site asks the agent server whose the code is (`/link/:code/owner`) and sets a cookie signed with a key derived from `VOICE_SECRET` (`web/lib/session.ts`): httpOnly, Secure, SameSite=Lax, ending when the link ends (7 days). `/app` renders the dashboard on the server with the account in the HTML and loads no Clerk script for it. Every dashboard API route finds the person through `web/lib/who.ts` (cookie first, then Clerk); a POST on the cookie must be same-origin.
- Trade-off: the link was already a 7-day bearer credential that gave a full Clerk session, so the cookie grants no more (same owner, same or shorter life, not readable by scripts). It cannot be revoked before it expires except by rotating `VOICE_SECRET`, and it does not open `/admin`, which still needs a Clerk sign-in. `/app/welcome` and the server's `/link/:code` (Clerk ticket) stay only for links opened by an older site build.
- When it works, merge `dev` into `main` (merge, never rebase).

Check what dev runs: Actions → "Agent images" → the latest run on `dev`.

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

Web chat: the chat with Pariti on the website is a feature flag (`web/lib/flags.ts`), off by default. A site build with `NEXT_PUBLIC_WEB_CHAT=1` turns it on. Off, "Talk to Pariti" on the dashboard opens WhatsApp, and `/api/chat` and `/api/push` answer 404.

| Key | For |
|---|---|
| `GEMINI_API_KEY` | chat, document checks and calls |
| `VOICE_SECRET` | the website talking to the agent server |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in (Drive files the person picks); server. Redirect addresses registered with Google: `<APP_URL>/api/google/callback` for pariti.co, dev.pariti.co and localhost:3000 |
| `GOOGLE_TOKEN_KEY` | encrypts the stored Google refresh tokens (optional; else derived from `VOICE_SECRET`) |
| `NEXT_PUBLIC_GOOGLE_PICKER_KEY`, `NEXT_PUBLIC_GOOGLE_APP_ID` | the Google Drive Picker on the dashboard; site build (GitHub secret and variable). Without the key the button is hidden |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | website login: Clerk's development instance (dev, local) |
| `CLERK_LIVE_PUBLISHABLE_KEY`, `CLERK_LIVE_SECRET_KEY` | website login on pariti.co: Clerk's production instance; the server's `CLERK_SECRET_KEY` is the live one |
| `R2_ACCOUNT_ID`, `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`, `BACKUP_NAME` | backups to R2, server `.env` only ([operations.md](operations.md#backups-and-restore)) |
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
