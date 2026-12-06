# System design

How Pariti is built. How to run, deploy and recover it: [operations.md](operations.md). Developing and testing: [development.md](development.md).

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
  srv -- Drive files they pick --> gdrive[Google Drive]
  srv -- bill searches, read-only, if they opt in --> gmail[Gmail]
  bot --> live
  web -- voice in the browser --> live
  clerk[Clerk<br/>sign-in, clerk.pariti.co]
  r2[(Cloudflare R2<br/>pariti-backups)]
  db[(pariti.db<br/>LibSQL + call audio)]
  web -- sign-in --> clerk
  srv -- users, sign-in links --> clerk
  srv --- db
  db -- Litestream, rclone --> r2
  srv -- /api/mail --> web
  web -- email to people --> user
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

## The parts

- `web/`: the site, on Cloudflare Workers.
  - `public/index.html`: the landing page, the designer's HTML file served unchanged (a rewrite in `next.config.ts` maps `/` to it). To update it, replace the file with a new export.
  - `app/api/audit/route.ts`: three steps on Gemini Flash. Read the document into a fixed shape, research prices and law with Google Search, then write the verdicts and the messages.
  - `app/api/reply/route.ts`: reads the other side's answer and writes the next move.
  - `app/api/voice/route.ts` and `app/talk.tsx`: "Talk to Pariti". The server hands the browser a single-use pass, and the browser talks to Gemini Live directly.
  - `lib/schema.ts`: the data shapes and all arithmetic. The model never adds up money.
