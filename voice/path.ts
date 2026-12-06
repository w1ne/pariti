// The path of a price call in the chat: read a contract, find other providers, phone each of them, phone the person's
// own provider with the best offer, then show every offer side by side. The calls start only after the person's yes:
// the tap on "Start the calls" for a document they sent, or the yes to a proposal of contracts that Pariti found.
//
// While the server's test lock is on, every call rings the person's own phone and the opening hours are not checked
// (see target). A pure state machine: storage, messages, the website, the phone and the clock come in as Deps (wired in path-run.ts),
// so tests run it without a server, a model or a phone. The state of each run is small and is stored per person.

import { WORKDAYS, nextOpen, type OpeningHours } from "../web/lib/hours.ts";
import type { Acceptance, Negotiation } from "../web/lib/negotiator.ts";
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
// phone: the number to dial (target). found: the provider's number as the search found it, for the person to call.
// endedAt and reference: when the call ended and the reference that the provider gave on it, for the person.
export type PathCall = { company: string; own: boolean; phone?: string; found?: string; hours?: OpeningHours; state: CallState; tries: number; tag?: string; since?: number; at?: number; offers: Offer[]; endedAt?: number; reference?: string };
// The call to take an offer of the own provider, after the person picked it (pick).
export type Take = { offer: Offer; state: "waiting" | "calling"; tries: number; tag?: string; since?: number; at?: number };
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
  answered?: boolean; // the person kept what they have, an offer was confirmed, or they picked another company's offer
  take?: Take;
  doneAt?: number; // when the calls ended
  approved?: boolean; // the person already said yes (a proposal): it waits only for the numbers the agent looks up, then starts by itself
};
// source "sent": a batch of files that the person sent (batch is its time), researched at once (search kept here, so the
// run does not search again). Otherwise found by Pariti (Drive, Gmail, the bills address): searched only at the yes.
// A run that a newer run of the same deal replaced: kept short, so the 30-day rule still sees it.
export type Past = { deal: number; facts: ContractFacts; stage: Run["stage"]; at: number; doneAt?: number };
export type Found = { deal: number; facts: ContractFacts; state: "new" | "proposed" | "approved" | "started" | "declined"; at: number; source?: "sent"; batch?: number; search?: Search };
// proposal.text and rows: kept so find_better_price can send the same proposal again with fresh rows.
// fresh: a found contract was added since the last proposal; only then may a proposal come from outside the engine.
export type PathState = { runs: Record<string, Run>; past?: Past[]; fresh?: boolean; found: Found[]; proposal?: { deals: number[]; at: number; text?: string; buttons?: { choice: string; title: string; description?: string }[] }; queue: number[]; paused?: boolean };
export type Contact = { phone?: string; hours?: OpeningHours };
export type Search = { rivals: (Contact & { company: string })[]; own: Contact; searchFailed: boolean };
export type Dial = { to: string; customer: string; negotiation?: Negotiation; acceptance?: Acceptance; tag: string; deal: number; anyNumber: boolean };

