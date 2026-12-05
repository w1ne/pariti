import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "trust-"));
const { toolsFor } = await import("../agent.ts");
const ids = (t: Record<string, { id: string }>) => Object.values(t).map((x) => x.id);
const all = { drive: true, gmail: true, send: true };

test("a turn the person started has send_email and the call tools", () => {
  const t = ids(toolsFor(all));
  for (const id of ["send_email", "call_customer", "call_other_side", "call_provider", "gmail_read"]) assert.ok(t.includes(id), id);
});

test("a turn started by outside content (an email, a Drive file, a call with the other side) has no send_email and no calls", () => {
  const t = ids(toolsFor(all, "untrusted"));
  for (const id of ["send_email", "call_customer", "call_other_side", "call_provider"]) assert.ok(!t.includes(id), id);
  assert.ok(t.includes("track_deal") && t.includes("gmail_read"));
});

test("a memory-only turn (a website voice session) only saves", () => {
  assert.deepEqual(ids(toolsFor(all, "memory")), ["track_deal"]);
});
