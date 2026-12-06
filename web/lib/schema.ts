import { z } from "zod";

// What the document says. Read by the model, never judged here.
export const Extraction = z.object({
  docType: z.enum(["quote", "bill", "invoice", "contract", "other"]),
  title: z.string().describe("Short name for this document, e.g. 'Brake service quote'"),
  summary: z.string().describe("One sentence: what is being sold, to whom, for how much"),
  language: z.string().describe("Language of the document, e.g. 'Hungarian'"),
  currency: z.string().describe("ISO 4217 code, e.g. HUF, EUR, USD"),
  termMonths: z.number().nullable().describe("Length of the contract in months, if it has a fixed term"),
  vendor: z.object({
    name: z.string().describe("The other party: seller, landlord, employer, provider"),
    email: z.string().nullable(),
    location: z.string().nullable().describe("City or address if stated"),
  }),
  lines: z.array(
    z.object({
      description: z.string(),
      quantity: z.number().nullable(),
      unitPrice: z.number().nullable(),
      total: z.number().describe("Line total as printed, in the document currency"),
    }),
  ),
  statedTotal: z.number().nullable().describe("Grand total as printed, if any"),
  terms: z.array(
    z.object({
      label: z.string().describe("e.g. 'Auto-renewal', 'Cancellation fee', 'Warranty'"),
      detail: z.string(),
    }),
  ),
});
export type Extraction = z.infer<typeof Extraction>;

// A money figure the model reads off the document. Code multiplies it, the model never does.
export const Cost = z.object({
  amount: z.number().describe("Amount per payment, document currency"),
  times: z.number().describe("How many times it is paid over the contract: 1 for a one-off, the number of months for a monthly charge"),
});
export type Cost = z.infer<typeof Cost>;

// The model's judgement of each line, plus the messages to send.
export const Audit = z.object({
  headline: z
    .string()
    .describe("One punchy line a friend would say about this deal. Witty, never insulting the user."),
  lines: z.array(
    z.object({
      index: z.number().describe("Index into the extracted lines, starting at 0"),
      verdict: z.enum(["fair", "high", "padding", "unclear"]),
      fairLow: z.number().nullable().describe("Low end of a fair price for this line, document currency"),
      fairHigh: z.number().nullable().describe("High end of a fair price for this line, document currency"),
      reason: z.string().describe("One sentence, plain words"),
      source: z.string().nullable().describe("URL backing the fair range, if one was found"),
    }),
  ),
  termFlags: z.array(
    z.object({
      label: z.string(),
      quote: z.string().nullable().describe("The clause as written, shortened to its operative words, in the document's language"),
      risk: z.string().describe("What it can cost the customer"),
      ask: z.string().describe("What to ask the other side to change"),
      wording: z.string().nullable().describe("Replacement clause text to propose, in the document's language"),
      fallback: z.string().nullable().describe("The least the customer should settle for"),
      certain: z
        .boolean()
        .describe("true if the customer pays this for sure under the contract; false if only when something happens (penalty, deposit, late fee)"),
      now: Cost.nullable().describe("What the clause costs as written, from figures in the document. null if it cannot be put in money."),
      asked: Cost.nullable().describe("What it would cost if the ask is accepted. Amount 0 if the ask is to remove it. null when 'now' is null."),
    }),
  ),
  counterOffer: z.object({
    subject: z.string(),
    body: z.string().describe("Message to the current vendor, in the document's language, from the customer"),
    targetTotal: z.number().nullable(),
  }),
});
export type Audit = z.infer<typeof Audit>;

// A vendor's answer, read and judged.
export const ReplyReview = z.object({
  offerTotal: z.number().nullable().describe("All-in price now on the table from this vendor"),
  summary: z.string().describe("One sentence: what they said"),
  terms: z
    .array(
      z.object({
        index: z.number().describe("Index into the flagged terms, starting at 0"),
        outcome: z.enum(["accepted", "partly", "refused", "unanswered"]),
        agreed: Cost.nullable().describe("For 'partly': what the clause costs under their counter-proposal"),
      }),
    )
    .describe("Where each flagged term stands after this reply. One entry per flagged term; empty if none were flagged."),
  recommendation: z.enum(["accept", "counter", "drop"]),
  reasoning: z.string(),
  nextMessage: z.object({
    subject: z.string(),
    body: z.string().describe("Next message to this vendor, same language as their reply"),
  }),
});
export type ReplyReview = z.infer<typeof ReplyReview>;

