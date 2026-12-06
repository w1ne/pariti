// The path of a price call in the chat: read a contract, find other providers, phone each of them, phone the person's
// own provider with the best offer, then show every offer side by side. The calls start only after the person's yes:
// the tap on "Start the calls" for a document they sent, or the yes to a proposal of contracts that Pariti found.
//
// While the server's test lock is on, every call rings the person's own phone and the opening hours are not checked
// (see target). A pure state machine: storage, messages, the website, the phone and the clock come in as Deps (wired in path-run.ts),
// so tests run it without a server, a model or a phone. The state of each run is small and is stored per person.

import { WORKDAYS, nextOpen, type OpeningHours } from "../web/lib/hours.ts";
import type { Negotiation } from "../web/lib/negotiator.ts";
import { num } from "../web/lib/negotiator.ts";
import { offerLine, offerParts, offerToTake, offersOf, type Offer } from "../web/lib/offer.ts";
import type { ContractFacts } from "../web/lib/schema.ts";
import type { Lang } from "./language.ts";
import { callableNumber, inCallCountry, phoneNumber } from "./numbers.ts";

export const MAX_OTHERS = 3; // other providers in one run
export const MAX_TRIES = 2; // a call that reaches nobody is tried one more time
export const RETRY_MS = 30 * 60_000; // a real call that reached nobody is tried again after this
export const TEST_RETRY_MS = 60_000; // the same in the modes test and mock: the person waits for it
export const LOST_AFTER_MS = 90_000; // after a start: a call placed before it is lost when no result came in this time
export const LONG_CALL_MS = 3 * 60_000; // the status shows since when a call runs that is longer than this
export const GAP_MS = 8_000; // between two calls, as the /talk test page waits
// A call with no result after this counts as failed. The voice agent has no cap on the length of a real call (only the
// 90 seconds for the phone to join, and 7 minutes for the pretend provider), so 12 minutes.
export const STUCK_MS = 12 * 60_000;
export const SAFETY_MS = 3 * 60_000; // a wake-up while a run goes on, in case the process restarts between two calls
export const MARGIN_MS = 15 * 60_000; // a call starts only when the provider stays open this long
const PROPOSE = 3; // contracts in one proposal

export type CallState = "waiting" | "calling" | "done" | "failed" | "none"; // none: no number that Pariti may call
export type PathCall = { company: string; own: boolean; phone?: string; hours?: OpeningHours; state: CallState; tries: number; tag?: string; since?: number; at?: number; offers: Offer[] };
export type Run = {
  deal: number;
  facts: ContractFacts;
  provider: string; // the name as said on a call
  mode?: Mode; // where the calls ring (see target). Runs stored before it have only `test`.
  test?: boolean;
  stage: "asked" | "running" | "done" | "stopped";
  calls: PathCall[]; // the other providers first, then the own provider
  searchFailed: boolean;
  at: number;
  told: string[]; // waits that the person was told about
  offered?: boolean; // the offers message was sent
  answered?: boolean; // the person picked an offer or declined
};
export type Found = { deal: number; facts: ContractFacts; state: "new" | "proposed" | "approved" | "started" | "declined"; at: number };
// proposal.text and buttons: kept so find_better_price can send the same proposal again with fresh buttons.
export type PathState = { runs: Record<string, Run>; found: Found[]; proposal?: { deals: number[]; at: number; text?: string; buttons?: { choice: string; title: string }[] }; queue: number[]; paused?: boolean };
export type Contact = { phone?: string; hours?: OpeningHours };
export type Search = { rivals: (Contact & { company: string })[]; own: Contact; searchFailed: boolean };
export type Dial = { to: string; customer: string; negotiation: Negotiation; tag: string; deal: number; anyNumber: boolean };

export type Deps = {
  now(): number;
  tz: string;
  progress: boolean; // one line in the chat for each call; false: only the offers at the end
  load(owner: string): Promise<PathState>;
  save(owner: string, s: PathState): Promise<void>;
  lang(owner: string): Promise<Lang>;
  mode(): Mode; // MOCK_PROVIDERS=1: "mock"; else the test lock (NEGOTIATION_TEST_NUMBERS not "off"): "test"; else "real"
  send(owner: string, text: string): Promise<unknown>;
  propose(owner: string, text: string, deals: number[], buttons: { choice: string; title: string }[]): Promise<unknown>;
  showOffers(owner: string, run: Run, question: string, offers: Offer[]): Promise<unknown>;
  search(facts: ContractFacts): Promise<Search>;
  plan(run: Run, called: Offer[] | undefined): Promise<Negotiation>;
  dial(owner: string, d: Dial): Promise<string>;
  schedule(owner: string, deal: number, at: number): Promise<unknown>;
  pause(ms: number): Promise<void>;
  startedAt(): number; // when this server process started
  callsLive(): Promise<number>; // calls that the voice agent runs or rings now, for any person (its GET /busy)
  setDeal(owner: string, deal: number, status: "negotiating"): Promise<unknown>;
};

export const emptyState = (): PathState => ({ runs: {}, found: [], queue: [] });

// mock: a pretend provider answers every call (voice/mock.ts), no phone rings. test: every call rings the person who
// started the run. real: the providers' own numbers, in their opening hours.
export type Mode = "mock" | "test" | "real";
export const modeOf = (r: { mode?: Mode; test?: boolean }): Mode => r.mode ?? (r.test ? "test" : "real");

