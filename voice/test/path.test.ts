import { test } from "node:test";
import assert from "node:assert/strict";
import { offerLine, offersOf, offerToTake, type Offer } from "../../web/lib/offer.ts";
import type { ContractFacts } from "../../web/lib/schema.ts";
import { LOST_AFTER_MS, MAX_TRIES, MOCK_NUMBER, RETRY_MS, STUCK_MS, TEST_RETRY_MS, cardOffer, isStartTitle, modeOf, startsCalls, statusText, emptyState, engine, introText, mayFindPrice, nextProposal, prepare, target, when, type Deps, type Dial, type PathState, type Search } from "../path.ts";

const OWNER = "12025550100"; // +1 202 555 0100: a number reserved for fiction, so the starter of a test run has a phone
const TZ = "Europe/Budapest";
const MON_10 = Date.UTC(2026, 11, 7, 9, 0); // Monday 7 December 2026, 10:00 in Budapest
const SAT_12 = Date.UTC(2026, 11, 5, 11, 0); // Saturday 12:00
const SUN_12 = Date.UTC(2026, 11, 6, 11, 0); // Sunday 12:00

const facts = (provider = "Yettel", monthly = 9990): ContractFacts => ({
  customer: "Test Customer",
  provider,
  service: "home internet",
  plan: "Home Internet 500",
  monthly,
  currency: "HUF",
  loyalty: "ended on 1 March 2026",
  customerNumber: "000000000",
  address: "1000 Budapest, Test utca 1",
  offers: [],
});
const SEARCH: Search = {
  rivals: [
    { company: "Telekom", phone: "+36 1 000 0001" },
    { company: "One", phone: "+36 1 000 0002" },
    { company: "Flip" },
  ],
  own: { phone: "+36 1 000 0009" },
  searchFailed: false,
};
const outcome = (...prices: number[]) => ({ reached_person: true, summary: "x", offers: prices.map((p) => ({ plan: "Fiber", monthly_price: p, currency: "HUF", loyalty_months: 12 })) });
const NOBODY = { reached_person: false, summary: "menu", blocker: "menu" };

function harness(o: { lock?: boolean; mode?: "mock" | "test" | "real"; now?: number; search?: Search; startedAt?: number; live?: number } = {}) {
  const h = {
    now: o.now ?? MON_10,
    store: new Map<string, PathState>(),
    sent: [] as string[],
    dialed: [] as Dial[],
    scheduled: [] as number[],
    shown: [] as { question: string; offers: Offer[] }[],
    proposals: [] as { text: string; deals: number[]; buttons: string[] }[],
    searches: 0,
    planned: [] as (Offer[] | undefined)[],
  };
  const deps: Deps = {
    now: () => h.now,
    tz: TZ,
    progress: true,
    mode: () => o.mode ?? (o.lock ? "test" : "real"),
    load: async (owner) => structuredClone(h.store.get(owner) ?? emptyState()),
    save: async (owner, s) => void h.store.set(owner, structuredClone(s)),
    lang: async () => "English",
    send: async (_o, text) => void h.sent.push(text),
    propose: async (_o, text, deals, buttons) => void h.proposals.push({ text, deals, buttons: buttons.map((b) => b.title) }),
    showOffers: async (_o, _r, question, offers) => void h.shown.push({ question, offers }),
    search: async () => (h.searches++, o.search ?? SEARCH),
    plan: async (run, called) => (h.planned.push(called), { kind: "current", company: run.provider, service: run.facts.service, now: { company: run.provider, monthly: run.facts.monthly, currency: run.facts.currency }, plan: undefined }),
    dial: async (_o, d) => (h.dialed.push(d), "The call is being placed."),
    schedule: async (_o, _d, at) => void h.scheduled.push(at),
    pause: async () => {},
    startedAt: () => o.startedAt ?? 0,
    callsLive: async () => o.live ?? 0,
    setDeal: async () => {},
  };
  return { h, deps, e: engine(deps) };
}
const lastTag = (h: { dialed: Dial[] }) => h.dialed.at(-1)!.tag;
const run = (h: { store: Map<string, PathState> }, deal = 1) => h.store.get(OWNER)!.runs[String(deal)];
const sentDoc = (lock = false, now = MON_10, search = SEARCH) => prepare(OWNER, 1, facts(), search, lock, now, "Yettel");

