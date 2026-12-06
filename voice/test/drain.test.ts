import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "drain-"));
const { hold, turns, otherSideEnded, acceptCallEnded } = await import("../agent.ts");

// Deploys wait while /busy counts work (update.sh). A call's result is on its way to a turn from the moment it arrives:
// a restart in between lost the result of an accept call on dev (2026-12-06).
test("work held for deploys counts in /busy until it settles", async () => {
  let done!: () => void;
  const p = hold(new Promise<void>((r) => (done = r)));
  assert.equal(turns(), 1);
  done();
  await p;
  assert.equal(turns(), 0);
});

test("a call's result counts as work from the moment it arrives, before its turn is queued", async () => {
  const a = otherSideEnded("+36201234567", "The call ended.");
  const b = acceptCallEnded("+36201234568", "DK Hosting", "Plan S", "The call ended.");
  assert.equal(turns(), 2);
  await Promise.allSettled([a, b]); // no server here (no way to reach them): the turns fail, and the work is over
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(turns(), 0);
});
