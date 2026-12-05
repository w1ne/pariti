# Pariti

An AI agent that negotiates your bills, contracts and quotes. Message or call it on WhatsApp, or chat on the website. Send a bill or contract and it finds what each clause really costs, writes and places the messages and calls to the other side, and reads their answers. You approve every step.

Hackathon project (AI Builders Hackathon, Budapest, Dec 2026).

- Website and web chat: https://pariti.co (sign in on https://pariti.co/app)
- WhatsApp: +1 555 653 0920 (Meta test number; replies only reach phones on its allowed list. +1 209 593 2469 is registered but waits for Meta verification and calling)

## How it works

```mermaid
flowchart LR
  user([Person])
  web[Website<br/>Cloudflare Worker, Next.js]
  srv[Agent server<br/>Mastra agent, Hono]
  bot[Voice agent<br/>Pipecat, Gemini Live]
  db[(pariti.db<br/>SQLite)]
  r2[(Cloudflare R2<br/>backups)]
  user -- browser --> web
  user -- WhatsApp, phone, email --> srv
  web -- VOICE_SECRET --> srv
  srv <--> bot
  srv --- db
  db -- Litestream --> r2
  web -. sign-in .- clerk[Clerk]
```

One agent sits behind every channel: WhatsApp chat and calls, phone calls, forwarded email, and the web chat. It keeps one memory per person (facts, deals, follow-ups), checks documents, researches prices and negotiates. Arithmetic is done in code, never by the model.

| Part | Where | Built with |
|---|---|---|
| Website, web chat, document checks | `web/`, Cloudflare Workers | Next.js (OpenNext), AI SDK, Clerk, Gemini Flash |
| Agent server | `voice/server.ts`, `voice/agent.ts`, Docker | Hono, Mastra (agent, memory, workflows), LibSQL |
| Voice agent | `voice/agent/bot.py`, Docker | Pipecat, Gemini Live |
| Data | one SQLite file on the server, streamed to R2 | Litestream, rclone |

Details: [docs/system.md](docs/system.md).

## Documentation

| Read | For |
|---|---|
| [docs/features.md](docs/features.md) | every feature with pictures, and where it lives in the code |
| [docs/system.md](docs/system.md) | every part, how a message or call flows, where data lives |
| [docs/development.md](docs/development.md) | running it locally, the dev copy, tests, keys |
| [docs/operations.md](docs/operations.md) | deploying, backups and restore, monitoring, fixing problems |
| [docs/product.md](docs/product.md) | product direction, research and the staged plan |

## Quick start

Node 24 (and `uv` for the voice agent):

```
./dev setup     # once: asks for a Gemini key (free at https://aistudio.google.com/apikey), writes voice/.env and web/.env.local
./dev           # site on http://localhost:3000, agent server on http://localhost:8787
./dev chat      # talk to the agent in the terminal, as if on WhatsApp
```

Or open a GitHub Codespace: keys come from the repository's Codespaces secrets and setup runs by itself. A local copy never gets the live WhatsApp and phone keys.

## Shipping

Branch from `main`, merge into `dev` and push: dev.pariti.co and the dev agent update by themselves. Test there, then merge into `main` (merge, never rebase): pariti.co and the production agent update the same way. Nobody needs to log in to the server. See [docs/operations.md](docs/operations.md#shipping-a-change).

## Status (5 December 2026)

- In use by the team: WhatsApp chat, the onboarding call, negotiation calls placed to a provider on the phone line (recorded, with transcript and outcome in the chat), the web chat and dashboard, document checks, follow-ups.
- Tested today on production: sign-up and sign-in on pariti.co (Clerk production instance), the new-person dashboard, email notifications (on dev), a full restore of the database and recordings from R2 (on dev).
- Not open to the public yet: the WhatsApp number is Meta's test number; its replies only reach allowed phones.
- Off: linking a website account to a WhatsApp number (needs a paid Clerk plan).
