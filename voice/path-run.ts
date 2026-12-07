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
import { mockTarget } from "./mock.ts";
import { handleDocuments, type BatchDeps, type SentDoc } from "./batch.ts";
import { emptyState, engine, isStartTitle, iso, missingNumbers, offersView, providerKey, type Mode, finalOffers, introText, pathText, prepare, spokenName, target, type Deps, type PathState, type Run, type Search } from "./path.ts";
import * as R from "./rich.ts";

const env = (k: string, d = "") => process.env[k] || d;
const WEB = env("WEB_URL", "https://pariti.co");
// One switch for the line after each call. Off unless PATH_PROGRESS=1: the person sees only the offers at the end.
const PROGRESS = env("PATH_PROGRESS") === "1";

// --- The website (web/app/api/path), server to server with the shared secret. Every answer is checked.
const Contact = z.object({ phone: z.string().max(120).optional(), hours: OpeningHours.optional() });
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

// facts: a deal's facts that code already has (find_better_price with deal_id): no reading; deal: that deal is the one saved.
type Doc = { files?: { data: Buffer; type: string }[]; pasted?: string; facts?: ContractFacts; deal?: number };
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
const saveDeal = (owner: string, facts: ContractFacts, providerPhone?: string, id?: number) => A.withDeals(owner, () => saveDealNow(owner, facts, providerPhone, id));
async function saveDealNow(owner: string, facts: ContractFacts, providerPhone?: string, id?: number) {
  const deals = await A.dealsOf(owner);
  const name = spokenName(facts).toLowerCase();
  let d = (id != null ? deals.find((x) => x.id === id) : undefined) ?? deals.find((x) => (x.other ?? "").toLowerCase() === name && !["agreed", "no_deal", "dropped"].includes(x.status));
  if (!d) deals.push((d = { id: await A.newDealId(owner, deals), what: facts.plan || facts.service, status: "found" }));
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

// The offers message of a run, with the dashboard link where its recordings and transcripts are.
async function viewOf(owner: string, run: Run, offers: Offer[], head?: string) {
  return offersView(run, offers, await lang(owner), await deps.link(owner), head);
}
// The offers also stay on the deal (Deal.offers, stored data of its own shape), for the deal list and the dashboard.
async function keepOnDeal(owner: string, deal: number, offers: Offer[]) {
  const all = await A.dealsOf(owner);
  const d = all.find((x) => x.id === deal);
  if (!d) return;
  const test = runMode() !== "real" || !!(await A.redirects.of(owner)); // a test, mock or demo call
  d.offers = offers.map((o) => ({
    label: o.plan ? `${o.company}: ${o.plan}` : o.company,
    company: o.company, // the company that made the offer: the price table files it there (prices.ts dealRows)
    ...(test && { test: true }), // a test, mock or demo call: kept on the deal, never a price in the table
    amount: o.monthly,
    lockInMonths: o.loyaltyMonths ? o.loyaltyMonths : null,
    permanent: !(o.discountMonths && o.afterDiscount !== undefined && o.afterDiscount !== o.monthly),
    at: Date.now(),
  }));
  await A.saveDeals(owner, all);
}

// --- The dependencies of the engine.
// MOCK_PROVIDERS=1 sends every call to a pretend provider (mock.ts: then any number is a mock target).
const runMode = (): Mode => (process.env.MOCK_PROVIDERS === "1" && mockTarget("") ? "mock" : testLockOn() ? "test" : "real");
const lang = async (owner: string) => {
  const m = await A.meta(owner);
  return chatLanguage(owner, m.settings?.language, m.lastLang);
};
// Every message of the path goes to the person and into their thread (agent.ts told), so the model knows the true
// state of the calls and does not invent one.
const send = async (owner: string, text: string) => {
  const io = A.channel();
  if (!io) throw new Error("The chat is not started.");
  await io.send(owner, text);
  await A.told(owner, text);
};
// The same for a send that is not the channel's (a turn's send, a tap's send).
export async function say(owner: string, text: string, by: A.Send) {
  await by(owner, text);
  await A.told(owner, text);
}
// The search for other providers (and the numbers) of a contract, started as soon as its facts are known (prefetch:
// track_deal) and reused by the run of the same provider, service and currency for SEARCH_KEEP_MS. A failed search
// is not kept.
const SEARCH_KEEP_MS = 30 * 60_000;
const searches = new Map<string, { at: number; p: Promise<z.infer<typeof Searched>> }>();
const searchKey = (f: ContractFacts) => [providerKey(f.provider), f.service.trim().toLowerCase(), f.currency.trim().toUpperCase()].join("|");
export function searchFor(facts: ContractFacts) {
  const k = searchKey(facts);
  const hit = searches.get(k);
  if (hit && Date.now() - hit.at < SEARCH_KEEP_MS) return hit.p;
  const form = new FormData();
  form.append("kind", "search");
  form.append("facts", JSON.stringify(facts));
  const p = web(Searched, form, 150_000);
  searches.set(k, { at: Date.now(), p });
  p.then((r) => r.searchFailed && searches.get(k)?.p === p && searches.delete(k), () => searches.get(k)?.p === p && searches.delete(k));
  for (const [x, v] of searches) if (Date.now() - v.at > SEARCH_KEEP_MS) searches.delete(x);
  return p;
}
// Start the search now, in the background: the call card later finds it done.
export const prefetchSearch = (facts: ContractFacts) => void searchFor(facts).catch(() => {});
const STARTED = Date.now();
const AGENT = env("AGENT_URL", "http://127.0.0.1:8788");
// The calls of the voice agent now (calls and ringing), as update.sh reads them. A voice agent that does not answer
// counts as idle: then it runs no call.
async function callsLive() {
  const res = await fetch(`${AGENT}/busy`, { headers: { "x-voice-secret": env("VOICE_SECRET") }, signal: AbortSignal.timeout(5000) }).catch(() => null);
  const body = z.object({ busy: z.number() }).safeParse(await res?.json().catch(() => null));
  return res?.ok && body.success ? body.data.busy : 0;
}
const deps: Deps = {
  now: () => Date.now(),
  startedAt: () => STARTED,
  callsLive,
  tz: env("GOOGLE_TZ", "Europe/Budapest"),
  progress: PROGRESS,
  mode: () => runMode(),
  async load(owner) {
    const s = (await A.meta(owner)).path;
    return s ? { ...emptyState(), ...s } : emptyState();
  },
  save: (owner, s) => A.setMeta(owner, { path: s }),
  lang,
  send,
  async propose(owner, text, deals, rows) {
    const io = A.channel();
    if (!io) return;
    const l = await lang(owner);
    await R.bindChoice(owner, io.send, { kind: "list", body: text, button: pathText(l).chooseButton, sections: [] }, { kind: "found", deals }, rows);
    await A.told(owner, text, true);
  },
  link: (owner) => A.dashboardLink(owner).catch((e) => (console.error("dashboard link:", e instanceof Error ? e.message : e), "")),
  async showOffers(owner, run, offers, head) {
    const io = A.channel();
    if (!io) return;
    const view = await viewOf(owner, run, offers, head);
    await R.bindChoice(owner, io.send, { kind: "list", body: view.body, button: view.button, sections: [] }, { kind: "pick", deal: run.deal, offers }, view.rows);
    await keepOnDeal(owner, run.deal, offers);
    await A.told(owner, view.body, true);
  },
  // The agent looks the numbers up in a turn of its own; when it ends without giving them, the run goes on with what it has.
  async lookup(owner, deal, provider, missing, searchFailed) {
    const io = A.channel();
    if (io)
      await A.turn(owner, `[They said yes to the calls for a contract that Pariti found (deal #${deal}). ${lookupNumbers(deal, provider, missing.join(", "), searchFailed, true)}]`, io.send, io.phone, "user").catch((e) => console.error("number lookup:", e instanceof Error ? e.message : e));
    await E.resume(owner, deal);
  },
  search: (facts) => searchFor(facts),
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
      { to: d.to, customer: d.customer, job: "", asks: [], for: owner, deal: d.deal, negotiation: d.negotiation, acceptance: d.acceptance, anyNumber: d.anyNumber, tag: d.tag },
      // The result first opens the deal's tasks again (they waited for this call), then the run goes on in code.
      (_text, outcome) => void A.hold(A.tasks.answered(owner, d.deal).then(() => pathEnded(owner, d.tag, outcome)).then(() => A.kickTasks(owner))).catch((e) => console.error("path result:", e)),
    );
  },
  schedule: (owner, deal, at) => A.schedulePath(owner, deal, at),
  pause: (ms) => new Promise((done) => setTimeout(done, ms)),
  async agreed(owner, deal, offer, evidence) {
    const all = await A.dealsOf(owner);
    const d = all.find((x) => x.id === deal);
    if (!d) return;
    Object.assign(d, { status: "agreed" as const, agreedAt: Date.now(), newAmount: offer.monthly, evidence });
    await A.saveDeals(owner, all);
  },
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