// --- Texts. English and Hungarian, as the templates of rich.ts.
const T = {
  English: {
    each: "each month",
    loyalty: (l: string) => `Loyalty period: ${l}`,
    test: "Test run: every call rings your own phone. You play each provider.",
    mock: "Test run: a pretend provider answers each call. You get the offers when the calls end.",
    sHead: (p: string, done: number, all: number) => `Calls for ${p}: ${done} of ${all} done.`,
    sNoOffer: "no offer",
    sCalling: "calling now",
    sCallingSince: (time: string) => `calling since ${time}`,
    sNobody: "nobody could be reached",
    sNoNumber: "no phone number",
    sAfter: "after the other calls",
    sUntil: (w: string) => `waits until ${w}`,
    sNext: "next in line",
    sFoot: "You get every offer side by side when the calls end.",
    sNone: "No calls are in progress.",
    sNotStarted: "Not started. Tap Start the calls.",
    modeChanged: "The calls stopped: the test settings of the server changed. Send the contract again to start over.",
    found: (n: number, names: string) => `I found ${n === 1 ? "1 other provider" : `${n} other providers`}: ${names}.`,
    foundNone: "I found no other provider.",
    searchFailed: "The web search for other providers failed this time.",
    noPhone: (names: string) => `I found no phone number for ${names}, so I cannot call ${names.includes(",") ? "them" : "it"}.`,
    plan: (p: string) => `I will call them for their prices, then call ${p} with the best offer. Nothing is accepted for you: you choose at the end.`,
    planOwn: (p: string) => `I will call ${p} and ask for a lower price. Nothing is accepted for you: you choose at the end.`,
    planOthers: "I will call the others for their prices. Nothing is accepted for you: you choose at the end.",
    nothing: "So I have no number to call for this contract.",
    start: "Start the calls",
    notNow: "Not now",
    starting: "Starting the calls now, one at a time. Nothing is accepted for you.",
    busy: (p: string) => `The calls for ${p} are still in progress. I start nothing new until they end.`,
    expired: "That button has expired or was already used.",
    runLine: (p: string, names: string) => `${p}: I found ${names}. I will call them, then ${p}.`,
    runOwn: (p: string) => `${p}: I found no other provider to call. I will call ${p}.`,
    runOthers: (p: string, names: string) => `${p}: I found ${names}. I will call them. I found no phone number for ${p}.`,
    runNothing: (p: string) => `${p}: I found no phone number to call, so I skip it.`,
    closed: (names: string, when: string) => `Closed now: ${names}. I will call on ${when}.`,
    allClosed: (when: string) => `All providers are closed now. I will make the calls on ${when}.`,
    noOffer: (c: string) => `${c}: no offer.`,
    nobody: (c: string) => `${c}: nobody could be reached.`,
    retry: (c: string, when: string) => `${c}: nobody could be reached. I will try again on ${when}.`,
    question: (p: string, now: string) => `Every offer, side by side. You pay ${now} with ${p} now. Nothing is agreed. You decide.`,
    noOffers: (p: string, now: string) => `The calls are done. No provider made an offer, so you keep what you have: ${p}, ${now}.`,
    keep: "Keep what you have",
    proposal: (n: number, k: number) => (n === 1 ? "I found a contract that you pay each month:" : n <= k ? `I found ${n} contracts that you pay each month:` : `I found ${n} contracts that you pay each month. These ${k} cost the most:`),
    shall: "Shall I call around for better prices? Nothing is accepted for you: you choose at the end.",
    yes: (k: number) => (k === 1 ? "Yes" : k === 2 ? "Yes, both" : `Yes, all ${k}`),
    choose: "Choose",
    which: "Which one shall I start with?",
    and: "and",
    reading: "I am reading it. One minute.",
    needPhone: "The calls ring your own phone while calls are in test mode, so they need a phone number. Connect WhatsApp on this page to use them.",
    readFailed: "I could not read it right now. Send it again in a few minutes.",
    sentAll: (n: number) => `I read ${n} contracts:`,
    sentTop: (n: number, k: number) => `I read ${n} contracts. These ${k} cost the most each month:`,
    sentPriced: (n: number, k: number) => (k === 1 ? `I read ${n} contracts. This one has a price each month:` : `I read ${n} contracts. These ${k} have a price each month:`),
    noPrice: (n: number) => `${n} of them ${n === 1 ? "has" : "have"} no price each month, so there is nothing to call around for. Send one alone if you want its terms checked.`,
    nonePrice: "None of them has a price each month, so there is nothing to call around for. Send one alone if you want its terms checked.",
    failedRead: (n: number) => `I could not read ${n} of them. Send ${n === 1 ? "it" : "them"} again.`,
  },
  Hungarian: {
    each: "havonta",
    loyalty: (l: string) => `Hűségidő: ${l}`,
    test: "Teszthívás: minden hívás a te telefonodat csörgeti. Te játszod a szolgáltatókat.",
    mock: "Teszthívás: minden hívást egy kitalált szolgáltató vesz fel. Az ajánlatokat a hívások végén kapod meg.",
    sHead: (p: string, done: number, all: number) => `Hívások ehhez: ${p}: ${all}-ból ${done} kész.`,
    sNoOffer: "nem adott ajánlatot",
    sCalling: "most hívom",
    sCallingSince: (time: string) => `${time} óta hívom`,
    sNobody: "senkit nem értem el",
    sNoNumber: "nincs telefonszám",
    sAfter: "a többi hívás után",
    sUntil: (w: string) => `vár eddig: ${w}`,
    sNext: "következik",
    sFoot: "Minden ajánlatot egymás mellett kapsz meg, amikor a hívások véget érnek.",
    sNone: "Most nincs folyamatban hívás.",
    sNotStarted: "Még nem indult el. Koppints az Indítsd a hívásokat gombra.",
    modeChanged: "A hívások leálltak: a szerver tesztbeállításai megváltoztak. Küldd el újra a szerződést, és kezdjük elölről.",
    found: (n: number, names: string) => `${n} másik szolgáltatót találtam: ${names}.`,
    foundNone: "Nem találtam másik szolgáltatót.",
    searchFailed: "A másik szolgáltatók keresése most nem sikerült.",
    noPhone: (names: string) => `Nem találtam telefonszámot ehhez: ${names}, ezért nem tudom felhívni.`,
    plan: (p: string) => `Felhívom őket az áraikért, aztán felhívom ezt: ${p}, a legjobb ajánlattal. Semmit nem fogadok el helyetted: a végén te választasz.`,
    planOwn: (p: string) => `Felhívom ezt: ${p}, és alacsonyabb árat kérek. Semmit nem fogadok el helyetted: a végén te választasz.`,
    planOthers: "Felhívom a többieket az áraikért. Semmit nem fogadok el helyetted: a végén te választasz.",
    nothing: "Így ehhez a szerződéshez nincs hívható számom.",
    start: "Indítsd a hívásokat",
    notNow: "Most nem",
    starting: "Most indítom a hívásokat, egyenként. Semmit nem fogadok el helyetted.",
    busy: (p: string) => `A hívások még tartanak ehhez: ${p}. Amíg véget nem érnek, újat nem indítok.`,
    expired: "Ez a gomb lejárt vagy már használtad.",
    runLine: (p: string, names: string) => `${p}: ezeket találtam: ${names}. Felhívom őket, aztán ezt: ${p}.`,
    runOwn: (p: string) => `${p}: nem találtam más hívható szolgáltatót. Felhívom ezt: ${p}.`,
    runOthers: (p: string, names: string) => `${p}: ezeket találtam: ${names}. Felhívom őket. Ehhez nem találtam telefonszámot: ${p}.`,
    runNothing: (p: string) => `${p}: nem találtam hívható számot, ezért kihagyom.`,
    closed: (names: string, when: string) => `Most zárva: ${names}. Ekkor hívom: ${when}.`,
    allClosed: (when: string) => `Most minden szolgáltató zárva van. Ekkor hívom őket: ${when}.`,
    noOffer: (c: string) => `${c}: nem adott ajánlatot.`,
    nobody: (c: string) => `${c}: senkit nem értem el.`,
    retry: (c: string, when: string) => `${c}: senkit nem értem el. Újra próbálom: ${when}.`,
    question: (p: string, now: string) => `Minden ajánlat egymás mellett. Most ${now} fizetsz itt: ${p}. Még semmi nincs elfogadva. Te döntesz.`,
    noOffers: (p: string, now: string) => `A hívások véget értek. Egyik szolgáltató sem adott ajánlatot, így marad a mostani: ${p}, ${now}.`,
    keep: "Maradok a mostaninál",
    proposal: (n: number, k: number) => (n === 1 ? "Találtam egy havi díjas szerződést:" : n <= k ? `${n} havi díjas szerződést találtam:` : `${n} havi díjas szerződést találtam. Ez a ${k} kerül a legtöbbe:`),
    shall: "Körbetelefonáljak jobb árakért? Semmit nem fogadok el helyetted: a végén te választasz.",
    yes: (k: number) => (k === 1 ? "Igen" : k === 2 ? "Igen, mindkettő" : `Igen, mind a ${k}`),
    choose: "Választok",
    which: "Melyikkel kezdjem?",
    and: "és",
    reading: "Olvasom. Egy perc.",
    needPhone: "Teszt módban a hívások a te telefonodat csörgetik, ezért telefonszám kell hozzájuk. Kapcsold össze a WhatsAppot ezen az oldalon.",
    readFailed: "Most nem tudtam elolvasni. Küldd el újra pár perc múlva.",
    sentAll: (n: number) => `${n} szerződést olvastam el:`,
    sentTop: (n: number, k: number) => `${n} szerződést olvastam el. Ez a ${k} kerül a legtöbbe havonta:`,
    sentPriced: (n: number, k: number) => (k === 1 ? `${n} szerződést olvastam el. Ennek van havi díja:` : `${n} szerződést olvastam el. Ennek a ${k}-nek van havi díja:`),
    noPrice: (n: number) => `${n} közülük nem havi díjas, így nincs miért körbetelefonálni. Ha a feltételeit nézzem át, küldd el külön.`,
    nonePrice: "Egyiknek sincs havi díja, így nincs miért körbetelefonálni. Ha valamelyik feltételeit nézzem át, küldd el külön.",
    failedRead: (n: number) => `${n} dokumentumot nem tudtam elolvasni. Küldd el újra.`,
  },
};
export const pathText = (l: Lang) => T[l];

