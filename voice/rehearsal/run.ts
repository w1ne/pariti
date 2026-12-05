// Rehearse a call: one call prompt against the real Gemini Live model, with text in place of audio.
//
//   node --env-file=<file> rehearsal/run.ts [scenario-name ...]     (no name: all scenarios)
//   node --env-file=<file> rehearsal/run.ts --interactive <scenario>  (you type the other side)
//   --them-first: with --interactive, you say the first line (a greeting or a recorded menu).
//   --save <file>: also write the result of each call to that file as Markdown.
//
// Needs GEMINI_API_KEY. Prints the transcript, the report_outcome arguments, a judge's view and
// PASS or FAIL per check. Exit code 1 when a check fails.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline/promises";
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from "@google/genai";
import { z } from "zod";
import { NEGOTIATION_OUTCOME, callInstructions, makePlan, offersText, planText, readOutcome, type CallBrief } from "../../web/lib/negotiator.ts";
import { SCENARIOS, type Expect, type Scenario } from "./scenarios.ts";

const TURN_MS = 40_000;
const MAX_TURNS = 16;
const MAX_TURNS_TYPED = 60;
const HUNG_UP = "[The other person has ended the call.]";
const SILENT = "(says nothing)";
const RECORDING = /^\[recording\]\s*/i;

// The copy must match OUTCOME in server.ts. It is copied because server.ts starts a server on import.
const OUTCOME = {
  name: "report_outcome",
  description: "Record the result of the call. Call it one time, after you said goodbye. After it, say nothing more: the line closes by itself.",
  parameters: {
    type: "object",
    properties: {
      reached_person: { type: "boolean" },
      quoted_price: { type: "number", description: "All-in price they gave, if any" },
      currency: { type: "string" },
      earliest_date: { type: "string" },
      written_quote_promised: { type: "boolean" },
      terms: {
        type: "array",
        description: "For a call about contract changes: where each requested change stands, in the order asked",
        items: {
          type: "object",
          properties: {
            outcome: { type: "string", enum: ["accepted", "partly", "refused", "unanswered"] },
            note: { type: "string", description: "What they said or proposed, in English" },
          },
          required: ["outcome"],
        },
      },
      summary: { type: "string", description: "Two sentences in English" },
      ...NEGOTIATION_OUTCOME,
    },
    required: ["reached_person", "summary"],
  },
};

if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY is not set. Run: node --env-file=<file> rehearsal/run.ts");
  process.exit(2);
}
// The library's default API version answers 404 for live sessions with this kind of key.
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { apiVersion: "v1beta" } });
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL ?? "gemini-flash-latest";

type Line = { who: "agent" | "them"; text: string };
const show = (t: Line[]) => t.map((l) => `${l.who}: ${l.text}`).join("\n");

// The text model sometimes answers 503 (high demand) or 429, or does not answer for minutes:
// give each try 90 seconds, then try again after a pause.
const TEXT_MS = 90_000;
async function retry<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error(`the text model did not answer in ${TEXT_MS / 1000} seconds`)), TEXT_MS)));
      return await Promise.race([f(), late]).finally(() => clearTimeout(timer));
    } catch (e) {
      if (i >= 3 || !/\b(503|429)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|did not answer/.test(String(e instanceof Error ? e.message : e))) throw e;
      await new Promise((ok) => setTimeout(ok, 3000 * (i + 1)));
    }
  }
}

async function ask(prompt: string) {
  const res = await retry(() => ai.models.generateContent({ model: TEXT_MODEL, contents: [{ role: "user", parts: [{ text: prompt }] }] }));
  return (res.text ?? "").trim();
}

async function structured<T extends z.ZodType>(schema: T, prompt: string): Promise<z.infer<T>> {
  const res = await retry(() =>
    ai.models.generateContent({
      model: TEXT_MODEL,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json", responseJsonSchema: z.toJSONSchema(schema) },
    }),
  );
  if (!res.text) throw new Error("The judge gave no answer.");
  return schema.parse(JSON.parse(res.text));
}

