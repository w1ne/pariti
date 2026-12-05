// The path of a price call (path.ts), wired to the agent server: the person's stored state, WhatsApp, the website
// (web/app/api/path), the phone line, the price table and the deferred jobs of agent.ts.
// agent.ts and rich.ts import this file and it imports them: it uses them inside functions only.

import { z } from "zod";
import { OpeningHours } from "../web/lib/hours.ts";
import { Plan, num } from "../web/lib/negotiator.ts";
import type { Offer } from "../web/lib/offer.ts";
import { ContractFacts } from "../web/lib/schema.ts";
import * as A from "./agent.ts";
import { chatLanguage } from "./language.ts";
import { testLockOn } from "./numbers.ts";
import { cardOffer, emptyState, engine, finalOffers, introText, pathText, prepare, spokenName, target, type Deps, type PathState, type Run, type Search } from "./path.ts";
import * as R from "./rich.ts";

const env = (k: string, d = "") => process.env[k] || d;
const WEB = env("WEB_URL", "https://pariti.co");
// One switch for the line after each call. Off ("0"): the person sees only the offers at the end.
const PROGRESS = env("PATH_PROGRESS") !== "0";

// --- The website (web/app/api/path), server to server with the shared secret. Every answer is checked.
const Contact = z.object({ phone: z.string().max(30).optional(), hours: OpeningHours.optional() });
const Searched = z.object({ rivals: z.array(Contact.extend({ company: z.string().min(1).max(80) })).max(3), own: Contact, searchFailed: z.boolean() });
const ReadAnswer = z.object({ facts: ContractFacts.nullable() }).and(Searched.partial());
const Now = z.object({ company: z.string(), plan: z.string().optional(), monthly: z.number(), currency: z.string(), detail: z.string().optional(), loyalty: z.string().optional() });
const PlanAnswer = z.object({
  plan: z.string(),
  negotiation: z.object({
    kind: z.literal("current"),
    company: z.string(),
    service: z.string(),
    now: Now,
    plan: Plan,
    identity: z.string().optional(),
    customerNumber: z.string().optional(),
    permission: z.boolean().optional(),
    otherOffers: z.string().optional(),
    cheaper: z.boolean().optional(),
  }),
});

async function web<T extends z.ZodType>(schema: T, form: FormData, timeoutMs: number): Promise<z.infer<T>> {
  const res = await fetch(`${WEB}/api/path`, { method: "POST", body: form, headers: { "x-voice-secret": env("VOICE_SECRET") }, signal: AbortSignal.timeout(timeoutMs) });
  const body: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = z.object({ error: z.string() }).safeParse(body);
    throw new Error(e.success ? e.data.error : `The website answered ${res.status}.`);
  }
  return schema.parse(body);
}

type Doc = { files?: { data: Buffer; type: string }[]; pasted?: string };
async function read(doc: Doc, search: boolean) {
  const form = new FormData();
  form.append("kind", "read");
  if (search) form.append("search", "1");
  for (const [i, f] of (doc.files ?? []).entries()) form.append("files", new Blob([new Uint8Array(f.data)], { type: f.type }), `document-${i}`);
  form.append("text", doc.pasted ?? "");
  return web(ReadAnswer, form, 200_000);
}