test("the happy run: other providers one by one, then the own provider with their offers, then every offer", async () => {
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  assert.equal(h.dialed.length, 0, "nothing is dialed before the tap");
  assert.equal(await e.start(OWNER, 1, () => true), "started");
  assert.deepEqual(h.dialed.map((d) => [d.to, d.negotiation.kind, d.negotiation.company]), [["+3610000001", "other", "Telekom"]]);
  assert.equal(h.dialed[0].anyNumber, true);
  assert.deepEqual(h.dialed[0].negotiation, { kind: "other", company: "Telekom", service: "home internet", now: { company: "Yettel", plan: "Home Internet 500", monthly: 9990, currency: "HUF", detail: undefined, loyalty: "ended on 1 March 2026" }, address: "1000 Budapest, Test utca 1", need: "home internet" });
  await e.ended(OWNER, lastTag(h), outcome(8000));
  assert.ok(h.sent.includes("Telekom: 8 000 HUF each month, 12 months loyalty."));
  assert.equal(h.dialed.at(-1)!.negotiation.company, "One");
  await e.ended(OWNER, lastTag(h), outcome(8500, 7900));
  const own = h.dialed.at(-1)!;
  assert.equal(own.negotiation.kind, "current");
  assert.equal(own.to, "+3610000009");
  assert.equal(own.customer, "Test Customer");
  assert.deepEqual(h.planned[0]!.map((x) => [x.company, x.monthly]), [["Telekom", 8000], ["One", 8500], ["One", 7900]]);
  await e.ended(OWNER, lastTag(h), outcome(8200));
  assert.equal(run(h).stage, "done");
  assert.equal(h.shown.length, 1);
  assert.deepEqual(h.shown[0].offers.map((x) => [x.company, x.monthly, !!x.own]), [["Telekom", 8000, false], ["One", 8500, false], ["One", 7900, false], ["Yettel", 8200, true]]);
  assert.match(h.shown[0].question, /Nothing is agreed\. You decide\./);
  assert.equal(h.dialed.length, 3, "Flip has no number and is never dialed");
});

test("a provider with no phone number is named as not callable, never given a number", () => {
  const r = sentDoc();
  assert.equal(r.calls.find((c) => c.company === "Flip")!.state, "none");
  assert.equal(r.calls.find((c) => c.company === "Flip")!.phone, undefined);
  const { text, canStart } = introText(r, "English");
  assert.ok(canStart);
  assert.ok(text.startsWith("*Yettel* · Home Internet 500 · 9 990 HUF each month\nLoyalty period: ended on 1 March 2026\n"));
  assert.ok(text.includes("I found 3 other providers: Telekom, One, Flip."));
  assert.ok(text.includes("I found no phone number for Flip, so I cannot call it."));
  assert.ok(text.includes("then call Yettel with the best offer. Nothing is accepted for you: you choose at the end."));
  const alone = introText(prepare(OWNER, 1, facts(), { rivals: [], own: {}, searchFailed: false }, false, MON_10, "Yettel"), "English");
  assert.equal(alone.canStart, false);
});

test("a closed provider waits for a deferred job; the run goes on with the open one, then resumes", async () => {
  const search: Search = { rivals: [{ company: "Telekom", phone: "+36 1 000 0001" }, { company: "One", phone: "+36 1 000 0002", hours: [{ days: ["sat"], open: "10:00", close: "14:00" }] }], own: { phone: "+36 1 000 0009" }, searchFailed: false };
  const { h, e } = harness({ now: SAT_12, search });
  await e.offer(OWNER, sentDoc(false, SAT_12, search));
  await e.start(OWNER, 1, () => true);
  assert.deepEqual(h.dialed.map((d) => d.negotiation.company), ["One"]);
  await e.ended(OWNER, lastTag(h), outcome(8000));
  const monday = Date.UTC(2026, 11, 7, 8, 0);
  assert.ok(h.sent.includes(`Closed now: Telekom. I will call on ${when(monday, TZ, "English")}.`), h.sent.join("|"));
  assert.equal(when(monday, TZ, "English"), "Monday 7 December, 09:00");
  assert.equal(h.scheduled.at(-1), monday);
  assert.equal(h.dialed.length, 1, "the own provider waits for Telekom");
  h.now = monday;
  await e.wake(OWNER, 1);
  assert.deepEqual(h.dialed.map((d) => d.negotiation.company), ["One", "Telekom"]);
});

