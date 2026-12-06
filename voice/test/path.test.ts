import { test } from "node:test";
import assert from "node:assert/strict";
import { offerLine, offersOf, offerToTake, type Offer } from "../../web/lib/offer.ts";
import type { ContractFacts } from "../../web/lib/schema.ts";
import { callInstructions } from "../../web/lib/negotiator.ts";
import { openingLanguage } from "../numbers.ts";
import { missingNumbers, recentRun, higherOffers, shownNumber, LOST_AFTER_MS, MAX_TRIES, MOCK_NUMBER, RETRY_MS, STUCK_MS, TEST_RETRY_MS, isStartTitle, offersView, otherPickText, modeOf, startsCalls, statusText, emptyState, engine, introText, mayFindPrice, nextProposal, prepare, target, when, type Deps, type Dial, type PathState, type Search } from "../path.ts";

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
  atAddress: true,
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

function harness(o: { lock?: boolean; mode?: "mock" | "test" | "real"; now?: number; search?: Search; startedAt?: number; live?: number; progress?: boolean } = {}) {
  const h = {
    now: o.now ?? MON_10,
    store: new Map<string, PathState>(),
    sent: [] as string[],
    dialed: [] as Dial[],
    scheduled: [] as number[],
    shown: [] as { head: string; offers: Offer[] }[],
    agreed: [] as { deal: number; offer: Offer; evidence: string }[],
    proposals: [] as { text: string; deals: number[]; buttons: string[]; rows: { choice: string; title: string; description?: string }[] }[],
    searches: 0,
    planned: [] as (Offer[] | undefined)[],
  };
  const deps: Deps = {
    now: () => h.now,
    tz: TZ,
    progress: o.progress ?? true,
    mode: () => o.mode ?? (o.lock ? "test" : "real"),
    load: async (owner) => structuredClone(h.store.get(owner) ?? emptyState()),
    save: async (owner, s) => void h.store.set(owner, structuredClone(s)),
    lang: async () => "English",
    send: async (_o, text) => void h.sent.push(text),
    propose: async (_o, text, deals, rows) => void h.proposals.push({ text, deals, buttons: rows.map((b) => b.title), rows }),
    link: async () => "https://pariti.co/l/abc",
    showOffers: async (_o, _r, offers, head) => void h.shown.push({ head: head ?? "", offers }),
    agreed: async (_o, deal, offer, evidence) => void h.agreed.push({ deal, offer, evidence }),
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
  assert.deepEqual(h.dialed.map((d) => [d.to, d.negotiation?.kind, d.negotiation?.company]), [["+3610000001", "other", "Telekom"]]);
  assert.equal(h.dialed[0].anyNumber, true);
  assert.deepEqual(h.dialed[0].negotiation, { kind: "other", company: "Telekom", service: "home internet", now: { company: "Yettel", plan: "Home Internet 500", monthly: 9990, currency: "HUF", detail: undefined, loyalty: "ended on 1 March 2026" }, address: "1000 Budapest, Test utca 1", need: "home internet" });
  await e.ended(OWNER, lastTag(h), outcome(8000));
  assert.ok(h.sent.includes("Telekom: 8 000 HUF each month, 12 months loyalty."));
  assert.equal(h.dialed.at(-1)!.negotiation?.company, "One");
  await e.ended(OWNER, lastTag(h), outcome(8500, 7900));
  const own = h.dialed.at(-1)!;
  assert.equal(own.negotiation?.kind, "current");
  assert.equal(own.to, "+3610000009");
  assert.equal(own.customer, "Test Customer");
  assert.deepEqual(h.planned[0]!.map((x) => [x.company, x.monthly]), [["Telekom", 8000], ["One", 8500], ["One", 7900]]);
  await e.ended(OWNER, lastTag(h), outcome(8200));
  assert.equal(run(h).stage, "done");
  assert.equal(h.shown.length, 1);
  assert.deepEqual(h.shown[0].offers.map((x) => [x.company, x.monthly, !!x.own]), [["Telekom", 8000, false], ["One", 8500, false], ["One", 7900, false], ["Yettel", 8200, true]]);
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
  assert.ok(text.includes("I have no number yet for Flip."));
  assert.ok(!/cannot call/.test(text), "never a dead end: the agent looks the number up");
  assert.ok(text.includes("then call Yettel with the best offer. Nothing is accepted for you: you choose at the end."));
  const alone = introText(prepare(OWNER, 1, facts(), { rivals: [], own: {}, searchFailed: false }, false, MON_10, "Yettel"), "English");
  assert.equal(alone.canStart, false);
});

