# The retention script call (removed)

The chat tool `call_provider` and its approval card are gone. A price call to the customer's own provider now has one way: the price path.

1. The person sends a bill or a contract in the chat. `find_better_price` (`voice/agent.ts`, `voice/path-run.ts`) reads the facts and finds other providers on the website (`web/app/api/path/route.ts`).
2. One tap on **Start the calls** starts the run (`voice/path.ts`): each other provider with the prompt `other`, then the own provider with the prompt `current` and a plan from their offers (`planCurrent` in `web/lib/path.ts`). The /talk test page builds the same calls (`web/app/(site)/talk/provider-call.tsx`).
3. Every offer comes back side by side. A pick calls back the provider that made it (prompt `accept`).

While `NEGOTIATION_TEST_NUMBERS` is not `off`, every call of a run rings the phone of the person who started it. Rehearse the call to the own provider with `node --env-file=.env rehearsal/run.ts current-negotiation` in `voice/`.
