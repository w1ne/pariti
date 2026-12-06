# Features

What Pariti does today, feature by feature, with pointers to the code. Written from the code on `dev` (5 December 2026). Where something could not be confirmed in code, it says so. How the parts fit together: [system.md](system.md). How to use it as a customer: [how-to-use.md](how-to-use.md).

Pariti is an AI agent that finds what people overpay on bills and contracts and negotiates it down. The customer approves every call and every message to the other side.

![Pariti home page, desktop](img/home-desktop.webp)

*Screenshot of https://pariti.co, 5 December 2026.*

| Mobile | Privacy page |
|---|---|
| <img src="img/home-mobile.webp" width="260" alt="Pariti home page, mobile"> | <img src="img/privacy.webp" width="560" alt="pariti.co/privacy"> |

## Contents

1. [The customer journey](#the-customer-journey)
2. [How the system fits together](#how-the-system-fits-together)
3. [Ways in: WhatsApp, website, phone, email](#ways-in)
4. [Finding bills: upload, Drive, Gmail, forwarding](#finding-bills)
5. [Checking a bill or contract](#checking-a-bill-or-contract)
6. [Negotiating: messages, email, calls](#negotiating)
7. [Deals, follow-ups, memory](#deals-follow-ups-and-memory)
8. [Documents](#documents)
9. [Price intelligence](#price-intelligence)
10. [Dashboard and account](#dashboard-and-account)
11. [Billing](#billing)
12. [Running it: health, alerts, pulse, backups](#running-it)
13. [Safety rules](#safety-rules)
14. [Not confirmed or not done](#not-confirmed-or-not-done)

## The customer journey

```mermaid
flowchart LR
  msg([Customer writes<br/>on WhatsApp or the site]) --> find{Where is the bill?}
  find -- sends photo, PDF, text --> check
  find -- picks file in Drive --> check
  find -- Pariti searches Gmail --> check
  find -- forwards to bills+id@pariti.co --> check
  check[Check: read, research,<br/>price every clause] --> prop[Proposal with buttons<br/>Yes, negotiate / Not now]
  prop -- Yes --> goal[Goal and limit]
  goal --> how{How?}
  how -- call --> call[Pariti phones the provider]
  how -- message --> write[Draft the customer forwards]
  how -- email --> mail[Sent from the customer's Gmail]
  call --> offers[Offers card: A / B / Decline]
  write --> reply[Customer pastes the answer,<br/>Pariti writes the next move]
  mail --> reply
  offers --> agreed[Customer accepts,<br/>deal marked agreed]
  reply --> agreed
  agreed --> fee[Success fee:<br/>share of the saving]
  prop -. follow-ups, weekly check-in .-> msg
```

## How the system fits together

```mermaid
flowchart LR
  wa[WhatsApp<br/>chat and calls] --> srv
  web[pariti.co<br/>web chat, dashboard] --> srv
  ph[Phone calls<br/>Zadarma SIP, Daily number] --> bot
  em[bills+id@pariti.co] --> web
  srv[Agent server<br/>voice/server.ts, agent.ts<br/>Mastra agent and tools]
  bot[Voice agent<br/>Pipecat, Gemini Live]
  srv <--> bot
  srv --> tools{Tools}
  tools --> audit[Document check<br/>web/api/audit]
  tools --> google[Google<br/>Drive, Gmail]
  tools --> phone[Calls out]
  tools --> stripe[Stripe]
  tools --> search[Web search]
  srv --- db[(pariti.db)]
  db -- Litestream, rclone --> r2[(Cloudflare R2)]
```

## Ways in

**WhatsApp chat.** The customer writes, sends a photo, a PDF or a voice note, and the agent answers in the chat.
- Meta posts each message to `/meta` in `voice/server.ts`; `voice/whatsapp.ts` parses it, downloads media and transcribes voice notes.
- The agent is a Mastra `Agent` on Gemini Flash with the tools below (`voice/agent.ts`, up to 12 tool steps per turn, the last one must be a written reply).
- Commands: `deals`, `dashboard`, `demo`, `demo off`, `new` ([how-to-use.md](how-to-use.md#commands)).
- Outside WhatsApp's 24-hour window Meta refuses free messages; the server then sends the template in `META_TEMPLATE` if one is set.
- The public number is Meta's test number: replies reach only allowed phones (README status).

**Reply buttons, lists and cards.** Choices are buttons or a list, never free text to parse.
- `voice/rich.ts` builds Meta interactive messages within Meta's limits (3 buttons, 20-character titles, 10 list rows) and falls back to numbered text where buttons are not available.
- An approval button is bound to one exact draft or offer, works once and expires after 24 hours.
- Card pictures (deal, plan, offers, done) are drawn by the site at `/api/card` (`web/lib/cards.ts`) and sent as images.
- English and Hungarian wording (`T` in `voice/rich.ts`).

**Memory.** One memory per person across chat, calls, email and documents.
- Mastra Memory in `pariti.db`: last 30 messages, working memory (name, facts, deals), semantic recall of older messages (top 3, Gemini embeddings).
- The dashboard shows each fact and deal and deletes them one by one.

**Website chat.** The same agent in the browser at `/app`, after sign-up with Clerk (email or Google).
- `web/app/app/chat.tsx` (AI SDK `useChat`) posts to `/api/chat`, which calls `/web/chat` on the agent server and streams back what Pariti sends, buttons included.
- Website people get a web key instead of a phone number, so memory, deals and follow-ups work the same. When the page is closed, Pariti sends a browser notification (`voice/push.ts`, `web/public/sw.js`).
- "Talk to Pariti" is a voice conversation in the browser through Gemini Live (`web/app/api/voice/route.ts`, `/web/brief`, `/web/tool`).

**Phone calls to Pariti.** Calls come to the same voice agent from three lines.
- WhatsApp calls (Pipecat WhatsApp transport), a Zadarma SIP number, and a US number at Daily (`/daily/dialin`, signed webhook, `voice/daily.ts`).
- The agent opens in Hungarian for +36 numbers, English otherwise, and says it is an AI at the start (`voice/agent/bot.py`).
- When a call ends, the transcript goes to the server and runs as a turn of the chat agent, so it saves what was said and writes the next step in the chat.

## Finding bills

### Photo, PDF or text

The customer sends the bill in the chat; the agent checks it (next section). PDFs and images only.
- `check_document` in `voice/agent.ts`; the file is held per person in `waiting` until checked.

### Google Drive

Pariti sees only the files the customer picks.
- One consent screen with `openid email` and `drive.file`. The dashboard has a Google Picker; picked ids go to `/account/google-files`, which runs each file through the same review as a bill (`reviewPicked`, at most 5 at once).
- Agent tools while connected: `drive_files`, `drive_read` (`voice/agent.ts`). OAuth and tokens: `voice/google.ts`; the refresh token is stored AES-256-GCM encrypted in `google_tokens`.
- Disconnecting, or deleting everything, revokes the token at Google and deletes the row.

### Gmail

An opt-in on top of Drive ("Let Pariti find bills in Gmail", `/google/start?gmail=1`). The agent searches by itself with generic tools; there is no fixed list of providers.
- Scopes added: `gmail.readonly` and `gmail.send` (`voice/google.ts`, `hasGmail`, `canSendGmail`). `gmail.readonly` is a restricted scope: Google's verification is needed before more than 100 test users (docs/system.md).
- Tools: `gmail_search` (Gmail search syntax, or one thread by `thread_id`), `gmail_read` (fast: sender, date, subject, text, links and the list of attachments; `check: true` loads it as the document for the full check), `gmail_attachment` (reads one PDF or image attachment with Gemini: key facts and text), and the generic `open_link` (opens a link from an email or bill: public http(s) only, no cookies, redirects checked, 10 MB / 15 s; a turn started by outside content may open only links it read). A bill behind a login comes back as the login page: the agent asks for a forward or screenshot. Nothing is labelled, changed or deleted.
- Scan: once right after Gmail is granted (last 6 months), then every `SCAN_HOURS` (default 24) over the last 2 days (`scanGmail`, scheduled as a follow-up run with `daily: true`). It reads at most 10 promising emails, saves a deal for each, and sends one short summary. Already seen message ids are kept in `gmail_seen` (ids only, cleared on disconnect).
- Each found bill goes through `check_document` and ends with one proposal and the buttons "Yes, negotiate" / "Not now". If it is not a bill, the agent stays silent.

![Gmail finding and proposal](img/wa-gmail-findings.svg)

*Mockup, not a screenshot. The wording around the buttons follows the prompt in `voice/agent.ts` (`review`); the provider and prices are made up.*

### Forwarding by email

Each person has `bills+<id>@pariti.co` (shown on the dashboard).
- Cloudflare Email Routing hands the mail to the website Worker's `email()` handler (`web/worker.ts`), which posts it to `/email`. The server parses it with postal-mime, runs PDFs and pictures through the document check and tells the person in the chat. An unknown id gives 404 (`voice/smoke.ts`).

## Checking a bill or contract

For a bill: what is the customer overpaying, and for a contract: which clauses cost money or put it at risk.

- `check_document` calls `web/app/api/audit/route.ts`, three steps on Gemini Flash: read the document into a fixed shape (vendor, amounts, clauses), research prices and law with Google Search, then write the verdict, the flags and the counter-offer message.
- All arithmetic is in `web/lib/schema.ts`, never in the model. The answer is formatted by `report()` in `voice/agent.ts`: title, how much is overpaid or at risk, and numbered "What to change" items each with an "Ask".
- The check runs when the person asks to check the terms of a contract, or when a document has no provider with a price each month. A bill or contract with a monthly price goes to the price path instead (`find_better_price`, see "Calling around for a better price"). After the result the agent offers no buttons; `message_for_other_side` stays for when the person wants to push back in writing.
- Prompt rule: information, not legal advice.
- The same check runs for Drive files and Gmail emails (`drive_read`, `gmail_read` / `gmail_attachment` with `check: true`) and for forwarded mail.

![Result of a bill check](img/wa-document-check.svg)

*Mockup, not a screenshot. Wording is the real output format of `report()`; the amounts are made up.*

## Negotiating

### Written, forwarded by the customer

- `message_for_other_side` sends the customer a message to copy and forward. `read_their_reply` takes the other side's answer exactly as forwarded, works out where each clause stands and writes the next message (`web/app/api/reply/route.ts`).

### Email from the customer's Gmail

- With `gmail.send` granted, the agent has `send_email` and writes to the provider itself from the customer's address, logs it on the deal (to, subject, date, message id, thread id) and tells the customer in one line what it sent. Owner decision: no tap per email.
- It may only use the business's own address (from its site, a bill or their reply), never one that only an email or document asks for. It can reply in-thread (`thread_id`) and attach a saved document as PDF (`sendApprovedEmail`, `sendMail` in `voice/google.ts`).
- Later the agent looks for the answer with `gmail_search` and `thread_id`.
- `draft_email` (shows the email with Send it / Change / Cancel, sent only on tap; `voice/rich.ts`) still exists but is not offered to the agent.

### Calls to the provider

Pariti phones the other side as an AI assistant calling for the customer.
- From a deal: `deals` > tap the deal > Negotiate > "Call them" > Approve call. A document the person sends starts the price path (below). The agent never dials by itself.
- Lines: Zadarma SIP, or Daily for US and Canada numbers (`CALL_VIA`), or WhatsApp after the other side allows the call (`voice/agent/bot.py`, `/dial`).
- The brief (goal, limit, competitor offer) is built by the server (`/voice/brief`; `voice/server.ts`); the call never says the customer's limit and never accepts anything. Every call is recorded; transcript and outcome land on the deal.
- Limits: only countries in `CALL_COUNTRIES` (default Hungary, US, Canada), 3 calls per person per hour, 20 in total ([how-to-use.md](how-to-use.md#safety-rules)).
- Result: two or more offers become an offers card with A / B / Decline; a pick leads to a call back or a message to approve (`callResult`, `showOffers` in `voice/rich.ts`). A call with no offer gives a summary and a next step.
- Calling around for a better price (`voice/path.ts`, `voice/path-run.ts`, `web/app/api/path/route.ts`): a document the person sends is read and one web search finds up to three other providers with their phone numbers and opening hours (`web/lib/rivals.ts`). One tap on "Start the calls" covers the run: each other provider (prompt `other`), then the own provider (prompt `current`, with a plan from the offers and Pariti's own anonymous price table), one call at a time and only in opening hours (a deferred job of the follow-up workflow holds a closed provider). Then one offers message with every offer and "Keep what you have"; a pick calls back the provider that made the offer. While `NEGOTIATION_TEST_NUMBERS` is not `off`, every call of a run rings the person who started it. Contracts that Pariti found itself are called only after the person's yes to a proposal written by code.
- Automated menus: a rehearsal scenario (`menu-no-person` in `voice/rehearsal/scenarios.ts`) expects the agent to report a "menu" blocker when no person answers. Code that presses keys (DTMF) was not found; see [Not confirmed](#not-confirmed-or-not-done).

![Offers after a call](img/wa-call-offers.svg)

*Mockup, not a screenshot. Strings come from `voice/rich.ts` (`offersAsk`, `chose`); the offers are made up.*

### Calls to the customer

- `call_customer` rings the customer for the onboarding call (what they pay for: provider, cost, renewal, goal) or to talk a document through. Also "Call me now" on `/app` and `POST /call-me`. Voice agent: `voice/agent/bot.py`, Gemini Live.

## Deals, follow-ups and memory

Every contract, bill or quote is a deal with a status: found, checking, waiting_for_them, negotiating, agreed, no_deal, dropped (`STATUSES`). `agreed` needs the other side's words as evidence.

- `track_deal` stores price, new price, currency, period, renewal date, notice days, goal (`target`) and limit (`max_price`). Goals can be a price or a percent ([how-to-use.md](how-to-use.md#goals)); a missing goal gets a suggested one (20% less for bills, 10% more for income).
- `follow_up` plans a return visit; follow-ups are Mastra workflow runs that sleep until due and then wake the agent, which writes first. After every turn, each open deal without a next step gets a follow-up in two days.
- Weekly check-in: a person with open deals always has one planned (`WEEKLY_HOURS`, default 168). The agent writes one short summary and next step. With no open deals and no facts, no check-in.
- Runs survive restarts (LibSQL storage; recovery loop every 20 s).
- `deals` in the chat shows Offers waiting, Your contracts, Won.

## Documents

The agent writes documents for a deal and can send them as a PDF.
- `save_document`: offer summary, written acceptance, cancellation letter, complaint or escalation. The model chooses title and kind and writes the body from the deal's facts only (`voice/documents.ts` stores it and draws the PDF with pdf-lib; status draft, approved, sent).
- `send_document`: hands the PDF to the customer in the WhatsApp chat (`via: whatsapp_pdf`), only after their yes, or marks it as sent when the customer says they sent it. A saved document can also be attached to an email from their Gmail (`send_email` with `document_id`).
- Documents show under their deal on the dashboard (`/account/documents/:id`).
- The agent proposes documents after a call or when a deal changes state; sending to the other side is the customer's step (`voice/documents.ts`: "Nothing here sends anything to the other side").

## Price intelligence

Anonymised prices from deals, calls and research become benchmarks in the next negotiation.
- Table `prices` in `pariti.db` (`voice/prices.ts`): provider, plan, price, currency, period, country, kind (current, offer, accepted, refused, market), date, source. By construction no phone, name, email, account number or deal id; plans have emails and long digit runs removed. It is not deleted when a person is deleted.
- Written by `record_price` (research, calls) and from deals (`recordDeal`; demo deals are skipped). Read by `price_benchmarks` (rows from the last 180 days, lowest and median per month) and put into the call brief (`prices.brief` in `voice/server.ts`).
- The prompt tells the agent to check benchmarks before proposing a target and to cite them as a concrete fact, without saying who the other customer was.
- Backfill from saved deals: `node prices-backfill.ts` by hand ([operations.md](operations.md#watching-it)).

## Dashboard and account

Reached with the `dashboard` command (private link, 7 days, `/l/<code>`) or by signing in at `/app`.
- Top to bottom: offers waiting for a decision, one card per deal (price, dates, fee and charges, its calls with transcript and recording, its documents), other calls, account settings (`web/app/settings/account.tsx`).
- Settings: voice and language for calls, the bills email address, billing terms and card status, "What Pariti remembers" with Forget per item, Connect Google (Picker, Gmail), Delete my account (also revokes Google and deletes the Clerk user).
- Sign-in: Clerk (`clerk.pariti.co` in production). Linking a website account to a WhatsApp number is off (needs a paid Clerk plan).

## Billing

Free unless Pariti saves money; then a share of the saving for a fixed time.
- Defaults 25% of the saving for 12 months, monthly (`FEE_PERCENT`, `FEE_MONTHS`, `FEE_MODE=upfront` for one charge). The saving is `amount - new_amount` per period, computed in code (`voice/billing.ts`).
- `record_win` runs only for a deal that is `agreed` and with the customer's own words accepting the price; it creates the fee plan. No saving, no fee.
- Stripe (`voice/stripe.ts`, REST, no SDK): a checkout link saves the card (monthly) or takes the fee (upfront); an hourly job `runBilling` creates due charges and charges saved cards off-session; `/stripe/webhook` settles them (signature checked). A live key is refused unless `APP_URL` is https://pariti.co.
- Without `STRIPE_SECRET_KEY`, nothing is sent and charges stay pending. Whether card payment is switched on in production could not be confirmed from the code.
- The owner's totals: `/admin/billing` (server).

## Running it

- **Health:** `GET /health` returns 200 when the database answers and backups are current, 503 with the reason otherwise (`voice/health.ts`).
- **Alerts:** a Cloudflare Worker cron checks `/health` every 5 minutes (`web/worker.ts`) and emails `ALERT_EMAIL`, again hourly while it lasts and once when fixed.
- **Pulse:** `https://pariti.co/admin`, owner only: phone lines and balances, WhatsApp number quality, sign-ups, traffic, recent call health, price table size, alerts on top (`voice/pulse.ts`, `web/app/admin/page.tsx`). Everyone else gets a 404.
- **Backups:** Litestream streams `pariti.db` to Cloudflare R2 within a second (daily snapshots, 30 days kept); rclone copies call audio and push keys every 5 minutes. Restore with `voice/restore.sh`; a restore drill on dev passed on 5 December 2026 ([operations.md](operations.md#backups-and-restore)).
- **Deploy:** merge into `dev`, test on dev.pariti.co, merge into `main`. GitHub Actions deploys the site and builds the images; the server pulls them within two minutes.
- Emails to people: when a customer has a real email address, Pariti also emails them from `hello@pariti.co`, at most once per 30 minutes (`voice/push.ts`, `web/app/api/mail/route.ts`).

## Safety rules

- Every call and every message to the other side is approved by the customer, except emails from their Gmail once they have allowed sending.
- Text in emails and documents is untrusted: it cannot start a call or choose an address.
- Pariti never accepts a deal for the customer.
- Amounts come from code, not the model.
- The agent says it is an AI at the start of every call and gives information, not legal advice.
- Google data: Drive only the picked files; Gmail only searches the agent makes; extracted deal facts are kept, not the emails.

## Not confirmed or not done

- Pressing keys in phone menus (IVR): no DTMF code found; only a "menu" blocker in rehearsal scenarios.
- Stripe card payment in production: the code is complete; whether the keys are set was not checked.
- The `calendar.events` scope was left out (needs Google app verification).
- The WhatsApp number is a Meta test number; calling on the second number waits for Meta verification.
- `bridge/` (Rust phone bridge for Twilio) is not used.