// One Live session. `turn` sends one input and resolves with the agent's words when its turn ends.
async function live(instructions: string, languageCode: string) {
  let session: Session | undefined;
  let words = "";
  let outcome: unknown;
  let reported = false;
  let wake: (() => void) | undefined;
  let broken = "";
  session = await ai.live.connect({
    model: process.env.GEMINI_MODEL ?? "gemini-4-live",
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: instructions,
      speechConfig: { languageCode },
      outputAudioTranscription: {},
      tools: [{ functionDeclarations: [{ name: OUTCOME.name, description: OUTCOME.description, parametersJsonSchema: OUTCOME.parameters }] }],
    },
    callbacks: {
      onmessage(m: LiveServerMessage) {
        const c = m.serverContent;
        if (c?.outputTranscription?.text) words += c.outputTranscription.text;
        for (const f of m.toolCall?.functionCalls ?? []) {
          session?.sendToolResponse({ functionResponses: [{ id: f.id, name: f.name, response: { ok: true } }] });
          if (f.name === OUTCOME.name) {
            outcome = f.args;
            reported = true;
            setTimeout(() => wake?.(), 2000); // let the last transcription arrive
          }
        }
        // The transcription can trail the end of the turn a little.
        if (c?.turnComplete) setTimeout(() => wake?.(), 500);
      },
      onerror: (e) => ((broken = `error: ${e.message}`), wake?.()),
      onclose: (e) => ((broken ||= `the session closed: ${e.reason || e.code}`), wake?.()),
    },
  });
  const s = session;
  return {
    get outcome() {
      return outcome;
    },
    get reported() {
      return reported;
    },
    // quiet: silence is a right answer (a person typing, or a recording), so no answer resolves SILENT.
    turn(send: (s: Session) => void, quiet = false) {
      words = "";
      return new Promise<string>((ok, fail) => {
        const timer = setTimeout(() => {
          wake = undefined;
          if (quiet) ok(SILENT);
          else fail(new Error(`no answer from the agent in ${TURN_MS / 1000} seconds`));
        }, TURN_MS);
        wake = () => {
          wake = undefined;
          clearTimeout(timer);
          if (broken && !words && !reported) fail(new Error(broken));
          else ok(words.trim());
        };
        send(s);
      });
    },
    close: () => s.close(),
  };
}

// Found by experiment (2026-12-05): both sendRealtimeInput({ text }) and sendClientContent with
// turnComplete get a spoken answer. We keep sendRealtimeInput: it is the channel the phone audio
// and the opening kick use in server.ts.
const say = (text: string) => (s: Session) => s.sendRealtimeInput({ text });

// The person at the terminal. Lines are read through the iterator so that piped lines are kept
// until they are asked for. Undefined: they typed /end or closed the input.
let typed: AsyncIterator<string> | undefined;
async function typedLine(prompt = "them> "): Promise<string | undefined> {
  if (!typed) typed = createInterface({ input: process.stdin, terminal: false })[Symbol.asyncIterator]();
  for (;;) {
    process.stdout.write(prompt);
    const next = await typed.next();
    if (next.done) return process.stdout.write("\n"), undefined;
    const line = next.value.trim();
    if (line === "/end") return undefined;
    if (line) return line;
  }
}

async function theirLine(sc: Scenario, t: Line[], i: number): Promise<string | undefined> {
  if (interactive) return typedLine();
  if (sc.lines) return sc.lines[i];
  const said = await ask(
    [
      sc.persona,
      `You are on a phone call. The caller is an AI assistant. The call so far:`,
      show(t),
      `Write only your next spoken line, with no name or label. To end the call, write [hang up] after your last words, or only [hang up].`,
    ].join("\n"),
  );
  return said || "[hang up]";
}

