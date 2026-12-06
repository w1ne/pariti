import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "track-goal-"));
const A = await import("../agent.ts");
const send = Object.assign(async () => {}, {});

test("track_deal asks for no goal for a bill with a price each month: the calls set it", async () => {
  const r = String(await A.voiceAct("000000000000021", "track_deal", { status: "found", other_side: "Yettel", what: "home internet", amount: 9990, currency: "HUF", period: "month" }, send));
  assert.match(r, /^Saved as deal #1\.$/);
});

test("track_deal only saves: no goal question for income or a deal with no price either (the call asks, rich.ts)", async () => {
  const income = String(await A.voiceAct("000000000000022", "track_deal", { status: "found", other_side: "Client", what: "retainer", amount: 400000, currency: "HUF", period: "month", income: true }, send));
  assert.match(income, /^Saved as deal #1\.$/);
  const bare = String(await A.voiceAct("000000000000023", "track_deal", { status: "found", other_side: "Gym", what: "membership" }, send));
  assert.match(bare, /^Saved as deal #1\.$/);
});
