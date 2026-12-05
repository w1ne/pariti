# The retention script call (`call_provider`)

Pariti phones the customer's own provider and asks for a lower monthly price, following the team's retention script
(`retentionScript` in `web/lib/negotiator.ts`). No document is needed: the numbers come from the WhatsApp chat.

## How it starts

Write to Pariti on WhatsApp, for example:

> Call +36 1 234 5678 for me. I'm Anna. Yettel 20GB mobile plan, 9990 Ft a month, loyalty already ended.
> One offers the same for 5990. Aim for 6500, I'd still take 7990 at most. Call now.

1. The chat agent (`voice/agent.ts`) reads the values and calls the `call_provider` tool. It asks for any value that is missing,
   one at a time, and repeats the numbers back before calling unless you said "call now".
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

The call opens in Hungarian for +36 numbers and in English otherwise; say "in English" in the chat to override.

## Before calling a number outside the team

- `NEGOTIATION_TEST_NUMBERS` (server env) redirects every negotiation call to the first test phone unless the number is
  on the list. For the demo, add the demo phones to the list, or set it to `off`.
- A +36 number needs the SIP line (`SIP_USER`, `SIP_PASSWORD`). Daily dials only US and Canada numbers unless Daily turns on
  international dial-out for the account.

## Rehearse without a phone

```
cd voice
node --env-file=.env rehearsal/run.ts retention-script retention-discount-trap   # Gemini Live against a simulated Yettel agent
node --env-file=.env rehearsal/run.ts --interactive retention-script            # you play the Yettel agent by typing
```

Each run checks that the agent never says the walkaway price and that every offer ends up in the report.
