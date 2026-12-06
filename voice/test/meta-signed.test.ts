import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.DATA_DIR ??= mkdtempSync(join(tmpdir(), "pariti-meta-data-"));
const { metaSigned } = await import("../whatsapp.ts");

test("a WhatsApp webhook needs Meta's signature, and nothing passes without the secret", () => {
  const raw = '{"entry":[]}';
  const sign = (s: string) => "sha256=" + createHmac("sha256", s).update(raw).digest("hex");
  const before = process.env.META_APP_SECRET;
  try {
    delete process.env.META_APP_SECRET;
    assert.equal(metaSigned(raw, ""), false);
    assert.equal(metaSigned(raw, sign("")), false);
    process.env.META_APP_SECRET = "app-secret";
    assert.equal(metaSigned(raw, sign("app-secret")), true);
    assert.equal(metaSigned(raw, sign("other")), false);
    assert.equal(metaSigned(raw, "sha256=0"), false);
    assert.equal(metaSigned(raw + " ", sign("app-secret")), false);
  } finally {
    if (before === undefined) delete process.env.META_APP_SECRET;
    else process.env.META_APP_SECRET = before;
  }
});