// Arithmetic done in code, never by the model.
export type Money = {
  total: number; // what the customer is asked to pay
  linesSum: number;
  arithmeticGap: number; // stated total minus sum of lines
  overpayLow: number; // against the high end of fair
  overpayHigh: number; // against the low end of fair
  fairTotal: number; // total minus conservative overpay
  score: number; // 0 fair .. 100 rip-off
  extraCost: number; // certain cost of flagged terms, above what was asked for
  atRisk: number; // the same for terms that only bite if something happens
  stake: number; // overpayLow + extraCost
};

const amt = (c: Cost | null | undefined) => (c ? c.amount * c.times : 0);
type Flag = Audit["termFlags"][number];

// What changing one term is worth: cost as written minus cost as asked.
export const termValue = (f: Flag) => (f.now ? Math.max(0, amt(f.now) - amt(f.asked)) : 0);

// What the other side has conceded so far, from the latest reading of their reply.
export function won(a: Audit, r: ReplyReview | null) {
  let saved = 0;
  let protectedAmount = 0;
  let agreed = 0;
  for (const t of r?.terms ?? []) {
    const f = a.termFlags[t.index];
    if (!f || (t.outcome !== "accepted" && t.outcome !== "partly")) continue;
    agreed++;
    const v = t.outcome === "accepted" ? termValue(f) : f.now && t.agreed ? Math.max(0, amt(f.now) - amt(t.agreed)) : 0;
    if (f.certain) saved += v;
    else protectedAmount += v;
  }
  return { saved, protected: protectedAmount, agreed };
}

export function money(x: Extraction, a: Audit): Money {
  const linesSum = x.lines.reduce((s, l) => s + l.total, 0);
  const total = x.statedTotal ?? linesSum;
  let overpayLow = 0;
  let overpayHigh = 0;
  for (const v of a.lines) {
    const line = x.lines[v.index];
    if (!line || v.verdict === "fair" || v.verdict === "unclear") continue;
    if (v.fairHigh != null) overpayLow += Math.max(0, line.total - v.fairHigh);
    if (v.fairLow != null) overpayHigh += Math.max(0, line.total - v.fairLow);
  }
  overpayHigh = Math.max(overpayHigh, overpayLow);
  const share = total > 0 ? overpayLow / total : 0;
  const extraCost = a.termFlags.filter((f) => f.certain).reduce((s, f) => s + termValue(f), 0);
  const atRisk = a.termFlags.filter((f) => !f.certain).reduce((s, f) => s + termValue(f), 0);
  return {
    total,
    linesSum,
    arithmeticGap: x.statedTotal == null ? 0 : x.statedTotal - linesSum,
    overpayLow,
    overpayHigh,
    fairTotal: total - overpayLow,
    score: Math.min(100, Math.round(share * 250)), // 40% overpay = 100
    extraCost,
    atRisk,
    stake: overpayLow + extraCost,
  };
}

// What a telecom contract says, for a call to the provider (the /talk page). Only what is printed.
export const ContractFacts = z.object({
  customer: z.string().describe("The customer's name"),
  provider: z.string().describe("The company that provides the service"),
  service: z.string().describe('The service in a few words, for example "home internet"'),
  plan: z.string().optional().describe("The plan name"),
  monthly: z.number().describe("What the customer pays each month, all in"),
  currency: z.string(),
  detail: z.string().optional().describe("Speed or data, for example 500 Mbit/s"),
  loyalty: z.string().optional().describe('The state of the fixed term in words, for example "ended on 1 March 2026"'),
  customerNumber: z.string().optional(),
  address: z.string().optional().describe("The service address"),
  atAddress: z
    .boolean()
    .optional()
    .describe("True when the service is delivered to a place: home internet, cable TV, landline, electricity, gas, water, home insurance. False for the others: mobile phone, mobile internet, car insurance, a gym, a subscription"),
  since: z.string().optional().describe("Customer since"),
  offers: z
    .array(
      z.object({
        company: z.string(),
        plan: z.string(),
        monthly: z.number(),
        currency: z.string(),
        terms: z.string().optional(),
        where: z.string().describe("Where in the document this price is printed"),
      }),
    )
    .describe("Prices that the document itself names for this service and that are lower or different from what the customer pays, for example a plan the provider named as most favourable"),
});
export type ContractFacts = z.infer<typeof ContractFacts>;

export type StreamEvent =
  | { t: "step"; label: string }
  | { t: "search"; query: string }
  | { t: "note"; text: string }
  | { t: "extraction"; data: Extraction }
  | { t: "audit"; data: Audit }
  | { t: "error"; message: string };
