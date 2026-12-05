import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { linkStore } from "../links.ts";

test("a short link stands for its owner for 7 days, and nothing else opens", async () => {
  const s = linkStore(mkdtempSync(join(tmpdir(), "links-")));
  const now = Date.UTC(2026, 11, 5);
  const code = await s.create("36201234567", now);
  assert.match(code, /^[A-Za-z0-9]{10}$/);
  assert.equal(await s.owner(code, now + 6 * 86400_000), "36201234567");
  assert.equal(await s.owner(code, now + 8 * 86400_000), null);
  assert.equal(await s.owner("nope", now), null);
  assert.equal(await s.owner("' OR 1=1 --", now), null);
});

test("a deleted account's links stop working; other people's stay", async () => {
  const s = linkStore(mkdtempSync(join(tmpdir(), "links-")));
  const mine = await s.create("36201234567");
  const theirs = await s.create("36209876543");
  await s.removeOwner("36201234567");
  assert.equal(await s.owner(mine), null);
  assert.equal(await s.owner(theirs), "36209876543");
});

test("a code also tells when it expires, for the website's cookie", async () => {
  const s = linkStore(mkdtempSync(join(tmpdir(), "links-")));
  const now = Date.UTC(2026, 11, 5);
  const code = await s.create("36201234567", now);
  assert.deepEqual(await s.get(code, now), { owner: "36201234567", expires: now + 7 * 86400_000 });
  assert.equal(await s.get(code, now + 8 * 86400_000), null);
});