test("a closed provider waits for a deferred job; the run goes on with the open one, then resumes", async () => {
  const search: Search = { rivals: [{ company: "Telekom", phone: "+36 1 000 0001" }, { company: "One", phone: "+36 1 000 0002", hours: [{ days: ["sat"], open: "10:00", close: "14:00" }] }], own: { phone: "+36 1 000 0009" }, searchFailed: false };
  const { h, e } = harness({ now: SAT_12, search });
  await e.offer(OWNER, sentDoc(false, SAT_12, search));
  await e.start(OWNER, 1, () => true);
  assert.deepEqual(h.dialed.map((d) => d.negotiation?.company), ["One"]);
  await e.ended(OWNER, lastTag(h), outcome(8000));
  const monday = Date.UTC(2026, 11, 7, 8, 0);
  assert.ok(h.sent.includes(`Closed now: Telekom. I will call on ${when(monday, TZ, "English")}.`), h.sent.join("|"));
  assert.equal(when(monday, TZ, "English"), "Monday 7 December, 09:00");
  assert.equal(h.scheduled.at(-1), monday);
  assert.equal(h.dialed.length, 1, "the own provider waits for Telekom");
  h.now = monday;
  await e.wake(OWNER, 1);
  assert.deepEqual(h.dialed.map((d) => d.negotiation?.company), ["One", "Telekom"]);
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
  assert.equal(h.dialed.at(-1)!.negotiation?.company, "One", "the run goes on");
  assert.equal(await e.ended(OWNER, first, outcome(1)), false, "a late result of an old try changes nothing");
  await e.ended(OWNER, lastTag(h), outcome(8500));
  assert.equal(h.dialed.length, 2, "Telekom waits for its retry; the own provider waits for Telekom");
  h.now = MON_10 + RETRY_MS;
  await e.wake(OWNER, 1);
  assert.equal(h.dialed.at(-1)!.negotiation?.company, "Telekom");
  await e.ended(OWNER, lastTag(h), undefined); // hung up before report_outcome
  assert.ok(h.sent.includes("Telekom: nobody could be reached."));
  assert.equal(run(h).calls[0].state, "failed");
  assert.equal(run(h).calls[0].tries, MAX_TRIES);
  assert.equal(h.dialed.at(-1)!.negotiation?.company, "Yettel");
});

test("a call with no result for 45 minutes counts as failed", async () => {
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  await e.start(OWNER, 1, () => true);
  h.now += STUCK_MS + 1;
  await e.wake(OWNER, 1);
  assert.equal(run(h).calls[0].state, "waiting");
  assert.equal(h.dialed.at(-1)!.negotiation?.company, "One");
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
  assert.equal(again.h.dialed.at(-1)!.negotiation?.company, "One");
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
  assert.equal(h.proposals[0].text, "I found 4 contracts that you pay each month. These 3 cost the most:\nShall I call around for better prices? Nothing is accepted for you: you choose at the end.");
  assert.deepEqual(h.proposals[0].buttons, ["All 3", "MVM 14 200 HUF", "Yettel 9 990 HUF", "One 7 990 HUF", "Not now"]);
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
  assert.deepEqual(h.proposals[0].buttons, ["Yettel 9 990 HUF", "Not now"]);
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
  assert.deepEqual(h.dialed.map((d) => [d.negotiation?.company, d.to]), [["Telekom", "+12025550100"], ["One", "+12025550100"], ["Yettel", "+12025550100"]]);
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
  assert.ok(intro.text.includes("I have no number yet for Telekom, One and Yettel."), intro.text);
  assert.deepEqual(missingNumbers(r), ["Telekom", "One", "Yettel"]);
  // A full number in a country Pariti does not call (CALL_COUNTRIES) is not missing: the agent would find the same one.
  const abroad = prepare(OWNER, 1, facts(), { rivals: [{ company: "EE", phone: "+44 7953 966 150" }, { company: "Vidanet", phone: "1203" }], own: {}, searchFailed: false }, false, MON_10, "Yettel");
  assert.deepEqual(missingNumbers(abroad), ["Vidanet", "Yettel"]);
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
  assert.equal(after.h.dialed[0].negotiation?.company, "Telekom");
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
  assert.equal(h.dialed.at(-1)!.negotiation?.company, "One");
});

