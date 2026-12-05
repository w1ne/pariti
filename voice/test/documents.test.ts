import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { documentStore, renderPdf, summary } from "../documents.ts";

const store = () => documentStore(mkdtempSync(join(tmpdir(), "pariti-docs-")));

test("a document belongs to its owner; status, send time and draft id are kept", async () => {
  const s = store();
  const id = await s.save({ owner: "+36 20 123 4567", deal_id: 2, title: "Written acceptance", kind: "free label", body: "Hello", to: "Yettel" });
  const d = await s.get(id, "36201234567");
  assert.equal(d?.status, "draft");
  assert.equal(d?.sent_at, null);
  assert.equal(d?.to, "Yettel");
  assert.equal(await s.get(id, "36209999999"), null);
  await s.setDraft(id, "36201234567", "r-123");
  await s.setStatus(id, "36201234567", "sent");
  const after = await s.get(id, "36201234567");
  assert.equal(after?.gmail_draft_id, "r-123");
  assert.equal(after?.status, "sent");
  assert.ok(after!.sent_at);
  assert.deepEqual(Object.keys(summary(after!)).sort(), ["created_at", "deal_id", "id", "kind", "status", "title"]);
  assert.equal((await s.list("36201234567")).length, 1);
  assert.equal((await s.list("36209999999")).length, 0);
  await s.removeAll("36201234567");
  assert.equal((await s.list("36201234567")).length, 0);
});

test("the PDF draws Hungarian accents and runs to more pages for a long body", async () => {
  const short = await renderPdf({ title: "Árvíztűrő tükörfúrógép – lemondás", body: "# Tárgy\nKedves Yettel! Ő és ű betűk: őűŐŰ.\n- első pont\n- második pont" });
  assert.equal(short.subarray(0, 5).toString(), "%PDF-");
  assert.equal((await PDFDocument.load(short)).getPageCount(), 1);
  const long = await renderPdf({ title: "Long", body: Array.from({ length: 120 }, (_, i) => `Line ${i} ${"word ".repeat(12)}`).join("\n") });
  assert.equal((await PDFDocument.load(long)).getPageCount(), 3);
});