// A document the person sent: read it, search, save the deal, and ask with [Start the calls] [Not now].
// web: calls are in test mode and the person has no phone. busy: the calls for this contract go on.
// numbers: a new run with companies that code has no number to dial for; nothing was sent, the agent looks them up
// (text: their names) and calls find_better_price with them. Only when `lookup` is set: a turn of the agent follows.
type Offered = { status: "intro" | "no-price" | "web" | "busy" | "known" | "numbers"; text: string; deal?: number; provider?: string; searchFailed?: boolean };
async function offerDocument(owner: string, doc: Doc, send: A.Send, lookup = false): Promise<Offered> {
  const mode = runMode();
  const l = await lang(owner);
  const t = pathText(l);
  if (mode === "test" && A.isWeb(owner)) return { status: "web", text: t.needPhone };
  // The facts first: a contract with a recent run gets its one answer, and no search.
  const facts = doc.facts ?? (await read(doc, false)).facts;
  if (!facts) return { status: "no-price", text: "" };
  const known = await E.resent(owner, facts, doc.deal);
  if (known === true) return { status: "known", text: "" };
  if (known) return { status: "intro", text: await sendIntro(owner, known, send), deal: known.deal };
  const search = await deps.search(facts).catch((): Search => ({ rivals: [], own: {}, searchFailed: true }));
  const deal = await saveDeal(owner, facts, mode === "real" ? target("real", owner, search.own.phone) : undefined, doc.deal);
  const run = prepare(owner, deal, facts, search, mode, Date.now(), spokenName(facts));
  if (!(await E.offer(owner, run))) return { status: "busy", text: t.busy(run.provider), deal };
  const missing = missingNumbers(run);
  if (lookup && (missing.length || run.searchFailed)) return { status: "numbers", text: missing.join(", "), deal, provider: run.provider, searchFailed: run.searchFailed };
  return { status: "intro", text: await sendIntro(owner, run, send), deal };
}