- `voice/agent.ts`: the chat agent, built on [Mastra](https://mastra.ai). Our own code is the prompt and Pariti's own tools; the rest is the framework.
  - Mastra `Agent` on Gemini Flash (AI SDK Google provider, `GEMINI_TEXT_MODEL`). Up to 12 tool steps per turn; the last step must be a written reply.
  - Mastra `Memory` in a LibSQL file (`voice/.data/pariti.db`, the Docker volume). One thread per phone number (last 30 messages) and resource-scoped working memory per person: name, lasting facts, and their deals (what, other side, cost, renewal, status from a fixed set: found, checking, waiting_for_them, negotiating, agreed, no_deal, dropped; `agreed` needs the other side's words as evidence). Settings, the checked document and the Google address sit in the thread's metadata.
  - Pariti's tools (Mastra `createTool`): `track_deal`, `follow_up`, `check_document`, `message_for_other_side`, `read_their_reply`, `call_customer`, `find_better_price` (the price path, `voice/path.ts`). `check_document` and `read_their_reply` call the website's routes, so chat and site give the same result.
  - Google (`voice/google.ts`, `google-auth-library`): one Google consent screen branded Pariti with the scopes `openid email` and `drive.file`. Gmail is a separate opt-in ("Let Pariti find bills in Gmail", `/google/start?gmail=1`, the signed `state` kind ends in `m`): it adds `gmail.readonly` and `gmail.send` on top (`include_granted_scopes`), and the union of granted scopes is stored in `google_tokens.scopes` (`hasGmail`, `canSendGmail`; people who granted only read access before sending existed see the button again). `gmail.readonly` is a restricted scope: production needs Google's OAuth verification and security assessment before more than 100 test users can use it. `drive.file` means Pariti sees only the files the person picks in the Google Picker on their dashboard (or files Pariti made). Sign-in: `/google/start` redirects to Google; Google returns to `APP_URL/api/google/callback` (a website route that redirects to the server's `/google/callback` with the same query), where the signed `state` is checked and the code exchanged. The refresh token is kept AES-256-GCM encrypted in the `google_tokens` table of `pariti.db` (key from `GOOGLE_TOKEN_KEY`, else derived from `VOICE_SECRET`). Disconnecting, or deleting everything, revokes the token at Google and deletes the row. Tools for the agent, only while connected: `drive_files` (the picked files), `drive_read` (check one as their document). Only while Gmail is granted: `gmail_search` (read-only search, returns sender, subject, date) `gmail_read` (one email plainly: text, links, attachments; `check: true` loads it as the document) and `gmail_attachment` (one PDF/image attachment read by Gemini). `open_link` (`voice/open.ts`, all chats): a GET of a public http(s) link without cookies or credentials; private, loopback, link-local and the server's own hosts are refused, at each redirect hop (at most 5) and at connect time; 10 MB and 15 s caps; in turns started by outside content only links that appeared in an email or page it read. Nothing is ever labelled, changed or deleted. Sending (`sendMail`, a UTF-8 MIME message with optional PDF attachment, in-thread with `threadId`/`In-Reply-To`) is possible only through the approval below. The dashboard's Picker button posts the picked ids to `/account/google-files`, which runs each file through the same review as a bill. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and for the site `NEXT_PUBLIC_GOOGLE_PICKER_KEY`, `NEXT_PUBLIC_GOOGLE_APP_ID`. Calendar (`calendar.events`) was left out: it needs Google's app verification, without which people see an "unverified app" warning. It can return after verification.
  - Memory: Mastra Memory per person: the last 30 messages, resource-scoped working memory (name, facts, deals) shared by chat, calls, email and documents, and semantic recall (`LibSQLVector` in the same file, Gemini `gemini-embedding-001` embeddings, top 3 older matches). The dashboard shows facts and deals and deletes each one.
  - Picked bills: each file picked in Drive is loaded as the document; the agent runs `check_document` quietly and saves the deal, and code reads the facts of a contract paid each month (`noteFound` in `voice/path-run.ts`). After the last file, code sends one proposal of calls for the three most expensive found contracts (`voice/path.ts`). Not a bill: it stays silent. Emails from their Gmail: while `gmail.send` is granted, the agent has `send_email` (voice/agent.ts) and emails providers itself from the customer's address (owner's choice: no tap per email), then tells the customer what it sent; it may not use an address that only untrusted content asks for. `draft_email` (tap to send, voice/rich.ts) still exists but is not offered to the agent. Each sent email is logged on the deal (`emails`: to, subject, date, Gmail message id, thread id); at follow-ups the agent looks for the answer with `gmail_search` and `thread_id`. Gmail bill search (`scanGmail` in `voice/agent.ts`): one agent turn, once right after Gmail is granted (the last 6 months; the person first gets a short "looking through your email" message) and then daily (`SCAN_HOURS`, the last 2 days). The agent picks its own searches with its generic tools (`gmail_search`, which marks messages already read as `seen` from the `gmail_seen(owner, message_id)` table; `gmail_read`, `gmail_attachment` and `open_link` to get the amount from the newest bill per provider; `track_deal`), personal or business, any language, then sends one short summary; code then sends the one proposal of calls for found contracts (`voice/path.ts`). Only the extracted deal facts are kept, not the emails. Old follow-up runs with `scan: true` (from the earlier Gmail scan) end without doing anything.
  - Weekly check-in: a person with open deals always has one planned run of the same `follow-up` workflow with `weekly: true` (every `WEEKLY_HOURS`, default 168). It wakes the agent with their open deals; the agent writes one short summary and next step on WhatsApp, and the next check-in is planned. Nothing open: no check-in.
  - Onboarding call: onboarding happens in the WhatsApp chat itself (name, then each bill: provider, cost, renewal; voice notes work, Gemini transcribes them). Pariti offers the call early ("call me", the call button, or "Call me now" on `/app`). The voice agent interviews them (phone, internet, energy, insurance, rent, subscriptions: provider, cost, renewal, goal) and saves each with `track_deal` and `remember`. When the call ends, whoever hung up, `bot.py` sends the transcript to the server, which runs it as a turn of the chat agent: it saves anything missed into working memory and deals and writes the next step on WhatsApp. The chat continues from there.
  - Follow-ups are Mastra workflow runs: `follow-up` sleeps until the time is due (`sleepUntil`), then runs the agent with "[Your own follow-up is due: …]" and sends its answer on WhatsApp. `follow_up` starts a run; a new one for the same deal cancels the old. After every turn an output processor plans a follow-up in two days for each open deal that has none, so no deal is left without a next step.
  - Durability: runs are stored in the LibSQL file. On start the server calls `startWorkers()` and `restartAllActiveWorkflowRuns()`; Mastra's recovery loop (every 20 s) restarts a sleeping run once the lease of the stopped process has expired (15 s), and the run fires at its time, or at once if that time passed while the server was down. Tested by stopping a process with a sleeping run and starting another. One server process per LibSQL file: Mastra's in-process event bus does not support several instances on one store. Chats kept by the old agent in `chats.json` are not imported.
