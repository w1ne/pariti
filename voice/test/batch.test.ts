import { test } from "node:test";
import assert from "node:assert/strict";
import type { ContractFacts } from "../../web/lib/schema.ts";
import { BATCH_WAIT_MS, batcher, handleDocuments, wantsAnswer, type BatchDeps, type SentDoc } from "../batch.ts";
import { emptyState, engine, introText, prepare, type Deps, type PathState, type Search } from "../path.ts";

const OWNER = "000000000000001"; // a website key, not a phone number
const NOW = Date.UTC(2026, 11, 7, 9, 0);

// A fake clock: timers run when the test moves the time.
function clock() {
  let now = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let id = 0;
  return {
    setTimer: (fn: () => void, ms: number) => (timers.set(++id, { at: now + ms, fn }), id),
    clearTimer: (t: unknown) => void timers.delete(Number(t)),
    tick(ms: number) {
      now += ms;
      for (const [k, t] of [...timers]) if (t.at <= now) (timers.delete(k), t.fn());
    },
  };
}

const facts = (provider: string, monthly: number): ContractFacts => ({ customer: "Test Customer", provider, service: "home internet", monthly, currency: "HUF", offers: [] });
const SEARCH: Search = { rivals: [{ company: "Telekom", phone: "+36 1 000 0001" }], own: { phone: "+36 1 000 0009" }, searchFailed: false };
const doc = (name: string, caption = ""): SentDoc => ({ files: [{ data: Buffer.from(name), type: "application/pdf" }], caption });

// The code side of the files, as path-run.ts wires it, with the website faked: the file's text names its contract.
function world(read: Record<string, ContractFacts | null>) {
  const log: string[] = [];
  const store = new Map<string, PathState>();
  const proposals: { text: string; deals: number[]; buttons: string[] }[] = [];
  const intros: { text: string; buttons: string[] }[] = [];
  let deal = 0;
  const deps: Deps = {
    now: () => NOW,
    tz: "Europe/Budapest",
    progress: true,
    mode: () => "real",
    load: async (o) => structuredClone(store.get(o) ?? emptyState()),
    save: async (o, s) => void store.set(o, structuredClone(s)),
    lang: async () => "English",
    send: async (_o, t) => void log.push(`send: ${t}`),
    propose: async (_o, text, deals, buttons) => (proposals.push({ text, deals, buttons: buttons.map((b) => b.title) }), log.push("proposal")),
    showOffers: async () => {},
    agreed: async () => {},
    search: async () => SEARCH,
    plan: async () => ({ kind: "current", company: "x", service: "x", now: { company: "x", monthly: 1, currency: "HUF" } }),
    dial: async () => "placed",
    schedule: async () => {},
    pause: async () => {},
    startedAt: () => 0,
    callsLive: async () => 0,
    setDeal: async () => {},
  };
  const e = engine(deps);
  const factsOf = (d: SentDoc) => read[d.files[0].data.toString()] ?? null;
  const b: BatchDeps = {
    async single(o, d) {
      const f = factsOf(d);
      if (!f) return "no-price";
      const run = prepare(o, ++deal, f, SEARCH, false, NOW, f.provider);
      await e.offer(o, run);
      const intro = introText(run, "English");
      intros.push({ text: intro.text, buttons: intro.canStart ? ["Start the calls", "Not now"] : [] });
      log.push("intro");
      return "intro";
    },
    fallback: async (_o, d, caption) => void log.push(`fallback turn: ${d.files[0].data.toString()}${caption ? ` + ${caption}` : ""}`),
    async read(o, d) {
      const f = factsOf(d);
      if (!f) return null;
      await e.addFound(o, ++deal, f);
      return deal;
    },
    propose: (o, total, deals, noPrice, failed) => e.proposeSent(o, total, deals, noPrice, failed),
    turn: async (_o, caption) => void log.push(`turn: ${caption}`),
  };
  return { log, proposals, intros, store, b, e };
}

test("the batcher waits for the last file, says once that it reads, and flushes them together", () => {
  const c = clock();
  const started: string[] = [];
  const flushed: string[][] = [];
  const b = batcher<string>({ ...c, started: async (_o, x) => void started.push(x), flush: async (_o, xs) => void flushed.push(xs) });
  for (const [i, name] of ["a", "b", "c", "d"].entries()) {
    if (i) c.tick(3_000); // four files in about 10 seconds
    b.add(OWNER, name);
  }
  assert.deepEqual(started, ["a"]);
  c.tick(BATCH_WAIT_MS - 1);
  assert.equal(flushed.length, 0);
  c.tick(1);
  assert.deepEqual(flushed, [["a", "b", "c", "d"]]);
  assert.equal(b.collecting(OWNER), false);
});

