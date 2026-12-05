import { test } from "node:test";
import assert from "node:assert/strict";
import { callableNumber, inCallCountry } from "../numbers.ts";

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