test("all closed: one message with the time of the calls, and nothing is dialed", async () => {
  const { h, e } = harness({ now: SUN_12 });
  await e.offer(OWNER, sentDoc(false, SUN_12));
  await e.start(OWNER, 1, () => true);
  assert.equal(h.dialed.length, 0);
  assert.ok(h.sent.includes("All providers are closed now. I will make the calls on Monday 7 December, 09:00."), h.sent.join("|"));
  assert.equal(h.scheduled.at(-1), Date.UTC(2026, 11, 7, 8, 0));
  await e.step(OWNER, 1);
  assert.equal(h.sent.filter((t) => t.startsWith("All providers")).length, 1, "told one time");
});

test("a failed call is tried one more time after 30 minutes, then given up", async () => {
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  await e.start(OWNER, 1, () => true);
  const first = lastTag(h);
  await e.ended(OWNER, first, NOBODY);
  assert.ok(h.sent.some((t) => t.startsWith("Telekom: nobody could be reached. I will try again on Monday 7 December, 10:30.")), h.sent.join("|"));
  assert.equal(h.dialed.at(-1)!.negotiation.company, "One", "the run goes on");
  assert.equal(await e.ended(OWNER, first, outcome(1)), false, "a late result of an old try changes nothing");
  await e.ended(OWNER, lastTag(h), outcome(8500));
  assert.equal(h.dialed.length, 2, "Telekom waits for its retry; the own provider waits for Telekom");
  h.now = MON_10 + RETRY_MS;
  await e.wake(OWNER, 1);
  assert.equal(h.dialed.at(-1)!.negotiation.company, "Telekom");
  await e.ended(OWNER, lastTag(h), undefined); // hung up before report_outcome
  assert.ok(h.sent.includes("Telekom: nobody could be reached."));
  assert.equal(run(h).calls[0].state, "failed");
  assert.equal(run(h).calls[0].tries, MAX_TRIES);
  assert.equal(h.dialed.at(-1)!.negotiation.company, "Yettel");
});

test("a call with no result for 45 minutes counts as failed", async () => {
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  await e.start(OWNER, 1, () => true);
  h.now += STUCK_MS + 1;
  await e.wake(OWNER, 1);
  assert.equal(run(h).calls[0].state, "waiting");
  assert.equal(h.dialed.at(-1)!.negotiation.company, "One");
});

test("with the test lock on, every call rings the starter's phone, with no hours check and no deferred job", async () => {
  const { h, e } = harness({ lock: true, now: SUN_12 });
  const r = sentDoc(true, SUN_12);
  assert.ok(introText(r, "English").text.includes("Test run: every call rings your own phone. You play each provider."));
  await e.offer(OWNER, r);
  await e.start(OWNER, 1, () => true);
  for (let i = 0; i < 4; i++) await e.ended(OWNER, lastTag(h), outcome(8000 + i));
  assert.deepEqual(h.dialed.map((d) => d.to), ["+12025550100", "+12025550100", "+12025550100", "+12025550100"], "Flip too: a test run needs no number of the provider");
  assert.ok(h.dialed.every((d) => d.anyNumber));
  assert.ok(h.scheduled.every((at) => at <= SUN_12 + STUCK_MS), "only the guards of calls in progress, no wait for opening hours");
  assert.ok(h.shown[0].offers.every((o) => o.phone === "+12025550100"), "the call back rings the starter too");
  assert.equal(target(true, "012345678901234", "+3610000001"), undefined, "a website account has no phone for a test run");
  assert.equal(target(true, OWNER, undefined), "+12025550100", "a test run needs no number of the provider");
  assert.equal(target(false, OWNER, undefined), undefined);
  assert.equal(target(false, OWNER, "+36 1 000 0001"), "+3610000001");
  assert.equal(target(false, OWNER, "+36 90 000 000"), undefined, "never a premium-rate number");
});