// The intro of a run with its bound buttons [Start the calls] [Not now]. A new one makes the older buttons expire.
async function sendIntro(owner: string, run: Run, send: A.Send) {
  const l = await lang(owner);
  const t = pathText(l);
  const intro = introText(run, l);
  if (intro.canStart) await R.bindChoice(owner, send, { kind: "buttons", body: intro.text, buttons: [] }, { kind: "path", deal: run.deal }, [{ choice: "go", title: t.start }, { choice: "no", title: t.notNow }]);
  else await send(owner, intro.text);
  return intro.text;
}

// find_better_price with no document: the newest open question again, with fresh buttons. Returns the text for the agent.
// Also the way to learn how the calls are going: a running run comes back as its true state, in words, with no buttons;
// the offers of a finished run that wait for an answer are sent again.
// sent: code sent the person a message in this call (the turn then adds nothing).
export async function startAgain(owner: string, send: A.Send): Promise<{ text: string; sent: boolean }> {
  const t = pathText(await lang(owner));
  const now = await E.state(owner);
  if (now?.kind === "running") {
    await say(owner, now.text, send);
    return { text: "The status was sent by code. Say nothing more.", sent: true };
  }
  if (now) return { text: now.text, sent: true };
  const r = await E.again(owner);
  if (r === "proposal") return { text: "The open proposal of contracts was sent to them again, with fresh buttons, written by code. Do not repeat it.", sent: true };
  if (!r) return { text: `${t.sNone} No calls were started and none wait for their yes. For a deal you track (with its provider and price), call find_better_price again with its deal_id: no document is needed. Otherwise ask them to send the contract or a bill here.`, sent: false };
  await say(owner, t.sNotStarted, send);
  await sendIntro(owner, r, send);
  return { text: `Not started: the message about deal #${r.deal} was sent to them again, with fresh buttons Start the calls and Not now, written by code. Say nothing more. Nothing is dialed until they tap.`, sent: true };
}

// A typed status question (rich.ts first): the status message of the running run, sent by code. false: no run goes on.
// Where their price runs stand (the calls, an offer being taken), as the status message says it; "" when none.
export const runStatus = async (owner: string) => (await E.status(owner)) || "";
export async function sayStatus(owner: string, by: A.Send) {
  const text = await E.status(owner);
  if (!text) return false;
  await say(owner, text, by);
  return true;
}