- `voice/whatsapp.ts`: channel glue: Meta webhook parsing and sending, media download, voice note transcription, the email ingest, the settings link and the Google sign-in hand-off. Outside WhatsApp's 24-hour window Meta refuses free messages (error 131047, reported on the webhook as a failed status): the server then sends the template in `META_TEMPLATE` and logs it; without one it logs that the message was not delivered.
- `voice/server.ts`: the HTTP server, [Hono](https://hono.dev) on Node: `/meta`, `/settings`, `/account`, `/google/*`, `/voice/brief` and `/voice/tool` for the voice agent, `/call-me`, `/email`. Mastra's own server routes were not used: its server adapter also mounts Mastra's built-in `/api/agents`, `/api/memory` and `/api/workflows` routes, which would expose everyone's memory without our own auth. With `DEV_URL` and `DEV_NUMBERS` set, production forwards Meta events of tester numbers to the dev server (shared number, see docs/development.md).
- `voice/agent/bot.py`: the voice agent, built on [Pipecat](https://github.com/pipecat-ai/pipecat).
  - Pipecat's WhatsApp transport answers the call and carries the audio. Gemini Live listens and speaks.
  - It holds no logic of its own. At the start of a call it asks the server for the caller's brief (instructions, memory and deals from Mastra, document findings, tools as JSON schemas). It passes every tool call back to the server, which runs the same Mastra tools as the chat.
  - It opens in Hungarian for +36 numbers and in English for others, then follows the caller.
  - It also places calls on WhatsApp (`/dial`): the server first asks the other side "may Pariti call you?", and rings them when they tap allow. Meta permits that request only after they wrote to the number in the last 24 hours.
- Phone line: with a SIP account (`SIP_USER`, `SIP_PASSWORD`, Zadarma by default) the same voice agent answers calls to the number and places calls from it, through Pipecat's SIP transport. The agent then rings the other side on the phone instead of asking on WhatsApp.
- Daily phone number (daily.co, `DAILY_API_KEY`, `DAILY_PHONE_NUMBER`): a US number bought from Daily, answered and dialled through Pipecat's Daily transport, one private Daily room per call (deleted when the call ends, which hangs up the phone).
  - Calls in: Daily's pinless dial-in posts the caller's number and the held call's ids to `/daily/dialin`. The server checks the `X-Pinless-Signature` HMAC (secret derived from `DAILY_API_KEY`, or `DAILY_DIALIN_HMAC`), passes tester callers (`DEV_NUMBERS`) to dev, and hands the call to the voice agent. It fetches the caller's brief, creates the room, joins, and Pipecat puts the call through (`pinlessCallUpdate`). Same brief, tools and hang-up transcript as SIP and WhatsApp calls.
  - Calls out: `/dial` with `via: phone` uses Daily when there is no SIP account or `CALL_VIA=daily`: a room with dial-out on, then `start_dialout` to the number with our number as caller ID; the agent speaks once they answer. Daily rings only US and Canada numbers until Daily turns on international dial-out for the account; a refused call is reported back, and the person hears about it on WhatsApp.
  - `voice/agent/daily_setup.py`: shows our numbers and the dial-in config, lists and buys numbers, and points the number's dial-in at a URL. Changes need `--yes`.
- `bridge/`: an earlier Rust phone bridge for Twilio, not used. See `bridge/README.md`.
- Settings page (`web/app/settings`): write “dashboard” to Pariti on WhatsApp and it sends a private link, signed with `VOICE_SECRET` and valid for 7 days. There the person picks the call voice and language, sees what Pariti remembers and the conversation, forgets single facts or deletes everything.
- Website account (`web/app/app`, [Clerk](https://clerk.com)): production uses Clerk's production instance on `clerk.pariti.co` (sign-in with email or Google, Google OAuth client in the Google Cloud project `pariti-516813`); dev and local use Clerk's development instance. Two kinds of people:
  - WhatsApp people: on first contact the server finds or creates a Clerk user for the number (Backend API, `external_id` = the phone digits, placeholder email `<digits>@whatsapp.pariti.co`, no password). Writing "dashboard" (or the agent's `send_dashboard_link` tool) sends a short link (`/l/<code>`, 7 days) that signs them in with a one-use Clerk sign-in token (`/app/welcome?ticket=…`, `signIn.ticket`).
  - Website people: sign up on `/app` with email or Google. The server gives them a web key (`0` and 14 digits) as the Clerk user's `external_id`, used everywhere a phone number would be.
  - The website sends the Clerk user id with `VOICE_SECRET`; the server reads the person from the user's `external_id`. Deleting everything also deletes the Clerk user. Linking a website account to a WhatsApp number needs Clerk phone numbers (a paid Clerk plan) and is off.
- Email to people (`web/app/api/mail/route.ts`, Cloudflare Email Service): when Pariti writes to someone whose Clerk account has a real email address, the server (`voice/push.ts`) also emails them from `hello@pariti.co`, at most once per 30 minutes, through the Worker's `send_email` binding. Only the server may call it (`VOICE_SECRET`).
- `voice/plain.ts`, `web/lib/plain.ts`: plain-language rules for everything a customer reads or hears, adapted from [SimpleEnglish](https://github.com/AminBlg/SimpleEnglish) (MIT).

## Where data lives

| Data | Store | Backup |
|---|---|---|
| Conversations, working memory (facts, deals), semantic recall vectors, follow-up workflow runs, calls, fee plans and charges, short links | One LibSQL/SQLite file, `pariti.db`, in the server's Docker volume (`DATA_DIR`) | Litestream streams every write to Cloudflare R2 (`pariti-backups/<prod or dev>/db`) within a second; daily snapshots, 30 days kept |
| Call audio (`calls/<id>.ogg`), browser-push keys (`web-push.json`) | Files next to `pariti.db` | rclone copies them to R2 (`pariti-backups/<prod or dev>/files`) every 5 minutes |
| Sign-in accounts (email, Google, the `external_id` link to a person) | Clerk | Clerk |
| Prices (provider, plan, price, currency, period, country, kind, date, source): anonymised, no phone, name, email, account or deal id; not deleted with a person | The `prices` table in `pariti.db` (`voice/prices.ts`) | Same as `pariti.db` |
| Google connection (refresh token, encrypted; address) | The `google_tokens` table in `pariti.db` | Same as `pariti.db` |
| Website | Stateless Cloudflare Worker; it keeps no user data | Git |

One server process owns `pariti.db` (Mastra's event bus is in-process). This is deliberate: one SQLite file on local disk is fast and simple at this size, and Litestream gives point-in-time recovery without a database server. Restoring is `voice/restore.sh` ([operations.md](operations.md#backups-and-restore)).

## Rules the agent keeps

- Amounts come from code and tool results, never from the model's own arithmetic.
- It writes to the customer. The customer sends messages to the other side.
- It says it is an AI at the start of every call.
- It gives information, not legal advice, and promises no result.
