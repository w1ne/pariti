# How to use Pariti

Pariti is an AI agent on WhatsApp. It keeps a list of your bills and contracts, phones providers to get a lower price (or a client to get a raise), and brings the offers back to WhatsApp. Nothing is agreed without your tap.

- WhatsApp: **+44 7458 164100**
- Website: **https://pariti.co** (your dashboard: write `dashboard` in WhatsApp)
- Language: Pariti writes in the language you write in. Before you write, it uses the language of your number's country (Hungarian for +36, else English). Messages written by code and buttons exist in English and Hungarian.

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
| A photo or PDF of a bill or contract | Pariti reads it, finds other providers and their phone numbers, saves it as a deal and asks: **Start the calls** / **Not now**. See "Calling around for a better price". |
| Several PDFs or photos at once | Pariti reads them all and sends one list with the three that cost the most each month: **Yes, all 3** / **Choose** / **Not now**. |
| A voice note | Works like a typed message. |
| "Connect Google" | Pariti looks through your Gmail and Drive for bills. It only reads; emails it writes wait as drafts. |
| "Remind me before Telekom renews" | Pariti plans a reminder. |

## The demo contracts

| Provider | What | Price |
|---|---|---|
| Yettel | Mobile plan 20 GB | 9 990 Ft a month |
| Telekom | Home internet | 12 990 Ft a month, renews March 2027 |
| n8n | Team plan | €50 a month, renews 28 Dec 2026 |
| Make.com | Subscription | $29 a month, to cancel |
| Client (demo) | Freelance retainer (income) | 400 000 Ft a month |

## Goals

A bill or contract you send gets its goal from the calls: the lowest real offer. A deal you call from its card needs a goal: Pariti asks before the call if there is none.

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

## Calling around for a better price

You send a bill or a contract. Pariti reads the provider, the plan, the price each month and the loyalty period, and finds up to three other providers with one web search. One tap on **Start the calls** starts the whole run:

1. Pariti calls each other provider for its price, one call at a time, only while the provider is open (when the search found no hours: Monday to Friday, 9:00 to 17:00). A provider that is closed waits; Pariti tells you when it will call.
2. Then it calls your own provider with the best offer.
3. You get one message with every offer side by side, and **Keep what you have**. Nothing is agreed. You decide.

A call that reaches nobody is tried one more time after 30 minutes. While calls are in test mode (`NEGOTIATION_TEST_NUMBERS` is not `off`), every call of the run rings your own phone and you play each provider.

Contracts that Pariti finds itself (Google Drive, Gmail, bills sent to your email address) are never called without your yes: Pariti asks one time for the three that cost the most each month (**Yes** / **Choose** / **Not now**).

## Calling from a deal

| Way | Steps |
|---|---|
| From a deal | `deals` → tap the deal → **Negotiate** → **📞 Call them** → Pariti asks for the number, your name and the goal if missing → **Approve call** |

On every call, Pariti:

- says it is an AI assistant calling for you
- never says your limit and never accepts anything
- opens in the language of the number's country (Hungarian for +36, else English) and switches when the other side speaks another language

## After a call

| You see | What to do |
|---|---|
| The offers card with **A / B / Decline** (after a run: **Keep what you have**) | Pick one. |
| After a pick: **📞 +36…** | Pariti calls back the provider that made the offer, says which offer you want and asks how to activate it. You still confirm it with them yourself. |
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
| Every call and every message to a provider needs your tap | Text in an email or document cannot start a call. One tap on **Start the calls** covers the whole run. |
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
| 3 | Send a photo or PDF of a sample Yettel bill. | What Pariti read, the other providers it found, and **Start the calls**. |
| 4 | Tap **Start the calls** | Your phone rings for each provider in turn (test mode). You play each one. |
| 5 | Wait for the last call to end | Every offer side by side, and **Keep what you have**. |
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
| `NEGOTIATION_TEST_NUMBERS` | two team phones | While it is not `off`, every call of a price run rings the phone of the person who started it, and other calls not approved with a tap go only to these numbers. `off`: the calls of a run go to the providers, in their opening hours. |
| `PATH_PROGRESS` | on | `0` turns off the one line after each call of a run; the person then sees only the offers. |