// find_better_price: pasted text, or a document that waits from before. Returns the text for the agent.
// send: the send of the agent's turn, so the turn knows that the person got an answer.
// What the agent does when code has no number to dial for some companies: it looks them up itself, never the person first.
export const lookupNumbers = (deal: number, provider: string, missing: string, searchFailed = false, approved = false) =>
  `NOT DONE: nothing was sent to them yet. Code read it and saved it as deal #${deal} (${provider}), ` +
  (searchFailed ? `but its web search for other providers failed${missing ? `, and it has no number it can dial for: ${missing}` : ""}. ` : `but has no number it can dial for: ${missing} (Pariti's line calls from abroad: a short code or a domestic-only number cannot be dialed). `) +
  `Your next step, before you write anything to them: web_search, all searches together in one step: ` +
  (searchFailed ? `up to three other companies that sell the same service to homes in that country, and each one's customer service number; ` : "") +
  `${missing ? `each one's full international customer service number for home customers (e.g. "${missing.split(", ")[0]} customer service phone number from abroad +"), the company's own contact page first; ` : ""}` +
  `Then, in this same turn, call find_better_price with deal_id ${deal} and numbers: [{company, phone}] with what you found (a company that is not on the run yet is added as another provider to call): ${approved ? "they already said yes to these calls, so it starts them and code tells them" : "it sends them the message with the buttons"}. ` +
  `Leave out a company you truly cannot find; only after that message, ask them for that number in one line. Never tell them you cannot call someone, and do not ask them anything else now.`;
export async function findBetterPrice(owner: string, doc: Doc, send: A.Send, numbers?: { company: string; phone: string }[]): Promise<string> {
  const resume = async () => doc.deal != null && (await E.resume(owner, doc.deal));
  const resumed = "Started: they had already said yes to these calls, so the run goes on now with the numbers it has; code tells them. Say nothing more.";
  if (numbers?.length && doc.deal != null) {
    const r = await E.numbers(owner, doc.deal, numbers);
    // A number that cannot be dialed (a short code, too short, premium, outside the countries Pariti calls) goes back to
    // the agent, never on to the person.
    const bad = numbers.filter((n) => r.missing.some((m) => providerKey(m) === providerKey(n.company) || providerKey(m).includes(providerKey(n.company)) || providerKey(n.company).includes(providerKey(m))));
    if (bad.length)
      return `NOT DONE: nothing was sent yet. ${bad.map((n) => `${n.company}: "${n.phone}"`).join("; ")} cannot be dialed from Pariti's line (it needs the full international number with the country code; a short code, a premium number or a number outside the countries Pariti calls is refused). ` +
        `Search once more for the full number (web_search), then call find_better_price with deal_id ${doc.deal} and the corrected numbers; if there is none, call it with deal_id ${doc.deal} and no numbers: it sends the message without that company.`;
  }
  // An approved run that waited for these numbers (or the agent found none): it goes on, with no second question.
  if (await resume()) return resumed;
  const r = await offerDocument(owner, doc, send, true);
  if (r.status === "numbers") return lookupNumbers(r.deal!, r.provider!, r.text, r.searchFailed);
  if (r.status === "web")
    return "Not started: the calls of a run ring the person's own phone while calls are in test mode, and this person has no phone number (a website account). Tell them in one line that the calls need a phone: they can connect WhatsApp on this page. Offer nothing else.";
  if (r.status === "no-price")
    return "Code found no provider with a price each month in this document or text (for example it is a rental contract or a quote), so there is nothing to call around for. Tell them so in one line, and offer to check the terms of the contract (check_document). If it is a deal you track with a provider and a price, call find_better_price with its deal_id instead.";
  if (r.status === "busy") return `The calls for deal #${r.deal} are in progress. Tell them in one line that the offers come when the calls end.`;
  if (r.status === "known") return "Code already answered them about this contract: its calls were made lately. Say nothing more.";
  return `Saved as deal #${r.deal}. Sent to the customer, written by code:\n${r.text}\nNothing is dialed until they tap Start the calls. Do not repeat it and do not ask for a goal: the plan of the calls sets it.`;
}

