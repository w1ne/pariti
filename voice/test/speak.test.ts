import { test } from "node:test";
import assert from "node:assert/strict";
import { spoken } from "../speak.ts";

test("spoken reads the words, not formatting or links", () => {
  assert.equal(spoken("Your bill is *12 000 Ft*. See https://pariti.co/x for more."), "Your bill is 12 000 Ft. See for more.");
  assert.equal(spoken("- one\n\n- two"), "one\ntwo");
});

test("spoken skips what is better read than heard", () => {
  assert.equal(spoken("https://pariti.co/l/abc"), "");
  assert.equal(spoken("x".repeat(1000)), "");
});

test("withVoice leaves a send without voice notes (the website chat) as it is", async () => {
  const { withVoice } = await import("../speak.ts");
  const send = Object.assign(async () => "sent", { card: async () => "card" });
  assert.equal(withVoice(send), send);
});
