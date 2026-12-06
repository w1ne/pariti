# Pariti

An AI agent that negotiates bills, contracts and quotes for people and small businesses. Message or call it on WhatsApp, or chat on the website. Send a bill and it finds what you overpay, finds other providers, phones or writes to them, and brings the offers back. The customer approves every call and every message to the other side. Nothing is accepted for them.

- Website and web chat: https://pariti.co (sign in at https://pariti.co/app)
- WhatsApp: the button on the site (https://pariti.co/wa) opens a chat with Pariti's own number.

## Repository map

| Path | What |
|---|---|
| `web/` | Website, web chat, dashboard, document-check routes. Next.js on Cloudflare Workers. Editing the public pages: [web/content/README.md](web/content/README.md). |
| `voice/` | Agent server (`server.ts`, `agent.ts`, Mastra, Hono) and voice agent (`agent/bot.py`, Pipecat, Gemini Live). Docker. |
| `voice/settings/` | Non-secret settings of production and dev, deployed from git. |
| `dev` | Local development script. |
| `docs/` | Documentation (below). `docs/brand/` holds the logo and avatar. |
| `.github/workflows/` | Checks, site deploy, agent images, server keys. |

## Documentation

| Read | For |
|---|---|
| [docs/how-to-use.md](docs/how-to-use.md) | What a customer can do: WhatsApp, website, dashboard, Google. |
| [docs/system.md](docs/system.md) | How it is built, where data lives, why this stack. |
| [docs/development.md](docs/development.md) | Local setup, tests, branches, deploy, settings and secrets. |
| [docs/operations.md](docs/operations.md) | Running production: server, backups, monitoring, incidents. |
| [docs/test-calls/README.md](docs/test-calls/README.md) | Manual test calls where a person plays the provider. |

## Quick start

Node 24, and `uv` for the voice agent.

```
./dev setup     # once: asks for a Gemini key (https://aistudio.google.com/apikey), writes voice/.env and web/.env.local
./dev           # site on http://localhost:3000, agent server on http://localhost:8787
./dev chat      # talk to the agent in the terminal, as if on WhatsApp
```

A GitHub Codespace does the setup by itself. A local copy never gets the live WhatsApp and phone keys. More: [docs/development.md](docs/development.md).

## Shipping

Merge into `dev` and push: dev.pariti.co and the dev agent update by themselves. Test there, then merge `dev` into `main` (merge, never rebase): pariti.co and the production agent update the same way. Nobody logs in to the server. Details: [docs/development.md](docs/development.md#branches-and-deploy).
