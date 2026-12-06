import type { Part } from "@google/genai";
import { z } from "zod";
import { gemini, structured } from "./gemini.ts";
import { RULES_HU, makePlan, num, withMatch, type Negotiation, type Now, type Plan, type PublicOffer } from "./negotiator.ts";
import { offerTerms, type Offer } from "./offer.ts";
import { ContractFacts } from "./schema.ts";

// The path of a price call, shared by the /talk test page (web/app/api/talk/provider) and the chat (web/app/api/path):
// read the contract, then build the call to another provider and the plan of the call to the customer's own provider.

const INLINE = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const READ = "Read this telecom contract or bill. Copy only what is printed. Leave out what is not there. Write numbers as digits. Never guess.";

// The offers that other providers gave on the calls before the call to the customer's own provider.
// Zod 4 numbers reject Infinity and NaN, so positive() means a finite number above 0.
export const Called = z
  .array(
    z.object({
      company: z.string().min(1).max(80),
      plan: z.string().max(120),
      monthly: z.number().positive(),
      currency: z.string().min(1).max(8),
      terms: z.string().max(300).optional(),
    }),
  )
  .max(12);
export type Called = z.infer<typeof Called>;

// The offers of the chat in the shape of the test page.
export const calledOf = (offers: Offer[]): Called =>
  offers.slice(0, 12).map((o) => {
    const terms = offerTerms(o);
    return { company: o.company, plan: o.plan, monthly: o.monthly, currency: o.currency, ...(terms ? { terms } : {}) };
  });

export async function toParts(files: File[], text: string): Promise<Part[]> {
  const parts: Part[] = [];
  for (const f of files) {
    if (INLINE.includes(f.type))
      parts.push({ inlineData: { mimeType: f.type, data: Buffer.from(await f.arrayBuffer()).toString("base64") } });
    else parts.push({ text: `File ${f.name}:\n${await f.text()}` });
  }
  if (text.trim()) parts.push({ text: `Pasted by the customer:\n${text}` });
  return parts;
}

export async function readContract(files: File[], text: string): Promise<ContractFacts> {
  if (files.length === 0 && !text.trim()) throw new Error("Nothing to read: drop a contract first.");
  return structured(gemini(), ContractFacts, [...(await toParts(files, text)), { text: READ }]);
}

const Bill = z.object({
  fits: z.boolean().describe("True only when this is a contract or a bill for a service that the customer pays each month to a provider, such as phone, internet, TV or energy. False for a rental contract, a quote, a one-time invoice or anything else"),
  facts: ContractFacts.optional().describe("Only when fits is true"),
});

// The facts of a contract for the chat, or null when it has no provider with a price each month.
export async function readBill(files: File[], text: string): Promise<ContractFacts | null> {
  if (files.length === 0 && !text.trim()) throw new Error("Nothing to read.");
  const bill = await structured(gemini(), Bill, [...(await toParts(files, text)), { text: READ }], 120_000);
  const f = bill.facts;
  return bill.fits && f && f.provider.trim() && f.monthly > 0 && f.currency.trim() ? f : null;
}

// The name as said on the call: "Yettel (sample)" -> "Yettel". facts keep the name as read.
export const spokenName = (facts: ContractFacts) => facts.provider.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim() || facts.provider;

export const nowOf = (facts: ContractFacts): Now => ({
  company: spokenName(facts),
  plan: facts.plan,
  monthly: facts.monthly,
  currency: facts.currency,
  detail: facts.detail,
  loyalty: facts.loyalty,
});

// A call to another provider for its offer.
export const otherNegotiation = (facts: ContractFacts, company: string): Negotiation => ({
  kind: "other",
  company,
  service: facts.service,
  now: nowOf(facts),
  // The address only for a service at a place: an availability check makes no sense for a mobile plan.
  address: facts.atAddress === true ? facts.address : undefined,
  need: facts.service,
});

// The lowest called price in the customer's currency that is below what the customer pays now.
export function cheapestCalled(called: Called, facts: ContractFacts): Called[number] | undefined {
  const currency = facts.currency.toLowerCase();
  return called
    .filter((c) => c.currency.toLowerCase() === currency && c.monthly < facts.monthly)
    .reduce<Called[number] | undefined>((best, c) => (best && best.monthly <= c.monthly ? best : c), undefined);
}

export function planOffers(facts: ContractFacts, called: Called, today: string): PublicOffer[] {
  return [
    ...facts.offers.map((o) => ({ company: o.company, plan: o.plan, monthly: o.monthly, currency: o.currency, terms: o.terms, source: `the contract: ${o.where}` })),
    ...called.map((c) => ({ company: c.company, plan: c.plan, monthly: c.monthly, currency: c.currency, terms: c.terms, source: `our call to ${c.company} on ${today}` })),
  ];
}

export function currentNegotiation(facts: ContractFacts, provider: string, now: Now, plan: Plan, called: Called | undefined, cheapest: Called[number] | undefined): Negotiation {
  const negotiation: Negotiation = {
    kind: "current",
    company: provider,
    service: facts.service,
    now,
    plan,
    identity: [`name ${facts.customer}`, facts.customerNumber && `customer number ${facts.customerNumber}`, facts.address && `service address ${facts.address}`]
      .filter(Boolean)
      .join(", "),
    customerNumber: facts.customerNumber,
    permission: true,
  };
  // Leverage when no call found one: a lower price of another company that the bill itself names.
  const named = facts.offers
    .filter((o) => o.company.trim().toLowerCase() !== provider.trim().toLowerCase() && o.currency.toLowerCase() === facts.currency.toLowerCase() && o.monthly < facts.monthly)
    .sort((x, y) => x.monthly - y.monthly)[0];
  if (named && !cheapest) negotiation.rival = { company: named.company, monthly: named.monthly, currency: named.currency };
  if (!called) return negotiation;
  negotiation.cheaper = cheapest !== undefined;
  if (cheapest) {
    negotiation.otherOffers = `${facts.customer} has an offer from ${cheapest.company}: ${cheapest.plan || facts.service} for ${num(cheapest.monthly)} ${cheapest.currency} each month.`;
    negotiation.rival = { company: cheapest.company, monthly: cheapest.monthly, currency: cheapest.currency };
  }
  return negotiation;
}

export const today = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

// The plan of the call to the customer's own provider, and the call itself.
// called: the offers of the calls to other providers; undefined when no such call ended. table: lines of Pariti's price table.
export async function planCurrent(facts: ContractFacts, called: Called | undefined, table: string[] = []): Promise<{ plan: Plan; negotiation: Negotiation }> {
  const provider = spokenName(facts);
  const now = nowOf(facts);
  const cheapest = called ? cheapestCalled(called, facts) : undefined;
  const day = today();
  let plan = await makePlan({ customer: facts.customer, company: provider, service: facts.service, now, answers: [], offers: planOffers(facts, called ?? [], day), rules: RULES_HU, today: day, ...(table.length ? { table } : {}) });
  if (cheapest) plan = withMatch(plan, cheapest);
  return { plan, negotiation: currentNegotiation(facts, provider, now, plan, called, cheapest) };
}
