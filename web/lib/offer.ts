// The one shape of an offer on the path of the chat (voice/path.ts): from the outcome of a call to the card the person
// sees. offersOf reads an outcome; offerLine prints an offer. Pure: no server, no model.

import { z } from "zod";
import { num } from "./negotiator.ts";

export const Offer = z.object({
  company: z.string().min(1).max(80),
  phone: z.string().regex(/^\+\d{8,15}$/).optional(), // the number to call back to take it
  plan: z.string().max(120),
  monthly: z.number().positive(),
  currency: z.string().min(1).max(8),
  discountMonths: z.number().int().positive().optional(),
  afterDiscount: z.number().nonnegative().optional(),
  oneTime: z.number().nonnegative().optional(),
  loyaltyMonths: z.number().int().nonnegative().optional(),
  availableAtAddress: z.boolean().optional(),
  validUntil: z.string().max(60).optional(),
  own: z.boolean().optional(), // an offer from the customer's own provider
});
export type Offer = z.infer<typeof Offer>;

// One offer as the voice model writes it in report_outcome (NEGOTIATION_OUTCOME in negotiator.ts).
const Said = z.object({
  plan: z.string().optional(),
  monthly_price: z.number(),
  currency: z.string(),
  price_after_discount: z.number().optional(),
  discount_months: z.number().optional(),
  one_time_cost: z.number().optional(),
  loyalty_months: z.number().optional(),
  available_at_address: z.boolean().optional(),
  valid_until: z.string().optional(),
});
const Outcome = z.object({ offers: z.array(z.unknown()).optional() });

// The offers of one call. An offer with a missing or impossible number is left out, never guessed.
export function offersOf(outcome: unknown, company: string, phone?: string, own?: boolean): Offer[] {
  const o = Outcome.safeParse(outcome);
  if (!o.success) return [];
  const out: Offer[] = [];
  for (const raw of (o.data.offers ?? []).slice(0, 10)) {
    const s = Said.safeParse(raw);
    if (!s.success) continue;
    const x = s.data;
    const whole = (n?: number) => (n !== undefined && Number.isInteger(n) && n >= 0 ? n : undefined);
    const offer = Offer.safeParse({
      company: company.trim().slice(0, 80),
      ...(phone ? { phone } : {}),
      plan: (x.plan ?? "").trim().slice(0, 120),
      monthly: x.monthly_price,
      currency: x.currency.trim().slice(0, 8),
      ...(whole(x.discount_months) ? { discountMonths: whole(x.discount_months) } : {}),
      ...(x.price_after_discount !== undefined && x.price_after_discount >= 0 ? { afterDiscount: x.price_after_discount } : {}),
      ...(x.one_time_cost !== undefined && x.one_time_cost >= 0 ? { oneTime: x.one_time_cost } : {}),
      ...(whole(x.loyalty_months) !== undefined ? { loyaltyMonths: whole(x.loyalty_months) } : {}),
      ...(x.available_at_address !== undefined ? { availableAtAddress: x.available_at_address } : {}),
      ...(x.valid_until?.trim() ? { validUntil: x.valid_until.trim().slice(0, 60) } : {}),
      ...(own ? { own: true } : {}),
    });
    if (offer.success) out.push(offer.data);
  }
  return out;
}

const months = (m: number) => (m === 1 ? "1 month" : `${m} months`);
const WORDS = {
  English: { each: "each month", then: (m: number, p: string) => `for ${months(m)}, then ${p}`, loyalty: (m: number) => `${months(m)} loyalty`, noLoyalty: "no loyalty period", once: (p: string) => `${p} one-time cost` },
  Hungarian: { each: "havonta", then: (m: number, p: string) => `${m} hónapig, utána ${p}`, loyalty: (m: number) => `${m} hónap hűségidő`, noLoyalty: "nincs hűségidő", once: (p: string) => `${p} egyszeri költség` },
};

// The parts of an offer in words, from its numbers only. No words of the other side (plan names, conditions).
export function offerParts(o: Offer, lang: "English" | "Hungarian" = "English") {
  const w = WORDS[lang];
  const price = (n: number) => `${num(n)} ${o.currency}`;
  return {
    price: `${price(o.monthly)} ${w.each}`,
    then: o.discountMonths && o.afterDiscount !== undefined ? w.then(o.discountMonths, price(o.afterDiscount)) : undefined,
    loyalty: o.loyaltyMonths === undefined ? undefined : o.loyaltyMonths ? w.loyalty(o.loyaltyMonths) : w.noLoyalty,
    once: o.oneTime ? w.once(price(o.oneTime)) : undefined,
  };
}

// The offer as one line of the chat: "Telekom: 8 000 HUF each month, 12 months loyalty."
export function offerLine(o: Offer, lang: "English" | "Hungarian" = "English") {
  const p = offerParts(o, lang);
  return `${o.company}: ${[p.price, p.then, p.loyalty, p.once].filter(Boolean).join(", ")}.`;
}

// The conditions in a few words, for the plan of the call to the customer's own provider. The same words as the
// /talk test page writes (offerTerms in web/app/(site)/talk/provider-call.tsx).
export function offerTerms(o: Offer): string {
  const parts: string[] = [];
  if (o.loyaltyMonths !== undefined) parts.push(o.loyaltyMonths ? `${months(o.loyaltyMonths)} loyalty` : "no loyalty period");
  if (o.oneTime !== undefined) parts.push(o.oneTime ? `one-time cost ${num(o.oneTime)} ${o.currency}` : "no one-time cost");
  if (o.discountMonths) parts.push(`for ${months(o.discountMonths)}${o.afterDiscount !== undefined ? `, then ${num(o.afterDiscount)}` : ""}`);
  else if (o.afterDiscount !== undefined) parts.push(`then ${num(o.afterDiscount)}`);
  if (o.availableAtAddress !== undefined) parts.push(o.availableAtAddress ? "available at the address" : "not available at the address");
  if (o.validUntil) parts.push(`valid until ${o.validUntil}`);
  return parts.join(", ").slice(0, 300);
}

// The offer to take on a call back, from its numbers only: "7 490 HUF each month, 12 months loyalty".
// The same words as the /talk test page passes to the call back (offerLine in provider-call.tsx).
export function offerToTake(o: Offer): string {
  const loyalty = o.loyaltyMonths === undefined ? "" : o.loyaltyMonths ? `, ${months(o.loyaltyMonths)} loyalty` : ", no loyalty period";
  return `${num(o.monthly)} ${o.currency} each month${loyalty}`;
}
