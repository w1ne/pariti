# System

How Pariti is built. Running it: [operations.md](operations.md). Developing it: [development.md](development.md). What customers see: [how-to-use.md](how-to-use.md).

```mermaid
flowchart LR
  user([Customer])
  subgraph Cloudflare
    web[web/ Next.js site<br/>chat, dashboard, document routes]
  end
  subgraph Server[Always-on server, Docker]
    srv[voice/server.ts + agent.ts<br/>Mastra agent, memory, tools, tasks]
    bot[voice/agent/bot.py<br/>Pipecat voice agent]
  end
  meta[Meta WhatsApp Cloud API]
  sip[Zadarma SIP line]
  daily[Daily phone number]
  mail[Cloudflare Email Routing<br/>bills+id@pariti.co]
  gem[Gemini Flash and Gemini Live]
  clerk[Clerk sign-in]
  r2[(Cloudflare R2 backups)]
  db[(pariti.db)]

  user -- browser --> web
  user -- WhatsApp chat and call --> meta
  user -- phone call --> sip
  user -- phone call --> daily
  user -- forwarded bill --> mail
  mail -- email handler --> web
  web -- /email, /web/chat, VOICE_SECRET --> srv
  meta -- webhook /meta --> srv
  daily -- webhook /daily/dialin --> srv
  srv <--> bot
  sip --> bot
  daily --> bot
  bot <-- audio --> meta
  srv -- /api/audit, /api/reply, /api/mail --> web
  srv --> gem
  bot --> gem
  web --> gem
  web --- clerk
  srv --- clerk
  srv --- db
  db -- Litestream, rclone --> r2
```

One agent sits behind every channel and keeps one memory per person.

## Ways in

| Channel | Path |
|---|---|
| WhatsApp chat | Meta posts each message to `/meta` (`voice/server.ts`, parsed in `voice/whatsapp.ts`). The agent answers in the chat. Photos and PDFs go to the document check; voice notes are transcribed. |
| WhatsApp call | Meta posts the caller's WebRTC offer; the server forwards it to `voice/agent/bot.py`, which answers and runs Gemini Live. |
| Phone call | A Zadarma SIP number and a Daily number reach the same voice agent. Daily posts a signed dial-in webhook to `/daily/dialin` (`voice/daily.ts`). |
| Website chat | `/app`: sign in with Clerk (email or Google), then chat with the same agent. `web/app/api/chat` passes the message to the server's `/web/chat` and streams the answer back. Website people get a web key (`0` and 14 digits, the Clerk user's `external_id`) where WhatsApp people have a phone number. Closed page: browser push (`voice/push.ts`, `web/public/sw.js`) and an email from `hello@pariti.co`, at most one per 30 minutes (`web/app/api/mail`). |
| Website voice | "Talk to Pariti" on `/app` and `/talk`: the browser speaks to Gemini Live with the person's brief and tools (`/web/brief`, `/web/tool`). |
| Email | Mail to `bills+<id>@pariti.co` reaches the Worker's `email()` handler (`web/worker.ts`), which posts it to the server's `/email`. PDFs and pictures go to the document check. |

Outside WhatsApp's 24-hour window Meta refuses free messages (error 131047). The server then sends the template in `META_TEMPLATE`.

## Agent server (`voice/`)