test("a restart in the middle: the state is loaded again and the result arrives by the ref", async () => {
  const first = harness();
  await first.e.offer(OWNER, sentDoc());
  await first.e.start(OWNER, 1, () => true);
  const tag = lastTag(first.h);
  const again = harness();
  again.h.store = first.h.store; // the stored state survives; the engine and its memory are new
  assert.equal(await again.e.ended(OWNER, tag, outcome(8000)), true);
  assert.equal(again.h.dialed.at(-1)!.negotiation.company, "One");
});

test("a run calls at most three other providers", () => {
  const many: Search = { rivals: ["A", "B", "C", "D", "E"].map((c, i) => ({ company: c, phone: `+36 1 000 00${10 + i}` })), own: {}, searchFailed: false };
  const r = prepare(OWNER, 1, facts(), many, false, MON_10, "Yettel");
  assert.deepEqual(r.calls.map((c) => c.company), ["A", "B", "C", "Yettel"]);
});

test('"Not now" starts nothing, and the button cannot start it later', async () => {
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  await e.stop(OWNER, 1);
  assert.equal(await e.start(OWNER, 1, () => true), "expired");
  assert.equal(h.dialed.length, 0);
});

test("the limit of calls is checked at the tap and a refused start dials nothing", async () => {
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  assert.equal(await e.start(OWNER, 1, () => false), "limit");
  assert.equal(h.dialed.length, 0);
});

// --- Consent for each contract

test("a found document starts no search and no run; only the person's own document in their own turn may", () => {
  assert.equal(mayFindPrice(true, false), true);
  assert.equal(mayFindPrice(true, true), false);
  assert.equal(mayFindPrice(false, false), false);
});

test("a found contract goes on the list: no search, no call", async () => {
  const { h, e } = harness();
  await e.addFound(OWNER, 1, facts());
  assert.equal(h.searches, 0);
  assert.equal(h.dialed.length, 0);
});

test("a second run while one is in progress is refused", async () => {
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  await e.start(OWNER, 1, () => true);
  await e.offer(OWNER, prepare(OWNER, 2, facts("Telekom"), SEARCH, false, MON_10, "Telekom"));
  assert.equal(await e.start(OWNER, 2, () => true), "busy");
  assert.ok(h.sent.includes("The calls for Yettel are still in progress. I start nothing new until they end."));
  assert.equal(h.dialed.length, 1);
});

test("the proposal names at most three, the most expensive first", async () => {
  const { h, e } = harness();
  for (const [deal, name, price] of [[1, "Yettel", 9990], [2, "MVM", 14200], [3, "One", 7990], [4, "Digi", 5990]] as const) await e.addFound(OWNER, deal, facts(name, price));
  await e.propose(OWNER);
  assert.equal(h.proposals.length, 1);
  assert.deepEqual(h.proposals[0].deals, [2, 1, 3]);
  assert.equal(h.proposals[0].text, "I found 4 contracts that you pay each month. These 3 cost the most:\n1. MVM, home internet: 14 200 HUF\n2. Yettel, home internet: 9 990 HUF\n3. One, home internet: 7 990 HUF\nShall I call around for better prices? Nothing is accepted for you: you choose at the end.");
  assert.deepEqual(h.proposals[0].buttons, ["Yes, all 3", "Choose", "Not now"]);
  await e.propose(OWNER);
  assert.equal(h.proposals.length, 1, "never more than one open proposal");
});