// --- The deal of a contract, saved with track_deal's own storage (agent.ts dealsOf, saveDeals).
const isoCurrency = (c: string) => (/^(ft|huf|forints?)$/i.test(c.trim()) ? "HUF" : /^[A-Za-z]{3}$/.test(c.trim()) ? c.trim().toUpperCase() : undefined);
async function saveDeal(owner: string, facts: ContractFacts, providerPhone?: string) {
  const deals = await A.dealsOf(owner);
  const name = spokenName(facts).toLowerCase();
  let d = deals.find((x) => (x.other ?? "").toLowerCase() === name && !["agreed", "no_deal", "dropped"].includes(x.status));
  if (!d) deals.push((d = { id: Math.max(0, ...deals.map((x) => x.id)) + 1, what: facts.plan || facts.service, status: "found" }));
  const currency = isoCurrency(facts.currency);
  Object.assign(d, {
    other: spokenName(facts),
    what: facts.plan || facts.service,
    amount: facts.monthly,
    cost: `${num(facts.monthly)} ${facts.currency} a month`,
    period: "month" as const,
    goal: d.goal ?? ("negotiate" as const),
    ...(currency ? { currency } : {}),
    ...(facts.loyalty ? { renews: `loyalty period: ${facts.loyalty}` } : {}),
    ...(providerPhone && !d.otherPhone ? { otherPhone: providerPhone } : {}),
  });
  await A.saveDeals(owner, deals);
  return d.id;
}

// --- The dependencies of the engine.
const lang = async (owner: string) => {
  const m = await A.meta(owner);
  return chatLanguage(owner, m.settings?.language, m.lastLang);
};
const send = async (owner: string, text: string) => {
  const io = A.channel();
  if (!io) throw new Error("The chat is not started.");
  await io.send(owner, text);
};
const deps: Deps = {
  now: () => Date.now(),
  tz: env("GOOGLE_TZ", "Europe/Budapest"),
  progress: PROGRESS,
  testLock: () => testLockOn(),
  async load(owner) {
    const s = (await A.meta(owner)).path;
    return s ? { ...emptyState(), ...s } : emptyState();
  },
  save: (owner, s) => A.setMeta(owner, { path: s }),
  lang,
  send,
  async propose(owner, text, deals, buttons) {
    const io = A.channel();
    if (!io) return;
    await R.bindChoice(owner, io.send, { kind: "buttons", body: text, buttons: [] }, { kind: "found", deals }, buttons);
  },
  async showOffers(owner, run, question, offers) {
    const io = A.channel();
    if (!io) return;
    const l = await lang(owner);
    await R.showPathOffers(owner, io.send, run.deal, question, offers.map((o) => cardOffer(o, l)), pathText(l).keep);
  },
  async search(facts) {
    const form = new FormData();
    form.append("kind", "search");
    form.append("facts", JSON.stringify(facts));
    return web(Searched, form, 150_000);
  },
  async plan(run, called) {
    const table = await A.prices.brief(run.provider).catch((e) => (console.error("prices:", e instanceof Error ? e.message : e), []));
    const form = new FormData();
    form.append("kind", "plan");
    form.append("facts", JSON.stringify(run.facts));
    if (called) form.append("offers", JSON.stringify(called.slice(0, 30)));
    form.append("table", JSON.stringify(table.slice(0, 8)));
    return (await web(PlanAnswer, form, 150_000)).negotiation;
  },
  async dial(owner, d) {
    const phone = A.channel()?.phone;
    if (!phone) throw new Error("No phone line.");
    return phone.callOtherSide(
      { to: d.to, customer: d.customer, job: "", asks: [], for: owner, deal: d.deal, negotiation: d.negotiation, anyNumber: d.anyNumber, tag: d.tag },
      (_text, outcome) => void pathEnded(owner, d.tag, outcome).catch((e) => console.error("path result:", e)),
    );
  },
  schedule: (owner, deal, at) => A.schedulePath(owner, deal, at),
  pause: (ms) => new Promise((done) => setTimeout(done, ms)),
  async setDeal(owner, deal, status) {
    const all = await A.dealsOf(owner);
    const d = all.find((x) => x.id === deal);
    if (!d) return;
    d.status = status;
    await A.saveDeals(owner, all);
  },
};
const E = engine(deps);

// --- What agent.ts, rich.ts and server.ts call.

