// Documents the agent writes for a deal (an offer summary, a written acceptance, a cancellation letter, a complaint...).
// No templates: the model writes the body from the deal's real data; this file only stores it and draws it as a PDF.
// Owner = the customer (digits). Nothing here sends anything to the other side.

import { readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

export type DocStatus = "draft" | "approved" | "sent";
export type Doc = {
  id: string;
  owner: string;
  deal_id: number;
  title: string;
  kind: string; // a label the model chose, not an enum
  body: string;
  to: string;
  status: DocStatus;
  created_at: number;
  sent_at: number | null;
  gmail_draft_id: string;
};
export type DocInput = { owner: string; deal_id: number; title: string; kind?: string; body: string; to?: string };

const digits = (s: string) => s.replace(/\D/g, "");
export const docId = (id: string) => /^[A-Za-z0-9-]{8,64}$/.test(id);
// The list shown on the dashboard: no bodies.
export const summary = ({ id, title, kind, status, created_at, deal_id }: Doc) => ({ id, deal_id, title, kind, status, created_at });

export function documentStore(dir: string) {
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db.execute(
    `CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, owner TEXT NOT NULL, deal_id INTEGER NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
      "to" TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', created_at INTEGER NOT NULL, sent_at INTEGER, gmail_draft_id TEXT NOT NULL DEFAULT '')`,
  ).then(() => db.execute("CREATE INDEX IF NOT EXISTS documents_owner ON documents (owner, created_at)"));
  const row = (r: any): Doc => ({ ...r, deal_id: Number(r.deal_id), created_at: Number(r.created_at), sent_at: r.sent_at == null ? null : Number(r.sent_at) });
  return {
    async save(d: DocInput) {
      await ready;
      const id = crypto.randomUUID();
      await db.execute({
        sql: `INSERT INTO documents (id, owner, deal_id, title, kind, body, "to", created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, digits(d.owner), d.deal_id, d.title.trim().slice(0, 200), (d.kind ?? "").trim().slice(0, 80), d.body, (d.to ?? "").trim().slice(0, 200), Date.now()],
      });
      return id;
    },
    // Only the owner gets a document: anyone else gets null.
    async get(id: string, owner: string): Promise<Doc | null> {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT * FROM documents WHERE id = ? AND owner = ?", args: [id, digits(owner)] });
      return rows[0] ? row(rows[0]) : null;
    },
    async list(owner: string): Promise<Doc[]> {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT * FROM documents WHERE owner = ? ORDER BY created_at DESC LIMIT 500", args: [digits(owner)] });
      return rows.map(row);
    },
    async setStatus(id: string, owner: string, status: DocStatus) {
      await ready;
      await db.execute({ sql: "UPDATE documents SET status = ?, sent_at = CASE WHEN ? = 'sent' THEN ? ELSE sent_at END WHERE id = ? AND owner = ?", args: [status, status, Date.now(), id, digits(owner)] });
    },
    async setDraft(id: string, owner: string, gmailDraftId: string) {
      await ready;
      await db.execute({ sql: "UPDATE documents SET gmail_draft_id = ? WHERE id = ? AND owner = ?", args: [gmailDraftId, id, digits(owner)] });
    },
    async removeAll(owner: string) {
      await ready;
      await db.execute({ sql: "DELETE FROM documents WHERE owner = ?", args: [digits(owner)] });
    },
  };
}

// --- PDF: title, date, body. Noto Sans embedded (subset) so Hungarian ő/ű and any Latin accent draw correctly. ---
const font = (f: string) => readFileSync(new URL(`./fonts/${f}`, import.meta.url));
const A4 = { w: 595.28, h: 841.89 };
const M = { x: 64, top: 72, bottom: 64 };

// Words that fit in `width`; a word longer than the line is cut by characters.
function wrap(text: string, f: PDFFont, size: number, width: number) {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (f.widthOfTextAtSize(next, size) <= width) { line = next; continue; }
    if (line) out.push(line);
    line = "";
    let rest = word;
    while (f.widthOfTextAtSize(rest, size) > width) {
      let n = rest.length;
      while (n > 1 && f.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
      out.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    line = rest;
  }
  if (line) out.push(line);
  return out;
}

export async function renderPdf(d: { title: string; body: string; to?: string; created_at?: number }) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const reg = await pdf.embedFont(font("NotoSans-Regular.ttf"), { subset: true });
  const bold = await pdf.embedFont(font("NotoSans-Bold.ttf"), { subset: true });
  pdf.setTitle(d.title);
  pdf.setProducer("Pariti");
  let page = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M.top;
  const width = A4.w - 2 * M.x;
  const line = (text: string, f: PDFFont, size: number, o: { x?: number; gap?: number; color?: [number, number, number]; bullet?: boolean } = {}) => {
    const lead = size * 1.4;
    if (y - lead < M.bottom) { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M.top; }
    y -= lead;
    if (o.bullet) page.drawText("•", { x: M.x + 2, y, size, font: f, color: rgb(0.1, 0.1, 0.1) });
    if (text) page.drawText(text, { x: M.x + (o.x ?? 0), y, size, font: f, color: rgb(...(o.color ?? [0.1, 0.1, 0.1])) });
    y -= o.gap ?? 0;
  };
  for (const l of wrap(d.title, bold, 18, width)) line(l, bold, 18);
  const date = new Date(d.created_at ?? Date.now()).toISOString().slice(0, 10);
  line(d.to ? `${date}  ·  ${d.to}` : date, reg, 10, { gap: 14, color: [0.4, 0.4, 0.4] });
  // Light markdown only: # headings, - bullets, **bold** markers dropped.
  for (const raw of d.body.replace(/\r/g, "").split("\n")) {
    const t = raw.replace(/\*\*|__/g, "").replace(/\s+$/, "");
    if (!t.trim()) { y -= 6; continue; }
    const h = t.match(/^#{1,6}\s+(.*)/);
    const b = t.match(/^\s*[-*•]\s+(.*)/);
    if (h) { y -= 4; for (const l of wrap(h[1], bold, 12, width)) line(l, bold, 12); }
    else if (b) wrap(b[1], reg, 11, width - 14).forEach((l, i) => line(l, reg, 11, { x: 14, bullet: i === 0 }));
    else for (const l of wrap(t, reg, 11, width)) line(l, reg, 11);
  }
  return Buffer.from(await pdf.save());
}
