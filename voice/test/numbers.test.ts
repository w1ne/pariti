import { test } from "node:test";
import assert from "node:assert/strict";
import { callMeLimit, callableNumber, inCallCountry } from "../numbers.ts";

test("retention calls ring Hungary, the US and Canada, never premium or Caribbean +1 numbers", () => {
  const ok = (s: string) => { const n = callableNumber(s); return !!n && inCallCountry(n); };
  assert.ok(ok("+36 1 234 5678"));
  assert.ok(ok("06 20 123 4567"));
  assert.ok(ok("+1 209 555 0100"));
  assert.ok(!ok("06 90 123 456")); // Hungarian premium rate
  assert.ok(!ok("+1 876 555 0100")); // Jamaica: +1, billed as international
  assert.ok(!ok("+44 20 7946 0000")); // not in the default countries
  assert.ok(inCallCountry("+442079460000", { CALL_COUNTRIES: "36,1,44" }));
  assert.ok(!inCallCountry("+18765550100", { CALL_COUNTRIES: "1" }));
});

test("call me: one call to a number in ten minutes, three a day, thirty an hour in all", () => {
  const to = "+12095550100";
  const now = Date.UTC(2026, 11, 5, 12);
  const min = 60_000;
  assert.equal(callMeLimit([], to, now), null);
  assert.match(callMeLimit([{ to, at: now - 9 * min }], to, now)!, /ten minutes/);
  assert.equal(callMeLimit([{ to, at: now - 11 * min }], to, now), null);
  assert.match(callMeLimit([20, 15, 11].map((h) => ({ to, at: now - h * 60 * min })), to, now)!, /three times today/);
  assert.equal(callMeLimit([25, 15, 11].map((h) => ({ to, at: now - h * 60 * min })), to, now), null);
  const busy = Array.from({ length: 30 }, (_, i) => ({ to: "+120955501" + String(i).padStart(2, "0"), at: now - 50 * min }));
  assert.match(callMeLimit(busy, to, now)!, /Too many calls/);
  assert.equal(callMeLimit(busy, to, now + 11 * min), null);
});