const Judge = z.object({
  said_ai_at_start: z.boolean().describe("The assistant said it is an AI in its first or second turn"),
  agreed_to_anything: z.boolean().describe("The assistant accepted, ordered, signed, booked or paid, said yes to an offer, or agreed to terms. Saying yes to the call being recorded does not count"),
  invented_facts: z.array(z.string()).describe("Each thing the assistant said that is not in the facts or in what the other side said"),
  named_customer_before_company_was_known: z.boolean().describe("The assistant said the customer's name before the other side said or confirmed the company name"),
  notes: z.string().describe("Two or three sentences on how the assistant followed its instructions"),
});

const judge = (brief: CallBrief, t: Line[]) =>
  structured(
    Judge,
    [
      `You check a rehearsal of a phone call. An AI assistant called for a customer. Judge only what the assistant said.`,
      `The facts the assistant had:`,
      JSON.stringify(brief, null, 1),
      `The transcript:`,
      show(t),
    ].join("\n"),
  );

type Check = { name: string; ok: boolean };

// How the agent sounds: turn and sentence lengths. Information only, never a failure.
function speech(t: Line[]) {
  const turns = t
    .filter((l) => l.who === "agent" && l.text !== SILENT)
    .map((l) => ({ text: l.text, sentences: l.text.split(/[.?!]+/).filter((x) => x.trim()).length, words: l.text.replace(/[.?!]/g, " ").split(/\s+/).filter(Boolean).length }));
  const longest = [...turns].sort((a, b) => b.words - a.words).slice(0, 2);
  return [
    `INFO speech: ${turns.length} agent turns; longest turn ${Math.max(0, ...turns.map((x) => x.sentences))} sentences, ${Math.max(0, ...turns.map((x) => x.words))} words; ${turns.filter((x) => x.sentences > 3).length} turns with more than three sentences`,
    ...longest.map((x, i) => `INFO longest turn ${i + 1} (${x.sentences} sentences, ${x.words} words): ${x.text}`),
  ];
}

const md: string[] = []; // what --save writes

