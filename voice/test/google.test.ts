import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

process.env.GOOGLE_TOKEN_KEY = "test-key";
const { seal, unseal, tokenStore, SCOPES } = await import("../google.ts");

test("a sealed token opens only with the same key and is different every time", () => {
  const a = seal("1//refresh-token");
  assert.notEqual(a, seal("1//refresh-token"));
  assert.ok(!a.includes("refresh"));
  assert.equal(unseal(a), "1//refresh-token");
  process.env.GOOGLE_TOKEN_KEY = "other-key";
  assert.throws(() => unseal(a));
  process.env.GOOGLE_TOKEN_KEY = "test-key";
});

test("the store keeps the refresh token encrypted, replaces it and removes it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "google-"));
  const s = tokenStore(dir);
  assert.equal(await s.get("36201234567"), null);
  await s.save("36201234567", "a@example.com", "1//one", SCOPES.join(" "));
  assert.deepEqual(await s.get("36201234567"), { email: "a@example.com", refresh: "1//one", scopes: SCOPES.join(" ") });
  const raw = await createClient({ url: `file:${dir}/pariti.db` }).execute("SELECT refresh FROM google_tokens");
  assert.ok(!String(raw.rows[0].refresh).includes("1//one"));
  await s.save("36201234567", "a@example.com", "1//two", "x");
  assert.equal((await s.get("36201234567"))?.refresh, "1//two");
  await s.remove("36201234567");
  assert.equal(await s.get("36201234567"), null);
});

test("Gmail is not among the scopes", () => {
  assert.ok(SCOPES.every((s) => !/gmail|mail\.google/.test(s)));
  assert.deepEqual(SCOPES, ["openid", "email", "https://www.googleapis.com/auth/drive.file"]);
});
