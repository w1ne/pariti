import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { redirectStore } from "../redirects.ts";

test("a demo redirect sends one person's calls to one number, until it is removed", async () => {
  const s = redirectStore(mkdtempSync(join(tmpdir(), "redirects-")));
  assert.equal(await s.set("+36 20 123 4567", "06 30 765 4321"), null);
  assert.equal(await s.of("36201234567"), "+36307654321");
  assert.equal(await s.of("+36 20 123 4567"), "+36307654321");
  assert.equal(await s.of("36209999999"), null);
  assert.equal(await s.set("36201234567", "+36 30 111 2222"), null); // set again: the new number
  assert.deepEqual((await s.list()).map((r) => [r.owner, r.number]), [["36201234567", "+36301112222"]]);
  await s.remove("+36201234567");
  assert.equal(await s.of("36201234567"), null);
});

test("a redirect is refused for a premium-rate number or a user that is no phone number", async () => {
  const s = redirectStore(mkdtempSync(join(tmpdir(), "redirects-")));
  assert.match((await s.set("36201234567", "+36 90 123 456"))!, /cannot be called/);
  assert.match((await s.set("anna", "+36301112222"))!, /country code/);
  assert.deepEqual(await s.list(), []);
});