// find_better_price: a document the person sent in the chat. Reads it, searches, and asks with [Start the calls] [Not now].
// Returns the text for the agent.
// send: the send of the agent's turn, so the turn knows that the person got an answer.
export async function findBetterPrice(owner: string, doc: Doc, send: A.Send): Promise<string> {
  const test = testLockOn();
  if (test && A.isWeb(owner))
    return "Not started: the calls of a run ring the person's own phone while calls are in test mode, and this person has no phone number (a website account). Tell them in one line that the calls need a phone: they can connect WhatsApp on this page. Offer nothing else.";
  const found = await read(doc, true);
  const facts = found.facts;
  if (!facts)
    return "This document has no provider with a price each month (for example a rental contract or a quote), so there is nothing to call around for. Tell them so in one line, and offer to check the terms of the contract (check_document).";
  const search: Search = { rivals: found.rivals ?? [], own: found.own ?? {}, searchFailed: found.searchFailed ?? true };
  const deal = await saveDeal(owner, facts, test ? undefined : target(false, owner, search.own.phone));
  const run = prepare(owner, deal, facts, search, test, Date.now(), spokenName(facts));
  if (!(await E.offer(owner, run))) return `The calls for deal #${deal} are in progress. Tell them in one line that the offers come when the calls end.`;
  const l = await lang(owner);
  const t = pathText(l);
  const intro = introText(run, l);
  if (intro.canStart) await R.bindChoice(owner, send, { kind: "buttons", body: intro.text, buttons: [] }, { kind: "path", deal }, [{ choice: "go", title: t.start }, { choice: "no", title: t.notNow }]);
  else await send(owner, intro.text);
  return `Saved as deal #${deal}. Sent to the customer, written by code:\n${intro.text}\n${intro.canStart ? "With the buttons Start the calls and Not now. Nothing is dialed until they tap Start the calls. " : ""}Do not repeat it and do not ask for a goal: the plan of the calls sets it.`;
}

// A document that Pariti found itself (Drive, Gmail, the bills address): its facts and its deal, for the next proposal.
// No search and no call. Nothing is sent to the person here.
export async function noteFound(owner: string, doc: Doc) {
  const found = await read(doc, false);
  if (!found.facts) return;
  const deal = await saveDeal(owner, found.facts);
  await E.addFound(owner, deal, found.facts);
}

export const proposeFound = (owner: string) => E.propose(owner).catch((e) => console.error("path proposal:", e instanceof Error ? e.message : e));
export const startPath = (owner: string, deal: number, allowed: () => boolean) => E.start(owner, deal, allowed);
export const stopPath = (owner: string, deal: number) => E.stop(owner, deal);
export const approveFound = (owner: string, deals: number[], allowed: () => boolean) => E.approve(owner, deals, allowed);
export const declineFound = (owner: string) => E.decline(owner);
export const pathWake = (owner: string, deal: number) => E.wake(owner, deal);
export const pathEnded = (owner: string, tag: string, outcome: unknown) => E.ended(owner, tag, outcome);
export const offersAnswered = (owner: string, deal: number) => E.answered(owner, deal).catch((e) => console.error("path answered:", e instanceof Error ? e.message : e));

// The contracts of a proposal as rows of a list, for "Choose".
export async function foundRows(owner: string, deals: number[]) {
  const s: PathState = await deps.load(owner);
  return s.found.filter((f) => deals.includes(f.deal)).map((f) => ({ deal: f.deal, title: f.facts.provider, description: `${f.facts.service}: ${num(f.facts.monthly)} ${f.facts.currency}` }));
}

// The offers of a run, for "See offers" on its deal card; null when the deal never had a run. A deal with a run shows
// only the run's offers: Deal.offers has no company and no number, and a pick must call the provider that made the offer.
export async function runOffers(owner: string, deal: number) {
  const r: Run | undefined = (await deps.load(owner)).runs[String(deal)];
  if (!r) return null;
  if (!r.offered) return [];
  const l = await lang(owner);
  return finalOffers(r).map((o: Offer) => cardOffer(o, l));
}

// The name on the contract of a run: the call back gives it, as the /talk test page does.
export const runCustomer = async (owner: string, deal: number) => (await deps.load(owner)).runs[String(deal)]?.facts.customer;