test('"Yes, all 3" starts three runs one after another with no second tap; a contract not on the proposal is never called', async () => {
  const { h, e } = harness();
  for (const [deal, name, price] of [[1, "Yettel", 9990], [2, "MVM", 14200], [3, "One", 7990], [4, "Digi", 5990]] as const) await e.addFound(OWNER, deal, facts(name, price));
  await e.propose(OWNER);
  await e.approve(OWNER, [2, 1, 3, 4], () => true);
  assert.ok(h.sent.includes("MVM: I found Telekom and One. I will call them, then MVM."), h.sent.join("|"));
  const finishRun = async () => {
    const deal = h.dialed.at(-1)!.deal;
    while (run(h, deal).stage === "running") await e.ended(OWNER, lastTag(h), outcome(5000));
  };
  await finishRun();
  assert.equal(h.dialed.at(-1)!.deal, 1, "the next approved contract starts by itself after the offers");
  await finishRun();
  assert.equal(h.dialed.at(-1)!.deal, 3);
  await finishRun();
  assert.deepEqual([...new Set(h.dialed.map((d) => d.deal))], [2, 1, 3]);
  assert.equal(h.searches, 3);
  assert.equal(h.proposals.length, 1, "Digi waits: the offers of the runs before are not answered yet");
});

test("the next proposal waits until the person picked or declined the offers before", async () => {
  const { h, e } = harness();
  for (const [deal, name, price] of [[1, "Yettel", 9990], [2, "MVM", 14200], [3, "One", 7990], [4, "Digi", 5990]] as const) await e.addFound(OWNER, deal, facts(name, price));
  await e.propose(OWNER);
  await e.approve(OWNER, [2], () => true);
  while (run(h, 2).stage === "running") await e.ended(OWNER, lastTag(h), outcome(5000));
  assert.equal(h.proposals.length, 1);
  await e.answered(OWNER, 2);
  assert.equal(h.proposals.length, 2);
  assert.deepEqual(h.proposals[1].deals, [1, 3, 4], "the contracts not picked from the proposal come again");
});

test('"Not now" on a proposal starts nothing, and the proposal does not come again by itself', async () => {
  const { h, e } = harness();
  await e.addFound(OWNER, 1, facts());
  await e.propose(OWNER);
  assert.deepEqual(h.proposals[0].buttons, ["Yes", "Not now"]);
  await e.decline(OWNER);
  await e.propose(OWNER);
  assert.equal(h.proposals.length, 1);
  assert.equal(h.dialed.length + h.searches, 0);
  assert.equal(nextProposal(h.store.get(OWNER)!, MON_10), null);
  assert.equal(await e.approve(OWNER, [1], () => true), "expired", "an old yes button does nothing");
  assert.equal(h.dialed.length, 0);
});

// --- The one shape of an offer

test("offersOf reads the outcome of a call; offerLine prints numbers only", () => {
  const offers = offersOf(
    {
      reached_person: true,
      offers: [
        { plan: "Fiber 1000", monthly_price: 7990, currency: "HUF", discount_months: 6, price_after_discount: 9990, loyalty_months: 24, one_time_cost: 5000, changes: "only today" },
        { plan: "Bad", monthly_price: -1, currency: "HUF" },
        { plan: "No price", currency: "HUF" },
        "not an object",
        { plan: "", monthly_price: 8000, currency: "HUF", loyalty_months: 0 },
      ],
    },
    "Telekom",
    "+3610000001",
  );
  assert.equal(offers.length, 2);
  assert.equal(offerLine(offers[0]), "Telekom: 7 990 HUF each month, for 6 months, then 9 990 HUF, 24 months loyalty, 5 000 HUF one-time cost.");
  assert.equal(offerLine(offers[1]), "Telekom: 8 000 HUF each month, no loyalty period.");
  assert.equal(offerLine(offers[1], "Hungarian"), "Telekom: 8 000 HUF havonta, nincs hűségidő.");
  assert.equal(offerToTake(offers[0]), "7 990 HUF each month, 24 months loyalty");
  assert.deepEqual(offersOf(undefined, "X"), []);
  assert.deepEqual(offersOf({ offers: "no" }, "X"), []);
});

test("the card keeps the company, its number and the words for the call back", () => {
  const [o] = offersOf(outcome(8000), "Telekom", "+3610000001");
  assert.deepEqual(cardOffer(o, "English"), { label: "Telekom: Fiber", amount: 8000, lockInMonths: 12, permanent: true, detail: undefined, company: "Telekom", phone: "+3610000001", say: "8 000 HUF each month, 12 months loyalty" });
});

