import { GoogleGenAI, ThinkingLevel, type Part } from "@google/genai";
import { z } from "zod";

// The text model behind document checks and reply reviews.
export const MODEL = process.env.GEMINI_TEXT_MODEL ?? "gemini-flash-latest";

export function gemini() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Live audits are not switched on here yet (the server has no model key). Try the example below.");
  return new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
}

// One answer in the exact shape of `schema`.
// quick: thinking kept low, for a copy-out of given notes (it took the time from about 40 s down to a few).
export async function structured<T extends z.ZodType>(ai: GoogleGenAI, schema: T, parts: Part[], timeoutMs?: number, quick = false): Promise<z.infer<T>> {
  const res = await ai.models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts }],
    config: { responseMimeType: "application/json", responseJsonSchema: z.toJSONSchema(schema), ...(timeoutMs ? { abortSignal: AbortSignal.timeout(timeoutMs) } : {}), ...(quick ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}) },
  });
  if (!res.text) throw new Error("The model gave no answer for this document.");
  return schema.parse(JSON.parse(res.text));
}