test("one file: the path runs in code, with no turn of the model, and the intro has the Start button", async () => {
  const w = world({ yettel: facts("Yettel", 9990) });
  await handleDocuments(OWNER, [doc("yettel", "ok")], w.b);
  assert.deepEqual(w.log, ["intro"]);
  assert.deepEqual(w.intros[0].buttons, ["Start the calls", "Not now"]);
  assert.ok(w.intros[0].text.startsWith("*Yettel*"));
});

test("four files: one proposal with the three that cost the most; the fourth waits for the next proposal; no turn", async () => {
  const w = world({ a: facts("Yettel", 9990), b: facts("MVM", 14200), c: facts("One", 7990), d: facts("Digi", 5990) });
  await handleDocuments(OWNER, ["a", "b", "c", "d"].map((x) => doc(x)), w.b);
  assert.deepEqual(w.log, ["proposal"]);
  assert.equal(w.proposals[0].text, "I read 4 contracts. These 3 cost the most each month:\n1. MVM, home internet: 14 200 HUF\n2. Yettel, home internet: 9 990 HUF\n3. One, home internet: 7 990 HUF\nShall I call around for better prices? Nothing is accepted for you: you choose at the end.");
  assert.deepEqual(w.proposals[0].buttons, ["Yes, all 3", "Choose", "Not now"]);
  assert.equal(w.store.get(OWNER)!.found.find((f) => f.facts.provider === "Digi")!.state, "new");
  assert.ok(!w.log.some((l) => /couldn't read|fallback|turn/.test(l)));
});

test("one file with no price each month: the usual turn of the model, with the document loaded", async () => {
  const w = world({ lease: null });
  await handleDocuments(OWNER, [doc("lease", "Is this rent fair?")], w.b);
  assert.deepEqual(w.log, ["fallback turn: lease + Is this rent fair?"]);
});

test("a batch where one has no price: the proposal for the others, then one line", async () => {
  const w = world({ a: facts("Yettel", 9990), b: facts("MVM", 14200), lease: null });
  await handleDocuments(OWNER, [doc("a"), doc("lease"), doc("b")], w.b);
  assert.deepEqual(w.log, ["proposal", "send: 1 of them has no price each month, so there is nothing to call around for. Send one alone if you want its terms checked."]);
  assert.ok(w.proposals[0].text.startsWith("I read 3 contracts. These 2 have a price each month:\n1. MVM"));
  assert.deepEqual(w.proposals[0].buttons, ["Yes, both", "Choose", "Not now"]);
});

test("all of a batch fit in the proposal: 'I read 3 contracts:'", async () => {
  const w = world({ a: facts("Yettel", 9990), b: facts("MVM", 14200), c: facts("One", 7990) });
  await handleDocuments(OWNER, [doc("a"), doc("b"), doc("c")], w.b);
  assert.ok(w.proposals[0].text.startsWith("I read 3 contracts:\n"));
});

test("a caption with a question: the turn of the model runs after the code message", async () => {
  const w = world({ yettel: facts("Yettel", 9990) });
  await handleDocuments(OWNER, [doc("yettel", "Can you also check when it renews?")], w.b);
  assert.deepEqual(w.log, ["intro", "turn: Can you also check when it renews?"]);
  assert.equal(wantsAnswer("ok"), false);
  assert.equal(wantsAnswer("my bill"), false);
  assert.equal(wantsAnswer("why so high?"), true);
});

test("a batch replaces an open proposal: its contracts go back on the list", async () => {
  const w = world({ a: facts("Yettel", 9990), b: facts("MVM", 14200) });
  await w.e.addFound(OWNER, 90, facts("Old", 20000));
  await w.e.propose(OWNER);
  assert.deepEqual(w.proposals[0].deals, [90]);
  await handleDocuments(OWNER, [doc("a"), doc("b")], w.b);
  assert.equal(w.proposals.length, 2);
  assert.ok(!w.proposals[1].deals.includes(90));
  assert.equal(w.store.get(OWNER)!.found.find((f) => f.deal === 90)!.state, "new");
});
