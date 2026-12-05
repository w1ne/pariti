# Product direction (December 2026)

Pariti is a personal negotiation agent for freelancers, small businesses and consumers. It finds opportunities to reduce costs, researches alternatives, negotiates through email and voice with user approval, and verifies the outcome. Start with supplier quotations and renewals; expand only after proving value. Do not become a generic email assistant.

## Competitive research

| Benchmark | What to study | Our proposed advantage |
|---|---|---|
| [Pactum](https://pactum.com) | Supplier negotiations and commercial policies | Self-service for individuals and SMBs |
| [Nibble](https://nibbletechnology.com) | Quote challenges and measurable outcomes | Persistent email and voice cases |
| [Rocket Money](https://www.rocketmoney.com) | Bill negotiation and proactive discovery | Supplier quotes and multi-term negotiation |
| [Vertice](https://vertice.one) | Renewal negotiation | Beyond software procurement |
| [BargIQ](https://bargiq.com) | Personal negotiation workflows | Evidence-backed execution and follow-up |

These are research hypotheses, not verified competitive advantages. Review actual product demos, onboarding, pricing, channels, approval controls, savings methodology and customer evidence. Record source URLs, dates, gaps and reproducible benchmark scenarios. Include adjacent refund, dispute and car-buying agents. Recheck naming conflicts with Haggl before brand investment.

## Negotiation intelligence

Implement original, versioned playbooks rather than copying book text or relying on a single system prompt.

- Chris Voss, *Never Split the Difference* (2016): listen, reflect key points, acknowledge apparent concerns as hypotheses, ask open how/what questions, clarify objections and confirm understanding. Use decreasing concessions only when commercially justified. Never invent leverage or treat a conversational yes as a binding commitment. [Author training](https://www.blackswanltd.com/).
- Fisher, Ury and Patton, *Getting to Yes* (2011 edition): identify interests, develop mutual gains, use objective market criteria and establish BATNA (best alternative to a negotiated agreement). [Harvard Program on Negotiation](https://www.pon.harvard.edu/daily/negotiation-skills-daily/six-guidelines-for-getting-to-yes/).
- Deepak Malhotra and Max Bazerman, *Negotiation Genius* (2007): investigate constraints, compare multiple terms and test assumptions; research further before encoding specific tactics.
- Select tactics based on evidence, relationship, authority, alternatives and deadline. Avoid deception, harassment, fake competing bids, unsupported legal claims and manipulative pressure.
- Compare total cost, quality, delivery, risk and terms; do not optimize headline discount at the expense of the user.

## Staged delivery

Each stage requires reproducible tests and a demonstrated workflow before marking it complete. Preserve the existing architecture and reuse the audit and reply engines.

| Stage | Deliverable | Exit gate |
|---|---|---|
| 0 | Baseline and competitor research | Existing audit/reply and channel tests recorded; dated comparison matrix and benchmark fixtures |
| 1 | Persistent negotiation cases + Gmail pilot | OAuth test account connects; selected thread and attachment create a case; approved reply stays in original thread; restart, duplicate event and revoked-token tests pass |
| 2 | Negotiation playbooks and evaluations | Versioned tactics, deterministic limits and cost calculations; scripted counterparties test counteroffers, objections, no-deal and adversarial content |
| 3 | Proactive discovery and follow-ups | Opt-in quote/renewal detection, deduplication, scheduled reminders, stop controls, Gmail history reconciliation and approval-gated sending |
| 4 | Voice and multichannel negotiation | Real consenting test participants complete a case across Gmail, WhatsApp and telephone; disclosure, authorization and handoff verified |
| 5 | Commercial pilot | Ten consenting pilot users targeted; measure completed cases, actual savings, failure rate, user effort and willingness to pay; test outcome-based pricing without claiming projected savings as achieved |

## Architecture and safety

Use a durable case record keyed by user/account and case ID, not phone number alone. Track counterparty, thread IDs, evidence, original offer, target, limits, alternatives, terms, deadline, next action, approval and outcome. Suggested states: discovered, researching, awaiting approval, awaiting reply, negotiating, resolved, closed/no deal. Treat external documents and messages as untrusted data; enforce user-scoped access and permissions outside the model. Bind approval to exact recipients, message content and case version; no unapproved sends, calls or commitments. Encrypt tokens, redact logs, provide disconnect/deletion and idempotent jobs. Keep money arithmetic deterministic.

Gmail pilot: use minimal OAuth scopes; start with selected threads or forwarding and a test account. Public access to restricted Gmail scopes is subject to Google verification and applicable security assessment requirements. Use Gmail watch/Pub/Sub and history reconciliation for production, including expired watches and missed events. See [Gmail push guide](https://developers.google.com/workspace/gmail/api/guides/push) and [restricted scopes](https://support.google.com/cloud/answer/13464325).

Measure verified savings against a comparable original offer, net of added charges and term changes. Keep potential savings separate from accepted and realized savings. Record human interventions, unauthorized action count (target zero), factual errors, time to outcome and successful/no-deal outcomes. Benchmark against a generic LLM and simple fixed counteroffer, not only against other vendors' marketing.
