import { EndSensitivity, GoogleGenAI, Modality, type Part } from "@google/genai";
import { gemini, structured } from "@/lib/gemini";
import { REPORT_OUTCOME, RULES_HU, callInstructions, makePlan, planText, type Negotiation, type Now, type Plan } from "@/lib/negotiator";
import { ContractFacts } from "@/lib/schema";

// The /talk test page: read a contract, plan the call, and hand the browser a single-use pass
// for one voice call in which Pariti calls the provider. The person at the microphone plays the provider.

export const maxDuration = 300;

const LIVE_MODEL = process.env.GEMINI_LIVE_MODEL ?? "gemini-4-live";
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

function readFacts(raw: string): ContractFacts {
  try {
    return ContractFacts.parse(JSON.parse(raw));
  } catch {
    throw new Error("The contract facts from the first call are not valid. Start over.");
  }
}

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: "Voice is not set up on this server." }, { status: 500 });
  try {
    const form = await req.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    const text = String(form.get("text") ?? "");
    const kind = form.get("kind") === "other" ? "other" : "current";
    const language = String(form.get("language") || "English").slice(0, 40);
    const company = String(form.get("company") || "One").slice(0, 80);
    const factsRaw = form.get("facts");

    // 1. Read the contract, unless the first call already did.
    let facts: ContractFacts;
    if (typeof factsRaw === "string" && factsRaw) facts = readFacts(factsRaw);
    else {
      if (files.length === 0 && !text.trim()) throw new Error("Nothing to read: drop a contract first.");
      facts = await structured(gemini(), ContractFacts, [
        ...(await toParts(files, text)),
        { text: "Read this telecom contract or bill. Copy only what is printed. Leave out what is not there. Write numbers as digits. Never guess." },
      ]);
    }

    // The name as said on the call: "Yettel (sample)" -> "Yettel". facts keep the name as read.
    const provider = facts.provider.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim() || facts.provider;
    const now: Now = { company: provider, plan: facts.plan, monthly: facts.monthly, currency: facts.currency, detail: facts.detail, loyalty: facts.loyalty };

    // 2. The plan, only for a call to the customer's own provider.
    let plan: Plan | undefined;
    if (kind === "current")
      plan = await makePlan({
        customer: facts.customer,
        company: provider,
        service: facts.service,
        now,
        answers: [],
        offers: facts.offers.map((o) => ({ company: o.company, plan: o.plan, monthly: o.monthly, currency: o.currency, terms: o.terms, source: `the contract: ${o.where}` })),
        rules: RULES_HU,
        today: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
      });

    // 3. The call instructions.
    const negotiation: Negotiation =
      kind === "current"
        ? {
            kind,
            company: provider,
            service: facts.service,
            now,
            plan,
            identity: [
              `name ${facts.customer}`,
              facts.customerNumber && `customer number ${facts.customerNumber}`,
              facts.address && `service address ${facts.address}`,
            ]
              .filter(Boolean)
              .join(", "),
            customerNumber: facts.customerNumber,
            permission: true,
          }
        : { kind, company, service: facts.service, now, address: facts.address, need: facts.service };
    const systemInstruction = callInstructions({ customer: facts.customer, job: "", language, negotiation });

    // 4. The single-use pass, as /api/voice makes it. The tool goes in as a JSON schema, as in voice/rehearsal/run.ts.
    // The person reads the plan before the call starts, so a new session may start up to 10 minutes after this.
    const config = {
      responseModalities: [Modality.AUDIO],
      systemInstruction,
      tools: [{ functionDeclarations: [{ name: REPORT_OUTCOME.name, description: REPORT_OUTCOME.description, parametersJsonSchema: REPORT_OUTCOME.parameters }] }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      // A provider's employee pauses to think or to check; a short pause must not end their turn.
      realtimeInputConfig: { automaticActivityDetection: { endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW, silenceDurationMs: 1200 } },
    };
    const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: "v1alpha" } });
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        newSessionExpireTime: new Date(Date.now() + 10 * 60_000).toISOString(),
        liveConnectConstraints: { model: LIVE_MODEL, config },
      },
    });

    return Response.json({ facts, plan: plan ? planText(plan, facts.customer) : "", token: token.name, model: LIVE_MODEL, config });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not prepare the call." }, { status: 502 });
  }
}
