import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTalkCall, mayRing, talkCalls } from "../talk-calls.ts";

const MIN = 60_000;
const A = "+36201234567";

test("one call at a time to a number", () => {
  const t = talkCalls();
  const first = t.start(A, 0);
  assert.ok("id" in first);
  assert.ok("error" in t.start(A, MIN));
  assert.ok("id" in t.start("+36301234567", MIN)); // another number may ring
  if ("id" in first) t.end(first.id, "done", { offers: [] });
  assert.ok("id" in t.start(A, 2 * MIN));
});

test("at most 12 calls to a number in an hour", () => {
  const t = talkCalls();
  for (let i = 0; i < 12; i++) {
    const s = t.start(A, i * MIN);
    assert.ok("id" in s, `call ${i}`);
    if ("id" in s) t.fail(s.id, "no line");
  }
  assert.ok("error" in t.start(A, 12 * MIN));
  assert.ok("id" in t.start(A, 61 * MIN)); // the first call is older than an hour
});

test("at most 40 calls in an hour in total", () => {
  const t = talkCalls();
  for (let i = 0; i < 40; i++) assert.ok("id" in t.start(`+3620${String(1000000 + i)}`, i));
  assert.ok("error" in t.start("+36309999999", 40));
  assert.ok("id" in t.start("+36309999999", 61 * MIN));
});

test("get shows the status without the number, and old entries go away", () => {
  const t = talkCalls();
  const s = t.start(A, 0);
  assert.ok("id" in s);
  if (!("id" in s)) return;
  assert.deepEqual(t.get(s.id, MIN), { status: "ringing" });
  t.end(s.id, "Two offers.", { offers: [1] });
  assert.deepEqual(t.get(s.id, 2 * MIN), { status: "ended", text: "Two offers.", outcome: { offers: [1] } });
  assert.equal(t.get(s.id, 61 * MIN), undefined);
  assert.equal(t.get("nope", 0), undefined);
});

test("a call still ringing after 15 minutes counts as ended and frees the number", () => {
  const t = talkCalls();
  const s = t.start(A, 0);
  assert.ok("id" in s);
  if (!("id" in s)) return;
  assert.deepEqual(t.get(s.id, 16 * MIN), { status: "ended", text: "The call ended with no report." });
  assert.ok("id" in t.start(A, 16 * MIN));
});

test("a failed call keeps its message", () => {
  const t = talkCalls();
  const s = t.start(A, 0);
  if (!("id" in s)) return assert.fail("not started");
  t.fail(s.id, "The call could not start.");
  assert.deepEqual(t.get(s.id, 1), { status: "failed", text: "The call could not start." });
});

test("mayRing: only the team's phones, none when there are none", () => {
  assert.ok(mayRing("+36 20 123 4567", ["36201234567"]));
  assert.ok(!mayRing("+36 30 123 4567", ["36201234567"]));
  assert.ok(!mayRing("+36 30 123 4567", []));
});

test("checkTalkCall refuses what it may not ring", () => {
  const phones = ["36201234567"];
  const ok = { to: "+36 20 123 4567", customer: "Anna", language: "English", negotiation: { kind: "other" } };
  assert.deepEqual(checkTalkCall(ok, phones, {}), { to: "+36201234567", customer: "Anna", language: "English" });
  const locked = checkTalkCall({ ...ok, to: "+36 30 123 4567" }, phones, {});
  assert.ok("error" in locked && locked.status === 403);
  assert.ok("error" in checkTalkCall({ ...ok, to: "06 90 123 456" }, [], {})); // premium rate
  assert.ok("error" in checkTalkCall({ ...ok, acceptance: { provider: "One", offer: "x" } }, phones, {})); // both
  assert.ok("error" in checkTalkCall({ ...ok, negotiation: undefined }, phones, {})); // none
  assert.ok("error" in checkTalkCall({ ...ok, customer: "" }, phones, {}));
  assert.ok("error" in checkTalkCall({ ...ok, language: "German" }, phones, {}));
});
