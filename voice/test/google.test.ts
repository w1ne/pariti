import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

process.env.GOOGLE_TOKEN_KEY = "test-key";
process.env.GOOGLE_CLIENT_ID = "id";
process.env.GOOGLE_CLIENT_SECRET = "secret";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "google-data-"));
const { seal, unseal, tokenStore, SCOPES, GMAIL_SCOPE, authUrl, grantsGmail, bodyText } = await import("../google.ts");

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

test("basic connect asks for Drive only; the Gmail step adds read-only Gmail on top of what was granted", () => {
  assert.deepEqual(SCOPES, ["openid", "email", "https://www.googleapis.com/auth/drive.file"]);
  const basic = new URL(authUrl("s"));
  assert.equal(basic.searchParams.get("scope"), SCOPES.join(" "));
  const gm = new URL(authUrl("s", true));
  assert.equal(gm.searchParams.get("scope"), [...SCOPES, GMAIL_SCOPE].join(" "));
  assert.equal(GMAIL_SCOPE, "https://www.googleapis.com/auth/gmail.readonly");
  for (const u of [basic, gm]) assert.equal(u.searchParams.get("include_granted_scopes"), "true");
});

test("the union of granted scopes is stored and says whether Gmail is granted", async () => {
  const s = tokenStore(mkdtempSync(join(tmpdir(), "google-")));
  await s.save("1", "a@example.com", "1//r", SCOPES.join(" "));
  assert.equal(grantsGmail((await s.get("1"))!.scopes), false);
  await s.save("1", "a@example.com", "1//r", `${SCOPES.join(" ")} ${GMAIL_SCOPE}`);
  assert.equal(grantsGmail((await s.get("1"))!.scopes), true);
});

test("seen emails are skipped next time and forgotten when Google is disconnected", async () => {
  const s = tokenStore(mkdtempSync(join(tmpdir(), "google-")));
  assert.deepEqual(await s.unseen("1", ["a", "b"]), ["a", "b"]);
  await s.markSeen("1", "a");
  await s.markSeen("1", "a");
  assert.deepEqual(await s.unseen("1", ["a", "b"]), ["b"]);
  assert.deepEqual(await s.unseen("2", ["a"]), ["a"]);
  await s.remove("1");
  assert.deepEqual(await s.unseen("1", ["a", "b"]), ["a", "b"]);
});

test("an email body becomes plain text: the plain part wins, HTML loses its tags", () => {
  const b = (t: string) => Buffer.from(t).toString("base64url");
  const html = { mimeType: "text/html", body: { data: b("<style>x{}</style><p>Total&nbsp;<b>9 990</b> Ft</p>") } };
  assert.equal(bodyText({ mimeType: "multipart/alternative", parts: [html] }), "Total 9 990 Ft");
  assert.equal(bodyText({ mimeType: "multipart/alternative", parts: [html, { mimeType: "text/plain", body: { data: b("Plain 9 990") } }] }), "Plain 9 990");
});
