import { PLAIN } from "@/lib/plain";
import type { Part } from "@google/genai";
import { MODEL, gemini, structured } from "@/lib/gemini";
import { Audit, Extraction, type StreamEvent } from "@/lib/schema";

export const maxDuration = 300;

const INLINE = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

async function toParts(files: File[], text: string): Promise<Part[]> {
  const parts: Part[] = [];
  for (const f of files) {
    if (INLINE.includes(f.type))
      parts.push({ inlineData: { mimeType: f.type, data: Buffer.from(await f.arrayBuffer()).toString("base64") } });
    else parts.push({ text: `File ${f.name}:\n${await f.text()}` });
  }
  if (text.trim()) parts.push({ text: `Pasted by the customer:\n${text}` });
  return parts;
}

export async function POST(req: Request) {
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  const text = String(form.get("text") ?? "");

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: StreamEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        if (files.length === 0 && !text.trim()) throw new Error("Nothing to read: drop a file or paste the text.");
        const ai = gemini();
        const docs = await toParts(files, text);

        // 1. Read the document.
        send({ t: "step", label: "Reading your document" });
        const extraction = await structured(ai, Extraction, [
          ...docs,
          { text: "Extract this quote, bill or contract exactly as printed. Copy every priced line; do not merge, drop or recalculate lines. For a contract, list every clause that affects money, duration, renewal, termination, penalties, deposits or liability under terms, quoting its operative words in the detail. Use null where the document does not say." },
        ]);
        send({ t: "extraction", data: extraction });

        // 2. Research fair prices on the web.
        send({ t: "step", label: "Checking prices" });
        const isContract = extraction.docType === "contract";
        const brief = isContract
          ? `A customer was given this contract and has not signed it yet. They want fairer terms.\n` +
            `\nExtracted document:\n${JSON.stringify(extraction, null, 2)}\n\n` +
            `Research it on the web. For each clause that costs the customer money or limits them, find what the law in their country says (caps, mandatory rights, notice periods) and what is normal market practice for this kind of contract, and keep the source URLs. ` +
            `Report short plain notes: which clauses are unusual, one-sided or unenforceable, what a fair version looks like, and what the other side commonly accepts. Say plainly when you could not find a reference. This is information for the customer, not legal advice.`
          : `A customer was given this ${extraction.docType} and wants to pay less.\n` +
          `\nExtracted document:\n${JSON.stringify(extraction, null, 2)}\n\n` +
          `Research it on the web. For the lines that carry most of the money, find what the same item or work normally costs in this market (catalogue prices, public price lists, standard labour times) and keep the source URLs. ` +
          `Report what you found as short plain notes: fair price ranges with sources, lines that look padded or unnecessary, and contract terms that can cost the customer. Say plainly when you could not find a reference for a line.`;

        let notes = "";
        const seen = new Set<string>();
        const sources = new Map<string, string>();
        const run = await ai.models.generateContentStream({
          model: MODEL,
          contents: [{ role: "user", parts: [{ text: brief }] }],
          config: { tools: [{ googleSearch: {} }] },
        });
        for await (const chunk of run) {
          if (chunk.text) {
            notes += chunk.text;
            send({ t: "note", text: chunk.text });
          }
          const ground = chunk.candidates?.[0]?.groundingMetadata;
          for (const query of ground?.webSearchQueries ?? [])
            if (!seen.has(query)) {
              seen.add(query);
              send({ t: "search", query });
            }
          for (const g of ground?.groundingChunks ?? []) if (g.web?.uri) sources.set(g.web.uri, g.web.title ?? "");
        }
        if (sources.size) notes += `\n\nSources found:\n${[...sources].map(([uri, title]) => `- ${title} ${uri}`).join("\n")}`;

        // 3. Turn the research into verdicts and messages.
        send({ t: "step", label: "Writing the audit and your messages" });
        const audit = await structured(ai, Audit, [
          {
            text:
                `You are helping a customer negotiate a ${extraction.docType}.\n` +
                `\nExtracted document:\n${JSON.stringify(extraction, null, 2)}\n\nResearch notes:\n${notes}\n\n` +
                (isContract
                  ? `This is an unsigned contract. Flag every clause worth changing under termFlags, most valuable first: quote it, say what it can cost, what to ask for, the replacement wording and a fallback. Where the cost follows from figures in the document, fill 'now' and 'asked' with the per-payment amount and how many times it is paid; do not multiply or add them up. Count each charge once: if a fee is flagged as a term, mark its priced line 'fair' so it is not counted twice. The counter-offer is one message to the other side listing the requested changes in order. `
                  : "") +
                `Everything the customer reads (headline, risks, asks, reasons) must be in simple language. ${PLAIN} Messages to the other side stay polite and precise, but also plain.\n` +
                `Give a verdict for every extracted line, by index. Only give a fair range you can back with the notes or with well-known market prices; otherwise use "unclear" with nulls. Do not add up totals: the app does the arithmetic. ` +
                `Write the counter-offer to the current vendor as the customer would send it: polite, specific, short, in ${extraction.language}, asking for a written all-in price. Never invent facts, competing offers or deadlines.`,
          },
        ]);
        send({ t: "audit", data: audit });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Something went wrong.";
        send({ t: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
