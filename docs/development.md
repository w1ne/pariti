# Development

How to run, test and ship Pariti. Architecture: [system.md](system.md). Production: [operations.md](operations.md).

| | Where | Data | WhatsApp and phone |
|---|---|---|---|
| Local | laptop or Codespace | `voice/.data` | off, use `./dev chat` |
| Dev | branch `dev`, dev.pariti.co | own database | shared number; calls go to a pretend provider (`MOCK_PROVIDERS=1`) |
| Production | branch `main`, pariti.co | real users | on |

## Local

Codespace: Code, Codespaces, Create. Keys come from the repository's Codespaces secrets and setup runs by itself.

Laptop: Node 24 and `uv`, then `./dev setup` once. It asks for a Gemini key if none is set and writes `voice/.env` and `web/.env.local` (not committed). Then:

```
./dev          # site on http://localhost:3000, agent server on http://localhost:8787
./dev chat     # talk to the agent in the terminal, as if on WhatsApp
```

A local copy never gets `META_TOKEN`, `META_PHONE_ID`, `SIP_USER` or `SIP_PASSWORD`, so it cannot answer the real number. `DEV_WHATSAPP=1 ./dev setup` copies them on purpose; use it only when production does not use that number for the test. Clerk and Google keys are optional locally: without Clerk keys there is no sign-in or dashboard.

## Tests

CI runs these (`.github/workflows/check.yml`); run them before pushing:

```
cd voice && npx tsc -p . && npm test            # server types and tests
cd web && npx next typegen && npx tsc --noEmit && npm test    # site
cd voice/agent && python3 -m unittest test_phone               # voice agent
```

More, by hand, with a real Gemini key (sends are only logged):

- `cd voice && node --env-file=.env smoke.ts`: routes, onboarding call into memory, weekly check-in, bill by email.
- `npm run rehearse -- <scenario>` in `voice/`: a text rehearsal of a provider call against a scripted counterparty (`rehearsal/scenarios.ts`). `npm run rehearse:me` lets you play the provider. See [test-calls](test-calls/README.md).
- `voice/scripts/`: `fake-meta.ts` (fake Meta webhook), `seed-demo.ts`, `render-cards.ts`.

## Branches and deploy

Merge, never rebase.

1. Branch from the latest `main`, merge into `dev`, push.
2. GitHub Actions runs `Check`. If it passes, `Deploy` publishes the site to dev.pariti.co (when `web/` changed) and `Agent images` builds the `:dev` images (when `voice/` or `web/lib/` changed).
3. The dev server runs `voice/update.sh` every two minutes: it pulls git and the images and restarts what changed, waiting while a call or a turn runs (at most 20 minutes).
4. Test on dev. Then merge `dev` into `main` and push: pariti.co and the `:latest` images deploy the same way.

Rollback: revert the merge on `main` and push. A deploy never rolls back the database ([operations.md](operations.md#backups-and-restore)). No one needs server access to ship.

### Dev shares production's WhatsApp number and phone line

Production's `DEV_URL` and its secret `DEV_NUMBERS` (tester numbers) make production pass every Meta event whose people are all testers to dev's `/meta`, signature included. Calls from testers to the Daily number go to dev's `/daily/dialin` the same way. Everything else stays on production. Dev runs with `SIP_INBOUND=0` (it places calls from the shared line but leaves incoming calls to production), never registers webhooks and sends calls to a pretend provider.

## Settings and secrets

| Kind | Where | How it changes |
|---|---|---|
| Settings, not secret (URLs, template name, call language, flags) | `voice/settings/prod.env`, `dev.env` | Edit, merge, push. `update.sh` restarts the server and voice agent with them. A value here wins over the same name in the server's `.env`. |
| Server secrets (Meta, Gemini, Zadarma, Daily, Clerk, Google, R2, `VOICE_SECRET`, tester numbers) | GitHub environment secret `SERVER_ENV` (environments `prod`, `dev`) | `gh secret set SERVER_ENV --env prod < file`, then `gh workflow run server-env.yml --ref main` (`dev` for dev). The workflow writes the server's `.env` over a restricted SSH key (`voice/write-env.sh`). Never edit `.env` on the server by hand. |
| Site and Worker secrets | Repository Actions secrets | Used by `Deploy` (`CLOUDFLARE_API_TOKEN`, `GEMINI_API_KEY`, `VOICE_SECRET`, Clerk keys, `ADMIN_EMAILS`, Google Picker key). |
| Codespaces | Repository Codespaces secrets | Given to every Codespace. |

GitHub never shows a secret value, so keep a copy of the `SERVER_ENV` file in the owner's password manager and update it when a key changes. The repository is public: no keys, passwords or personal phone numbers in git. Names of all server settings are in `voice/.env.example`.

Clerk: `CLERK_LIVE_*` secrets are the production instance (used on `main`), `CLERK_SECRET_KEY` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` the development instance. Google: redirect addresses `<APP_URL>/api/google/callback` are registered for pariti.co, dev.pariti.co and localhost:3000.

Web chat: the chat with Pariti on the website is a feature flag (`web/lib/flags.ts`), off by default. A site build with `NEXT_PUBLIC_WEB_CHAT=1` turns it on. Off, "Talk to Pariti" on the dashboard opens WhatsApp, and `/api/chat` and `/api/push` answer 404.

## Server layout

Production and dev run side by side on one server:

| | Production | Dev |
|---|---|---|
| Folder | `~/pariti` (`main`) | `~/pariti-dev` (`dev`) |
| Compose project | `voice` | `pariti-dev` |
| Ports (server, voice agent) | 8787, 8788 | 8797, 8798 |
| Images | `:latest` | `:dev` |
| Settings file | `prod` | `dev` (`SETTINGS=dev`) |

The dev folder's `.env` sets `COMPOSE_PROJECT_NAME=pariti-dev` and `TAG=dev`; without them, dev commands would act on production's containers.
