import { test } from "node:test";
import assert from "node:assert/strict";
import { setTestLock, teamPhones, testLockOn, testPhones } from "../numbers.ts";

test("the owner's switch overrides the server's default, and the team's phones stay known", () => {
  const env = { NEGOTIATION_TEST_NUMBERS: "+36 20 111 2222,+36 30 333 4444" };
  assert.equal(testLockOn(env), true);
  setTestLock(false);
  assert.equal(testLockOn(env), false);
  assert.deepEqual(testPhones(env), []);
  assert.deepEqual(teamPhones(env), ["36201112222", "36303334444"]);
  setTestLock(true);
  assert.equal(testLockOn({ NEGOTIATION_TEST_NUMBERS: "off" }), true);
  assert.deepEqual(testPhones({ NEGOTIATION_TEST_NUMBERS: "off" }), []);
  setTestLock(null);
  assert.equal(testLockOn({ NEGOTIATION_TEST_NUMBERS: "off" }), false);
});
