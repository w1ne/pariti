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
const { seal, unseal, tokenStore, SCOPES, GMAIL_SCOPE, GMAIL_SEND_SCOPE, authUrl, grantsGmail, grantsSend, bodyText, mime, validTo, pickerToken } = await import("../google.ts");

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
  assert.equal(gm.searchParams.get("scope"), [...SCOPES, GMAIL_SCOPE, GMAIL_SEND_SCOPE].join(" "));
  assert.equal(GMAIL_SEND_SCOPE, "https://www.googleapis.com/auth/gmail.send");
  assert.equal(GMAIL_SCOPE, "https://www.googleapis.com/auth/gmail.readonly");
  for (const u of [basic, gm]) assert.equal(u.searchParams.get("include_granted_scopes"), "true");
});

test("the union of granted scopes is stored and says whether Gmail is granted", async () => {
  const s = tokenStore(mkdtempSync(join(tmpdir(), "google-")));
  await s.save("1", "a@example.com", "1//r", SCOPES.join(" "));
  assert.equal(grantsGmail((await s.get("1"))!.scopes), false);
  await s.save("1", "a@example.com", "1//r", `${SCOPES.join(" ")} ${GMAIL_SCOPE}`);
  assert.equal(grantsGmail((await s.get("1"))!.scopes), true);
  assert.equal(grantsSend((await s.get("1"))!.scopes), false); // read-only so far
  await s.save("1", "a@example.com", "1//r", `${SCOPES.join(" ")} ${GMAIL_SCOPE} ${GMAIL_SEND_SCOPE}`);
  assert.equal(grantsSend((await s.get("1"))!.scopes), true);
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

test("a mail is RFC 2822 with UTF-8 subject and body, thread headers and no header injection", () => {
  const m = mime({ to: "ugyfel@example.hu", subject: "Számla\r\nBcc: x@y.z", text: "Kedves Ügyfélszolgálat!", inReplyTo: "<abc@mail.example>" });
  const [head, body] = m.split("\r\n\r\n");
  assert.match(head, /^To: ugyfel@example.hu\r\nSubject: =\?UTF-8\?B\?/);
  assert.ok(!/\r\nBcc:/.test(head));
  const subject = /Subject: =\?UTF-8\?B\?(.*)\?=/.exec(head)![1];
  assert.equal(Buffer.from(subject, "base64").toString(), "Számla Bcc: x@y.z");
  assert.match(head, /In-Reply-To: <abc@mail.example>\r\nReferences: <abc@mail.example>/);
  assert.match(head, /Content-Type: text\/plain; charset=UTF-8/);
  assert.equal(Buffer.from(body.replace(/\r\n/g, ""), "base64").toString(), "Kedves Ügyfélszolgálat!");
  assert.match(mime({ to: "a@b.co", subject: "Plain", text: "x" }), /Subject: Plain\r\n/);
});

test("an attachment makes a multipart mail with the file as base64", () => {
  const m = mime({ to: "a@b.co", subject: "Letter", text: "See attached", attachments: [{ name: "letter.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4 test") }] });
  const boundary = /boundary="([^"]+)"/.exec(m)![1];
  assert.ok(m.includes(`--${boundary}--`));
  assert.match(m, /Content-Type: application\/pdf; name="letter.pdf"/);
  assert.match(m, /Content-Disposition: attachment; filename="letter.pdf"/);
  assert.ok(m.includes(Buffer.from("%PDF-1.4 test").toString("base64")));
  assert.ok(validTo("a@b.co") && !validTo("a@b") && !validTo("a@b.co, c@d.co") && !validTo("a b@c.co"));
});

test("the Picker token is a refresh narrowed to drive.file, and a wider answer is refused", async () => {
  await tokenStore(process.env.DATA_DIR!).save("000000000000009", "a@example.com", "1//refresh", [...SCOPES, GMAIL_SCOPE, GMAIL_SEND_SCOPE].join(" "));
  const real = globalThis.fetch;
  const asked: { url: string; body: URLSearchParams }[] = [];
  let scope = "https://www.googleapis.com/auth/drive.file";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    asked.push({ url: String(url), body: new URLSearchParams(String(init.body)) });
    return Response.json({ access_token: "ya29.narrow", scope, expires_in: 3599 });
  }) as typeof fetch;
  try {
    assert.equal(await pickerToken("000000000000009"), "ya29.narrow");
    assert.equal(asked[0].url, "https://oauth2.googleapis.com/token");
    assert.deepEqual(Object.fromEntries(asked[0].body), { grant_type: "refresh_token", refresh_token: "1//refresh", client_id: "id", client_secret: "secret", scope: "https://www.googleapis.com/auth/drive.file" });
    scope = `https://www.googleapis.com/auth/drive.file ${GMAIL_SCOPE}`;
    await assert.rejects(pickerToken("000000000000009"), /did not narrow/);
    assert.equal(await pickerToken("000000000000010"), null); // not connected
  } finally {
    globalThis.fetch = real;
  }
});