test("with the lock on, providers with no number found are still called, on the starter's phone", async () => {
  const bare: Search = { rivals: [{ company: "Telekom" }, { company: "One" }], own: {}, searchFailed: false };
  const r = prepare(OWNER, 1, facts(), bare, true, SUN_12, "Yettel");
  assert.deepEqual(r.calls.map((c) => [c.company, c.state, c.phone]), [["Telekom", "waiting", "+12025550100"], ["One", "waiting", "+12025550100"], ["Yettel", "waiting", "+12025550100"]]);
  const intro = introText(r, "English");
  assert.ok(intro.canStart);
  assert.ok(!intro.text.includes("no phone number"), intro.text);
  const { h, e } = harness({ lock: true, now: SUN_12 });
  await e.offer(OWNER, r);
  await e.start(OWNER, 1, () => true);
  for (let i = 0; i < 3; i++) await e.ended(OWNER, lastTag(h), outcome(8000 + i));
  assert.deepEqual(h.dialed.map((d) => [d.negotiation.company, d.to]), [["Telekom", "+12025550100"], ["One", "+12025550100"], ["Yettel", "+12025550100"]]);
  const alone = prepare(OWNER, 1, facts(), { rivals: [], own: {}, searchFailed: false }, true, SUN_12, "Yettel");
  assert.deepEqual(alone.calls.map((c) => [c.company, c.state]), [["Yettel", "waiting"]], "no other provider found: the own provider is still called");
  assert.ok(introText(alone, "English").text.includes("I will call Yettel and ask for a lower price."));
});

test("with the lock off, the same search gives no call to providers with no number", () => {
  const bare: Search = { rivals: [{ company: "Telekom" }, { company: "One" }], own: {}, searchFailed: false };
  const r = prepare(OWNER, 1, facts(), bare, false, MON_10, "Yettel");
  assert.deepEqual(r.calls.map((c) => c.state), ["none", "none", "none"]);
  const intro = introText(r, "English");
  assert.equal(intro.canStart, false);
  assert.ok(intro.text.includes("I found no phone number for Telekom, One and Yettel"), intro.text);
});

test("three modes: mock, test and real, in target and in the first line", async () => {
  const bare: Search = { rivals: [{ company: "Telekom", phone: "+36 1 000 0001" }, { company: "One" }], own: {}, searchFailed: false };
  const mock = prepare("012345678901234", 1, facts(), bare, "mock", SUN_12, "Yettel");
  assert.deepEqual(mock.calls.map((c) => [c.company, c.state, c.phone]), [["Telekom", "waiting", "+3610000001"], ["One", "waiting", MOCK_NUMBER], ["Yettel", "waiting", MOCK_NUMBER]], "a website account can run it");
  const intro = introText(mock, "English");
  assert.ok(intro.canStart);
  assert.ok(intro.text.includes("Test run: a pretend provider answers each call. You get the offers when the calls end."));
  assert.ok(!intro.text.includes("rings your own phone"));
  const { h, e } = harness({ mode: "mock", now: SUN_12 });
  await e.offer("012345678901234", mock);
  await e.start("012345678901234", 1, () => true);
  assert.equal(h.dialed.length, 1, "no opening hours in mock mode: dialed on a Sunday");
  assert.equal(h.dialed[0].anyNumber, true);
  const test = prepare(OWNER, 1, facts(), bare, "test", SUN_12, "Yettel");
  assert.ok(test.calls.every((c) => c.phone === "+12025550100"));
  assert.ok(introText(test, "English").text.includes("Test run: every call rings your own phone."));
  const real = prepare(OWNER, 1, facts(), bare, "real", SUN_12, "Yettel");
  assert.deepEqual(real.calls.map((c) => c.state), ["waiting", "none", "none"]);
  assert.ok(!introText(real, "English").text.includes("Test run"));
  assert.equal(modeOf({ test: true }), "test", "a run stored with test: true still loads");
  assert.equal(modeOf({ test: false }), "real");
  assert.equal(modeOf({}), "real");
});

test("a run whose mode no longer matches the server never dials", async () => {
  const { h, e } = harness({ mode: "real" });
  await e.offer(OWNER, prepare(OWNER, 1, facts(), SEARCH, "mock", MON_10, "Yettel"));
  assert.equal(await e.start(OWNER, 1, () => true), "expired");
  assert.equal(h.dialed.length, 0);
});