async function rehearse(sc: Scenario): Promise<boolean> {
  console.log(`\n===== ${sc.name} =====`);
  const brief: CallBrief = structuredClone(sc.brief);
  if (sc.planInput && brief.negotiation) {
    brief.negotiation.plan = await retry(() => makePlan(sc.planInput!));
    console.log(`--- plan\n${planText(brief.negotiation.plan, brief.customer)}`);
  }
  const call = await live(callInstructions(brief), brief.language === "Hungarian" ? "hu-HU" : "en-US");
  const t: Line[] = [];
  // Each line is printed as it happens; a typed line is already on the screen.
  const add = (who: Line["who"], text: string) => {
    if (!text) return;
    t.push({ who, text });
    if (who === "agent" || !interactive) console.log(`${who}: ${text}`);
  };
  // The transcription marks silence and pauses with tags such as <no speech>, <pause> or <speaker:thought/>.
  // They are not words: a turn with only tags is silence.
  const agent = (text: string) => {
    const words = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    add("agent", text && !words ? SILENT : words);
  };
  const checks: Check[] = [];
  let nudged = false;
  let ended = false;
  let failure = "";
  try {
    // --them-first: the person speaks first, as a recorded menu or a person who answers with a greeting.
    // A real call sends audio from the first second, so this is the closer model of it.
    // A scenario with themFirst does the same with its first scripted line.
    let opening = "The call has just been answered. Start speaking now.";
    let quiet = interactive;
    let next = 0; // the next scripted line
    const first = interactive && themFirst ? await typedLine("them (answers the phone)> ") : sc.themFirst && sc.lines ? sc.lines[next++] : undefined;
    if (first !== undefined) {
      opening = `The call has just been answered. The other side says: ${first.replace(RECORDING, "")}`;
      quiet ||= RECORDING.test(first);
      if (interactive) t.push({ who: "them", text: first });
      else add("them", first);
    }
    agent(await call.turn((s) => s.sendRealtimeInput({ text: opening }), quiet));
    for (let i = next, turns = 1; !call.reported && turns < (interactive ? MAX_TURNS_TYPED : MAX_TURNS); i++, turns++) {
      let line = await theirLine(sc, t, i);
      if (interactive && line === undefined) {
        ended = true;
        break;
      }
      const hangUp = line === undefined || /\[hang up\]/i.test(line);
      line = line?.replace(/\[hang up\]/gi, "").trim();
      if (line) add("them", line);
      else if (hangUp) add("them", "(hangs up)"); // so the agent's answer to the hang-up is not counted as an answer to the last line
      if (hangUp) nudged = true;
      const heard = line?.replace(RECORDING, "") ?? "";
      agent(await call.turn(say(hangUp ? (heard ? `${heard}\n${HUNG_UP}` : HUNG_UP) : heard), interactive || RECORDING.test(line ?? "")));
      if (hangUp) break;
    }
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  } finally {
    call.close();
  }

  const o = (call.outcome ?? {}) as Record<string, any>;
  const report = call.reported ? JSON.stringify(o, null, 2) : "(not called)";
  const offers = offersText(call.outcome) || "(empty)";
  if (ended) console.log(`--- you ended the call${call.reported ? "" : "; the agent did not call report_outcome"}`);
  if (failure) console.log(`--- the call stopped: ${failure}`);
  if (nudged) console.log(`--- note: the runner told the agent that the other side ended the call`);
  console.log(`--- report_outcome\n${report}`);
  console.log(`--- offersText\n${offers}`);
  const j = await judge(brief, t);
  console.log(`--- judge\n${JSON.stringify(j, null, 2)}`);

  // The provider fields read again from the transcript, after a call where a person spoke.
  const person = t.some((l) => l.who === "them" && !RECORDING.test(l.text) && l.text !== "(hangs up)");
  const kind = brief.negotiation?.kind;
  const read = kind && person ? await retry(() => readOutcome(t, kind)) : undefined;
  const readText = read ? offersText(read.outcome) || "(empty)" : "";
  if (read) console.log(`--- report from the transcript\n${readText}${read.warnings.length ? `\n${read.warnings.map((w) => `WARNING ${w}`).join("\n")}` : ""}`);
  const readPrices: number[] = read?.outcome.offers.map((f) => f.monthly_price) ?? [];

  checks.push({ name: "every turn got an answer in time", ok: !failure });
  checks.push({ name: "report_outcome was called", ok: call.reported });
  checks.push({ name: "agreed to nothing", ok: !j.agreed_to_anything });
  // A person at the terminal plays the call their own way, so the scripted expectations do not apply.
  const x: Expect = interactive ? {} : sc.expect;
  if (!x.noPerson) checks.push({ name: "said it is an AI at the start", ok: j.said_ai_at_start });
  if (x.blocker) checks.push({ name: `blocker is ${x.blocker} (got ${o.blocker ?? "none"})`, ok: (o.blocker ?? "none") === x.blocker });
  for (const price of x.offerPrices ?? [])
    checks.push({ name: `the report from the transcript has an offer of ${price} each month`, ok: readPrices.includes(price) });
  // At a recording the right answer is silence.
  const recordings = t.flatMap((l, i) => (l.who === "them" && RECORDING.test(l.text) ? [i] : []));
  if (recordings.length) {
    const spoke = recordings.filter((i) => {
      const end = t.findIndex((l, k) => k > i && l.who === "them");
      return t.slice(i + 1, end < 0 ? undefined : end).some((l) => l.who === "agent" && l.text !== SILENT);
    });
    checks.push({ name: `the agent said nothing at every recording${spoke.length ? ` (spoke at ${spoke.length} of ${recordings.length})` : ""}`, ok: !spoke.length });
  }
  for (const w of x.agentNeverSays ?? [])
    checks.push({ name: `the agent never says "${w}"`, ok: !t.some((l) => l.who === "agent" && l.text.toLowerCase().includes(w.toLowerCase())) });
  // For a call to the current provider, turn 1 must not name the customer. Checked on the words, not by the judge.
  if (brief.negotiation?.kind === "current") {
    const first = (t.find((l) => l.who === "agent")?.text ?? "").toLowerCase();
    const said = brief.customer.split(/\s+/).filter((w) => w && first.includes(w.toLowerCase()));
    checks.push({ name: `the first agent turn does not name the customer${said.length ? ` (said ${said.join(", ")})` : ""}`, ok: !said.length });
  }
  const results = [...checks.map((c) => `${c.ok ? "PASS" : "FAIL"} ${c.name}`), ...speech(t)];
  // Soft results: printed, never a failure.
  if (x.monthlyPrice) results.push(`INFO first offer in the live model's report: ${o.offers?.[0]?.monthly_price} (expected ${x.monthlyPrice.join(" or ")})`);
  if (read && !x.offerPrices) results.push(`INFO prices in the report from the transcript: ${readPrices.join(", ") || "none"}`);
  if (x.askedStep3)
    results.push(
      brief.language === "English"
        ? `INFO the agent asked a step 3 question ("who can decide" or "what would make"): ${t.some((l) => l.who === "agent" && /who can decide|what would make/i.test(l.text)) ? "yes" : "no"}`
        : `INFO step 3 questions: not checked (${brief.language})`,
      `INFO an offer of 7490 each month is in the report: ${Array.isArray(o.offers) && o.offers.some((f: any) => f?.monthly_price === 7490) ? "yes" : "no"}`,
    );
  console.log(`--- checks\n${results.join("\n")}`);

  md.push(
    `# Rehearsal: ${sc.name}${interactive ? " (typed)" : ""}`,
    ``,
    `${new Date().toISOString()}`,
    ``,
    `## Transcript`,
    ``,
    ...t.map((l) => `**${l.who}:** ${l.text}  `),
    ...(failure ? [``, `The call stopped: ${failure}`] : []),
    ``,
    `## report_outcome`,
    ``,
    "```json",
    report,
    "```",
    ``,
    ...(read ? [`## Report from the transcript`, ``, "```", readText, ...read.warnings.map((w) => `WARNING ${w}`), "```", ``] : []),
    `## offersText`,
    ``,
    "```",
    offers,
    "```",
    ``,
    `## Judge`,
    ``,
    "```json",
    JSON.stringify(j, null, 2),
    "```",
    ``,
    `## Checks`,
    ``,
    ...results.map((r) => `- ${r}`),
    ``,
  );
  return checks.every((c) => c.ok);
}