// --- After the run: the offers message and a pick

const withOffers = async (o: { progress?: boolean; lock?: boolean } = {}) => {
  const x = harness({ lock: o.lock, progress: o.progress });
  await x.e.offer(OWNER, sentDoc(!!o.lock));
  await x.e.start(OWNER, 1, () => true);
  await x.e.ended(OWNER, lastTag(x.h), { ...outcome(8500), recording_id: "AB-123" });
  await x.e.ended(OWNER, lastTag(x.h), outcome(9500));
  await x.e.ended(OWNER, lastTag(x.h), { reached_person: true, offers: [{ plan: "Home 500", monthly_price: 7490, currency: "Ft", loyalty_months: 12 }] });
  return x;
};
const takeTag = (h: { dialed: Dial[] }) => h.dialed.at(-1)!.tag;

test("row titles: the company is cut, never the price, and the currency is the code", () => {
  const r = sentDoc();
  const offers: Offer[] = [
    { company: "Magyar Telekom Lakossági Szolgáltatás", plan: "", monthly: 8500, currency: "Ft" },
    { company: "One", plan: "Fiber", monthly: 24.9, currency: "eur" },
  ];
  const v = offersView(r, offers, "English", "https://pariti.co/l/x");
  assert.equal(v.rows[0].title, "A: Magyar Tel… 8 500 HUF");
  assert.ok(v.rows[0].title.length <= 24);
  assert.equal(v.rows[1].title, "B: One 24.9 EUR");
  assert.deepEqual(v.rows[2], { choice: "keep", title: "Keep what you have" });
  assert.ok(!v.body.includes(" Ft"));
  assert.ok(!v.body.includes("Pick one") && !v.body.includes("Nothing is accepted for you"));
});

test("a run's calls send no offer line when the progress lines are off: the start line, then the offers message", async () => {
  const x = await withOffers({ progress: false });
  assert.deepEqual(x.h.sent, ["Starting the calls now, one at a time. Nothing is accepted for you."]);
  assert.equal(x.h.shown.length, 1);
});

test("a pick of another company's offer: one message with its number and what to say, and no call", async () => {
  const x = await withOffers();
  const calls = x.h.dialed.length;
  const telekom = x.h.shown[0].offers[0];
  assert.equal(await x.e.pick(OWNER, 1, telekom), "other");
  assert.equal(x.h.dialed.length, calls);
  assert.equal(x.h.sent.at(-1), `To take this offer, call Telekom at +36 1 000 0001 and say:\n- Plan: Fiber\n- Price: 8 500 HUF each month\n- 12 months loyalty\n- You got this offer on a call on Monday 7 December, 10:00.\n- Reference from the call: AB-123`);
  assert.equal(await x.e.pick(OWNER, 1, "keep"), "expired", "the offers are answered");
});

