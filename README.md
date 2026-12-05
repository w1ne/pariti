# Pariti

An AI agent that negotiates contracts and quotes for you. Call it or message it on WhatsApp, send the document before you sign or pay, and it finds what each clause really costs, writes the messages to the other side, and reads their answers. You approve every message.

Hackathon project (AI Builders Hackathon, Budapest, Dec 2026).

- Website: https://pariti.co (also https://pariti.shylenkoa.workers.dev)
- WhatsApp: +1 555 653 0920 (Meta test number; replies only reach phones on its allowed list. +1 209 593 2469 is registered but waits for Meta verification and calling)

## Product direction (December 2026)

Pariti is a personal negotiation agent for freelancers, small businesses and consumers. It finds opportunities to reduce costs, researches alternatives, negotiates through email and voice with user approval, and verifies the outcome. Start with supplier quotations and renewals; expand only after proving value. Do not become a generic email assistant.

### Competitive research

| Benchmark | What to study | Our proposed advantage |
|---|---|---|
| [Pactum](https://pactum.com) | Supplier negotiations and commercial policies | Self-service for individuals and SMBs |
| [Nibble](https://nibbletechnology.com) | Quote challenges and measurable outcomes | Persistent email and voice cases |
| [Rocket Money](https://www.rocketmoney.com) | Bill negotiation and proactive discovery | Supplier quotes and multi-term negotiation |
| [Vertice](https://vertice.one) | Renewal negotiation | Beyond software procurement |
| [BargIQ](https://bargiq.com) | Personal negotiation workflows | Evidence-backed execution and follow-up |

These are research hypotheses, not verified competitive advantages. Review actual product demos, onboarding, pricing, channels, approval controls, savings methodology and customer evidence. Record source URLs, dates, gaps and reproducible benchmark scenarios. Include adjacent refund, dispute and car-buying agents. Recheck naming conflicts with Haggl before brand investment.

### Negotiation intelligence

Implement original, versioned playbooks rather than copying book text or relying on a single system prompt.

- Chris Voss, *Never Split the Difference* (2016): listen, reflect key points, acknowledge apparent concerns as hypotheses, ask open how/what questions, clarify objections and confirm understanding. Use decreasing concessions only when commercially justified. Never invent leverage or treat a conversational yes as a binding commitment. [Author training](https://www.blackswanltd.com/).
- Fisher, Ury and Patton, *Getting to Yes* (2011 edition): identify interests, develop mutual gains, use objective market criteria and establish BATNA (best alternative to a negotiated agreement). [Harvard Program on Negotiation](https://www.pon.harvard.edu/daily/negotiation-skills-daily/six-guidelines-for-getting-to-yes/).
- Deepak Malhotra and Max Bazerman, *Negotiation Genius* (2007): investigate constraints, compare multiple terms and test assumptions; research further before encoding specific tactics.
- Select tactics based on evidence, relationship, authority, alternatives and deadline. Avoid deception, harassment, fake competing bids, unsupported legal claims and manipulative pressure.
- Compare total cost, quality, delivery, risk and terms; do not optimize headline discount at the expense of the user.

### Staged delivery

Each stage requires reproducible tests and a demonstrated workflow before marking it complete. Preserve the existing architecture and reuse the audit and reply engines.

| Stage | Deliverable | Exit gate |
|---|---|---|
| 0 | Baseline and competitor research | Existing audit/reply and channel tests recorded; dated comparison matrix and benchmark fixtures |
| 1 | Persistent negotiation cases + Gmail pilot | OAuth test account connects; selected thread and attachment create a case; approved reply stays in original thread; restart, duplicate event and revoked-token tests pass |
| 2 | Negotiation playbooks and evaluations | Versioned tactics, deterministic limits and cost calculations; scripted counterparties test counteroffers, objections, no-deal and adversarial content |
| 3 | Proactive discovery and follow-ups | Opt-in quote/renewal detection, deduplication, scheduled reminders, stop controls, Gmail history reconciliation and approval-gated sending |
| 4 | Voice and multichannel negotiation | Real consenting test participants complete a case across Gmail, WhatsApp and telephone; disclosure, authorization and handoff verified |
| 5 | Commercial pilot | Ten consenting pilot users targeted; measure completed cases, actual savings, failure rate, user effort and willingness to pay; test outcome-based pricing without claiming projected savings as achieved |

### Architecture and safety

Use a durable case record keyed by user/account and case ID, not phone number alone. Track counterparty, thread IDs, evidence, original offer, target, limits, alternatives, terms, deadline, next action, approval and outcome. Suggested states: discovered, researching, awaiting approval, awaiting reply, negotiating, resolved, closed/no deal. Treat external documents and messages as untrusted data; enforce user-scoped access and permissions outside the model. Bind approval to exact recipients, message content and case version; no unapproved sends, calls or commitments. Encrypt tokens, redact logs, provide disconnect/deletion and idempotent jobs. Keep money arithmetic deterministic.

Gmail pilot: use minimal OAuth scopes; start with selected threads or forwarding and a test account. Public access to restricted Gmail scopes is subject to Google verification and applicable security assessment requirements. Use Gmail watch/Pub/Sub and history reconciliation for production, including expired watches and missed events. See [Gmail push guide](https://developers.google.com/workspace/gmail/api/guides/push) and [restricted scopes](https://support.google.com/cloud/answer/13464325).

Measure verified savings against a comparable original offer, net of added charges and term changes. Keep potential savings separate from accepted and realized savings. Record human interventions, unauthorized action count (target zero), factual errors, time to outcome and successful/no-deal outcomes. Benchmark against a generic LLM and simple fixed counteroffer, not only against other vendors' marketing.


## Architecture

```mermaid
flowchart LR
  user([Customer])
  subgraph Cloudflare
    web[web/ Next.js site<br/>landing page,<br/>document and reply routes]
  end
  subgraph Server[Always-on server, Docker]
    srv[voice/server.ts + agent.ts<br/>Mastra agent, memory,<br/>tools, follow-ups]
    bot[voice/agent/bot.py<br/>Pipecat voice agent]
  end
  meta[Meta WhatsApp Cloud API]
  sip[Zadarma SIP phone line]
  daily[Daily phone number<br/>+1 209 593 2469]
  mail[Cloudflare Email Routing<br/>bills+id@pariti.co]
  flash[Gemini Flash<br/>text, search, documents]
  live[Gemini Live<br/>speech]

  user -- browser --> web
  user -- WhatsApp chat and call --> meta
  user -- phone call --> sip
  user -- phone call --> daily
  daily -- dial-in webhook /daily/dialin --> srv
  user -- forwarded bill --> mail
  mail -- email handler, web/worker.ts --> web
  web -- /email --> srv
  meta -- webhook /meta --> srv
  srv -- call events --> bot
  bot -- brief and tool calls --> srv
  bot <-- call audio, WebRTC --> meta
  sip -- audio --> bot
  daily -- audio, Daily room --> bot
  srv -- /api/audit, /api/reply --> web
  web --> flash
  srv --> flash
  srv -- Gmail, Drive, Calendar --> composio[Composio]
  bot --> live
  web -- voice in the browser --> live
```

There are six ways in, and one agent behind them.

| Way in | Path |
|---|---|
| Website | The landing page's buttons say "Chat with Pariti on WhatsApp" (`/wa` opens wa.me with Pariti's number and "Hi Pariti!"). "Talk to Pariti" (`app/talk.tsx`) is not on it at the moment. |
| Web chat | `/app`: sign up or sign in with Clerk (email or Google), then chat with the same agent in the browser and attach bills. `web/app/app/chat.tsx` uses the AI SDK's `useChat`; `/api/chat` passes the newest message to the server's `/web/chat`, which runs it like a WhatsApp message and streams back what Pariti sends (AI SDK UI message stream, buttons as a `data-buttons` part). Someone who signed up on the website gets a web key instead of a phone number (`0` and 14 digits, kept as the Clerk user's `external_id`), so memory, deals and follow-ups work unchanged; messages to them go to the web chat instead of WhatsApp (`metaSend`); while the page is closed they are kept in the Mastra thread and a browser notification is sent (`voice/push.ts`, `web-push`, `web/public/sw.js`). They talk to Pariti by voice in the browser (*Talk to Pariti* on `/app`: Gemini Live with their own brief and tools, `/web/brief` and `/web/tool`). Cards show as pictures in the chat. WhatsApp people who sign in with their link see the same conversation, and get answers in the web chat while it is open. |
| WhatsApp chat | Meta posts each message to `voice/server.ts` (`/meta`). An agent with tools decides what to do and answers in the chat. |
| WhatsApp call | Meta posts the caller's WebRTC offer. The server forwards it to `voice/agent/bot.py`, which answers the call and runs Gemini Live. |
| Phone call | The Zadarma SIP line rings `voice/agent/bot.py` (Pipecat), the same voice agent as WhatsApp calls. Calls to the Daily number (+1 209 593 2469) reach the server as Daily's dial-in webhook (`/daily/dialin`); the voice agent opens a Daily room, Daily puts the held call into it, and the same conversation runs. |
| Email | Bills forwarded to the person's own `bills+<id>@pariti.co` reach the website Worker's `email()` handler (`web/worker.ts`), which posts the raw message to the server (`/email`). The server parses it (postal-mime), feeds PDFs and pictures to the document check and tells the person on WhatsApp. |

### The parts

- `web/`: the site, on Cloudflare Workers.
  - `public/index.html`: the landing page, the designer's HTML file served unchanged (a rewrite in `next.config.ts` maps `/` to it). To update it, replace the file with a new export.
  - `app/api/audit/route.ts`: three steps on Gemini Flash. Read the document into a fixed shape, research prices and law with Google Search, then write the verdicts and the messages.
  - `app/api/reply/route.ts`: reads the other side's answer and writes the next move.
  - `app/api/voice/route.ts` and `app/talk.tsx`: "Talk to Pariti". The server hands the browser a single-use pass, and the browser talks to Gemini Live directly.
  - `lib/schema.ts`: the data shapes and all arithmetic. The model never adds up money.
- `voice/agent.ts`: the chat agent, built on [Mastra](https://mastra.ai). Our own code is the prompt and Pariti's own tools; the rest is the framework.
  - Mastra `Agent` on Gemini Flash (AI SDK Google provider, `GEMINI_TEXT_MODEL`). Up to 12 tool steps per turn; the last step must be a written reply.
  - Mastra `Memory` in a LibSQL file (`voice/.data/pariti.db`, the Docker volume). One thread per phone number (last 30 messages) and resource-scoped working memory per person: name, lasting facts, and their deals (what, other side, cost, renewal, status from a fixed set: found, checking, waiting_for_them, negotiating, agreed, no_deal, dropped; `agreed` needs the other side's words as evidence). Settings, the checked document and the Google address sit in the thread's metadata.
  - Pariti's tools (Mastra `createTool`): `track_deal`, `follow_up`, `check_document`, `message_for_other_side`, `read_their_reply`, `call_customer`, `call_other_side`. `check_document` and `read_their_reply` call the website's routes, so chat and site give the same result.
  - Google through [Composio](https://composio.dev)'s Mastra provider: a fixed set of Gmail, Drive and Calendar tools per person (Composio user id = phone digits): fetch and read email, get attachments, create a draft (never send), find and download Drive files, list and create calendar events. A file from Gmail or Drive goes to `check_document` by its download link. Connected from the settings page (`/google/start`, `/google/callback`); Composio keeps one connection per toolkit, so the sign-in chains three Composio pages. Set `COMPOSIO_API_KEY`.
  - Memory: Mastra Memory per person: the last 30 messages, resource-scoped working memory (name, facts, deals) shared by chat, calls, email and documents, and semantic recall (`LibSQLVector` in the same file, Gemini `gemini-embedding-001` embeddings, top 3 older matches). The dashboard shows facts and deals and deletes each one.
  - Bills found without asking: when Google is connected the server turns on two Composio triggers for the person (`GMAIL_NEW_GMAIL_MESSAGE` with a bills query, `GOOGLEDRIVE_NEW_FILE_MATCHING_QUERY_TRIGGER` for PDFs), which Composio posts to `/composio` (verified with the project's webhook secret). A daily run of the `follow-up` workflow (`scan: true`) looks back over 30 days as a backstop (newest email per sender, at most three reviews a day). Each email or file is reviewed once: it is loaded as the document, the agent runs `check_document` quietly, saves the deal and sends one proposal with reply buttons ("Yes, negotiate" / "Not now", a Meta interactive message). On yes it drafts the email to the provider in Gmail (never sent), offers a call and plans a follow-up. Not a bill: it stays silent.
  - Weekly check-in: a person with open deals always has one planned run of the same `follow-up` workflow with `weekly: true` (every `WEEKLY_HOURS`, default 168). It wakes the agent with their open deals; the agent writes one short summary and next step on WhatsApp, and the next check-in is planned. Nothing open: no check-in.
  - Onboarding call: onboarding happens in the WhatsApp chat itself (name, then each bill: provider, cost, renewal; voice notes work, Gemini transcribes them). Pariti offers the call early ("call me", the call button, or "Call me now" on `/app`). The voice agent interviews them (phone, internet, energy, insurance, rent, subscriptions: provider, cost, renewal, goal) and saves each with `track_deal` and `remember`. When the call ends, whoever hung up, `bot.py` sends the transcript to the server, which runs it as a turn of the chat agent: it saves anything missed into working memory and deals and writes the next step on WhatsApp. The chat continues from there.
  - Follow-ups are Mastra workflow runs: `follow-up` sleeps until the time is due (`sleepUntil`), then runs the agent with "[Your own follow-up is due: …]" and sends its answer on WhatsApp. `follow_up` starts a run; a new one for the same deal cancels the old. After every turn an output processor plans a follow-up in two days for each open deal that has none, so no deal is left without a next step.
  - Durability: runs are stored in the LibSQL file. On start the server calls `startWorkers()` and `restartAllActiveWorkflowRuns()`; Mastra's recovery loop (every 20 s) restarts a sleeping run once the lease of the stopped process has expired (15 s), and the run fires at its time, or at once if that time passed while the server was down. Tested by stopping a process with a sleeping run and starting another. One server process per LibSQL file: Mastra's in-process event bus does not support several instances on one store. Chats kept by the old agent in `chats.json` are not imported.
- `voice/whatsapp.ts`: channel glue: Meta webhook parsing and sending, media download, voice note transcription, the email ingest, the settings link and the Google sign-in hand-off. Outside WhatsApp's 24-hour window Meta refuses free messages (error 131047, reported on the webhook as a failed status): the server then sends the template in `META_TEMPLATE` and logs it; without one it logs that the message was not delivered.
- `voice/server.ts`: the HTTP server, [Hono](https://hono.dev) on Node: `/meta`, `/settings`, `/account`, `/google/*`, `/voice/brief` and `/voice/tool` for the voice agent, `/call-me`, `/email`. Mastra's own server routes were not used: its server adapter also mounts Mastra's built-in `/api/agents`, `/api/memory` and `/api/workflows` routes, which would expose everyone's memory without our own auth. With `DEV_URL` and `DEV_NUMBERS` set, production forwards Meta events of tester numbers to the dev server (shared number, see docs/development.md).
- `voice/agent/bot.py`: the voice agent, built on [Pipecat](https://github.com/pipecat-ai/pipecat).
  - Pipecat's WhatsApp transport answers the call and carries the audio. Gemini Live listens and speaks.
  - It holds no logic of its own. At the start of a call it asks the server for the caller's brief (instructions, memory and deals from Mastra, document findings, tools as JSON schemas). It passes every tool call back to the server, which runs the same Mastra and Composio tools as the chat.
  - It opens in Hungarian for +36 numbers and in English for others, then follows the caller.
  - It also places calls on WhatsApp (`/dial`): the server first asks the other side "may Pariti call you?", and rings them when they tap allow. Meta permits that request only after they wrote to the number in the last 24 hours.
- Phone line: with a SIP account (`SIP_USER`, `SIP_PASSWORD`, Zadarma by default) the same voice agent answers calls to the number and places calls from it, through Pipecat's SIP transport. The agent then rings the other side on the phone instead of asking on WhatsApp.
- Daily phone number (daily.co, `DAILY_API_KEY`, `DAILY_PHONE_NUMBER`): a US number bought from Daily, answered and dialled through Pipecat's Daily transport, one private Daily room per call (deleted when the call ends, which hangs up the phone).
  - Calls in: Daily's pinless dial-in posts the caller's number and the held call's ids to `/daily/dialin`. The server checks the `X-Pinless-Signature` HMAC (secret derived from `DAILY_API_KEY`, or `DAILY_DIALIN_HMAC`), passes tester callers (`DEV_NUMBERS`) to dev, and hands the call to the voice agent. It fetches the caller's brief, creates the room, joins, and Pipecat puts the call through (`pinlessCallUpdate`). Same brief, tools and hang-up transcript as SIP and WhatsApp calls.
  - Calls out: `/dial` with `via: phone` uses Daily when there is no SIP account or `CALL_VIA=daily`: a room with dial-out on, then `start_dialout` to the number with our number as caller ID; the agent speaks once they answer. Daily rings only US and Canada numbers until Daily turns on international dial-out for the account; a refused call is reported back, and the person hears about it on WhatsApp.
  - `voice/agent/daily_setup.py`: shows our numbers and the dial-in config, lists and buys numbers, and points the number's dial-in at a URL. Changes need `--yes`.
- `bridge/`: an earlier Rust phone bridge for Twilio, not used. See `bridge/README.md`.
- Settings page (`web/app/settings`): write “settings” to Pariti on WhatsApp and it sends a private link, signed with `VOICE_SECRET` and valid for 7 days. There the person picks the call voice and language, sees what Pariti remembers and the conversation, forgets single facts or deletes everything.
- Website account (`web/app/app`, Clerk): the WhatsApp number is the account. On first contact the server finds or creates a Clerk user for the number (Backend API, `external_id` = the phone digits, placeholder email `<digits>@whatsapp.pariti.co`, no password). Writing “dashboard” (or the agent's `send_dashboard_link` tool) sends a Clerk sign-in token as `/app/welcome?ticket=…`, which signs them in (`signIn.ticket`) and opens `/app`. The website sends the Clerk user id with `VOICE_SECRET`; the server reads the number from the user's `external_id`. There is no sign-in form: `/app` asks anyone else to message Pariti. Deleting everything also deletes the Clerk user. The server needs `CLERK_SECRET_KEY`.
- `voice/plain.ts`, `web/lib/plain.ts`: plain-language rules for everything a customer reads or hears, adapted from [SimpleEnglish](https://github.com/AminBlg/SimpleEnglish) (MIT).

### Rules the agent keeps

- Amounts come from code and tool results, never from the model's own arithmetic.
- It writes to the customer. The customer sends messages to the other side.
- It says it is an AI at the start of every call.
- It gives information, not legal advice, and promises no result.

## Develop

Full guide, including the shared dev copy and where every key lives: [docs/development.md](docs/development.md).

- In GitHub Codespaces: Code → Codespaces → Create codespace. The keys come from the repository's Codespaces secrets (listed in `.devcontainer/devcontainer.json`); `./dev setup` runs by itself and writes every one that is set into `voice/.env` and `web/.env.local`, then `./dev`. `WEB_URL` and `PUBLIC_URL` stay on localhost. The live WhatsApp number's and phone line's keys (`META_TOKEN`, `META_PHONE_ID`, `SIP_USER`, `SIP_PASSWORD`) are copied only with `DEV_WHATSAPP=1`, so a local server does not answer the live number.
- On a laptop (Node 24): `./dev setup` (asks for a Gemini key once; get one free at https://aistudio.google.com/apikey), then:
  - `./dev`: the site on http://localhost:3000 and the agent server on http://localhost:8787
  - `./dev chat`: talk to the agent in the terminal, as if on WhatsApp
- Website sign-in (Clerk) is optional. Put `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` (Clerk dashboard → API keys) in `web/.env.local`. Without them the site has no `/app`, and works as before. The publishable key is built into the page, so the deploy passes it to the build; `CLERK_SECRET_KEY` is a Worker secret. Both come from GitHub secrets of the same names.

## Run

Website:

```
cd web
cp .env.example .env.local   # put GEMINI_API_KEY in it
npm install
npm run dev
```

Agent, on a server with a public address:

```
cd voice
cp .env.example .env         # Meta, Gemini, SIP, Daily and Composio settings, PUBLIC_URL, VOICE_SECRET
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

Agent, on a laptop:

```
cd voice && npm install && npm start
cd voice/agent && uv run --env-file ../.env bot.py
```

Deploys need no access to the server. A push to `main` deploys the website and builds the agent images (`.github/workflows/agent.yml`). On the server a timer runs `voice/update.sh` every two minutes, which pulls new images and restarts what changed.

## What is real, what is not yet

- Real and tested: document reading, web research, the audit, the drafted messages, reply rounds, the chat agent with memory (simulated conversations), sending a WhatsApp message through Meta.
- Tested only against a stand-in for Meta: answering a WhatsApp call and placing one with Pipecat (the other end heard the agent speak).
- Not tested by a person yet: a real WhatsApp chat and call, "Talk to Pariti" with a real microphone.
- Waiting: phone calls. A Budapest number is ordered at Zadarma and waits for its document check; the SIP code is written but has not made a call yet.
- Manual: the customer forwards messages to the other side and pastes or forwards the answers.