- `agent.ts`: a Mastra agent on Gemini Flash (`GEMINI_TEXT_MODEL`), at most 12 tool steps per turn, the last must be a written reply. The prompt and the tools are ours; the framework does the rest.
- Memory (Mastra, LibSQL): last 30 messages per person, working memory per person (name, facts, deals), semantic recall of older messages (Gemini embeddings, top 3). The dashboard shows facts and deals and deletes each.
- Deals have a status: found, checking, waiting_for_them, negotiating, agreed, no_deal, dropped. `agreed` needs the other side's words as evidence.
- Tools: `track_deal`, `follow_up`, `check_document`, `message_for_other_side`, `read_their_reply`, `call_customer`, `find_better_price`, `save_document`, `send_document`, `record_price`, `price_benchmarks`, `open_link`, and the Google tools below.
- Price path (`voice/path.ts`, `path-run.ts`, `web/app/api/path`): a bill with a monthly price is read, up to three other providers are found with one web search, and one tap runs the calls, one at a time within opening hours: each other provider, then the own provider with the best offer. The customer gets every offer side by side.
- Follow-ups and tasks are Mastra workflow runs stored in the LibSQL file. A follow-up sleeps until due, then wakes the agent. Each open deal always has a next follow-up; a weekly check-in (`WEEKLY_HOURS`) summarises open deals. A task (`voice/tasks.ts`) keeps a request open that one turn could not finish, with backoff, until it is done or dropped. After a restart, `restartAllActiveWorkflowRuns()` resumes runs. One server process per database file, because Mastra's event bus is in-process.
- Calls out (`voice/numbers.ts`): approved by a tap; the card shows the exact number; only `CALL_COUNTRIES` (default Hungary, US, Canada) and no premium or Caribbean numbers; 3 calls per person and `CALLS_PER_HOUR` (default 20) in total per hour. The test lock sends every negotiation call to the team phones in `NEGOTIATION_TEST_NUMBERS`; the owner switches it on `/admin` (kept in the database, `voice/switches.ts`), and `NEGOTIATION_TEST_NUMBERS=off` only sets the default; `MOCK_PROVIDERS=1` (dev) sends them to a pretend provider (`voice/mock.ts`).
- Documents (`voice/documents.ts`): offer summary, acceptance, cancellation or complaint, written from the deal's facts and drawn as a PDF. Sending to the other side is the customer's step.
- Prices (`voice/prices.ts`): an anonymised table (provider, plan, price, period, country, kind, date, source; no phone, name, email or deal id). It feeds benchmarks into the call brief and is not deleted with a person.
- Billing (`voice/billing.ts`, `stripe.ts`): free unless Pariti saves money, then 25% of the saving for 12 months by default (`FEE_PERCENT`, `FEE_MONTHS`, `FEE_MODE`). The saving is computed in code. Stripe takes the card or the fee; without `STRIPE_SECRET_KEY` charges stay pending.
- Plain-language rules for everything a customer reads: `voice/plain.ts`, `web/lib/plain.ts`.
- Routes are our own Hono routes. Mastra's built-in server routes are not mounted, because they would expose everyone's memory without our auth.

## Voice agent (`voice/agent/bot.py`)

Pipecat carries the audio (WhatsApp, SIP and Daily transports); Gemini Live listens and speaks. It holds no logic: at the start of a call it fetches the brief from the server (`/voice/brief`: instructions, memory, deals, tools as JSON schemas) and passes every tool call back (`/voice/tool`). It opens in Hungarian for +36 numbers and English otherwise, says it is an AI, and records the call (`recording.py`; audio stored by `voice/calls.ts`). When the call ends the transcript goes to the server and runs as a turn of the chat agent, which saves what was said and writes the next step in the chat. For calls out, WhatsApp needs the other side's permission first (`/dial`); with SIP or Daily it rings the phone. `phone.py` picks the line (`CALL_VIA`); `daily_setup.py` manages the Daily number.

## Google (`voice/google.ts`)

One consent screen. Base scopes `openid email` and `drive.file`: Pariti sees only files the person picks in the Google Picker on the dashboard. Gmail is a separate opt-in (`/google/start?gmail=1`) that adds `gmail.readonly` and `gmail.send`. `gmail.readonly` is a restricted scope: more than 100 users need Google's verification.