// The titles of the real button that starts a run, in both languages.
export const START_TITLES = [T.English.start, T.Hungarian.start];
// A typed text that is exactly a start title: an old button made by the model (not bound to a run) was tapped.
export const isStartTitle = (text: string) => START_TITLES.some((t) => t.toLowerCase() === text.trim().toLowerCase());
// A button title that asks to start calls. Only code may show such a button (rich.ts bindChoice).
export const startsCalls = (title: string) =>
  isStartTitle(title) || /\b(start|begin|go ahead|launch)\b.*\bcall/i.test(title) || /hív[áa]s.*ind[íi]t|ind[íi]t.*hív[áa]s/i.test(title);

// The first line of a test run: who answers the calls.
const modeLine = (r: Run, l: Lang) => ({ mock: T[l].mock, test: T[l].test, real: "" })[modeOf(r)];
const names = (xs: string[], l: Lang) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${T[l].and} ${xs.at(-1)}`);
const nowText = (f: ContractFacts, l: Lang) => `${num(f.monthly)} ${f.currency} ${T[l].each}`;
const iso = (c: string) => (/^(ft|huf|forints?)$/i.test(c.trim()) ? "HUF" : c.trim().toUpperCase());

// "01:04" in the time zone of the person.
const clock = (at: number, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);

// "Monday 30 March, 09:00" in the time zone of the person.
export function when(at: number, tz: string, l: Lang) {
  const parts = new Intl.DateTimeFormat(l === "Hungarian" ? "hu-HU" : "en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const time = `${get("hour")}:${get("minute")}`;
  return l === "Hungarian" ? `${get("month")} ${get("day")}. (${get("weekday")}) ${time}` : `${get("weekday")} ${get("day")} ${get("month")}, ${time}`;
}

// Where a call of a run rings: the one place that decides it. undefined: no number that Pariti may call.
// - mock (MOCK_PROVIDERS=1): a pretend provider answers in a room and no phone rings (server.ts callOtherSide). The
//   number only picks the opening language, as on a real call: the provider's number when the search found one, else
//   a placeholder that is never dialed. The person needs no phone, so a website account can run it.
// - test (the server's test lock is on): every call rings the phone of the person who started the run, whether or not
//   the search found a number for the provider, and they play each provider.
// - real: the provider's own number; no number found: no call.
export const MOCK_NUMBER = "+36000000000";
export function target(mode: Mode | boolean, owner: string, providerPhone: string | undefined) {
  const m: Mode = typeof mode === "boolean" ? (mode ? "test" : "real") : mode;
  if (m === "mock") return (providerPhone && phoneNumber(providerPhone)) || MOCK_NUMBER;
  if (m === "real" && !providerPhone) return undefined;
  const n = callableNumber(m === "test" ? `+${owner.replace(/\D/g, "")}` : (providerPhone ?? ""));
  return n && inCallCountry(n) ? n : undefined;
}

// A new run from the facts and the search. The other providers first (at most three), the own provider last.
export function prepare(owner: string, deal: number, facts: ContractFacts, found: Search, mode: Mode | boolean, now: number, provider: string): Run {
  const m: Mode = typeof mode === "boolean" ? (mode ? "test" : "real") : mode;
  const call = (company: string, c: Contact, own: boolean): PathCall => {
    const phone = target(m, owner, c.phone);
    return { company, own, ...(phone ? { phone } : {}), ...(c.hours?.length ? { hours: c.hours } : {}), state: phone ? "waiting" : "none", tries: 0, offers: [] };
  };
  const others = found.rivals.filter((r) => r.company.trim().toLowerCase() !== provider.toLowerCase()).slice(0, MAX_OTHERS);
  return {
    deal,
    facts,
    provider,
    mode: m,
    stage: "asked",
    calls: [...others.map((r) => call(r.company, r, false)), call(provider, found.own, true)],
    searchFailed: found.searchFailed,
    at: now,
    told: [],
  };
}

const callable = (r: Run) => r.calls.filter((c) => c.state !== "none");
const othersOf = (r: Run) => r.calls.filter((c) => !c.own);
const ownOf = (r: Run) => r.calls.find((c) => c.own);

// The first message about a document the person sent: what Pariti read, whom it found, and what it will do.
export function introText(r: Run, l: Lang): { text: string; canStart: boolean } {
  const t = T[l];
  const f = r.facts;
  const others = othersOf(r);
  const reach = others.filter((c) => c.state !== "none").map((c) => c.company);
  const unreachable = r.calls.filter((c) => c.state === "none").map((c) => c.company);
  const own = ownOf(r);
  const head = [`*${r.provider}*`, f.plan, nowText(f, l)].filter(Boolean).join(" · ");
  const lines = [head, f.loyalty ? t.loyalty(f.loyalty) : "", modeLine(r, l)];
  if (r.searchFailed) lines.push(t.searchFailed);
  else lines.push(others.length ? t.found(others.length, others.map((c) => c.company).join(", ")) : t.foundNone);
  if (unreachable.length) lines.push(t.noPhone(names(unreachable, l)));
  const canStart = callable(r).length > 0;
  if (!canStart) lines.push(t.nothing);
  else if (reach.length && own?.state !== "none") lines.push(t.plan(r.provider));
  else if (reach.length) lines.push(t.planOthers);
  else lines.push(t.planOwn(r.provider));
  return { text: lines.filter(Boolean).join("\n"), canStart };
}

// The line for a run that the person approved through a proposal: it starts with no second question.
function runLine(r: Run, l: Lang) {
  const t = T[l];
  const reach = othersOf(r).filter((c) => c.state !== "none").map((c) => c.company);
  const own = ownOf(r)?.state !== "none";
  if (!reach.length && !own) return t.runNothing(r.provider);
  if (!reach.length) return t.runOwn(r.provider);
  return own ? t.runLine(r.provider, names(reach, l)) : t.runOthers(r.provider, names(reach, l));
}

// The offers of a run for the offers message: in the currency of the contract, at most 9 (the cheapest), in the order of the calls.
export function finalOffers(r: Run): Offer[] {
  const all = r.calls.flatMap((c) => c.offers).filter((o) => iso(o.currency) === iso(r.facts.currency));
  const keep = new Set([...all].sort((a, b) => a.monthly - b.monthly).slice(0, 9));
  return all.filter((o) => keep.has(o));
}

// The offer as the offers card of rich.ts shows it and Deal.offers keeps it. The one edge where the shape changes:
// company, phone and the words for the call back go with it, so a pick calls the provider that made the offer.
export function cardOffer(o: Offer, l: Lang) {
  const p = offerParts(o, l);
  const temporary = !!o.discountMonths && o.afterDiscount !== undefined && o.afterDiscount !== o.monthly;
  return {
    label: o.plan ? `${o.company}: ${o.plan}` : o.company,
    amount: o.monthly,
    lockInMonths: o.loyaltyMonths ? o.loyaltyMonths : null,
    permanent: !temporary,
    detail: [p.then, p.once].filter(Boolean).join(" · ") || undefined,
    company: o.company,
    ...(o.phone ? { phone: o.phone } : {}),
    say: offerToTake(o),
  };
}

// A document that Pariti found itself (Drive, Gmail, the bills address) never starts a search or a run.
// find_better_price runs only for a document the person sent in this chat, in a turn of trust "user" (agent.ts Trust).
export const mayFindPrice = (userTurn: boolean, foundByPariti: boolean) => userTurn && !foundByPariti;

// The contracts of the next proposal: at most three new ones, the most expensive each month first. null: no proposal now.
// One open question at a time: no proposal while one is open, while a run waits for its tap or goes on, while approved
// contracts wait, or while the person has not picked or declined the offers of a run before. "Not now" pauses
// proposals until Pariti finds a new contract.
export function nextProposal(s: PathState, now: number): Found[] | null {
  if (s.proposal || s.paused || s.queue.length) return null;
  const runs = Object.values(s.runs);
  if (runs.some((r) => r.stage === "running" || (r.stage === "asked" && now - r.at < 24 * 3600_000))) return null;
  if (runs.some((r) => r.offered && !r.answered)) return null;
  const fresh = s.found.filter((f) => f.state === "new");
  if (!fresh.length) return null;
  return [...fresh].sort((a, b) => b.facts.monthly - a.facts.monthly).slice(0, PROPOSE);
}

const rows = (picked: Found[]) => picked.map((f, i) => `${i + 1}. ${f.facts.provider}, ${f.facts.service}: ${num(f.facts.monthly)} ${f.facts.currency}`);
export function proposalText(picked: Found[], total: number, l: Lang) {
  return [T[l].proposal(total, picked.length), ...rows(picked), T[l].shall].join("\n");
}

// The proposal for contracts the person sent together: total is how many documents were read.
export function sentProposalText(picked: Found[], total: number, priced: number, l: Lang) {
  const t = T[l];
  const head = picked.length === total ? t.sentAll(total) : picked.length < priced ? t.sentTop(total, picked.length) : t.sentPriced(total, picked.length);
  return [head, ...rows(picked), t.shall].join("\n");
}

// --- The engine. Every entry point runs one at a time for a person.
export function engine(deps: Deps) {
  const queue = new Map<string, Promise<unknown>>();
  function serial<T>(owner: string, f: () => Promise<T>): Promise<T> {
    const run = (queue.get(owner) ?? Promise.resolve()).catch(() => {}).then(f);
    queue.set(owner, run);
    return run.finally(() => queue.get(owner) === run && queue.delete(owner));
  }
  const running = (s: PathState) => Object.values(s.runs).find((r) => r.stage === "running");

  // The time from which a call may start: its retry time, and in a real run the next opening time. null: never.
  function from(r: Run, c: PathCall, now: number) {
    const t = Math.max(now, c.at ?? 0);
    return modeOf(r) !== "real" ? t : nextOpen(c.hours ?? WORKDAYS, t, deps.tz, MARGIN_MS);
  }

  async function tell(owner: string, r: Run, key: string, text: string) {
    if (r.told.includes(key)) return;
    r.told = [...r.told, key].slice(-20);
    await deps.send(owner, text);
  }

  // A failed try: once more after 30 minutes, then given up.
  async function failed(owner: string, r: Run, c: PathCall, now: number, l: Lang) {
    c.tag = undefined;
    if (c.tries < MAX_TRIES) {
      c.state = "waiting";
      c.at = now + (modeOf(r) === "real" ? RETRY_MS : TEST_RETRY_MS);
      const t = from(r, c, now);
      if (deps.progress) await deps.send(owner, T[l].retry(c.company, when(t ?? c.at, deps.tz, l)));
    } else {
      c.state = "failed";
      if (deps.progress) await deps.send(owner, T[l].nobody(c.company));
    }
  }

  async function dial(owner: string, s: PathState, r: Run, c: PathCall, now: number, l: Lang) {
    c.state = "calling";
    c.tries++;
    c.since = now;
    // The time makes the tag unique: a late result of a lost try never matches the try that replaced it.
    c.tag = `${r.deal}.${r.calls.indexOf(c)}.${c.tries}.${now}`;
    await deps.save(owner, s);
    await deps.schedule(owner, r.deal, now + STUCK_MS);
    try {
      const negotiation = c.own ? await deps.plan(r, calledOffers(r)) : otherCall(r, c.company);
      const said = await deps.dial(owner, { to: c.phone!, customer: r.facts.customer, negotiation, tag: c.tag, deal: r.deal, anyNumber: true });
      if (/^Not called/i.test(said)) throw new Error(said);
    } catch (e) {
      console.error(`path call for …${owner.slice(-4)}:`, e instanceof Error ? e.message.slice(0, 200) : e);
      await failed(owner, r, c, deps.now(), l);
      await deps.save(owner, s);
      await deps.schedule(owner, r.deal, deps.now() + SAFETY_MS);
    }
  }

  // The offers of the calls to other providers, for the plan of the own call. undefined: no such call ended.
  const calledOffers = (r: Run) => (othersOf(r).some((c) => c.state === "done") ? othersOf(r).flatMap((c) => c.offers) : undefined);

  // One step: the next call that may start now, a wait until a provider opens, or the offers at the end.
  async function step(owner: string, deal: number) {
    const s = await deps.load(owner);
    const r = s.runs[String(deal)];
    if (!r || r.stage !== "running") return;
    const now = deps.now();
    const l = await deps.lang(owner);
    // A run never rings where its mode did not say: a mock or test run stops when the server's settings changed.
    if (modeOf(r) !== deps.mode()) {
      r.stage = "stopped";
      await deps.save(owner, s);
      return void (await deps.send(owner, T[l].modeChanged));
    }
    // A call placed before this server started is lost when no result came LOST_AFTER_MS after the start and the voice
    // agent runs no call at all: a restart of the server alone leaves the voice agent's call going, and its result still
    // arrives by its ref. A lost call is dialed again at once, and its try does not count.
    const started = deps.startedAt();
    for (const c of r.calls)
      if (c.state === "calling" && (c.since ?? 0) < started && now - started >= LOST_AFTER_MS && (await deps.callsLive()) === 0) {
        Object.assign(c, { state: "waiting", tries: Math.max(0, c.tries - 1), tag: undefined, since: undefined, at: undefined });
      }
    for (const c of r.calls) if (c.state === "calling" && now - (c.since ?? 0) > STUCK_MS) await failed(owner, r, c, now, l);
    const busy = r.calls.find((c) => c.state === "calling");
    if (busy) {
      await deps.save(owner, s);
      return void (await deps.schedule(owner, deal, (busy.since ?? now) + STUCK_MS));
    }
    const waiting = othersOf(r).filter((c) => c.state === "waiting");
    for (const c of waiting) {
      const t = from(r, c, now);
      if (t === null) c.state = "failed";
      else if (t <= now) return dial(owner, s, r, c, now, l);
    }
    const later = othersOf(r).filter((c) => c.state === "waiting");
    const own = ownOf(r);
    // The own provider waits until every call to another provider that can still happen has ended or was given up.
    const next = later.length ? later : own?.state === "waiting" ? [own] : [];
    if (!next.length) return finish(owner, s, r, l);
    const times = next.map((c) => from(r, c, now));
    if (!later.length && times[0] !== null && times[0]! <= now) return dial(owner, s, r, own!, now, l);
    if (times.every((t) => t === null)) {
      for (const c of next) c.state = "failed";
      await deps.save(owner, s);
      return step(owner, deal);
    }
    const at = Math.min(...times.filter((t): t is number => t !== null));
    const shut = next.filter((c, i) => times[i] !== null && times[i]! > now && !(c.at && c.at > now && c.tries > 0));
    if (shut.length) {
      // Nothing called yet and every provider closed: one message with the time of the calls.
      const allShut = r.calls.every((c) => c.tries === 0) && r.calls.filter((c) => c.state === "waiting").every((c) => (from(r, c, now) ?? now) > now);
      const text = allShut ? T[l].allClosed(when(at, deps.tz, l)) : T[l].closed(names(shut.map((c) => c.company), l), when(at, deps.tz, l));
      await tell(owner, r, `${shut.map((c) => c.company).join(",")}@${at}`, text);
    }
    await deps.save(owner, s);
    await deps.schedule(owner, deal, at);
  }

  async function finish(owner: string, s: PathState, r: Run, l: Lang) {
    r.stage = "done";
    const offers = finalOffers(r);
    if (offers.length) r.offered = true;
    else r.answered = true;
    await deps.save(owner, s);
    if (offers.length) await deps.showOffers(owner, r, T[l].question(r.provider, nowText(r.facts, l)), offers);
    else await deps.send(owner, T[l].noOffers(r.provider, nowText(r.facts, l)));
    await next(owner, s);
  }

  // The next contract that the person approved: search, then the calls, with no second question.
  async function next(owner: string, s: PathState) {
    if (running(s)) return;
    const deal = s.queue.shift();
    if (deal === undefined) {
      await deps.save(owner, s);
      return propose(owner, s);
    }
    const f = s.found.find((x) => x.deal === deal);
    if (!f) return next(owner, s);
    f.state = "started";
    await deps.save(owner, s);
    const l = await deps.lang(owner);
    const found = await deps.search(f.facts).catch((): Search => ({ rivals: [], own: {}, searchFailed: true }));
    const provider = spokenName(f.facts);
    const r = prepare(owner, deal, f.facts, found, deps.mode(), deps.now(), provider);
    s.runs[String(deal)] = r;
    await deps.send(owner, [modeLine(r, l), runLine(r, l)].filter(Boolean).join("\n"));
    if (!callable(r).length) {
      r.stage = "stopped";
      return next(owner, s);
    }
    r.stage = "running";
    await deps.save(owner, s);
    await deps.setDeal(owner, deal, "negotiating");
    await step(owner, deal);
  }

  async function propose(owner: string, s: PathState) {
    const picked = nextProposal(s, deps.now());
    if (!picked) return;
    const l = await deps.lang(owner);
    const total = s.found.filter((f) => f.state === "new").length;
    await ask(owner, s, picked, proposalText(picked, total, l), l);
  }

  async function ask(owner: string, s: PathState, picked: Found[], text: string, l: Lang) {
    const t = T[l];
    for (const f of picked) f.state = "proposed";
    const deals = picked.map((f) => f.deal);
    const buttons = [{ choice: "all", title: t.yes(deals.length) }, ...(deals.length > 1 ? [{ choice: "pick", title: t.choose }] : []), { choice: "no", title: t.notNow }];
    s.proposal = { deals, at: deps.now(), text, buttons };
    await deps.save(owner, s);
    await deps.propose(owner, text, deals, buttons);
    return text;
  }

  return {
    // A document the person sent: a run that waits for the tap on "Start the calls".
    offer: (owner: string, run: Run) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const old = s.runs[String(run.deal)];
        if (old?.stage === "running") return false;
        s.runs[String(run.deal)] = run;
        await deps.save(owner, s);
        return true;
      }),
    // The tap on "Start the calls". allowed: the limit of calls, checked last, so a refused start uses up nothing.
    start: (owner: string, deal: number, allowed: () => boolean) =>
      serial(owner, async (): Promise<"started" | "busy" | "expired" | "limit" | "nothing"> => {
        const s = await deps.load(owner);
        const r = s.runs[String(deal)];
        const t = T[await deps.lang(owner)];
        if (!r || r.stage !== "asked" || modeOf(r) !== deps.mode()) return void (await deps.send(owner, t.expired)), "expired";
        const other = running(s);
        if (other) return void (await deps.send(owner, t.busy(other.provider))), "busy";
        for (const c of r.calls) if (c.state === "waiting" && modeOf(r) !== "mock" && !(c.phone && callableNumber(c.phone) && inCallCountry(c.phone))) c.state = "none";
        if (!callable(r).length) return void (await deps.send(owner, t.nothing)), "nothing";
        if (!allowed()) return "limit";
        r.stage = "running";
        await deps.save(owner, s);
        await deps.setDeal(owner, deal, "negotiating");
        await deps.send(owner, t.starting);
        await step(owner, deal);
        return "started";
      }),
    // The status message of the running run, or null when no run goes on (a typed status question, rich.ts).
    status: (owner: string) =>
      serial(owner, async () => {
        const run = Object.values((await deps.load(owner)).runs).find((r) => r.stage === "running");
        return run ? statusText(run, deps.now(), deps.tz, await deps.lang(owner)) : null;
      }),
    // The one run that waits for its tap (under 24 hours), for a typed start title; null when there is none or more than one.
    oneAsked: (owner: string) =>
      serial(owner, async () => {
        const now = deps.now();
        const asked = Object.values((await deps.load(owner)).runs).filter((r) => r.stage === "asked" && now - r.at < 24 * 3600_000);
        return asked.length === 1 ? asked[0].deal : null;
      }),
    // The state of the calls, for find_better_price: the status message of the running run (the caller sends it), or the
    // offers of a finished run that wait for an answer (sent again here). null: no run goes on and no offers wait.
    state: (owner: string) =>
      serial(owner, async (): Promise<{ kind: "running"; text: string } | { kind: "offers"; text: string } | null> => {
        const s = await deps.load(owner);
        const run = Object.values(s.runs).find((r) => r.stage === "running");
        if (run) return { kind: "running", text: statusText(run, deps.now(), deps.tz, await deps.lang(owner)) };
        const waiting = Object.values(s.runs).filter((r) => r.stage === "done" && r.offered && !r.answered).sort((a, b) => b.at - a.at)[0];
        if (!waiting) return null;
        const l = await deps.lang(owner);
        await deps.showOffers(owner, waiting, T[l].question(waiting.provider, nowText(waiting.facts, l)), finalOffers(waiting));
        return { kind: "offers", text: `The calls for ${waiting.provider} (deal #${waiting.deal}) have ended. The real offers message was sent to them again, with its buttons, written by code. Do not repeat it.` };
      }),
    // The person did not get the buttons, or asks again: the newest open question comes again with fresh buttons.
    // A run that waits for its tap (under 24 hours) is returned for its intro; an open proposal is sent again here.
    again: (owner: string) =>
      serial(owner, async (): Promise<Run | "proposal" | null> => {
        const s = await deps.load(owner);
        const now = deps.now();
        const asked = Object.values(s.runs).filter((r) => r.stage === "asked" && now - r.at < 24 * 3600_000).sort((a, b) => b.at - a.at)[0];
        const p = s.proposal;
        if (p?.text && p.buttons && (!asked || p.at > asked.at)) {
          await deps.propose(owner, p.text, p.deals, p.buttons);
          return "proposal";
        }
        return asked ?? null;
      }),
    stop: (owner: string, deal: number) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const r = s.runs[String(deal)];
        if (r?.stage === "asked") r.stage = "stopped";
        await deps.save(owner, s);
      }),
    step: (owner: string, deal: number) => serial(owner, () => step(owner, deal)),
    // A deferred job is due: go on with the run, or with the next approved contract.
    wake: (owner: string, deal: number) =>
      serial(owner, async () => {
        await step(owner, deal);
        const s = await deps.load(owner);
        if (!running(s) && s.queue.length) await next(owner, s);
      }),
    // The result of a call, by its tag. false: no call of a run waits for it.
    ended: async (owner: string, tag: string, outcome: unknown) => {
      const deal = await serial(owner, async () => {
        const s = await deps.load(owner);
        const r = Object.values(s.runs).find((x) => x.stage === "running" && x.calls.some((c) => c.tag === tag && c.state === "calling"));
        const c = r?.calls.find((x) => x.tag === tag);
        if (!r || !c) return null;
        const now = deps.now();
        const l = await deps.lang(owner);
        const reached = !!outcome && typeof outcome === "object" && (outcome as { reached_person?: unknown }).reached_person === true;
        if (!reached) await failed(owner, r, c, now, l);
        else {
          c.state = "done";
          c.tag = undefined;
          c.offers = offersOf(outcome, c.company, c.phone, c.own);
          if (deps.progress) await deps.send(owner, c.offers.length ? c.offers.map((o) => offerLine(o, l)).join("\n") : T[l].noOffer(c.company));
        }
        await deps.save(owner, s);
        await deps.schedule(owner, r.deal, now + SAFETY_MS);
        return r.deal;
      });
      if (deal === null) return false;
      await deps.pause(GAP_MS);
      await serial(owner, () => step(owner, deal));
      return true;
    },
    // A contract that Pariti found itself: on the list for the next proposal, never called without a yes.
    addFound: (owner: string, deal: number, facts: ContractFacts) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const f = s.found.find((x) => x.deal === deal);
        if (!f) {
          s.found.push({ deal, facts, state: "new", at: deps.now() });
          s.paused = false;
        } else if (f.state === "new" || f.state === "proposed") f.facts = facts;
        s.found = s.found.slice(-50);
        await deps.save(owner, s);
      }),
    propose: (owner: string) => serial(owner, async () => propose(owner, await deps.load(owner))),
    // Several documents that the person sent together (batch.ts): one proposal for them now, even while a run goes on
    // or an older proposal is open (that one is replaced: its contracts go back on the list). The person asked for it.
    // Returns what was sent, for the model's thread.
    proposeSent: (owner: string, total: number, deals: number[], noPrice: number, failed: number) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const l = await deps.lang(owner);
        const t = T[l];
        if (s.proposal) for (const f of s.found) if (f.state === "proposed" && s.proposal.deals.includes(f.deal)) f.state = "new";
        s.proposal = undefined;
        s.paused = false;
        const batch = s.found.filter((f) => deals.includes(f.deal));
        for (const f of batch) if (f.state === "declined" || f.state === "proposed") f.state = "new";
        const fresh = batch.filter((f) => f.state === "new");
        const sent: string[] = [];
        if (fresh.length) {
          const picked = [...fresh].sort((a, b) => b.facts.monthly - a.facts.monthly).slice(0, PROPOSE);
          sent.push(await ask(owner, s, picked, sentProposalText(picked, total, fresh.length, l), l));
        } else await deps.save(owner, s);
        const after = [noPrice ? (fresh.length ? t.noPrice(noPrice) : t.nonePrice) : "", failed ? t.failedRead(failed) : ""].filter(Boolean);
        for (const line of after) await deps.send(owner, line);
        return [...sent, ...after].join("\n");
      }),
    // The yes to a proposal: the contracts it named (or the one picked from its list), one run after another.
    approve: (owner: string, deals: number[], allowed: () => boolean) =>
      serial(owner, async (): Promise<"started" | "expired" | "limit"> => {
        const s = await deps.load(owner);
        const named = s.proposal?.deals ?? [];
        const ok = deals.filter((d) => named.includes(d));
        if (!ok.length) return void (await deps.send(owner, T[await deps.lang(owner)].expired)), "expired";
        if (!allowed()) return "limit";
        for (const f of s.found) if (named.includes(f.deal)) f.state = ok.includes(f.deal) ? "approved" : "new";
        s.proposal = undefined;
        s.queue = [...s.queue, ...ok.filter((d) => !s.queue.includes(d))];
        await deps.save(owner, s);
        await next(owner, s);
        return "started";
      }),
    // "Not now" on a proposal: nothing starts, and no proposal comes by itself until Pariti finds a new contract.
    decline: (owner: string) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        for (const f of s.found) if (s.proposal?.deals.includes(f.deal)) f.state = "declined";
        s.proposal = undefined;
        s.paused = true;
        await deps.save(owner, s);
      }),
    // The person picked an offer of a run or declined them: the next proposal may come.
    answered: (owner: string, deal: number) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const r = s.runs[String(deal)];
        if (!r) return;
        r.answered = true;
        await deps.save(owner, s);
        await propose(owner, s);
      }),
  };
}