test("a pick of the own provider's offer: the call to take it, and each result gives its message", async () => {
  const pickOwn = async () => {
    const x = await withOffers();
    const own = x.h.shown[0].offers.find((o) => o.own)!;
    assert.equal(await x.e.pick(OWNER, 1, own), "take");
    assert.equal(x.h.sent.at(-1), "I am calling Yettel to take the 7 490 HUF offer.");
    const d = x.h.dialed.at(-1)!;
    assert.equal(d.to, "+3610000009");
    assert.equal(d.acceptance?.provider, "Yettel");
    assert.equal(d.acceptance?.offer, "7 490 HUF each month, 12 months loyalty");
    assert.ok(d.acceptance?.take?.identity?.includes("customer number 000000000"));
    return { ...x, own };
  };
  const a = await pickOwn();
  await a.e.ended(OWNER, takeTag(a.h), { reached_person: true, take_result: "applied", valid_from: "1 January 2027", reference: "R-77", how_customer_can_do_it: "sign the new contract sent by email" });
  assert.equal(a.h.sent.at(-1), "Yettel confirmed the offer: 7 490 HUF each month. Valid from: 1 January 2027. Reference: R-77. What Yettel needs from you: sign the new contract sent by email.");
  assert.equal(a.h.agreed[0].offer.monthly, 7490);
  const n = await pickOwn();
  await n.e.ended(OWNER, takeTag(n.h), { reached_person: true, take_result: "needs_customer", how_customer_can_do_it: "come to a shop with an ID" });
  assert.equal(n.h.sent.at(-1), "Yettel needs this from you first: come to a shop with an ID. Call them at +36 1 000 0009.");
  const nobody = await pickOwn();
  await nobody.e.ended(OWNER, takeTag(nobody.h), NOBODY);
  assert.equal(run(nobody.h).take?.state, "waiting");
  nobody.h.now += RETRY_MS;
  await nobody.e.wake(OWNER, 1);
  await nobody.e.ended(OWNER, takeTag(nobody.h), NOBODY);
  assert.equal(nobody.h.sent.at(-1), "I could not reach Yettel. To take the offer, call them at +36 1 000 0009 and say: 7 490 HUF each month, 12 months loyalty.");
  assert.equal(run(nobody.h).take, undefined);
});

test("a withdrawn offer brings the list again without it, with the new offers of that call; find_better_price sends it too", async () => {
  const x = await withOffers();
  const own = x.h.shown[0].offers.find((o) => o.own)!;
  await x.e.pick(OWNER, 1, own);
  await x.e.ended(OWNER, takeTag(x.h), { reached_person: true, take_result: "withdrawn", offers: [{ plan: "Home 300", monthly_price: 7990, currency: "HUF" }, { plan: "Home 1000", monthly_price: 8990, currency: "HUF", loyalty_months: 24 }] });
  const again = x.h.shown.at(-1)!;
  assert.equal(again.head, "Yettel no longer gives this offer. The other options:");
  assert.ok(!again.offers.some((o) => o.monthly === 7490));
  assert.deepEqual(again.offers.filter((o) => o.own).map((o) => o.plan), ["Home 300", "Home 1000"]);
  const state = await x.e.state(OWNER);
  assert.equal(state?.kind, "offers");
  assert.ok(!x.h.shown.at(-1)!.offers.some((o) => o.monthly === 7490), "the list again, without the withdrawn offer");
});

test("one call with two offers: two rows with their own titles, the plans in the body, both in the status", async () => {
  const x = harness();
  await x.e.offer(OWNER, sentDoc());
  await x.e.start(OWNER, 1, () => true);
  await x.e.ended(OWNER, lastTag(x.h), { reached_person: true, offers: [{ plan: "Fiber 500", monthly_price: 8500, currency: "HUF" }, { plan: "Fiber 1000", monthly_price: 9900, currency: "HUF" }] });
  const status = (await x.e.status(OWNER))!;
  assert.ok(status.includes("✅ Telekom: 8 500 HUF each month\n✅ Telekom: 9 900 HUF each month"), status);
  await x.e.ended(OWNER, lastTag(x.h), outcome(9500));
  await x.e.ended(OWNER, lastTag(x.h), outcome(7490));
  const v = offersView(run(x.h), x.h.shown[0].offers, "English", "");
  assert.deepEqual(v.rows.slice(0, 2).map((r) => r.title), ["A: Telekom 8 500 HUF", "B: Telekom 9 900 HUF"]);
  assert.ok(v.body.includes("*A. Telekom, Fiber 500*") && v.body.includes("*B. Telekom, Fiber 1000*"));
});

