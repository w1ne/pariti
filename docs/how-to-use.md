# How to use Pariti

Pariti is an AI agent on WhatsApp. It keeps a list of your bills and contracts, phones providers to get a lower price (or a client to get a raise), and brings the offers back to WhatsApp. Nothing is agreed without your tap.

- WhatsApp: **+1 555 653 0920**
- Website: **https://pariti.co** (your dashboard: write `dashboard` in WhatsApp)
- Everything is in English.

## Commands

Type one word. Pariti answers at once.

| Command | What it does |
|---|---|
| `deals` | Shows your deals in three groups: Offers waiting, Your contracts, Won. The last row opens your dashboard. |
| `dashboard` | Sends a private sign-in link to pariti.co. It works for 7 days. |
| `demo` | Adds 5 demo contracts, marked DEMO DATA. |
| `demo off` | Removes only the demo contracts. |
| `new` | Clears the chat. Your deals and memory stay. |

After a menu you can also reply with a number, like `2`.

For everything else, just write normally. Examples:

| You write | What happens |
|---|---|
| "Call me" | Pariti calls you for a 3-minute chat about what you pay for. |
| A photo or PDF of a bill | Pariti reads it, saves it as a deal and asks for your goal. |
| A voice note | Works like a typed message. |
| "Connect Google" | Pariti looks through your Gmail and Drive for bills. It only reads; emails it writes wait as drafts. |
| "Remind me before Telekom renews" | Pariti plans a reminder. |
| "Call +36 1 234 5678 for me. I'm Anna. Yettel 20GB, 9990 Ft, loyalty ended. One offers 5990. Aim 6500, max 7990." | Pariti prepares a call with the retention script. See "Calling a provider". |

## The demo contracts

| Provider | What | Price |
|---|---|---|
| Yettel | Mobile plan 20 GB | 9 990 Ft a month |
| Telekom | Home internet | 12 990 Ft a month, renews March 2027 |
| n8n | Team plan | €50 a month, renews 28 Dec 2026 |
| Make.com | Subscription | $29 a month, to cancel |
| Client (demo) | Freelance retainer (income) | 400 000 Ft a month |

## Goals

Every deal needs a goal before Pariti negotiates it. Pariti asks when you add a bill, and again before a call if there is still none.

| You answer | Meaning |
|---|---|
| `6500` | I want to pay 6 500. |
| `-20%` | 20% less than now. |
| `6500, max 7990` | Aim for 6 500, never more than 7 990. |
| `+8%` | For income (a client): 8% more. |
| `+8%, at least 420000` | 8% more, never less than 420 000. |

If you skip the question, tap **Use -20%** (or **Use +10%** for income). If you ignore it, Pariti uses the usual goal the next time and tells you:

| Deal type | Suggested goal | Suggested limit |
|---|---|---|
| A bill | 20% less | 10% less |
| Income | 10% more | 5% more |

The deal card shows "Your goal", with "(suggested)" if Pariti chose it. Write a new goal any time to change it.

## Calling a provider

There are two ways to start a call.

| Way | Steps |
|---|---|
| From a deal | `deals` → tap the deal → **Negotiate** → **📞 Call them** → Pariti asks for the number, your name and the goal if missing → **Approve call** |
| From a message | Write the call message (example above) → Pariti shows a card with the number and prices → tap **📞 +36…** |

On every call, Pariti:

- says it is an AI assistant calling for you
- asks for your goal price
- never says your limit and never accepts anything
- speaks only English

The two ways differ a little:

| | From a deal | From a message (the retention script) |
|---|---|---|
| Needs | The deal's price and goal | Current price, competitor and its price, goal, limit |
| After a "no" | Asks what would make it possible, then who can decide | Says you are thinking of switching and asks for the retention team's best offer |
| Pushes back | Once or twice | At least two counter-requests before wrapping up |
| Checks each offer | Price and date in writing | Permanent or temporary, new contract or not, start date |

For the demo, use the message way: it is the full retention script.

## After a call

| You see | What to do |
|---|---|
| The offers card with **A / B / Decline** | Pick one. |
| After a pick: **📞 +36…** | Pariti calls back, says which offer you want and asks how to activate it. You still confirm it with them yourself. |
| After a pick: **✉️ Write to them** | Pariti writes the message. Tap **Approve** and forward it. |
| No offer | You get a short summary and Pariti suggests the next step. |

Offers stay on the deal. Later, `deals` → tap the deal → **See offers** shows them again.

## Cards

Pariti sends pictures in WhatsApp:

| Card | When |
|---|---|
| Deal | You tap a deal. Price, renewal, goal, next step. |
| Plan | Before a call. Now, aim and limit. |
| Offers | After a call. Every offer side by side, the best one marked. |
| Done | When a deal is won. The saving per year. |

## Safety rules

| Rule | Why |
|---|---|
| Every call and every message to a provider needs your tap | Text in an email or document cannot start a call. |
| The card shows the exact number to be dialled | You approve that number, nothing else. |
| Pariti calls only Hungary, the US and Canada | No premium-rate or Caribbean +1 numbers. |
| At most 3 calls per person per hour (20 in total) | Protects the phone bill. |
| Pariti never accepts a deal | You decide, and you confirm with the provider. |
| Amounts are worked out in code | The AI never does the maths. |

## Demo-day script

| Step | You do | The audience sees |
|---|---|---|
| 1 | `demo` | 5 demo contracts are added. |
| 2 | `deals` → tap Yettel | The deal card. Goal: not set yet. |
| 3 | Write: "Call +36 … for me. I'm Anna. Yettel 20GB, 9990 Ft, loyalty ended. One offers 5990. Aim 6500, max 7990." Use the phone number of the teammate playing Yettel. | The call card with the number and prices. |
| 4 | Tap **📞 +36…** | The phone rings. Pariti negotiates with the retention script. |
| 5 | Wait for the call to end | The offers card with A / B. |
| 6 | Tap **A** → **📞 Call back** | Pariti calls back to accept. |
| 7 | `dashboard` | The same deals and offers on pariti.co. |

## If something does not work

| Problem | Check |
|---|---|
| No answer to a command | Write it alone, one word, like `deals`. |
| `demo` does nothing | The server has `DEMO_COMMAND=0`. Remove it. |
| The call does not start | pariti.co/admin → Lines: the SIP line must say "configured". |
| "I can't call that number" | It is outside Hungary, the US and Canada, or a premium number. |
| "That's the limit of calls" | Wait an hour. |
| A button says it has expired | Buttons work once and for 24 hours. Write `deals` to start again. |

## Server settings (for whoever runs the server)

| Setting | Default | What it does |
|---|---|---|
| `DEMO_COMMAND` | on | `0` turns off the `demo` command. |
| `CALL_COUNTRIES` | `36,1` | Country codes Pariti may call. |
| `SIP_USER`, `SIP_PASSWORD` | not set | The phone line. Needed for calls to Hungary. |
| `NEGOTIATION_TEST_NUMBERS` | two team phones | Calls the AI starts from a checked document go only to these. Calls you approve on a card (from a deal or a message) are not affected. |