// The status of a running run, as one message for the person, always in the same form:
// "Calls for Yettel: 3 of 4 done." then one line for each call, then when the offers come. Pure.
export function statusText(r: Run, now: number, tz: string, l: Lang) {
  const t = T[l];
  const real = modeOf(r) === "real";
  const line = (c: PathCall) => {
    if (c.state === "done") return c.offers.length ? c.offers.map((o) => `✅ ${offerLine(o, l).replace(/\.$/, "")}`).join("\n") : `✅ ${c.company}: ${t.sNoOffer}`;
    if (c.state === "calling") return `📞 ${c.company}: ${c.since !== undefined && now - c.since > LONG_CALL_MS ? t.sCallingSince(clock(c.since, tz)) : t.sCalling}`;
    if (c.state === "failed") return `❌ ${c.company}: ${t.sNobody}`;
    if (c.state === "none") return `❌ ${c.company}: ${t.sNoNumber}`;
    if (c.own && r.calls.some((x) => !x.own && (x.state === "waiting" || x.state === "calling"))) return `⏳ ${c.company}: ${t.sAfter}`;
    const from = Math.max(now, c.at ?? 0);
    const at = real ? nextOpen(c.hours ?? WORKDAYS, from, tz, MARGIN_MS) : from;
    return `⏳ ${c.company}: ${at !== null && at > now ? t.sUntil(when(at, tz, l)) : t.sNext}`;
  };
  const counted = r.calls.filter((c) => c.state !== "none");
  const done = counted.filter((c) => c.state === "done" || c.state === "failed").length;
  return [t.sHead(r.provider, done, counted.length), ...r.calls.map(line), t.sFoot].join("\n");
}

// The name as said on a call: "Yettel (sample)" -> "Yettel". The same rule as spokenName in web/lib/path.ts.
export const spokenName = (f: ContractFacts) => f.provider.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim() || f.provider;

// A call to another provider, exactly as the /talk test page route builds it (otherNegotiation in web/lib/path.ts).
export function otherCall(r: Run, company: string): Negotiation {
  const f = r.facts;
  return { kind: "other", company, service: f.service, now: { company: r.provider, plan: f.plan, monthly: f.monthly, currency: f.currency, detail: f.detail, loyalty: f.loyalty }, address: f.address, need: f.service };
}