test("the sample offers message and the message for a pick of another company, as code prints them", async () => {
  const x = await withOffers();
  const v = offersView(run(x.h), x.h.shown[0].offers, "English", "https://pariti.co/l/abc");
  assert.equal(v.body, [
    "You pay 9 990 HUF each month with Yettel now.",
    "*A. Telekom, Fiber*: 8 500 HUF each month, you save 17 880 HUF a year\n12 months loyalty",
    "*B. One, Fiber*: 9 500 HUF each month, you save 5 880 HUF a year\n12 months loyalty",
    "*C. Yettel, Home 500*: 7 490 HUF each month, you save 30 000 HUF a year\n12 months loyalty",
    "Tap one. For an offer of Yettel, I call Yettel and take it. For another company, I tell you the number and what to say.",
    "Recordings and transcripts of the calls: https://pariti.co/l/abc",
  ].join("\n\n"));
  assert.deepEqual(v.rows.map((r) => r.title), ["A: Telekom 8 500 HUF", "B: One 9 500 HUF", "C: Yettel 7 490 HUF", "Keep what you have"]);
  assert.ok(otherPickText(run(x.h), x.h.shown[0].offers[1], run(x.h).calls[1], "English", TZ).startsWith("To take this offer, call One at +36 1 000 0002 and say:"));
});

test("the address goes into a call to another provider only for a service at a place", async () => {
  const mobile: ContractFacts = { ...facts(), service: "mobile internet", atAddress: false };
  const old: ContractFacts = { ...facts() };
  delete old.atAddress; // a run saved before the flag
  for (const f of [mobile, old]) {
    const { h, e } = harness();
    await e.offer(OWNER, prepare(OWNER, 1, f, SEARCH, false, MON_10, "Yettel"));
    await e.start(OWNER, 1, () => true);
    const n = h.dialed[0].negotiation!;
    assert.equal(n.kind, "other");
    assert.equal(n.address, undefined);
    const p = callInstructions({ customer: "x", job: "", language: "Hungarian", negotiation: n });
    assert.ok(!p.includes("1000 Budapest") && !/available at/i.test(p), "no address and no availability question");
  }
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  await e.start(OWNER, 1, () => true);
  const home = callInstructions({ customer: "x", job: "", language: "Hungarian", negotiation: h.dialed[0].negotiation! });
  assert.ok(home.includes("1000 Budapest, Test utca 1") && /available at/i.test(home), "the address and the availability question");
});

test("a call to the other side opens in the language of the dialed number, whatever the chat language", async () => {
  assert.equal(openingLanguage("+36 1 000 0001"), "Hungarian");
  assert.equal(openingLanguage("+12025550100"), "English");
  const { h, e } = harness();
  await e.offer(OWNER, sentDoc());
  await e.start(OWNER, 1, () => true);
  assert.ok(!("language" in h.dialed[0]), "the path gives no language: the server takes it from the number");
});

test("an offer above what they pay now is not a row; a line counts them; all above: no list, one message", async () => {
  const x = harness();
  await x.e.offer(OWNER, sentDoc());
  await x.e.start(OWNER, 1, () => true);
  await x.e.ended(OWNER, lastTag(x.h), outcome(100000));
  await x.e.ended(OWNER, lastTag(x.h), outcome(8500));
  await x.e.ended(OWNER, lastTag(x.h), outcome(9900));
  const offers = x.h.shown[0].offers;
  assert.deepEqual(offers.map((o) => o.monthly), [8500, 9900]);
  assert.equal(higherOffers(run(x.h)), 1);
  const v = offersView(run(x.h), offers, "English", "");
  assert.ok(v.body.includes("1 offer costs more than you pay now, so it is not in the list."));
  assert.ok(!v.rows.some((r) => r.title.includes("100 000")));
  const all = harness();
  await all.e.offer(OWNER, sentDoc());
  await all.e.start(OWNER, 1, () => true);
  for (let i = 0; i < 3; i++) await all.e.ended(OWNER, lastTag(all.h), outcome(12000 + i));
  assert.equal(all.h.shown.length, 0, "no list");
  assert.equal(all.h.sent.at(-1), "No company gave a lower price, so you keep what you have: Yettel, 9 990 HUF each month.\nRecordings and transcripts of the calls: https://pariti.co/l/abc");
  assert.equal(run(all.h).answered, true);
});