// Files the person sent in the chat (batch.ts): handled here in code, with no turn of the model before.
const batchDeps = (send: A.Send): BatchDeps => ({
  async single(owner, doc) {
    try {
      const r = await offerDocument(owner, { files: doc.files }, send, true);
      if (r.status === "no-price") return "no-price";
      // Numbers that code could not find: the agent looks them up, then sends the message with the buttons.
      if (r.status === "numbers") {
        await A.turn(owner, `[The customer sent a contract or bill in this chat. ${lookupNumbers(r.deal!, r.provider!, r.text, r.searchFailed)}]`, send, undefined, "user", true);
        return "intro";
      }
      if (r.status === "known") return "intro";
      if (r.status !== "intro") await send(owner, r.text);
      await A.told(owner, r.text, r.status === "intro");
      return "intro";
    } catch (e) {
      console.error(`sent document for …${owner.slice(-4)}:`, e instanceof Error ? e.message.slice(0, 200) : e);
      await say(owner, pathText(await lang(owner)).readFailed, send);
      return "failed";
    }
  },
  async fallback(owner, doc, caption) {
    A.setDocument(owner, { files: doc.files });
    await A.turn(
      owner,
      `[The customer sent a document in this chat. Code read it: it has no provider with a price each month (for example a rental contract or a quote), so there is nothing to call around for. It is loaded as their document. Tell them so in one line and offer to check its terms (check_document). Do not call find_better_price for it.]${caption ? `\n${caption}` : ""}`,
      send,
    );
  },
  // A contract that the person sent together with others goes on the same list as the contracts Pariti found, and the
  // person answers one proposal for all of them: one yes for several contracts, never a question for each one.
  async read(owner, doc) {
    const facts = (await read({ files: doc.files }, false)).facts;
    if (!facts) return null;
    const deal = await saveDeal(owner, facts);
    await E.addFound(owner, deal, facts);
    return deal;
  },
  async propose(owner, total, deals, noPrice, failed) {
    const text = await E.sentBatch(owner, total, deals, noPrice, failed);
    if (text) await A.told(owner, text, true);
  },
  turn: (owner, caption) =>
    A.turn(owner, `[They wrote this together with the file(s) they sent. Code already read the file(s) and sent them the result with buttons: do not call check_document or find_better_price for them.]\n${caption}`, send, undefined, "user", true),
});
export const sentDocuments = (owner: string, docs: SentDoc[], send: A.Send) => handleDocuments(owner, docs, batchDeps(send));
export const sayReading = async (owner: string, by: A.Send) => say(owner, pathText(await lang(owner)).reading, by);
export const sayReadFailed = async (owner: string, by: A.Send) => say(owner, pathText(await lang(owner)).readFailed, by);

// A typed text that is exactly the title of the start button (an old button of the model, bound to nothing): the tap on
// the real button, when exactly one run waits for it. null: not such a text, or no single run waits.
export async function typedStart(owner: string, text: string) {
  return isStartTitle(text) ? E.oneAsked(owner) : null;
}

// A document that Pariti found itself (Drive, Gmail, the bills address): its facts and its deal, for the next proposal.
// No search and no call. Nothing is sent to the person here.
export async function noteFound(owner: string, doc: Doc) {
  const found = await read(doc, false);
  if (!found.facts) return;
  const deal = await saveDeal(owner, found.facts);
  await E.addFound(owner, deal, found.facts);
}

// An approved run that waits for the numbers the agent looks up.
export const waitsForNumbers = async (owner: string, deal: number) => {
  const r = (await deps.load(owner)).runs[String(deal)];
  return !!r?.approved && r.stage === "asked";
};
export const proposeFound = (owner: string) => E.propose(owner).catch((e) => console.error("path proposal:", e instanceof Error ? e.message : e));
export const startPath = (owner: string, deal: number, allowed: () => boolean) => E.start(owner, deal, allowed);
export const stopPath = (owner: string, deal: number) => E.stop(owner, deal);
export const approveFound = (owner: string, deals: number[], allowed: () => boolean) => E.approve(owner, deals, allowed);
export const declineFound = (owner: string) => E.decline(owner);
export const pathWake = (owner: string, deal: number) => E.wake(owner, deal);
export const pathEnded = (owner: string, tag: string, outcome: unknown) => E.ended(owner, tag, outcome);
// A row of a run's offers message (rich.ts pick).
export const pickOffer = (owner: string, deal: number, choice: Offer | "keep") => E.pick(owner, deal, choice);


// "See offers" on the deal card of a deal with a run: its offers message (no offers while it is answered or no run
// gave any). null: the deal had no run.
export async function runOffersView(owner: string, deal: number) {
  const r: Run | undefined = (await deps.load(owner)).runs[String(deal)];
  if (!r) return null;
  const offers = r.offered && !r.answered && !r.take ? finalOffers(r) : [];
  return { ...(await viewOf(owner, r, offers)), offers };
}

// A call of a price run, or the call to take one of its offers: its recording and transcript stay on the dashboard,
// with no message in the chat. A call of the deal made after its run started counts (the call record has no tag).
export async function isRunCall(owner: string, deal: number | null | undefined, startedAt: number) {
  if (deal == null) return false;
  const r = (await deps.load(owner)).runs[String(deal)];
  return !!r && r.stage !== "asked" && startedAt >= r.at;
}
