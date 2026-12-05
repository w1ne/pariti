import { test } from "node:test";
import assert from "node:assert/strict";
import { mockPersona, mockTarget } from "../mock.ts";

test("mock provider only when the env asks for it", () => {
  assert.equal(mockTarget("+36202339984", {}), false);
  assert.equal(mockTarget("+36202339984", { MOCK_PROVIDERS: "0" }), false);
  assert.equal(mockTarget("+36202339984", { MOCK_PROVIDERS: "1" }), true);
  assert.equal(mockTarget("+36 20 233 9984", { MOCK_PROVIDER_NUMBERS: "3611111111, 36202339984" }), true);
  assert.equal(mockTarget("+36705916605", { MOCK_PROVIDER_NUMBERS: "36202339984" }), false);
});

test("the mock persona names the provider and the language, and its offer varies", () => {
  const a = mockPersona("Yettel", "Hungarian", 0);
  assert.match(a, /Yettel/);
  assert.match(a, /Speak Hungarian/);
  assert.notEqual(a, mockPersona("Yettel", "Hungarian", 0.99));
});