test("a phone text of the search shows only its number, and one month is singular", async () => {
  assert.equal(shownNumber("1220 (toll-free within the Yettel network)"), "1220");
  assert.equal(shownNumber("+36 1 265 9210 (24/7)"), "+36 1 265 9210");
  assert.equal(shownNumber("Call us"), "");
  // A short code first and the number from abroad after it: the number that can be dialed.
  assert.equal(shownNumber("1414 (from abroad: +36 1 265 9210)"), "+36 1 265 9210");
  assert.equal(target("real", OWNER, "1203"), undefined, "a short code only: no call (the agent looks the full number up)");
  assert.equal(target("real", OWNER, "1414, from abroad +36 1 265 9210 (24/7)"), "+3612659210");
  assert.equal(target(false, OWNER, "06 1 265 9210 (customer service)"), "+3612659210");
  const search: Search = { rivals: [{ company: "Telekom", phone: "1414 (free from Telekom phones)" }], own: { phone: "1220 (toll-free within the Yettel network)" }, searchFailed: false };
  const x = harness({ search });
  await x.e.offer(OWNER, sentDoc(true, MON_10, search));
  const r = run(x.h);
  const o: Offer = { company: "Telekom", plan: "", monthly: 8000, currency: "HUF", loyaltyMonths: 1 };
  assert.ok(otherPickText(r, o, r.calls[0], "English", TZ).startsWith("To take this offer, call Telekom at 1414 and say:\n- Price: 8 000 HUF each month\n- 1 month loyalty"));
  assert.equal(offerLine(o), "Telekom: 8 000 HUF each month, 1 month loyalty.");
  assert.equal(offerToTake(o), "8 000 HUF each month, 1 month loyalty");
});

// --- After a restart: no question about contracts that were already negotiated

const endedRun = (deal: number, f: ContractFacts, at: number, doneAt?: number) => {
  const r = prepare(OWNER, deal, f, SEARCH, false, at, spokenName(f));
  Object.assign(r, { stage: "done", answered: true, ...(doneAt ? { doneAt } : {}) });
  return r;
};
const spokenName = (f: ContractFacts) => f.provider.replace(/\([^)]*\)/g, "").trim();

test("a start with an old waiting job of an ended run sends nothing", async () => {
  const { h, e } = harness();
  const s = emptyState();
  s.runs["1"] = endedRun(1, facts(), MON_10 - 86400_000, MON_10 - 3600_000);
  s.found.push({ deal: 2, facts: facts("MVM", 14200), state: "new", at: MON_10 - 86400_000, source: "sent", batch: 1, search: SEARCH });
  s.found.push({ deal: 3, facts: facts("One", 7990), state: "new", at: MON_10 - 86400_000 });
  h.store.set(OWNER, s);
  await e.wake(OWNER, 1); // the job that wakePaths runs after a start
  await e.propose(OWNER); // the call after every turn: nothing new was found
  assert.equal(h.proposals.length, 0);
  assert.equal(h.sent.length, 0);
  assert.equal(h.dialed.length, 0);
});

test("a run with no end time counts as recent by its start time, for 30 days", () => {
  const s = emptyState();
  s.runs["1"] = endedRun(1, facts(), MON_10 - 5 * 86400_000);
  assert.ok(recentRun(s, { facts: facts() }, MON_10));
  s.runs["1"].at = MON_10 - 40 * 86400_000;
  assert.equal(recentRun(s, { facts: facts() }, MON_10), undefined);
});

