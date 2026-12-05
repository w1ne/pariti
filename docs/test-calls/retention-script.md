# The retention script call (`call_provider`)

Pariti phones the customer's own provider and asks for a lower monthly price. The call runs the same prompt as every call to the customer's own provider (`current` in `web/lib/negotiator.ts`); `retentionNegotiation` turns the numbers of the chat into the plan of the call. No document is needed: the numbers come from the WhatsApp chat.

## How it starts

Write to Pariti on WhatsApp, for example:

> Call +36 1 234 5678 for me. I'm Anna. Yettel 20GB mobile plan, 9990 Ft a month, loyalty already ended.
> One offers the same for 5990. Aim for 6500, I'd still take 7990 at most. Call now.

1. The chat agent (`voice/agent.ts`) reads the values and calls the `call_provider` tool. It asks for any value that is missing,
   one at a time. The tool does not dial: it sends a card with the number and prices and an **Approve call** button
   (`askRetentionCall` in `voice/rich.ts`). Only the customer's tap starts the call, so text in an email or document cannot.
2. `retentionProblem` checks the numbers (the goal is below the current price, the walkaway is between the goal and the current price).
3. `voice/server.ts` builds the call prompt with `callInstructions` and sends it to the voice agent (`voice/agent/bot.py`), which dials.
4. When the call ends, every offer (price, permanent or temporary, loyalty months) is listed in the WhatsApp chat (`offersText`).

| Value | Example | Spoken on the call? |
|---|---|---|
| customer_name | Anna | yes |
| provider | Yettel | yes |
| current_plan, current_price | 20GB mobile plan, 9990 | yes |
| loyalty_end | already ended | used for the leaving rule |
| competitor, competitor_price | One, 5990 | yes |
| target_price | 6500 | yes |
| walkaway_price | 7990 | **never** |

The walkaway price is not in the prompt of the call.

The call opens in Hungarian for +36 numbers and in English otherwise; say "in English" in the chat to override. When the other side speaks another language, the caller goes on in that language.

## Which numbers it calls

- Any number the customer approves with the tap. The `NEGOTIATION_TEST_NUMBERS` test lock does not apply to an approved
  `call_provider` call; it still applies to the document call (`call_other_side`).
- Only countries in `CALL_COUNTRIES` (default `36,1`: Hungary, US and Canada), never +1 Caribbean numbers, premium-rate
  or special numbers (`voice/numbers.ts`), and at most 3 calls per person and 20 in total per hour (`callAllowed`, kept in memory).
- Numbers outside the US and Canada go over the SIP line whenever `SIP_USER` is set, even with `CALL_VIA=daily`
  (`phone_line` in `voice/agent/phone.py`): Daily dials only +1 numbers. Check the line on the site's `/admin` page.

## Rehearse without a phone

```
cd voice
node --env-file=.env rehearsal/run.ts retention-script retention-discount-trap   # Gemini Live against a simulated Yettel agent
node --env-file=.env rehearsal/run.ts --interactive retention-script            # you play the Yettel agent by typing
```

Each run checks that the agent never says the walkaway price and that every offer ends up in the report.

## Deals in WhatsApp

- Write *deals*, or ask in your own words:
  a list with **Offers waiting**, **Your contracts** and **Won**, and a row that sends the pariti.co dashboard link.
- Tap a deal: its card. With offers it has **See offers**: the offers card and buttons A / B / Decline.
- Pick an offer: **📞 Call back** (Pariti calls the provider, says which offer the customer wants and asks how to activate it;
  the customer still confirms it personally) or **✉️ Write to them** (a message to approve).
- A `call_provider` call is saved as a deal, so its offers come back as the offers card and stay on the deal (`Deal.offers`).
- The dashboard (pariti.co/app) shows the same offers and wins, with a link back to WhatsApp to choose.

## Commands

Code answers these at once, one word each. Everything else is read by the AI.

| Command | What it does |
|---|---|
| `deals` | Your deals: offers waiting, contracts, won, and the dashboard row |
| `dashboard` | A private sign-in link to pariti.co (7 days) |
| `demo` / `demo off` | Load or remove five clearly marked demo deals (Yettel, Telekom, n8n, Make.com, a client). Off on a server with `DEMO_COMMAND=0` |
| `new` | Clear the conversation; deals and memory stay |

## Goals

Every deal has a goal before Pariti negotiates it: the price you want (or, for income, what you want to earn) and your limit.

- When a bill or contract is added, Pariti asks for the goal at once (`track_deal` tells the agent when it is missing).
- Before a call from the deal card, code asks for it if it is still missing. Answer with a price (`6500`), a percent
  (`-20%`, or `+8%` for income) and optionally a limit (`6500, max 7990`, `+8%, at least 420000`). Percents are worked
  out in code (`parseGoal` in `voice/numbers.ts`); a goal that goes the wrong way is refused.
- The deal card shows "Your goal" and the limit, or "Goal: not set yet". The call asks for the goal price, never for "something lower".
- Skipped: the goal question has a **Use -20%** button (income: **Use +10%**). If they ignore it and go to call again,
  Pariti uses the suggested goal (`defaultGoal`: bills -20%, limit -10%; income +10%, at least +5%), says so, and the card
  marks it "(suggested)". In the chat, the agent saves the same numbers when they skip the question or say they don't know.
