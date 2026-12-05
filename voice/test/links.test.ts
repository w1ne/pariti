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