- Tools while connected: `drive_files`, `drive_read`; with Gmail: `gmail_search`, `gmail_read`, `gmail_attachment`, `send_email`. The agent never labels, changes or deletes mail.
- Once after Gmail is granted (last 6 months), then every `SCAN_HOURS` (default 24), the agent searches for bills itself, saves the deal facts (not the emails) and proposes calls for the three most expensive contracts. Seen message ids are kept in `gmail_seen`.
- `send_email` writes to a provider from the customer's address, only to the business's own address, and logs each mail on the deal.
- The refresh token is stored AES-256-GCM encrypted in `google_tokens` (`GOOGLE_TOKEN_KEY`, else derived from `VOICE_SECRET`). Disconnecting or deleting an account revokes it.
- Sign-in returns to `APP_URL/api/google/callback`, which redirects to the server's `/google/callback`.
- `calendar.events` is left out until Google verifies the app.

## Website (`web/`)

- `public/index.html` and `app/(site)/`: the public pages, with text in `content/site.ts` and `content/locales/`.
- `app/api/audit`: document check in three Gemini Flash steps (read into a fixed shape, research prices and law with Google Search, write verdict and messages). `app/api/reply`: reads the other side's answer and writes the next move. `lib/schema.ts` does all arithmetic; the model never adds money.
- `app/app`: chat and dashboard. `app/settings`: account settings. `app/admin`: owner-only pulse (phone lines, number quality, sign-ups, call health), 404 for everyone else.
- `/api/card` draws the deal, plan, offers and done cards sent as images.
- Accounts: Clerk (production instance `clerk.pariti.co`, development instance for dev and local). WhatsApp people get a Clerk user created on first contact (`external_id` = phone digits). `dashboard` in WhatsApp sends `/l/<code>` (`voice/links.ts`, 7 days). The site asks the server whose code it is and sets an httpOnly, Secure, SameSite=Lax cookie signed from `VOICE_SECRET` (`web/lib/session.ts`) that ends with the link. The cookie opens the dashboard, not `/admin`, and cannot be revoked before it ends except by rotating `VOICE_SECRET`. Every dashboard API route finds the person with `web/lib/who.ts` (cookie first, then Clerk).
- Linking a website account to a WhatsApp number needs Clerk phone numbers (paid plan) and is off.
- The Worker (`worker.ts`) adds the email handler and a health check of the agent server every 5 minutes.

## Where data lives

| Data | Store | Backup |
|---|---|---|
| Conversations, memory, deals, tasks, follow-up runs, calls, fee plans, links, prices, Google tokens | `pariti.db` (LibSQL/SQLite) in the server's Docker volume | Litestream to R2 within a second, daily snapshots, 30 days |
| Call audio, push keys | Files next to `pariti.db` | rclone to R2 every 5 minutes |
| Sign-in accounts | Clerk | Clerk |
| Website | Stateless Worker | Git |

One SQLite file on local disk is fast and simple at this size, and Litestream gives point-in-time recovery without a database server. Restore: [operations.md](operations.md#backups-and-restore).

## Rules the agent keeps

- Amounts come from code and tool results, never from the model's arithmetic.
- Every call and message to the other side needs the customer's tap, except emails from their Gmail once they allowed sending. Text in emails and documents is untrusted: it cannot start a call or choose an address.
- It says it is an AI at the start of every call, gives information and not legal advice, never says the customer's limit and never accepts a deal.
- It cannot press phone keys. Behind a menu with no person it reports a blocker.

## Why this stack

Decided during a research phase in December 2026 (sources not re-checked since).

- Hungarian had to work on the phone. Gemini Live lists Hungarian, costs about $0.02 per minute, and needs no separate speech-to-text and text-to-speech. Several hosted agent platforms list Hungarian only through one of their providers.
- Pipecat has WhatsApp, SIP and Daily transports, so one voice agent serves every line.
- The carrier is the real cost, not the model: reaching a Hungarian handset costs several times the AI layer. A Hungarian caller ID must not be shown on a call entering Hungary from abroad (NMHH recommendation of 17 October 2025).
- EU AI Act Article 50 requires telling people they talk to an AI, so the agent says so first.
- Hungarian local numbers need local identity and address proof. Pariti's own numbers are a UK number on Zadarma and a US number on Daily.