test("the true state of the calls: the status while they run, the real offers again when they ended", async () => {
  const { h, e } = harness();
  assert.equal(await e.state(OWNER), null, "nothing started");
  await e.offer(OWNER, sentDoc());
  assert.equal(await e.state(OWNER), null, "a run that waits for its tap is not going on");
  await e.start(OWNER, 1, () => true);
  await e.ended(OWNER, lastTag(h), outcome(8000));
  const running = await e.state(OWNER);
  assert.equal(running?.kind, "running");
  assert.equal(running!.text, await e.status(OWNER));
  await e.ended(OWNER, lastTag(h), outcome(8500));
  await e.ended(OWNER, lastTag(h), outcome(8200));
  assert.equal(h.shown.length, 1);
  assert.equal(await e.status(OWNER), null);
  const done = await e.state(OWNER);
  assert.equal(done?.kind, "offers");
  assert.equal(h.shown.length, 2, "the real offers message again");
  await e.answered(OWNER, 1);
  assert.equal(await e.state(OWNER), null);
});

test("the status text: one line for each state of a call, in both languages", () => {
  const r = sentDoc(false, MON_10, {
    rivals: [{ company: "Telekom", phone: "+36 1 000 0001" }, { company: "One", phone: "+36 1 000 0002" }, { company: "Vidanet", phone: "+36 1 000 0003" }, { company: "Digi", phone: "+36 1 000 0004" }, { company: "Flip" }],
    own: { phone: "+36 1 000 0009" },
    searchFailed: false,
  });
  // prepare keeps three other providers: Telekom, One, Vidanet. Then the states are set by hand.
  r.stage = "running";
  const [telekom, one, vidanet, own] = r.calls;
  Object.assign(telekom, { state: "done", tries: 1, offers: offersOf(outcome(8500), "Telekom").map((o) => ({ ...o, oneTime: 3000 })) });
  Object.assign(one, { state: "failed", tries: 2 });
  Object.assign(vidanet, { state: "waiting", tries: 1, at: MON_10 + RETRY_MS });
  Object.assign(own, { state: "waiting" });
  assert.equal(
    statusText(r, MON_10, TZ, "English"),
    "Calls for Yettel: 2 of 4 done.\n✅ Telekom: 8 500 HUF each month, 12 months loyalty, 3 000 HUF one-time cost\n❌ One: nobody could be reached\n⏳ Vidanet: waits until Monday 7 December, 10:30\n⏳ Yettel: after the other calls\nYou get every offer side by side when the calls end.",
  );
  Object.assign(vidanet, { state: "done", offers: [] });
  Object.assign(own, { state: "calling", since: MON_10 });
  assert.equal(
    statusText(r, MON_10, TZ, "Hungarian"),
    "Hívások ehhez: Yettel: 4-ból 3 kész.\n✅ Telekom: 8 500 HUF havonta, 12 hónap hűségidő, 3 000 HUF egyszeri költség\n❌ One: senkit nem értem el\n✅ Vidanet: nem adott ajánlatot\n📞 Yettel: most hívom\nMinden ajánlatot egymás mellett kapsz meg, amikor a hívások véget érnek.",
  );
  const sunday = prepare(OWNER, 1, facts(), { rivals: [{ company: "Telekom", phone: "+36 1 000 0001" }, { company: "Flip" }], own: { phone: "+36 1 000 0009" }, searchFailed: false }, false, SUN_12, "Yettel");
  sunday.stage = "running";
  assert.equal(statusText(sunday, SUN_12, TZ, "English"), "Calls for Yettel: 0 of 2 done.\n⏳ Telekom: waits until Monday 7 December, 09:00\n❌ Flip: no phone number\n⏳ Yettel: after the other calls\nYou get every offer side by side when the calls end.");
});

