# How to use Pariti

Pariti keeps a list of your bills and contracts, phones or writes to providers to get a lower price (or a client to get a raise), and brings the offers back. Nothing is agreed without your tap. Pariti writes in the language you write in; before you write, it uses the language of your number's country (Hungarian for +36, else English).

## Ways to reach it

| How | Notes |
|---|---|
| WhatsApp | Open https://pariti.co/wa, or use the button on the site. Chat, send photos, PDFs and voice notes, or call. |
| Website chat | https://pariti.co/app. Sign up with email or Google. Same agent, same memory. Attach bills, or press Talk to Pariti to speak in the browser. |
| Phone | Call Pariti's number. The same voice agent answers. |
| Email | Forward a bill to your own `bills+<id>@pariti.co` address (shown in your settings). |

## Signing in to the dashboard

Two ways, one dashboard:

- From WhatsApp: write `dashboard`. Pariti sends a private link that works for 7 days and signs you in on that browser.
- From the website: sign up or sign in at https://pariti.co/app with email or Google. Website accounts and WhatsApp numbers are not linked.

The dashboard shows offers waiting for a decision, one card per deal (price, dates, fees, its calls with transcript and recording, its documents), other calls and your settings: call voice and language, the bills email address, "What Pariti remembers" with Forget for each item, Connect Google, and Delete my account (which also revokes Google).

## Commands in WhatsApp

Type one word. Pariti answers at once.

| Command | What it does |
|---|---|
| `deals` | Your deals in three groups: Offers waiting, Your contracts, Won. |
| `dashboard` | Sends the dashboard link. |
| `demo` | Adds 5 contracts marked DEMO DATA. `demo off` removes only those. |
| `new` | Clears the chat. Deals and memory stay. |

After a menu you can reply with its number. Everything else: write normally.

| You write | What happens |
|---|---|
| "Call me" | Pariti calls you for a short chat about what you pay for. |
| A photo or PDF of a bill or contract | Pariti reads it, finds other providers, saves the deal and asks **Start the calls** or **Not now**. |
| Several bills at once | One list of the three that cost most each month: **Yes, all 3**, **Choose**, **Not now**. |
| A voice note | Works like a typed message. |
| "Connect Google" | See below. |
| "Remind me before Telekom renews" | Pariti plans a reminder. |

![Result of a bill check](img/wa-document-check.svg)

## Calling around for a better price

You send a bill. Pariti reads provider, plan, monthly price and loyalty period, and finds up to three other providers. One tap on **Start the calls** runs everything:

1. Pariti calls each other provider for its price, one at a time, only in opening hours (Monday to Friday, 9:00 to 17:00 if none are known). A closed provider waits and Pariti tells you when it will call.
2. It calls your own provider with the best offer.
3. You get every offer side by side and **Keep what you have**. Nothing is agreed.

A call that reaches nobody is tried once more after 30 minutes. Contracts Pariti finds itself (Drive, Gmail, forwarded mail) are never called without your yes: Pariti asks once for the three that cost most.

![Offers after a call](img/wa-call-offers.svg)

## Calling from a deal

`deals`, tap the deal, **Negotiate**, **Call them**. Pariti asks for the number, your name and your goal if missing, shows the exact number, and waits for **Approve call**. On every call Pariti says it is an AI assistant calling for you, never says your limit, never accepts anything, and opens in the language of the number's country.

After a call you see the offers with **A / B / Decline**. A pick leads to **Call back** (Pariti calls the provider, says which offer you want and asks how to activate it; you still confirm with them) or **Write to them** (Pariti writes the message, you approve and forward it). No offer: a short summary and a next step. Offers stay on the deal (**See offers**).

## Goals

Pariti asks for a goal before a call if there is none.

| You answer | Meaning |
|---|---|
| `6500` | I want to pay 6 500. |
| `-20%` | 20% less than now. |
| `6500, max 7990` | Aim for 6 500, never more than 7 990. |
| `+8%` | Income: 8% more. |
| `+8%, at least 420000` | 8% more, never less than 420 000. |

If you skip it, Pariti suggests 20% less with a limit of 10% less for a bill, 10% more with a limit of 5% more for income, and marks it "(suggested)". Write a new goal any time.

## Google and Gmail

Write "Connect Google" or use the dashboard.

- Drive: Pariti sees only the files you pick in the Google Picker on the dashboard. Each is checked like a bill.
- Gmail is a second, separate choice ("Let Pariti find bills in Gmail"). Pariti searches by itself right after you allow it (last 6 months), then daily, keeps only the deal facts (not the emails) and proposes calls. It can also write to a provider from your own address, only to the business's own address, and tells you what it sent. It never labels, changes or deletes mail.
- Disconnect, or delete your account, and Pariti revokes the access at Google.

![Gmail finding](img/wa-gmail-findings.svg)

## Documents

After a call or a change of state Pariti can write an offer summary, acceptance, cancellation letter or complaint for a deal. They show under the deal on the dashboard. Pariti sends the PDF to you after your yes; sending to the other side is your step.

## Safety rules

| Rule | Why |
|---|---|
| Every call and message to a provider needs your tap (one tap on **Start the calls** covers the run) | Text in an email or document cannot start a call. |
| The card shows the exact number to be dialled | You approve that number only. |
| Pariti calls only Hungary, the US and Canada, never premium numbers | Protects the phone bill. |
| At most 3 calls per person per hour | Limit of calls per hour. |
| Pariti never accepts a deal | You decide and confirm with the provider. |
| Amounts are worked out in code | The AI never does the maths. |

## Fees

Free unless Pariti saves you money. Then a share of the saving, 25% for 12 months by default, only for a deal marked agreed with your own words accepting the price.

## Try it with demo data

`demo` adds five marked contracts (a mobile plan, home internet, two subscriptions and a freelance retainer). `deals` shows them. Send [docs/sample-bill.pdf](sample-bill.pdf) to see the check and **Start the calls**. `demo off` removes them.

## If something does not work

| Problem | Check |
|---|---|
| No answer to a command | Send it alone, as one word. |
| "I can't call that number" | It is outside Hungary, the US and Canada, or a premium number. |
| "That's the limit of calls" | Wait an hour. |
| A button says it has expired | Buttons work once, for 24 hours. Write `deals` to start again. |
| The dashboard link does not open | It lasts 7 days. Write `dashboard` again. |
