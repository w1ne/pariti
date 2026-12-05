import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callStore, dealOf, ownerOf } from "../calls.ts";

const store = () => callStore(mkdtempSync(join(tmpdir(), "pariti-calls-")));

test("a negotiation call belongs to the customer in its ref, other calls to the person on the line", () => {
  assert.equal(ownerOf("3f2c9a10-aaaa-bbbb-cccc-0123456789ab~36201234567", "3612345678"), "36201234567");
  assert.equal(ownerOf("3f2c9a10-aaaa-bbbb-cccc-0123456789ab", "+36 20 123 4567"), "36201234567");
  assert.equal(ownerOf("", "36201234567"), "36201234567");
});

test("the owner gets the call and its audio, anyone else gets nothing", async () => {
  const s = store();
  const id = await s.save({ id: "call-0001-aaaa", owner: "36201234567", counterpart: "3612345678", direction: "out", kind: "negotiation", started_at: 1000, duration_s: 42, transcript: "Them: hello", summary: "Done", outcome: { reached_person: true } });
  assert.equal((await s.attach(id, "ogg", Buffer.from("OggS-test")))?.owner, "36201234567"); // the call comes back: its owner gets the files
  const mine = await s.get(id, "+36201234567");
  assert.equal(mine?.counterpart, "3612345678");
  assert.deepEqual(mine?.outcome, { reached_person: true });
  assert.equal(mine?.audio_path, `${id}.ogg`);
  assert.equal((await s.audio(id, "36201234567"))?.data.toString(), "OggS-test");
  assert.equal(await s.get(id, "36209999999"), null);
  assert.equal(await s.audio(id, "36209999999"), null);
  assert.equal(await s.remove(id, "36209999999"), false);
  assert.equal((await s.list("36201234567")).length, 1);
  assert.equal((await s.list("36209999999")).length, 0);
});

test("a call without audio still keeps its transcript, and audio needs a saved call", async () => {
  const s = store();
  const id = await s.save({ owner: "36201234567", transcript: "Pariti: Hi" });
  const c = await s.get(id, "36201234567");
  assert.equal(c?.transcript, "Pariti: Hi");
  assert.equal(c?.audio_path, "");
  assert.equal(await s.audio(id, "36201234567"), null);
  assert.equal(await s.attach("no-such-call-id", "ogg", Buffer.from("x")), null);
  assert.equal(await s.attach(id, "exe", Buffer.from("x")), null);
});

test("saving again keeps the audio, and deleting removes row and file", async () => {
  const s = store();
  const id = await s.save({ id: "call-0002-aaaa", owner: "36201234567" });
  await s.attach(id, "wav", Buffer.from("RIFF"));
  await s.save({ id, owner: "36201234567", transcript: "later" });
  assert.equal((await s.get(id, "36201234567"))?.audio_path, `${id}.wav`);
  assert.ok(await s.remove(id, "36201234567"));
  assert.equal(await s.get(id, "36201234567"), null);
  assert.equal(await s.audio(id, "36201234567"), null);
});

test("a negotiation call is stored with the deal named in its ref", async () => {
  const s = callStore(mkdtempSync(join(tmpdir(), "calls-")));
  assert.equal(dealOf("3f2a~36201234567~4"), 4);
  assert.equal(dealOf("3f2a~36201234567"), null);
  assert.equal(dealOf("3f2a"), null);
  assert.equal(dealOf("3f2a~36201234567~x; DROP"), null);
  await s.save({ id: "call-with-deal-1", owner: "36201234567", kind: "negotiation", deal_id: dealOf("3f2a~36201234567~4") });
  await s.save({ id: "call-without-deal", owner: "36201234567", kind: "phone" });
  const list = await s.list("36201234567");
  assert.equal(list.find((c) => c.id === "call-with-deal-1")?.deal_id, 4);
  assert.equal(list.find((c) => c.id === "call-without-deal")?.deal_id, null);
});
