import { EndSensitivity, GoogleGenAI, Modality } from "@google/genai";
import { z } from "zod";
import { callAgent } from "@/lib/agent";
import { Plan, REPORT_OUTCOME, RULES_HU, callInstructions, makePlan, planText, withMatch, type Acceptance, type Negotiation, type Now } from "@/lib/negotiator";
import { Called, cheapestCalled, currentNegotiation, nowOf, otherNegotiation, planOffers, readContract, spokenName, today } from "@/lib/path";
import { findRivals } from "@/lib/rivals";
import { ContractFacts } from "@/lib/schema";

// The /talk test page: read a contract and find other providers ("read"), then start one call in which Pariti calls
// a provider ("other", "current") or calls back to take an offer ("accept"). The tester plays the provider:
// in the browser (a single-use pass), or on their own phone when the form has "phone" (the voice server rings it).

export const maxDuration = 300;

const LIVE_MODEL = process.env.GEMINI_LIVE_MODEL ?? "gemini-4-live";

// The tester's own number: + and 8 to 15 digits, spaces allowed.
const Phone = z
  .string()
  .transform((s) => s.replace(/\s/g, ""))
  .pipe(z.string().regex(/^\+\d{8,15}$/));
// The offer to take on a call back: one line, built by the page from the numbers of the offer.
const OfferLine = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\r\n]*$/);
const Started = z.object({ id: z.uuid() });
const Failed = z.object({ error: z.string() });

type Kind = "read" | "other" | "current" | "accept";

function readFacts(raw: string): ContractFacts {
  try {
    return ContractFacts.parse(JSON.parse(raw));
  } catch {
    throw new Error("The contract facts from the first call are not valid. Start over.");
  }
}

function readPhone(raw: FormDataEntryValue | null): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const phone = Phone.safeParse(raw);
  if (!phone.success) throw new Error("Enter your phone number with its country code, like +36 20 123 4567.");
  return phone.data;
}

function readOffer(raw: FormDataEntryValue | null): string {
  const offer = OfferLine.safeParse(raw);
  if (!offer.success) throw new Error("The offer to take is not valid. Pick it again.");
  return offer.data;
}

// The plan that the tester read and agreed to, sent back for the phone call.
function readPlan(raw: string): Plan {
  try {
    return Plan.parse(JSON.parse(raw));
  } catch {
    throw new Error("The plan of the call is not valid. Start over.");
  }
}

function readCalled(raw: string): Called {
  try {
    return Called.parse(JSON.parse(raw));
  } catch {
    throw new Error("The offers from the earlier calls are not valid. Start over.");
  }
}

// The single-use pass, as /api/voice makes it. The tool goes in as a JSON schema, as in voice/rehearsal/run.ts.
// The person reads the plan before the call starts, so a new session may start up to 10 minutes after this.
async function livePass(key: string, systemInstruction: string) {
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
  return { token: token.name, model: LIVE_MODEL, config };
}

function readKind(value: FormDataEntryValue | null): Kind {
  return value === "read" || value === "other" || value === "accept" ? value : "current";
}

// The voice server rings the tester's phone and builds the prompt itself from the negotiation or the acceptance.
async function ringPhone(to: string, customer: string, language: string, brief: { negotiation: Negotiation } | { acceptance: Acceptance }): Promise<string> {
  const res = await callAgent("/talk/call", { method: "POST", body: JSON.stringify({ to, customer: customer.slice(0, 80), language, ...brief }) });
  const answer: unknown = await res.json().catch(() => ({}));
  const started = Started.safeParse(answer);
  if (res.ok && started.success) return started.data.id;
  const failed = Failed.safeParse(answer);
  throw new Error(failed.success ? failed.data.error : "The call could not start.");
}

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: "Voice is not set up on this server." }, { status: 500 });
  try {
    const form = await req.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    const text = String(form.get("text") ?? "");
    const kind = readKind(form.get("kind"));
    const language = String(form.get("language") || "English").slice(0, 40);
    const company = String(form.get("company") || "One").slice(0, 80);
    const factsRaw = form.get("facts");
    const calledRaw = form.get("called");
    const planRaw = form.get("plan");
    const phone = kind === "read" ? undefined : readPhone(form.get("phone"));

    // 1. Read the contract, unless the first call already did.
    const facts = kind !== "read" && typeof factsRaw === "string" && factsRaw ? readFacts(factsRaw) : await readContract(files, text);

    const provider = spokenName(facts);

    // 2. "read": look for other providers. No plan and no pass yet.
    if (kind === "read") {
      const found = await findRivals(provider, facts.service, facts.currency);
      return Response.json({ facts, rivals: found.rivals, searchFailed: found.failed });
    }

    const now: Now = nowOf(facts);

    // 3. The call back to take an offer.
    if (kind === "accept") {
      const acceptance: Acceptance = { provider: company, offer: readOffer(form.get("offer")) };
      if (phone) return Response.json({ call: await ringPhone(phone, facts.customer, language, { acceptance }) });
      return Response.json({ facts, plan: "", ...(await livePass(key, callInstructions({ customer: facts.customer, job: "", language, acceptance }))) });
    }

    // 4. The plan and the negotiation. Only a call to the customer's own provider has a plan.
    let negotiation: Negotiation;
    let plan: Plan | undefined;
    if (kind === "current") {
      const called = typeof calledRaw === "string" ? readCalled(calledRaw) : undefined;
      const cheapest = called ? cheapestCalled(called, facts) : undefined;
      const day = today();
      if (phone && typeof planRaw === "string" && planRaw) plan = readPlan(planRaw);
      else {
        plan = await makePlan({
          customer: facts.customer,
          company: provider,
          service: facts.service,
          now,
          answers: [],
          offers: planOffers(facts, called ?? [], day),
          rules: RULES_HU,
          today: day,
        });
        if (cheapest) plan = withMatch(plan, cheapest);
      }
      negotiation = currentNegotiation(facts, provider, now, plan, called, cheapest);
    } else negotiation = otherNegotiation(facts, company);
    const shown = plan ? planText(plan, facts.customer) : "";

    // 5. The call: on the tester's phone, or a single-use pass for the browser.
    if (phone) return Response.json({ call: await ringPhone(phone, facts.customer, language, { negotiation }), plan: shown });
    const pass = await livePass(key, callInstructions({ customer: facts.customer, job: "", language, negotiation }));
    return Response.json({ facts, plan: shown, planData: plan, ...pass });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not prepare the call." }, { status: 502 });
  }
}
