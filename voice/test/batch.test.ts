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
  const proposals: { text: string; deals: number[]; buttons: string[]; rows: { choice: string; title: string; description?: string }[] }[] = [];
  const searched: string[] = [];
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
    propose: async (_o, text, deals, rows) => (proposals.push({ text, deals, buttons: rows.map((b) => b.title), rows }), log.push("proposal")),
    link: async () => "https://pariti.co/l/abc",
    showOffers: async () => {},
    agreed: async () => {},
    // Vidanet: the search finds nobody to call.
    search: async (f) => (searched.push(f.provider), f.provider === "Vidanet" ? { rivals: [], own: {}, searchFailed: false } : SEARCH),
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
    propose: (o, total, deals, noPrice, failed) => e.sentBatch(o, total, deals, noPrice, failed),
    turn: async (_o, caption) => void log.push(`turn: ${caption}`),
  };
  return { log, proposals, intros, store, b, e, searched };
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


test("one file with no price each month: the usual turn of the model, with the document loaded", async () => {
  const w = world({ lease: null });
  await handleDocuments(OWNER, [doc("lease", "Is this rent fair?")], w.b);
  assert.deepEqual(w.log, ["fallback turn: lease + Is this rent fair?"]);
});



test("a caption with a question: the turn of the model runs after the code message", async () => {
  const w = world({ yettel: facts("Yettel", 9990) });
  await handleDocuments(OWNER, [doc("yettel", "Can you also check when it renews?")], w.b);
  assert.deepEqual(w.log, ["intro", "turn: Can you also check when it renews?"]);
  assert.equal(wantsAnswer("ok"), false);
  assert.equal(wantsAnswer("my bill"), false);
  assert.equal(wantsAnswer("why so high?"), true);
});


const LINK = "send: I read 3 contracts. You can find them here: https://pariti.co/l/abc\nNow I check whom I can call for each.";

test("a batch of three: the link, one search each, then one list of those with someone to call", async () => {
  const w = world({ a: facts("Yettel", 9990), b: facts("MVM", 14200), c: facts("Vidanet", 6990) });
  await handleDocuments(OWNER, [doc("a"), doc("b"), doc("c")], w.b);
  assert.deepEqual(w.log, [LINK, "proposal"]);
  assert.deepEqual(w.searched.sort(), ["MVM", "Vidanet", "Yettel"]);
  assert.equal(w.proposals[0].text, "Whom shall I call? Tap a contract to start its calls now, or tap all.\nI found nobody to call for: Vidanet.");
  assert.deepEqual(w.proposals[0].rows, [
    { choice: "all", title: "All 2" },
    { choice: "1", title: "Yettel 9 990 HUF", description: "home internet, I will call 2 companies" },
    { choice: "2", title: "MVM 14 200 HUF", description: "home internet, I will call 2 companies" },
    { choice: "no", title: "Not now" },
  ]);
  assert.ok(!w.log.some((l) => /couldn't read|fallback|turn:/.test(l)));
});

test("a tap on a row starts that run at once, with no second search and no start button", async () => {
  const w = world({ a: facts("Yettel", 9990), b: facts("MVM", 14200) });
  await handleDocuments(OWNER, [doc("a"), doc("b")], w.b);
  const searches = w.searched.length;
  assert.equal(await w.e.approve(OWNER, [2], () => true), "started");
  assert.equal(w.searched.length, searches);
  assert.equal(w.store.get(OWNER)!.runs["2"].stage, "running");
  assert.ok(w.log.includes("send: MVM: I found Telekom. I will call them, then MVM."), w.log.join("|"));
});

test("a batch where one has no price: the list for the others, and one line about it", async () => {
  const w = world({ a: facts("Yettel", 9990), lease: null, b: facts("MVM", 14200) });
  await handleDocuments(OWNER, [doc("a"), doc("lease"), doc("b")], w.b);
  assert.ok(w.proposals[0].text.endsWith("1 of them has no price each month, so there is nothing to call around for. Send one alone if you want its terms checked."));
  assert.deepEqual(w.proposals[0].buttons, ["All 2", "Yettel 9 990 HUF", "MVM 14 200 HUF", "Not now"]);
});

test("a contract whose run ended yesterday is not in the list", async () => {
  const w = world({ a: facts("Yettel", 9990), b: facts("MVM", 14200) });
  const s = emptyState();
  const old = prepare(OWNER, 50, facts("Yettel", 9990), SEARCH, false, NOW - 2 * 86400_000, "Yettel");
  Object.assign(old, { stage: "done", doneAt: NOW - 86400_000, answered: true });
  s.runs["50"] = old;
  w.store.set(OWNER, s);
  await handleDocuments(OWNER, [doc("a"), doc("b")], w.b);
  assert.deepEqual(w.proposals[0].buttons, ["MVM 14 200 HUF", "Not now"]);
  assert.deepEqual(w.searched, ["MVM"], "no search for it either");
  assert.ok(w.proposals[0].text.includes("Yettel: I made the calls for this contract on Sunday 6 December. The offers are on your dashboard: https://pariti.co/l/abc"), w.proposals[0].text);
});

test("after the first run is answered, the list comes again with the contracts that are left", async () => {
  const w = world({ a: facts("Yettel", 9990), b: facts("MVM", 14200) });
  await handleDocuments(OWNER, [doc("a"), doc("b")], w.b);
  await w.e.approve(OWNER, [1], () => true);
  const run = () => w.store.get(OWNER)!.runs["1"];
  for (let i = 0; i < 5 && run().stage === "running"; i++) {
    const tag = run().calls.find((c) => c.state === "calling")!.tag!;
    await w.e.ended(OWNER, tag, { reached_person: true, offers: [{ plan: "x", monthly_price: 8000, currency: "HUF" }] });
  }
  assert.equal(run().stage, "done");
  assert.equal(w.proposals.length, 1, "no list while its offers wait for an answer");
  assert.equal(await w.e.pick(OWNER, 1, "keep"), "kept");
  assert.equal(w.proposals.length, 2);
  assert.deepEqual(w.proposals[1].buttons, ["MVM 14 200 HUF", "Not now"]);
});

test("no reading line while a turn is answering them (the Gmail scan): it would land after that answer; the file is still read", async () => {
  const c = clock();
  const started: string[] = [];
  const flushed: string[][] = [];
  let busy = true;
  const b = batcher<string>({ ...c, started: async (o) => void started.push(o), flush: async (_o, items) => void flushed.push(items), answering: () => busy });
  b.add(OWNER, "bill");
  c.tick(BATCH_WAIT_MS);
  assert.deepEqual(started, []);
  assert.deepEqual(flushed, [["bill"]]);
  busy = false;
  b.add(OWNER, "next");
  assert.deepEqual(started, [OWNER], "with no turn running, the line comes at once, before anything else");
});