export type Deps = {
  now(): number;
  tz: string;
  progress: boolean; // one line in the chat for each call; false: only the offers at the end
  load(owner: string): Promise<PathState>;
  save(owner: string, s: PathState): Promise<void>;
  lang(owner: string): Promise<Lang>;
  mode(): Mode; // MOCK_PROVIDERS=1: "mock"; else the test lock (NEGOTIATION_TEST_NUMBERS not "off"): "test"; else "real"
  send(owner: string, text: string): Promise<unknown>;
  // A list message whose rows are bound to the proposal (rich.ts bindChoice, kind "found").
  propose(owner: string, text: string, deals: number[], rows: { choice: string; title: string; description?: string }[]): Promise<unknown>;
  link(owner: string): Promise<string>; // the dashboard link (agent.ts dashboardLink); "" when there is none
  // The offers message with its bound rows (offersView); head: a first line above it.
  showOffers(owner: string, run: Run, offers: Offer[], head?: string): Promise<unknown>;
  search(facts: ContractFacts): Promise<Search>;
  // An approved run has companies with no number to dial (or its search failed): the agent looks them up with its tools
  // and gives them to the run (find_better_price numbers), then the run goes on (resume). Not awaited by the engine.
  lookup?(owner: string, deal: number, provider: string, missing: string[], searchFailed: boolean): Promise<unknown>;
  plan(run: Run, called: Offer[] | undefined): Promise<Negotiation>;
  dial(owner: string, d: Dial): Promise<string>;
  schedule(owner: string, deal: number, at: number): Promise<unknown>;
  pause(ms: number): Promise<void>;
  startedAt(): number; // when this server process started
  callsLive(): Promise<number>; // calls that the voice agent runs or rings now, for any person (its GET /busy)
  setDeal(owner: string, deal: number, status: "negotiating"): Promise<unknown>;
  // The provider confirmed the picked offer: the deal is agreed at its price, as after an approved acceptance.
  agreed(owner: string, deal: number, offer: Offer, evidence: string): Promise<unknown>;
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
    saves: (x: string) => `you save ${x} a year`,
    readLink: (n: number, link: string) => `I read ${n} contracts.${link ? ` You can find them here: ${link}` : ""}\nNow I check whom I can call for each.`,
    listHead: "Whom shall I call? Tap a contract to start its calls now, or tap all.",
    allN: (n: number) => `All ${n}`,
    willCall: (n: number) => (n === 1 ? "I will call 1 company" : `I will call ${n} companies`),
    nobodyFor: (x: string) => `I found nobody to call for: ${x}.`,
    alreadyCalled: (p: string, d: string, link: string) => `${p}: I made the calls for this contract on ${d}.${link ? ` The offers are on your dashboard: ${link}` : ""}`,
    noLower: (p: string, now: string) => `No company gave a lower price, so you keep what you have: ${p}, ${now}.`,
    higherLeft: (n: number) => (n === 1 ? "1 offer costs more than you pay now, so it is not in the list." : `${n} offers cost more than you pay now, so they are not in the list.`),
    costsMore: (x: string) => `${x} more a year`,
    payNow: (now: string, p: string) => `You pay ${now} with ${p} now.`,
    tapDoes: (p: string) => `Tap one. For an offer of ${p}, I call ${p} and take it. For another company, I tell you the number and what to say.`,
    recordings: (link: string) => `Recordings and transcripts of the calls: ${link}`,
    chooseButton: "Choose",
    callTo: (c: string, n: string) => `To take this offer, call ${c} at ${n} and say:`,
    callNoNumber: (c: string) => `To take this offer, call ${c} (I found no phone number for them) and say:`,
    planIs: (x: string) => `Plan: ${x}`,
    priceIs: (x: string) => `Price: ${x}`,
    gotOn: (w: string) => `You got this offer on a call on ${w}.`,
    referenceIs: (x: string) => `Reference from the call: ${x}`,
    kept: (p: string, now: string) => `OK. You keep what you have: ${p}, ${now}.`,
    taking: (p: string, price: string) => `I am calling ${p} to take the ${price} offer.`,
    takeStatus: (p: string, price: string) => `Calls for ${p}: I am taking the ${price} offer. You get the result when the call ends.`,
    confirmed: (p: string, price: string) => `${p} confirmed the offer: ${price} each month.`,
    validFrom: (x: string) => `Valid from: ${x}.`,
    reference: (x: string) => `Reference: ${x}.`,
    youDo: (p: string, x: string) => `What ${p} needs from you: ${x}.`,
    noLonger: (p: string) => `${p} no longer gives this offer. The other options:`,
    otherTerms: (p: string) => `${p} gives this offer only with other terms. The options:`,
    noLongerNone: (p: string, now: string) => `${p} no longer gives this offer, and there is no other offer. You keep what you have: ${p}, ${now}.`,
    needs: (p: string, x: string, n: string) => `${p} needs this from you first: ${x}. Call them at ${n}.`,
    takeNobody: (p: string, n: string, say: string) => `I could not reach ${p}. To take the offer, call them at ${n} and say: ${say}.`,
    takeUnclear: (p: string, n: string, say: string) => `${p} did not confirm the offer on the call. To take it, call them at ${n} and say: ${say}.`,
    sNotStarted: "Not started. Tap Start the calls.",
    modeChanged: "The calls stopped: the test settings of the server changed. Send the contract again to start over.",
    found: (n: number, names: string) => `I found ${n === 1 ? "1 other provider" : `${n} other providers`}: ${names}.`,
    foundNone: "I found no other provider.",
    searchFailed: "The web search for other providers failed this time.",
    noPhone: (names: string) => `I have no number yet for ${names}.`,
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
    runOthers: (p: string, names: string) => `${p}: I found ${names}. I will call them.`,
    runNothing: (p: string) => `${p}: I have no number to call for it yet.`,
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
    saves: (x: string) => `évente ${x} megtakarítás`,
    readLink: (n: number, link: string) => `${n} szerződést olvastam el.${link ? ` Itt találod őket: ${link}` : ""}\nMost megnézem, kiket hívhatok fel mindegyikhez.`,
    listHead: "Kiket hívjak fel? Koppints egy szerződésre, és most indítom a hívásait, vagy koppints az összesre.",
    allN: (n: number) => `Mind a ${n}`,
    willCall: (n: number) => `${n} céget hívok fel`,
    nobodyFor: (x: string) => `Nem találtam kit felhívni ehhez: ${x}.`,
    alreadyCalled: (p: string, d: string, link: string) => `${p}: ehhez a szerződéshez ekkor telefonáltam: ${d}.${link ? ` Az ajánlatok az irányítópulton vannak: ${link}` : ""}`,
    noLower: (p: string, now: string) => `Egyik cég sem adott alacsonyabb árat, így marad a mostani: ${p}, ${now}.`,
    higherLeft: (n: number) => `${n} ajánlat többe kerül, mint amit most fizetsz, ezért nincs a listában.`,
    costsMore: (x: string) => `évente ${x}-tal drágább`,
    payNow: (now: string, p: string) => `Most ${now} fizetsz itt: ${p}.`,
    tapDoes: (p: string) => `Koppints egyre. Ha ${p} ajánlatát választod, felhívom őket, és kérem. Ha egy másik cégét, megadom a számukat, és hogy mit mondj.`,
    recordings: (link: string) => `A hívások felvételei és leiratai: ${link}`,
    chooseButton: "Választok",
    callTo: (c: string, n: string) => `Ha kéred ezt az ajánlatot, hívd fel: ${c}, ${n}, és mondd ezt:`,
    callNoNumber: (c: string) => `Ha kéred ezt az ajánlatot, hívd fel: ${c} (nem találtam a számukat), és mondd ezt:`,
    planIs: (x: string) => `Csomag: ${x}`,
    priceIs: (x: string) => `Ár: ${x}`,
    gotOn: (w: string) => `Ezt az ajánlatot telefonon kaptad, ekkor: ${w}.`,
    referenceIs: (x: string) => `Hivatkozási szám a hívásból: ${x}`,
    kept: (p: string, now: string) => `Rendben. Marad a mostani: ${p}, ${now}.`,
    taking: (p: string, price: string) => `Felhívom ezt: ${p}, és kérem a ${price} ajánlatot.`,
    takeStatus: (p: string, price: string) => `Hívások ehhez: ${p}: kérem a ${price} ajánlatot. Az eredményt a hívás végén kapod meg.`,
    confirmed: (p: string, price: string) => `${p} megerősítette az ajánlatot: ${price} havonta.`,
    validFrom: (x: string) => `Érvényes: ${x}.`,
    reference: (x: string) => `Hivatkozási szám: ${x}.`,
    youDo: (p: string, x: string) => `Ezt kéri tőled ${p}: ${x}.`,
    noLonger: (p: string) => `${p} már nem adja ezt az ajánlatot. A többi lehetőség:`,
    otherTerms: (p: string) => `${p} ezt az ajánlatot csak más feltételekkel adja. A lehetőségek:`,
    noLongerNone: (p: string, now: string) => `${p} már nem adja ezt az ajánlatot, és más ajánlat nincs. Marad a mostani: ${p}, ${now}.`,
    needs: (p: string, x: string, n: string) => `${p} előbb ezt kéri tőled: ${x}. Hívd fel őket: ${n}.`,
    takeNobody: (p: string, n: string, say: string) => `Nem értem el ezt: ${p}. Ha kéred az ajánlatot, hívd fel őket: ${n}, és mondd ezt: ${say}.`,
    takeUnclear: (p: string, n: string, say: string) => `${p} nem erősítette meg az ajánlatot a hívásban. Ha kéred, hívd fel őket: ${n}, és mondd ezt: ${say}.`,
    sNotStarted: "Még nem indult el. Koppints az Indítsd a hívásokat gombra.",
    modeChanged: "A hívások leálltak: a szerver tesztbeállításai megváltoztak. Küldd el újra a szerződést, és kezdjük elölről.",
    found: (n: number, names: string) => `${n} másik szolgáltatót találtam: ${names}.`,
    foundNone: "Nem találtam másik szolgáltatót.",
    searchFailed: "A másik szolgáltatók keresése most nem sikerült.",
    noPhone: (names: string) => `Ehhez még nincs telefonszámom: ${names}.`,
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
    runOthers: (p: string, names: string) => `${p}: ezeket találtam: ${names}. Felhívom őket.`,
    runNothing: (p: string) => `${p}: ehhez még nincs hívható számom.`,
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
// One form of a currency in every message of the path: the code (HUF, EUR).
export const iso = (c: string) => (/^(ft|huf|forints?)$/i.test(c.trim()) ? "HUF" : c.trim().toUpperCase());
const money = (n: number, c: string) => `${num(n)} ${iso(c)}`;
const nowText = (f: ContractFacts, l: Lang) => `${money(f.monthly, f.currency)} ${T[l].each}`;

// "Monday 7 December" in the time zone of the person.
const day = (at: number, tz: string, l: Lang) => {
  const parts = new Intl.DateTimeFormat(l === "Hungarian" ? "hu-HU" : "en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return l === "Hungarian" ? `${get("month")} ${get("day")}. (${get("weekday")})` : `${get("weekday")} ${get("day")} ${get("month")}`;
};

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
// The number in a phone text of the search: "1220 (toll-free within the Yettel network)" -> "1220",
// "+36 1 265 9210 (24/7)" -> "+36 1 265 9210", "1414 (from abroad +36 1 265 9210)" -> "+36 1 265 9210": a number
// that can be dialed comes first, else the first one. Only digits, +, and spaces between digits.
export function shownNumber(text: string | undefined) {
  const all = (text ?? "").match(/\+?\d[\d ]*\d|\d/g)?.map((x) => x.trim()) ?? [];
  return all.find((x) => callableNumber(x)) ?? all[0] ?? "";
}
// The companies of a run that code has no number to dial for (a real run): the agent looks them up (find_better_price).
// A full number that the search found but that is outside the countries Pariti calls (numbers.ts inCallCountry) is
// not missing: looking it up again would not help.
export const missingNumbers = (r: Run) => (modeOf(r) === "real" ? r.calls.filter((c) => c.state === "none" && !callableNumber(shownNumber(c.found))).map((c) => c.company) : []);
export function target(mode: Mode | boolean, owner: string, providerPhone: string | undefined) {
  const m: Mode = typeof mode === "boolean" ? (mode ? "test" : "real") : mode;
  const number = shownNumber(providerPhone);
  if (m === "mock") return (number && phoneNumber(number)) || MOCK_NUMBER;
  if (m === "real" && !number) return undefined;
  const n = callableNumber(m === "test" ? `+${owner.replace(/\D/g, "")}` : number);
  return n && inCallCountry(n) ? n : undefined;
}

// A new run from the facts and the search. The other providers first (at most three), the own provider last.
export function prepare(owner: string, deal: number, facts: ContractFacts, found: Search, mode: Mode | boolean, now: number, provider: string): Run {
  const m: Mode = typeof mode === "boolean" ? (mode ? "test" : "real") : mode;
  const call = (company: string, c: Contact, own: boolean): PathCall => {
    const phone = target(m, owner, c.phone);
    return { company, own, ...(phone ? { phone } : {}), ...(c.phone ? { found: c.phone } : {}), ...(c.hours?.length ? { hours: c.hours } : {}), state: phone ? "waiting" : "none", tries: 0, offers: [] };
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
// An offer that costs more each month than they pay now is no option: it is left out (higherOffers counts them).
const comparable = (r: Run) => r.calls.flatMap((c) => c.offers).filter((o) => iso(o.currency) === iso(r.facts.currency));
export const higherOffers = (r: Run) => comparable(r).filter((o) => o.monthly > r.facts.monthly).length;
export function finalOffers(r: Run): Offer[] {
  const all = comparable(r).filter((o) => o.monthly <= r.facts.monthly);
  const keep = new Set([...all].sort((a, b) => a.monthly - b.monthly).slice(0, 9));
  return all.filter((o) => keep.has(o));
}

// The offers message at the end of a run: what they pay now, then each offer in one or two lines, what a tap does,
// and where the recordings are. Rows: "A: Telekom 8 500 HUF" (24 characters at most: the company is cut, never the
// price), then "Keep what you have". Choices: the index of the offer in `offers`, or "keep". Pure.
export const LETTERS = "ABCDEFGHI";
// A row title of a WhatsApp list: 24 characters at most. The name is cut, never the price.
export const rowTitle = (prefix: string, name: string, price: string) => `${prefix}${cut(name, Math.max(24 - prefix.length - 1 - price.length, 2))} ${price}`;
// Cut to n characters, with an ellipsis when cut (as rich.ts cut).
const cut = (x: string, n: number) => {
  const a = Array.from(x.trim());
  return a.length <= n ? a.join("") : a.slice(0, n - 1).join("").trimEnd() + "…";
};
export function offersView(r: Run, offers: Offer[], l: Lang, link: string, head?: string) {
  const t = T[l];
  const now = r.facts.monthly;
  const lines = offers.map((o, i) => {
    const p = offerParts({ ...o, currency: iso(o.currency) }, l);
    const year = (now - o.monthly) * 12;
    const diff = year > 0 ? t.saves(money(year, o.currency)) : year < 0 ? t.costsMore(money(-year, o.currency)) : "";
    const second = [p.then, p.loyalty, p.once].filter(Boolean).join(", ");
    return `*${LETTERS[i]}. ${o.company}${o.plan ? `, ${o.plan}` : ""}*: ${[p.price, diff].filter(Boolean).join(", ")}${second ? `\n${second}` : ""}`;
  });
  const higher = higherOffers(r);
  const body = [head ?? "", t.payNow(nowText(r.facts, l), r.provider), ...lines, higher ? t.higherLeft(higher) : "", t.tapDoes(r.provider), link ? t.recordings(link) : ""].filter(Boolean).join("\n\n");
  const rows = offers.map((o, i) => {
    const price = money(o.monthly, o.currency);
    return { choice: String(i), title: rowTitle(`${LETTERS[i]}: `, o.company, price) };
  });
  return { body, rows: [...rows, { choice: "keep", title: t.keep }], button: t.chooseButton };
}

// A pick of another company's offer: what to say, and the number to call. No call. Pure.
export function otherPickText(r: Run, o: Offer, c: PathCall | undefined, l: Lang, tz: string) {
  const t = T[l];
  const p = offerParts({ ...o, currency: iso(o.currency) }, l);
  return [
    c?.found && shownNumber(c.found) ? t.callTo(o.company, shownNumber(c.found)) : t.callNoNumber(o.company),
    o.plan ? `- ${t.planIs(o.plan)}` : "",
    `- ${t.priceIs(p.price)}`,
    p.then ? `- ${p.then}` : "",
    p.loyalty ? `- ${p.loyalty}` : "",
    p.once ? `- ${p.once}` : "",
    c?.endedAt ? `- ${t.gotOn(when(c.endedAt, tz, l))}` : "",
    c?.reference ? `- ${t.referenceIs(c.reference)}` : "",
  ].filter(Boolean).join("\n");
}

// What the call to take an offer gave. unclear: a person answered but said nothing that fits.
const TAKE = ["applied", "withdrawn", "other_terms", "needs_customer"] as const;
const line = (x: unknown, n = 160) => (typeof x === "string" && x.trim() ? cut(x.replace(/\s+/g, " ").trim(), n) : undefined);
export function takeResult(outcome: unknown): { kind: (typeof TAKE)[number] | "nobody" | "unclear"; from?: string; reference?: string; needs?: string } {
  const o = outcome && typeof outcome === "object" ? (outcome as Record<string, unknown>) : {};
  if (o.reached_person !== true) return { kind: "nobody" };
  const kind = TAKE.find((k) => k === o.take_result) ?? "unclear";
  return { kind, from: line(o.valid_from, 60), reference: line(o.reference, 60), needs: line(o.how_customer_can_do_it) ?? line(o.message_for_customer) };
}

// A document that Pariti found itself (Drive, Gmail, the bills address) never starts a search or a run.
// find_better_price runs only for a document the person sent in this chat, in a turn of trust "user" (agent.ts Trust).
export const mayFindPrice = (userTurn: boolean, foundByPariti: boolean) => userTurn && !foundByPariti;

// The contracts of the next proposal: at most three new ones, the most expensive each month first. null: no proposal now.
// One open question at a time: no proposal while one is open, while a run waits for its tap or goes on, while approved
// contracts wait, or while the person has not picked or declined the offers of a run before. "Not now" pauses
// proposals until Pariti finds a new contract.
const DAY_MS = 24 * 3600_000;
const blocked = (s: PathState, now: number) => {
  if (s.proposal || s.paused || s.queue.length) return true;
  const runs = Object.values(s.runs);
  return runs.some((r) => r.stage === "running" || !!r.take || (r.stage === "asked" && now - r.at < DAY_MS) || (r.offered && !r.answered));
};
// A contract whose calls go on, or ended in the last 30 days: the same deal, or the same provider, service and price.
// It is not proposed again. (A run from a single document has no item on the found list, so the list alone missed it.)
// The same contract read again: the same deal, or the same provider (its name without legal forms, brackets or
// "Magyar") and the same price each month in the same currency. The service text is too loose to compare.
export const providerKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(magyar|magyarország|hungary|zrt|nyrt|kft|bt|ltd|plc|inc|gmbh|ag|sa)\b\.?/g, " ")
    .replace(/[^a-z0-9áéíóöőúüű]+/g, " ")
    .trim();
export function sameContract(a: { deal?: number; facts: ContractFacts }, b: { deal?: number; facts: ContractFacts }) {
  if (a.deal !== undefined && a.deal === b.deal) return true;
  const x = providerKey(a.facts.provider);
  const y = providerKey(b.facts.provider);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x)) && a.facts.monthly === b.facts.monthly && iso(a.facts.currency) === iso(b.facts.currency);
}
// The run of the same contract that counts as recent: running, waiting for its tap (24 hours), or ended, answered or
// stopped in the last 30 days. Runs replaced by a newer one are kept in s.past for this. undefined: none.
export function recentRun(s: PathState, f: { deal?: number; facts: ContractFacts }, now: number): (Run | Past) | undefined {
  const fresh = (r: Run | Past) =>
    r.stage === "running" || ("take" in r && !!r.take) || (r.stage === "asked" ? now - r.at < DAY_MS : now - (r.doneAt ?? r.at) < 30 * DAY_MS);
  return [...Object.values(s.runs), ...(s.past ?? [])].filter((r) => sameContract(r, f) && fresh(r)).sort((a, b) => b.at - a.at)[0];
}
// How many calls a contract of a sent batch would get: the other providers and the own provider that have a number.
export const callers = (owner: string, f: Found, mode: Mode, now: number) =>
  f.search ? prepare(owner, f.deal, f.facts, f.search, mode, now, spokenName(f.facts)).calls.filter((c) => c.state !== "none").length : 0;

// The contracts of the next proposal of found contracts (Drive, Gmail, the bills address): at most three new ones, the
// most expensive each month first. null: no proposal now.
export function nextProposal(s: PathState, now: number): Found[] | null {
  if (blocked(s, now)) return null;
  const fresh = s.found.filter((f) => f.state === "new" && f.source !== "sent" && !recentRun(s, f, now));
  if (!fresh.length) return null;
  return [...fresh].sort((a, b) => b.facts.monthly - a.facts.monthly).slice(0, PROPOSE);
}
// The contracts of the newest sent batch that are left to call about: researched, with someone to call.
function sentLeft(owner: string, s: PathState, now: number, mode: Mode) {
  const sent = s.found.filter((f) => f.source === "sent" && f.state === "new" && !recentRun(s, f, now));
  const batch = Math.max(0, ...sent.map((f) => f.batch ?? 0));
  return sent.filter((f) => (f.batch ?? 0) === batch && callers(owner, f, mode, now) > 0).slice(0, 8);
}

// The body of the list of found contracts; the rows name them.
export function proposalText(picked: Found[], total: number, l: Lang) {
  return [T[l].proposal(total, picked.length), T[l].shall].join("\n");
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

  // --- After a pick: the call to take an offer of the own provider.
  const retryAfter = (r: Run) => (modeOf(r) === "real" ? RETRY_MS : TEST_RETRY_MS);
  const ownNumber = (r: Run) => shownNumber(ownOf(r)?.found) || ownOf(r)?.phone || "";
  const same = (a: Offer, b: Offer) => JSON.stringify(a) === JSON.stringify(b);

  async function takeStep(owner: string, s: PathState, r: Run, l: Lang) {
    const tk = r.take;
    const own = ownOf(r);
    if (!tk || !own?.phone) return;
    const now = deps.now();
    Object.assign(tk, { state: "calling", tries: tk.tries + 1, since: now, at: undefined });
    tk.tag = `${r.deal}.99.${tk.tries}.${now}`;
    await deps.save(owner, s);
    await deps.schedule(owner, r.deal, now + STUCK_MS);
    const f = r.facts;
    const identity = [`name ${f.customer}`, f.customerNumber && `customer number ${f.customerNumber}`, f.address && `service address ${f.address}`].filter(Boolean).join(", ");
    try {
      const acceptance: Acceptance = { provider: r.provider, offer: offerToTake(tk.offer), take: { identity, customerNumber: f.customerNumber, permission: true } };
      const said = await deps.dial(owner, { to: own.phone, customer: f.customer, acceptance, tag: tk.tag, deal: r.deal, anyNumber: true });
      if (/^Not called/i.test(said)) throw new Error(said);
    } catch (e) {
      console.error(`take call for …${owner.slice(-4)}:`, e instanceof Error ? e.message.slice(0, 200) : e);
      await takeFailed(owner, s, r, l);
    }
  }

  async function takeFailed(owner: string, s: PathState, r: Run, l: Lang) {
    const tk = r.take;
    if (!tk) return;
    const now = deps.now();
    tk.tag = undefined;
    if (tk.tries < MAX_TRIES) {
      Object.assign(tk, { state: "waiting", at: now + retryAfter(r) });
      await deps.save(owner, s);
      return void (await deps.schedule(owner, r.deal, now + retryAfter(r)));
    }
    r.take = undefined; // the offers stay open
    await deps.save(owner, s);
    await deps.send(owner, T[l].takeNobody(r.provider, ownNumber(r), offerToTake(tk.offer)));
  }

  async function takeWake(owner: string, deal: number) {
    const s = await deps.load(owner);
    const r = s.runs[String(deal)];
    const tk = r?.take;
    if (!r || !tk) return;
    const now = deps.now();
    const l = await deps.lang(owner);
    const started = deps.startedAt();
    if (tk.state === "calling" && (tk.since ?? 0) < started && now - started >= LOST_AFTER_MS && (await deps.callsLive()) === 0) {
      Object.assign(tk, { state: "waiting", tries: Math.max(0, tk.tries - 1), tag: undefined, at: undefined });
    }
    if (tk.state === "calling" && now - (tk.since ?? 0) > STUCK_MS) return takeFailed(owner, s, r, l);
    if (tk.state === "waiting" && (tk.at ?? 0) <= now) return takeStep(owner, s, r, l);
  }

  async function takeEnded(owner: string, s: PathState, r: Run, outcome: unknown) {
    const tk = r.take;
    const own = ownOf(r);
    if (!tk || !own) return;
    const l = await deps.lang(owner);
    const t = T[l];
    const res = takeResult(outcome);
    if (res.kind === "nobody") return takeFailed(owner, s, r, l);
    r.take = undefined;
    const say = offerToTake(tk.offer);
    if (res.kind === "applied") {
      r.answered = true;
      await deps.save(owner, s);
      const text = [t.confirmed(r.provider, money(tk.offer.monthly, tk.offer.currency)), res.from ? t.validFrom(res.from) : "", res.reference ? t.reference(res.reference) : "", res.needs ? t.youDo(r.provider, res.needs) : ""].filter(Boolean).join(" ");
      await deps.send(owner, text);
      await deps.agreed(owner, r.deal, tk.offer, cut(`${r.provider} confirmed on a call: ${say}${res.reference ? `, reference ${res.reference}` : ""}`, 500));
      return propose(owner, s);
    }
    if (res.kind === "withdrawn" || res.kind === "other_terms") {
      const fresh = offersOf(outcome, own.company, own.phone, true).map((o) => ({ ...o, currency: iso(o.currency) }));
      own.offers = [...own.offers.filter((o) => !same(o, tk.offer)), ...fresh.filter((o) => !own.offers.some((x) => same(x, o)))];
      const offers = finalOffers(r);
      if (!offers.length) {
        r.answered = true;
        await deps.save(owner, s);
        await deps.send(owner, t.noLongerNone(r.provider, nowText(r.facts, l)));
        return propose(owner, s);
      }
      await deps.save(owner, s);
      return void (await deps.showOffers(owner, r, offers, res.kind === "withdrawn" ? t.noLonger(r.provider) : t.otherTerms(r.provider)));
    }
    await deps.save(owner, s);
    if (res.kind === "needs_customer") return void (await deps.send(owner, t.needs(r.provider, res.needs ?? "-", ownNumber(r))));
    await deps.send(owner, t.takeUnclear(r.provider, ownNumber(r), say));
  }

  async function finish(owner: string, s: PathState, r: Run, l: Lang) {
    r.stage = "done";
    r.doneAt = deps.now();
    const offers = finalOffers(r);
    if (offers.length) r.offered = true;
    else r.answered = true;
    await deps.save(owner, s);
    if (offers.length) await deps.showOffers(owner, r, offers);
    else {
      const link = await deps.link(owner);
      const text = higherOffers(r) ? T[l].noLower(r.provider, nowText(r.facts, l)) : T[l].noOffers(r.provider, nowText(r.facts, l));
      await deps.send(owner, [text, link ? T[l].recordings(link) : ""].filter(Boolean).join("\n"));
    }
    await next(owner, s);
    // A run with no offer to pick is answered by itself: the contracts left in its list may come again.
    if (r.answered) await propose(owner, await deps.load(owner));
  }

  // The next contract that the person approved: search, then the calls, with no second question.
  async function next(owner: string, s: PathState): Promise<void> {
    if (running(s) || Object.values(s.runs).some((r) => r.approved && r.stage === "asked")) return; // one at a time, also while the agent looks numbers up
    const deal = s.queue.shift();
    if (deal === undefined) return void (await deps.save(owner, s));
    const f = s.found.find((x) => x.deal === deal);
    if (!f) return next(owner, s);
    f.state = "started";
    await deps.save(owner, s);
    const l = await deps.lang(owner);
    const found = f.search ?? (await deps.search(f.facts).catch((): Search => ({ rivals: [], own: {}, searchFailed: true })));
    const provider = spokenName(f.facts);
    const r = prepare(owner, deal, f.facts, found, deps.mode(), deps.now(), provider);
    s.runs[String(deal)] = r;
    // Numbers that code could not find: the agent looks them up first (no message to the person), then resume.
    const missing = missingNumbers(r);
    if (deps.lookup && (missing.length || r.searchFailed)) {
      Object.assign(r, { approved: true, stage: "asked" as const });
      await deps.save(owner, s);
      void deps.lookup(owner, deal, provider, missing, r.searchFailed).catch(() => {});
      return;
    }
    return go(owner, s, r, l);
  }
  // An approved run: what it will do, then its calls (or the next approved contract when it has nobody to call).
  async function go(owner: string, s: PathState, r: Run, l: Lang): Promise<void> {
    const deal = r.deal;
    r.approved = undefined;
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
    const now = deps.now();
    if (blocked(s, now)) return;
    const l = await deps.lang(owner);
    const left = sentLeft(owner, s, now, deps.mode());
    if (left.length) return void (await ask(owner, s, left, T[l].listHead, l, true));
    const picked = nextProposal(s, now);
    if (!picked) return;
    const total = s.found.filter((f) => f.state === "new" && f.source !== "sent").length;
    await ask(owner, s, picked, proposalText(picked, total, l), l, false);
  }

  // One list message: "All N" when there are several, a row for each contract, "Not now". counted: a sent batch,
  // whose rows say how many companies Pariti will call.
  async function ask(owner: string, s: PathState, picked: Found[], text: string, l: Lang, counted: boolean) {
    const t = T[l];
    const now = deps.now();
    for (const f of picked) f.state = "proposed";
    const deals = picked.map((f) => f.deal);
    const rows = [
      ...(deals.length > 1 ? [{ choice: "all", title: t.allN(deals.length) }] : []),
      ...picked.map((f) => ({
        choice: String(f.deal),
        title: rowTitle("", spokenName(f.facts), money(f.facts.monthly, f.facts.currency)),
        description: counted ? `${f.facts.service}, ${t.willCall(callers(owner, f, deps.mode(), now))}` : f.facts.service,
      })),
      { choice: "no", title: t.notNow },
    ];
    s.proposal = { deals, at: now, text, buttons: rows };
    await deps.save(owner, s);
    await deps.propose(owner, text, deals, rows);
    return text;
  }

  return {
    // A document the person sent: a run that waits for the tap on "Start the calls".
    offer: (owner: string, run: Run) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const old = s.runs[String(run.deal)];
        if (old?.stage === "running" || old?.take) return false;
        if (old && old.stage !== "asked") s.past = [...(s.past ?? []), { deal: old.deal, facts: old.facts, stage: old.stage, at: old.at, doneAt: old.doneAt }].slice(-30);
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
        const runs = Object.values((await deps.load(owner)).runs);
        const run = runs.find((r) => r.stage === "running");
        const taking = runs.find((r) => r.take)?.take;
        const l = await deps.lang(owner);
        if (!run && taking) return T[l].takeStatus(runs.find((r) => r.take)!.provider, money(taking.offer.monthly, taking.offer.currency));
        return run ? statusText(run, deps.now(), deps.tz, l) : null;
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
        const taking = Object.values(s.runs).find((r) => r.take);
        if (taking?.take) return { kind: "running", text: T[await deps.lang(owner)].takeStatus(taking.provider, money(taking.take.offer.monthly, taking.take.offer.currency)) };
        const waiting = Object.values(s.runs).filter((r) => r.stage === "done" && r.offered && !r.answered).sort((a, b) => b.at - a.at)[0];
        if (!waiting) return null;
        await deps.showOffers(owner, waiting, finalOffers(waiting));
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
        await takeWake(owner, deal);
        await step(owner, deal);
        const s = await deps.load(owner);
        if (!running(s) && s.queue.length) await next(owner, s);
      }),
    // The result of a call, by its tag. false: no call of a run waits for it.
    ended: async (owner: string, tag: string, outcome: unknown) => {
      const deal = await serial(owner, async () => {
        const s = await deps.load(owner);
        const taking = Object.values(s.runs).find((x) => x.take?.tag === tag && x.take.state === "calling");
        if (taking) return void (await takeEnded(owner, s, taking, outcome)), "take";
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
          c.offers = offersOf(outcome, c.company, c.phone, c.own).map((o) => ({ ...o, currency: iso(o.currency) }));
          c.endedAt = now;
          const ref = line((outcome as { recording_id?: unknown }).recording_id, 40);
          if (ref) c.reference = ref;
          if (deps.progress) await deps.send(owner, c.offers.length ? c.offers.map((o) => offerLine(o, l)).join("\n") : T[l].noOffer(c.company));
        }
        await deps.save(owner, s);
        await deps.schedule(owner, r.deal, now + SAFETY_MS);
        return r.deal;
      });
      if (deal === null) return false;
      if (deal === "take") return true;
      await deps.pause(GAP_MS);
      await serial(owner, () => step(owner, deal));
      return true;
    },
    // A row of the offers message: an offer of the run, or "keep". The own provider's offer: a call to take it. Another
    // company's offer: one message with its number and what to say, and no call.
    pick: (owner: string, deal: number, choice: Offer | "keep") =>
      serial(owner, async (): Promise<"kept" | "other" | "take" | "expired"> => {
        const s = await deps.load(owner);
        const r = s.runs[String(deal)];
        const l = await deps.lang(owner);
        const t = T[l];
        if (!r || r.stage !== "done" || !r.offered || r.answered || r.take) return void (await deps.send(owner, t.expired)), "expired";
        if (choice === "keep") {
          r.answered = true;
          await deps.save(owner, s);
          await deps.send(owner, t.kept(r.provider, nowText(r.facts, l)));
          await propose(owner, s);
          return "kept";
        }
        const c = r.calls.find((x) => x.offers.some((o) => same(o, choice)));
        const o = c?.offers.find((x) => same(x, choice));
        if (!c || !o) return void (await deps.send(owner, t.expired)), "expired";
        if (!c.own) {
          r.answered = true;
          await deps.save(owner, s);
          await deps.send(owner, otherPickText(r, o, c, l, deps.tz));
          await propose(owner, s);
          return "other";
        }
        r.take = { offer: o, state: "waiting", tries: 0 };
        await deps.save(owner, s);
        await deps.send(owner, t.taking(r.provider, money(o.monthly, o.currency)));
        await takeStep(owner, s, r, l);
        return "take";
      }),
    // A contract that Pariti found itself: on the list for the next proposal, never called without a yes.
    addFound: (owner: string, deal: number, facts: ContractFacts) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const f = s.found.find((x) => x.deal === deal);
        if (!f) {
          s.found.push({ deal, facts, state: "new", at: deps.now() });
          s.paused = false;
          s.fresh = true;
        } else if (f.state === "new" || f.state === "proposed") f.facts = facts;
        s.found = s.found.slice(-50);
        await deps.save(owner, s);
      }),
    // From outside the engine (after a turn, after found contracts were read): a proposal only when a found contract
    // was added since the last one. A start, a wake or a turn about something else never sends one.
    propose: (owner: string) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        if (!s.fresh) return;
        s.fresh = false;
        await deps.save(owner, s);
        await propose(owner, s);
      }),
    // A contract that the person sent again, while its run is recent: the one answer for it, and true. false: not recent.
    // Its calls go on: "still in progress". Its run waits for the tap: the intro again (the caller sends it, so it
    // returns the run). Its offers wait for an answer: the offers again. Else: when the calls were made, and the link.
    // Numbers that the agent found (web_search) for companies of a run waiting for its tap that had none.
    // Returns the companies that got a number that may be called, and the ones still without.
    numbers: (owner: string, deal: number, found: { company: string; phone: string }[]) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const r = s.runs[String(deal)];
        const set: string[] = [];
        // A company the run does not have yet (the search failed or missed it) joins as another provider to call.
        const key = (x: string) => providerKey(x);
        const same = (a: string, b: string) => !!key(a) && !!key(b) && (key(a) === key(b) || key(a).includes(key(b)) || key(b).includes(key(a)));
        if (r?.stage === "asked")
          for (const f of found)
            if (!r.calls.some((c) => same(c.company, f.company)) && r.calls.filter((c) => !c.own).length < MAX_OTHERS) {
              const own = r.calls.findIndex((c) => c.own);
              r.calls.splice(own < 0 ? r.calls.length : own, 0, { company: f.company.trim().slice(0, 80), own: false, state: "none", tries: 0, offers: [] });
              r.searchFailed = false; // the agent's own search found them
            }
        if (r?.stage === "asked")
          for (const c of r.calls) {
            if (c.state !== "none") continue;
            const f = found.find((x) => same(x.company, c.company));
            const phone = f && target(modeOf(r), owner, f.phone);
            if (!phone) continue;
            Object.assign(c, { phone, found: f!.phone, state: "waiting" as const });
            set.push(c.company);
          }
        await deps.save(owner, s);
        return { set, missing: r ? missingNumbers(r) : [] };
      }),
    resent: (owner: string, facts: ContractFacts, deal?: number) =>
      serial(owner, async (): Promise<false | true | Run> => {
        const s = await deps.load(owner);
        const now = deps.now();
        const r = recentRun(s, { facts, deal }, now);
        if (!r) return false;
        const l = await deps.lang(owner);
        const run = s.runs[String(r.deal)];
        if (r.stage === "running" || (run && run.take)) return void (await deps.send(owner, T[l].busy(spokenName(r.facts)))), true;
        if (r.stage === "asked" && run) return run;
        if (run && run === r && run.offered && !run.answered) return void (await deps.showOffers(owner, run, finalOffers(run))), true;
        const link = await deps.link(owner);
        await deps.send(owner, T[l].alreadyCalled(spokenName(r.facts), day(r.doneAt ?? r.at, deps.tz, l), link));
        return true;
      }),
    // Several documents that the person sent together (batch.ts): one proposal for them now, even while a run goes on
    // or an older proposal is open (that one is replaced: its contracts go back on the list). The person asked for it.
    // Returns what was sent, for the model's thread.
    // Several documents that the person sent together (batch.ts): the link to them, the research for each (the search
    // of a run, at most three at one time, kept for the run), then one list of this batch's contracts with someone to
    // call. The list comes now, even while a run goes on or an older proposal is open (that one is replaced: the person
    // asked). Returns what was sent, for the model's thread.
    sentBatch: async (owner: string, total: number, deals: number[], noPrice: number, failed: number) => {
      const batch = deps.now();
      const l = await deps.lang(owner);
      const t = T[l];
      const todo = await serial(owner, async () => {
        const s = await deps.load(owner);
        for (const f of s.found)
          if (deals.includes(f.deal)) {
            Object.assign(f, { source: "sent" as const, batch, search: undefined });
            if (f.state === "declined" || f.state === "proposed") f.state = "new";
          }
        await deps.save(owner, s);
        return s.found.filter((f) => f.batch === batch && f.state === "new" && !recentRun(s, f, batch));
      });
      const link = await deps.link(owner);
      const first = t.readLink(total, link);
      await deps.send(owner, first);
      const found = new Map<number, Search>();
      for (let i = 0; i < todo.length; i += 3)
        await Promise.all(todo.slice(i, i + 3).map(async (f) => found.set(f.deal, await deps.search(f.facts).catch((): Search => ({ rivals: [], own: {}, searchFailed: true })))));
      return serial(owner, async () => {
        const s = await deps.load(owner);
        const now = deps.now();
        for (const f of s.found) if (f.batch === batch && found.has(f.deal)) f.search = found.get(f.deal);
        if (s.proposal) for (const f of s.found) if (f.state === "proposed" && s.proposal.deals.includes(f.deal)) f.state = "new";
        s.proposal = undefined;
        s.paused = false;
        // A contract of this batch with a recent run: one line about it, no row and no search.
        const done: string[] = [];
        for (const f of s.found.filter((x) => x.batch === batch)) {
          const r = recentRun(s, f, now);
          if (!r) continue;
          if (f.state === "new") f.state = "declined";
          done.push(r.stage === "running" ? t.busy(spokenName(r.facts)) : t.alreadyCalled(spokenName(r.facts), day(r.doneAt ?? r.at, deps.tz, l), link));
        }
        const mine = s.found.filter((f) => f.batch === batch && f.state === "new" && !recentRun(s, f, now));
        const calls = mine.filter((f) => callers(owner, f, deps.mode(), now) > 0).slice(0, 8);
        const nobody = mine.filter((f) => !calls.includes(f));
        for (const f of nobody) f.state = "declined"; // nobody to call: named in the message, not a row
        const lines = [...done, nobody.length ? t.nobodyFor(names(nobody.map((f) => spokenName(f.facts)), l)) : "", noPrice ? t.noPrice(noPrice) : "", failed ? t.failedRead(failed) : ""].filter(Boolean);
        if (calls.length) {
          const text = [t.listHead, ...lines].join("\n");
          await ask(owner, s, calls, text, l, true);
          return [first, text].join("\n");
        }
        await deps.save(owner, s);
        const text = (lines.length ? lines : [t.nonePrice]).join("\n");
        await deps.send(owner, text);
        return [first, text].join("\n");
      });
    },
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
    // An approved run that waited for the agent's numbers goes on with what it has. false: no such run.
    resume: (owner: string, deal: number) =>
      serial(owner, async () => {
        const s = await deps.load(owner);
        const r = s.runs[String(deal)];
        if (!r?.approved || r.stage !== "asked") return false;
        await go(owner, s, r, await deps.lang(owner));
        return true;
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
  return { kind: "other", company, service: f.service, now: { company: r.provider, plan: f.plan, monthly: f.monthly, currency: f.currency, detail: f.detail, loyalty: f.loyalty }, address: f.atAddress === true ? f.address : undefined, need: f.service };
}