test("only code shows a button that starts calls", () => {
  for (const t of ["Start the calls", "start the calls", "Indítsd a hívásokat", "Start calls now", "Go ahead and call them", "Begin the calls", "Hívások indítása", "Indítsam a hívást?"]) assert.ok(startsCalls(t), t);
  for (const t of ["Not now", "Most nem", "Call me", "📞 Call them", "📞 Call back", "Write to them", "Yes, negotiate", "Choose"]) assert.ok(!startsCalls(t), t);
  assert.ok(isStartTitle(" Start the calls "));
  assert.ok(!isStartTitle("Start the calls please"), "only the exact title");
});

test("a typed start title starts the one run that waits; with two waiting, nothing", async () => {
  const { e } = harness();
  assert.equal(await e.oneAsked(OWNER), null);
  await e.offer(OWNER, sentDoc());
  assert.equal(await e.oneAsked(OWNER), 1);
  await e.offer(OWNER, prepare(OWNER, 2, facts("Telekom"), SEARCH, false, MON_10, "Telekom"));
  assert.equal(await e.oneAsked(OWNER), null);
});

test("after a restart, a call placed before it is dialed again at once, and its try does not count", async () => {
  const before = harness();
  await before.e.offer(OWNER, sentDoc());
  await before.e.start(OWNER, 1, () => true);
  const lostTag = lastTag(before.h);
  // The server restarts 1 minute later; its step comes 2 minutes after the start. The voice agent was restarted too: it runs no call.
  const after = harness({ now: MON_10 + 3 * 60_000, startedAt: MON_10 + 60_000 });
  after.h.store = before.h.store;
  await after.e.wake(OWNER, 1);
  assert.equal(after.h.dialed.length, 1);
  assert.equal(after.h.dialed[0].negotiation.company, "Telekom");
  assert.equal(run(after.h).calls[0].tries, 1, "the lost try does not count");
  assert.notEqual(lastTag(after.h), lostTag);
  assert.equal(await after.e.ended(OWNER, lostTag, outcome(1)), false, "a late result of the lost try changes nothing");
  assert.equal(run(after.h).calls[0].state, "calling");
});

test("a call placed before the start is not lost while the voice agent still runs a call, or too soon after the start", async () => {
  const before = harness();
  await before.e.offer(OWNER, sentDoc());
  await before.e.start(OWNER, 1, () => true);
  const busy = harness({ now: MON_10 + 5 * 60_000, startedAt: MON_10 + 60_000, live: 1 });
  busy.h.store = before.h.store;
  await busy.e.wake(OWNER, 1);
  assert.equal(busy.h.dialed.length, 0, "a restart of the server alone: the call goes on in the voice agent");
  const soon = harness({ now: MON_10 + 60_000 + LOST_AFTER_MS - 1, startedAt: MON_10 + 60_000 });
  soon.h.store = before.h.store;
  await soon.e.wake(OWNER, 1);
  assert.equal(soon.h.dialed.length, 0);
});

test("in test mode a failed try is retried after 1 minute; a real one after 30", async () => {
  const t = harness({ lock: true });
  await t.e.offer(OWNER, sentDoc(true));
  await t.e.start(OWNER, 1, () => true);
  await t.e.ended(OWNER, lastTag(t.h), NOBODY);
  assert.equal(run(t.h).calls[0].at, MON_10 + TEST_RETRY_MS);
  const r = harness();
  await r.e.offer(OWNER, sentDoc());
  await r.e.start(OWNER, 1, () => true);
  await r.e.ended(OWNER, lastTag(r.h), NOBODY);
  assert.equal(run(r.h).calls[0].at, MON_10 + RETRY_MS);
});

test("the stuck limit is 12 minutes, and the status shows since when a long call runs", async () => {
  assert.equal(STUCK_MS, 12 * 60_000);
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  await e.start(OWNER, 1, () => true);
  h.now = MON_10 + 4 * 60_000;
  assert.ok((await e.status(OWNER))!.includes("📞 Telekom: calling since 10:00"));
  h.now = MON_10 + STUCK_MS;
  await e.wake(OWNER, 1);
  assert.equal(run(h).calls[0].state, "calling", "not yet");
  h.now = MON_10 + STUCK_MS + 1;
  await e.wake(OWNER, 1);
  assert.equal(run(h).calls[0].state, "waiting");
  assert.equal(h.dialed.at(-1)!.negotiation.company, "One");
});