test("the same contract read again, with another provider text and a new deal id, is not proposed", async () => {
  const { h, e } = harness();
  const s = emptyState();
  s.runs["1"] = endedRun(1, { ...facts("Telekom (sample)", 7990), service: "mobile" }, MON_10 - 86400_000, MON_10 - 86000_000);
  h.store.set(OWNER, s);
  await e.addFound(OWNER, 7, { ...facts("Magyar Telekom Nyrt.", 7990), service: "mobile phone service", currency: "Ft" });
  await e.propose(OWNER);
  assert.equal(h.proposals.length, 0);
});

test("a file of an already negotiated contract sent again gets one line; open offers come again", async () => {
  const { h, e } = harness();
  const s = emptyState();
  s.runs["1"] = endedRun(1, facts(), MON_10 - 2 * 86400_000, MON_10 - 86400_000);
  h.store.set(OWNER, s);
  assert.equal(await e.resent(OWNER, { ...facts("Yettel (sample)"), service: "internet" }), true);
  assert.deepEqual(h.sent, ["Yettel: I made the calls for this contract on Sunday 6 December. The offers are on your dashboard: https://pariti.co/l/abc"]);
  assert.equal(await e.resent(OWNER, facts("MVM", 14200)), false, "another contract goes on");
  const open = await withOffers();
  assert.equal(await open.e.resent(OWNER, facts()), true);
  assert.equal(open.h.shown.length, 2, "the open offers again");
});

test("an approved found contract with no number to dial: the agent looks it up, then the run starts with no second question and no dead end", async () => {
  const short: Search = { rivals: [{ company: "Telekom", phone: "+36 1 000 0001" }], own: { phone: "1220" }, searchFailed: false };
  const { h, deps, e } = harness({ search: short });
  const lookups: { deal: number; missing: string[] }[] = [];
  deps.lookup = async (_o, deal, _p, missing) => void lookups.push({ deal, missing });
  await e.addFound(OWNER, 1, facts());
  await e.propose(OWNER);
  await e.approve(OWNER, [1], () => true);
  assert.deepEqual(lookups, [{ deal: 1, missing: ["Yettel"] }], "the agent is asked to find Yettel's number");
  assert.equal(h.sent.length, 0, "nothing to the person yet: no 'I found no phone number… I skip it'");
  assert.equal(h.dialed.length, 0);
  assert.equal(run(h).stage, "asked");
  await e.numbers(OWNER, 1, [{ company: "Yettel", phone: "+36 20 200 0000" }]);
  assert.equal(await e.resume(OWNER, 1), true);
  assert.equal(run(h).stage, "running");
  assert.ok(h.sent.includes("Yettel: I found Telekom. I will call them, then Yettel."), h.sent.join("|"));
  assert.ok(!h.sent.some((x) => /no phone number|skip it/.test(x)));
  while (run(h).stage === "running") await e.ended(OWNER, lastTag(h), outcome(5000));
  assert.deepEqual(h.dialed.map((d) => d.to), ["+3610000001", "+36202000000"]);
  assert.equal(await e.resume(OWNER, 1), false, "resumes once");
});

test("a failed search on an approved found contract goes to the agent too; when the agent finds nothing, the run goes on with what it has", async () => {
  const { h, deps, e } = harness({ search: { rivals: [], own: { phone: "+36 1 000 0009" }, searchFailed: true } });
  const lookups: boolean[] = [];
  deps.lookup = async (_o, _d, _p, _m, failed) => void lookups.push(failed);
  await e.addFound(OWNER, 1, facts());
  await e.propose(OWNER);
  await e.approve(OWNER, [1], () => true);
  assert.deepEqual(lookups, [true]);
  assert.equal(h.sent.length, 0);
  assert.equal(await e.resume(OWNER, 1), true, "the agent's turn ended without numbers");
  assert.equal(run(h).stage, "running");
  assert.deepEqual(h.dialed.map((d) => d.to), ["+3610000009"]);
});
