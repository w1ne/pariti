import { z } from "zod";
import { MODEL, gemini, structured } from "@/lib/gemini";

// Other providers that sell the same service, found on the web for the /talk test page.
// Only the provider name, the service and the currency go to the search: never data of the customer.

export type Rival = { company: string; why: string; source: string };

const MAX = 3;

const Found = z.object({
  rivals: z
    .array(
      z.object({
        company: z.string().describe("The name as people say it"),
        why: z.string().describe("One sentence: what it sells for this service"),
        source: z.string().describe("The URL of the page that shows it, as written in the notes"),
      }),
    )
    .describe("Only companies that the notes name with a source URL, the largest first"),
});

function searchPrompt(provider: string, service: string, currency: string) {
  return (
    `Find up to three companies that compete with ${provider} and sell ${service} for a home in the same country. The customer pays in ${currency}. ` +
    `For each company, give the name as people say it, one sentence on what it sells for this service, and the URL of the page that shows it. ` +
    `Do not guess. If you find no company, say so.`
  );
}

async function searchNotes(provider: string, service: string, currency: string): Promise<string> {
  const res = await gemini().models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: [{ text: searchPrompt(provider, service, currency) }] }],
    config: { tools: [{ googleSearch: {} }] },
  });
  const sources = (res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []).flatMap((g) => (g.web?.uri ? [`- ${g.web.title ?? ""} ${g.web.uri}`] : []));
  return (res.text ?? "") + (sources.length ? `\n\nSources found:\n${sources.join("\n")}` : "");
}

function clean(found: Rival[], provider: string): Rival[] {
  const seen = new Set([provider.trim().toLowerCase()]);
  const out: Rival[] = [];
  for (const r of found) {
    const company = r.company.trim().slice(0, 80);
    const key = company.toLowerCase();
    const source = r.source.trim();
    if (!company || seen.has(key) || !source.startsWith("https://")) continue;
    seen.add(key);
    out.push({ company, why: r.why.trim().slice(0, 200), source });
    if (out.length === MAX) break;
  }
  return out;
}

// failed: the search did not run to the end, for example because of a quota error. An empty list with failed false means that it found no provider.
export async function findRivals(provider: string, service: string, currency: string): Promise<{ rivals: Rival[]; failed: boolean }> {
  try {
    const notes = await searchNotes(provider, service, currency);
    if (!notes.trim()) return { rivals: [], failed: false };
    const found = await structured(gemini(), Found, [
      {
        text:
          `${notes}\n\n` +
          `Above are notes from a web search for companies that compete with ${provider} for ${service}. ` +
          `List only companies that the notes name together with a source URL, the largest first, at most three. Copy the URL from the notes. Never add a company or a URL that is not in the notes.`,
      },
    ]);
    return { rivals: clean(found.rivals, provider), failed: false };
  } catch (e) {
    // The search only adds suggestions: a failed search must not stop the reading of the contract. The page says that the search failed.
    // Log only the error message: it holds no customer data.
    const message = e instanceof Error ? e.message.slice(0, 300) : "unknown error";
    console.error("The search for other providers failed:", message);
    return { rivals: [], failed: true };
  }
}
