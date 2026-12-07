import { z } from "zod";
import { ThinkingLevel } from "@google/genai";
import { MODEL, gemini, structured } from "./gemini.ts";
import { OpeningHours } from "./hours.ts";

// Other providers that sell the same service, found with one web search: for the /talk test page and for the chat
// (web/app/api/path). The same search also looks for the customer service phone number and the opening hours of each
// provider and of the customer's own provider.
// Only the provider name, the service and the currency go to the search: never data of the customer.

export type Contact = { phone?: string; hours?: OpeningHours };
export type Rival = Contact & { company: string; why: string; source: string };

const MAX = 3;

const Hours = OpeningHours.optional().describe("The opening hours of the customer service by phone, as the notes give them. Leave out when the notes do not give them");
const Phone = z
  .string()
  .optional()
  .describe(
    "The customer service phone number for home customers that can be dialed from abroad: the number only, in full international format with + and the country code (e.g. +36 1 265 9210), no words. When the notes give only a short code or a domestic number, give that number as written, without words. Leave out when the notes give none",
  );
const Found = z.object({
  rivals: z
    .array(
      z.object({
        company: z.string().describe("The name as people say it"),
        why: z.string().describe("One sentence: what it sells for this service"),
        source: z.string().describe("The URL of the page that shows it, as written in the notes"),
        phone: Phone,
        hours: Hours,
      }),
    )
    .describe("Only companies that the notes name with a source URL, the largest first"),
  own: z.object({ phone: Phone, hours: Hours }).describe("The customer's own provider"),
});

function searchPrompt(provider: string, service: string, currency: string) {
  return (
    `Find up to three companies that compete with ${provider} and sell ${service} for a home in the same country. The customer pays in ${currency}. ` +
    `For each company, give the name as people say it, one sentence on what it sells for this service, and the URL of the page that shows it. ` +
    `For each company, and for ${provider} itself, also give the customer service phone number for home customers and the opening hours of that phone line, from the company's own pages. ` +
    `The number must be one that can be dialed from abroad, in full international format with the country code (like +36 1 234 5678): many companies list a short code (like 1414) or a domestic number that works only inside the country, so look for the full number "from abroad" or "from other networks" next to it and give both. ` +
    `Do not guess. If you find no company, say so. If you find no phone number or no hours, say so.`
  );
}

async function searchNotes(provider: string, service: string, currency: string): Promise<string> {
  const res = await gemini().models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: [{ text: searchPrompt(provider, service, currency) }] }],
    // Low thinking: the search itself finds the pages; with the default (high) thinking one search took 50-90 s, with low about 18 s.
    config: { tools: [{ googleSearch: {} }], thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, abortSignal: AbortSignal.timeout(60_000) },
  });
  const sources = (res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []).flatMap((g) => (g.web?.uri ? [`- ${g.web.title ?? ""} ${g.web.uri}`] : []));
  return (res.text ?? "") + (sources.length ? `\n\nSources found:\n${sources.join("\n")}` : "");
}

// The numbers in a phone text, as written: "1414 (from abroad: +36 1 265 9210)" -> ["1414", "+36 1 265 9210"].
// An area code in brackets stays in the number ("(06-1) 265 9210"); other brackets end it ("9210 (24/7)"). Digits go on
// over a single space, dash or dot.
const numbersIn = (text: string) => text.replace(/\((\+?\d[\d -]*)\)\s?(?=\d)/g, "$1 ").replace(/[()]/g, "  ").match(/\+?\d(?:[\d.\-]| (?=\d))*\d|\d/g) ?? [];
const international = (n: string) => /^(\+|00)[1-9]/.test(n.replace(/[\s\-()./]/g, "")) && n.replace(/\D/g, "").length >= 8;
// Its digits are in the notes: as written, or without the country code (the notes may write it the domestic way,
// "06 1 265 9210" for +36 1 265 9210). The model must not make one up.
export function inNotes(notesDigits: string, n: string) {
  const d = n.replace(/\D/g, "").replace(/^00/, "");
  if (d.length < 3) return false;
  if (notesDigits.includes(d)) return true;
  if (!international(n)) return false;
  for (let cc = 1; cc <= 3; cc++) if (d.length - cc >= 7 && notesDigits.includes(d.slice(cc))) return true;
  return false;
}
// The phone number to keep, without words: a full international one when the notes have it, else the number as written.
export function phoneIn(notes: string, phone: string | undefined): string | undefined {
  const notesDigits = notes.replace(/\D/g, "");
  const found = numbersIn(phone ?? "").filter((n) => inNotes(notesDigits, n));
  return found.find(international) ?? found[0];
}

function contact(notes: string, c: Contact): Contact {
  const phone = phoneIn(notes, c.phone);
  const hours = c.hours?.length ? c.hours : undefined;
  return { ...(phone ? { phone } : {}), ...(hours ? { hours } : {}) };
}

function clean(found: z.infer<typeof Found>["rivals"], provider: string, notes: string): Rival[] {
  const seen = new Set([provider.trim().toLowerCase()]);
  const out: Rival[] = [];
  for (const r of found) {
    const company = r.company.trim().slice(0, 80);
    const key = company.toLowerCase();
    const source = r.source.trim();
    if (!company || seen.has(key) || !source.startsWith("https://")) continue;
    seen.add(key);
    out.push({ company, why: r.why.trim().slice(0, 200), source, ...contact(notes, r) });
    if (out.length === MAX) break;
  }
  return out;
}

// failed: the search did not run to the end, for example because of a quota error. An empty list with failed false means that it found no provider.
export async function findRivals(provider: string, service: string, currency: string): Promise<{ rivals: Rival[]; own: Contact; failed: boolean }> {
  try {
    const notes = await searchNotes(provider, service, currency);
    if (!notes.trim()) return { rivals: [], own: {}, failed: false };
    const found = await structured(gemini(), Found, [
      {
        text:
          `${notes}\n\n` +
          `Above are notes from a web search for companies that compete with ${provider} for ${service}. ` +
          `List only companies that the notes name together with a source URL, the largest first, at most three. Copy the URL from the notes. Never add a company or a URL that is not in the notes. ` +
          `For each company and for ${provider} itself, copy the customer service phone number and its opening hours only when the notes give them. Write hours as days (mon to sun) with a time to open and a time to close, like 08:00 and 20:00. Never add a number or an hour that is not in the notes.`,
      },
    ], 45_000, true);
    return { rivals: clean(found.rivals, provider, notes), own: contact(notes, found.own), failed: false };
  } catch (e) {
    // The search only adds suggestions: a failed search must not stop the reading of the contract. The page says that the search failed.
    // Log only the error message: it holds no customer data.
    const message = e instanceof Error ? e.message.slice(0, 300) : "unknown error";
    console.error("The search for other providers failed:", message);
    return { rivals: [], own: {}, failed: true };
  }
}