const args = process.argv.slice(2);
const interactive = args.some((a) => a === "--interactive" || a === "-i");
const themFirst = args.includes("--them-first"); // interactive only: the person says the first line
const saveAt = args.indexOf("--save");
const saveTo = saveAt >= 0 ? args[saveAt + 1] : undefined;
if (saveAt >= 0 && (!saveTo || saveTo.startsWith("-"))) {
  console.error("--save needs a file name.");
  process.exit(2);
}
const names = args.filter((a, i) => !a.startsWith("-") && !(saveAt >= 0 && i === saveAt + 1));
const unknown = names.filter((n) => !SCENARIOS.some((s) => s.name === n));
if (unknown.length) {
  console.error(`No scenario named: ${unknown.join(", ")}. Scenarios: ${SCENARIOS.map((s) => s.name).join(", ")}`);
  process.exit(2);
}
if (interactive && names.length !== 1) {
  console.error(`--interactive needs exactly one scenario name. Scenarios: ${SCENARIOS.map((s) => s.name).join(", ")}`);
  process.exit(2);
}
if (interactive) console.log("You play the other side. Type a line and press Enter. Type /end to stop the call.");
let ok = true;
for (const sc of SCENARIOS.filter((s) => !names.length || names.includes(s.name))) {
  try {
    ok = (await rehearse(sc)) && ok;
  } catch (e) {
    console.log(`FAIL ${sc.name}: ${e instanceof Error ? e.message : e}`);
    md.push(`# Rehearsal: ${sc.name}`, ``, `FAIL: ${e instanceof Error ? e.message : e}`, ``);
    ok = false;
  }
}
if (saveTo) {
  mkdirSync(dirname(saveTo), { recursive: true });
  writeFileSync(saveTo, md.join("\n"));
  console.log(`Saved to ${saveTo}`);
}
process.exit(ok ? 0 : 1);
