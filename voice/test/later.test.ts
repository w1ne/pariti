import { test } from "node:test";
import assert from "node:assert/strict";
import { laterQueue } from "../later.ts";

test("messages held during a turn run together once it ends", async () => {
  let end!: () => void;
  const turn = new Promise<void>((r) => (end = r));
  const ran: string[] = [];
  const hold = laterQueue(async (_f, t) => void ran.push(t), () => turn);
  assert.equal(hold("1", "my bill"), true);
  assert.equal(hold("1", "it is Vodafone"), false);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(ran, []);
  end();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(ran, ["my bill\n\nit is Vodafone"]);
});

test("a failed turn still lets the held messages through, and people are kept apart", async () => {
  const ran: string[] = [];
  const hold = laterQueue(async (f, t) => void ran.push(`${f}:${t}`), (f) => (f === "1" ? Promise.reject(new Error("x")) : undefined));
  hold("1", "a");
  hold("2", "b");
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(ran.sort(), ["1:a", "2:b"]);
});
