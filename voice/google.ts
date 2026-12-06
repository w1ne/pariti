// Google sign-in and Drive (only files the person picked). Calendar can return after Google verifies the app.
// Scopes are minimal on purpose: Gmail (reading bills, sending to providers) is a separate opt-in, asked on top of the basic ones. The refresh token is kept encrypted in the same LibSQL file as the rest.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { OAuth2Client } from "google-auth-library";
import { htmlText, links } from "./open.ts";

const env = (k: string, d = "") => process.env[k] || d;
export const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive.file"];
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"; // reading, to find bills: Pariti never changes or deletes mail
export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send"; // sending only: Pariti emails providers from their address (agent.ts sendApprovedEmail: capped, told each time, the first email to each business after their tap)
export const scopesFor = (gmail: boolean) => (gmail ? [...SCOPES, GMAIL_SCOPE, GMAIL_SEND_SCOPE] : SCOPES);
export const googleOn = () => !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));

const tokenKey = () => createHash("sha256").update(env("GOOGLE_TOKEN_KEY") || `pariti-google-tokens:${env("VOICE_SECRET")}`).digest();
// AES-256-GCM: iv, tag and ciphertext in one base64 string.
export function seal(text: string, key = tokenKey()) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}
export function unseal(sealed: string, key = tokenKey()) {
  const b = Buffer.from(sealed, "base64");
  const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}

export function tokenStore(dir: string) {
  mkdirSync(dir, { recursive: true });
  const db = createClient({ url: `file:${dir}/pariti.db` });
  const ready = db.batch([
    "CREATE TABLE IF NOT EXISTS google_tokens (owner TEXT PRIMARY KEY, email TEXT NOT NULL, refresh TEXT NOT NULL, scopes TEXT NOT NULL, created_at INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS gmail_seen (owner TEXT NOT NULL, message_id TEXT NOT NULL, PRIMARY KEY (owner, message_id))", // ids only: the emails themselves are never stored
  ]);
  return {
    async save(owner: string, email: string, refresh: string, scopes: string, now = Date.now()) {
      await ready;
      await db.execute({
        sql: "INSERT OR REPLACE INTO google_tokens (owner, email, refresh, scopes, created_at) VALUES (?, ?, ?, ?, ?)",
        args: [owner, email, seal(refresh), scopes, now],
      });
    },
    async get(owner: string) {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT email, refresh, scopes FROM google_tokens WHERE owner = ?", args: [owner] });
      const r = rows[0];
      return r ? { email: String(r.email), refresh: unseal(String(r.refresh)), scopes: String(r.scopes) } : null;
    },
    async remove(owner: string) {
      await ready;
      await db.batch([{ sql: "DELETE FROM google_tokens WHERE owner = ?", args: [owner] }, { sql: "DELETE FROM gmail_seen WHERE owner = ?", args: [owner] }]);
    },
    // Of these message ids, the ones not yet looked at.
    async unseen(owner: string, ids: string[]) {
      await ready;
      const { rows } = await db.execute({ sql: "SELECT message_id FROM gmail_seen WHERE owner = ?", args: [owner] });
      const seen = new Set(rows.map((r) => String(r.message_id)));
      return ids.filter((i) => !seen.has(i));
    },
    async markSeen(owner: string, id: string) {
      await ready;
      await db.execute({ sql: "INSERT OR IGNORE INTO gmail_seen (owner, message_id) VALUES (?, ?)", args: [owner, id] });
    },
  };
}

const store = tokenStore(env("DATA_DIR", new URL("./.data", import.meta.url).pathname));
const client = () => new OAuth2Client({ clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET"), redirectUri: `${env("APP_URL", env("WEB_URL", "https://pariti.co"))}/api/google/callback` });

// Gmail is asked on top of what they already granted (include_granted_scopes), only when they chose "find bills in Gmail".
export const authUrl = (state: string, gmail = false) => client().generateAuthUrl({ access_type: "offline", prompt: "consent", include_granted_scopes: true, scope: scopesFor(gmail), state });

// The code Google sent back: keep the refresh token for this person, return their address.
export async function finish(owner: string, code: string) {
  const c = client();
  const { tokens } = await c.getToken(code);
  if (!tokens.refresh_token || !tokens.id_token) throw new Error("Google did not give Pariti access. Try again.");
  const email = (await c.verifyIdToken({ idToken: tokens.id_token, audience: env("GOOGLE_CLIENT_ID") })).getPayload()?.email;
  if (!email) throw new Error("Google did not tell Pariti your address.");
  await store.save(owner, email, tokens.refresh_token, tokens.scope ?? SCOPES.join(" "));
  return { email, refresh: tokens.refresh_token };
}
export async function email(owner: string) {
  return (await store.get(owner))?.email ?? null;
}
export const grantsGmail = (scopes: string) => scopes.split(" ").includes(GMAIL_SCOPE);
export const grantsSend = (scopes: string) => scopes.split(" ").includes(GMAIL_SEND_SCOPE);
export const canSendGmail = async (owner: string) => grantsSend((await store.get(owner))?.scopes ?? "");
export const hasGmail = async (owner: string) => grantsGmail((await store.get(owner))?.scopes ?? "");
export const connected = async (owner: string) => !!(await email(owner));

// A fresh access token (about an hour), or null when they have not connected or took the access back.
// Kept in memory until 5 minutes before it runs out, so a burst of calls does not refresh it each time.
const tokens = new Map<string, { token: string; until: number }>();
export async function accessToken(owner: string) {
  const hit = tokens.get(owner);
  if (hit && hit.until > Date.now()) return hit.token;
  const row = await store.get(owner);
  if (!row) return null;
  const c = client();
  c.setCredentials({ refresh_token: row.refresh });
  try {
    const token = (await c.getAccessToken()).token ?? null;
    if (token) tokens.set(owner, { token, until: (c.credentials.expiry_date ?? Date.now() + 3600_000) - 300_000 });
    return token;
  } catch (e) {
    if (!/invalid_grant/.test(String((e as Error).message))) throw e;
    tokens.delete(owner);
    await store.remove(owner); // taken back at Google
    return null;
  }
}
// For the Google Picker, which runs in the browser: a token narrowed to drive.file (a refresh may ask for fewer scopes
// than were granted), so the browser never holds one that reads or sends their Gmail. Not cached in `tokens`.
const DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
export async function pickerToken(owner: string) {
  const row = await store.get(owner);
  if (!row) return null;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: row.refresh, client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), scope: DRIVE_FILE }),
    signal: AbortSignal.timeout(15_000),
  });
  const out = (await res.json().catch(() => ({}))) as { access_token?: string; scope?: string; error?: string };
  if (!res.ok || !out.access_token) throw new Error(`Google answered ${res.status} ${out.error ?? ""}`.trim());
  if (out.scope && out.scope.split(" ").some((s) => s !== DRIVE_FILE)) throw new Error("Google did not narrow the Picker token to Drive files.");
  return out.access_token;
}
export async function disconnect(owner: string) {
  const row = await store.get(owner);
  if (row) await client().revokeToken(row.refresh).catch(() => {});
  tokens.delete(owner);
  await store.remove(owner);
}

// Runs f over the items, n at a time, keeping their order.
export async function inBatches<T, R>(items: T[], n: number, f: (x: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += n) out.push(...(await Promise.all(items.slice(i, i + n).map(f))));
  return out;
}
export const auth = { token: (owner: string) => accessToken(owner) }; // tests replace it
async function api(owner: string, url: string, init?: RequestInit) {
  const token = await auth.token(owner);
  if (!token) throw new Error("Google is not connected.");
  let res!: Response;
  // Gmail allows only a few requests at a time per person: on 429 wait and try again (1 s, 2 s, 4 s).
  for (let i = 0; i < 4; i++) {
    res = await fetch(url, { ...init, headers: { ...init?.headers, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
    if (res.status !== 429 || i === 3) break;
    await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
  }
  if (!res.ok) throw new Error(`Google answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

// --- Drive: with drive.file the app sees only files the person picked (or the app made). ---
const DRIVE = "https://www.googleapis.com/drive/v3/files";
export type DriveFile = { id: string; name: string; mimeType: string; modifiedTime: string };
export async function listFiles(owner: string): Promise<DriveFile[]> {
  const q = new URLSearchParams({ pageSize: "50", orderBy: "modifiedTime desc", q: "trashed = false", fields: "files(id,name,mimeType,modifiedTime)" });
  return ((await (await api(owner, `${DRIVE}?${q}`)).json()) as { files: DriveFile[] }).files;
}
const MAX_BYTES = 20 * 1024 * 1024;
export async function downloadFile(owner: string, id: string) {
  const f = (await (await api(owner, `${DRIVE}/${encodeURIComponent(id)}?fields=name,mimeType,size`)).json()) as { name: string; mimeType: string; size?: string };
  if (Number(f.size ?? 0) > MAX_BYTES) throw new Error(`"${f.name}" is too large (over 20 MB).`);
  const native = f.mimeType.startsWith("application/vnd.google-apps."); // a Google Doc: exported as PDF
  const url = native ? `${DRIVE}/${encodeURIComponent(id)}/export?mimeType=application%2Fpdf` : `${DRIVE}/${encodeURIComponent(id)}?alt=media`;
  return { data: Buffer.from(await (await api(owner, url)).arrayBuffer()), type: native ? "application/pdf" : f.mimeType, name: f.name };
}

// --- Gmail reading: messages that look like bills. Nothing is labelled, changed or deleted. ---
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
export const unseen = (owner: string, ids: string[]) => store.unseen(owner, ids);
export const markSeen = (owner: string, id: string) => store.markSeen(owner, id);
type Part = { partId?: string; mimeType?: string; filename?: string; body?: { attachmentId?: string; size?: number; data?: string }; parts?: Part[] };
type Msg = { id: string; threadId?: string; payload?: Part & { headers?: { name: string; value: string }[] } };
const header = (m: Msg, n: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? "";
const b64 = (d: string) => Buffer.from(d, "base64url");
export async function searchMessages(owner: string, q: string, max = 10): Promise<{ id: string; threadId: string; messageId: string; from: string; subject: string; date: string; snippet: string }[]> {
  const list = new URLSearchParams({ q, maxResults: String(Math.min(max, 50)) });
  const { messages = [] } = (await (await api(owner, `${GMAIL}/messages?${list}`)).json()) as { messages?: { id: string; threadId: string }[] };
  return inBatches(
    messages, 10, async ({ id, threadId }) => {
      const m = (await (await api(owner, `${GMAIL}/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID`)).json()) as Msg & { snippet?: string };
      return { id, threadId, messageId: header(m, "message-id"), from: header(m, "from"), subject: header(m, "subject"), date: header(m, "date"), snippet: (m.snippet ?? "").slice(0, 200) };
    },
  );
}
// The messages of one thread (to look for a provider's answer to an email Pariti sent).
export async function threadMessages(owner: string, threadId: string) {
  const t = (await (await api(owner, `${GMAIL}/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID`)).json()) as { messages?: Msg[] };
  return (t.messages ?? []).map((m) => ({ id: m.id, messageId: header(m, "message-id"), from: header(m, "from"), subject: header(m, "subject"), date: header(m, "date") }));
}
const flat = (p: Part): Part[] => [p, ...(p.parts ?? []).flatMap(flat)];
// Readable text of an email: the plain part, else the HTML part without tags.
export function bodyText(p: Part) {
  const all = flat(p).filter((x) => x.body?.data);
  const plain = all.find((x) => x.mimeType === "text/plain");
  const html = all.find((x) => x.mimeType === "text/html");
  return (plain ? b64(plain.body!.data!).toString("utf8").replace(/\s+/g, " ").trim() : html ? htmlText(b64(html.body!.data!).toString("utf8")) : "").slice(0, 20_000);
}
// The links of an email: from the HTML part (with their text), else from the plain part.
export function bodyLinks(p: Part) {
  const all = flat(p).filter((x) => x.body?.data);
  const html = all.find((x) => x.mimeType === "text/html");
  const plain = all.find((x) => x.mimeType === "text/plain");
  return html ? links(b64(html.body!.data!).toString("utf8"), true) : plain ? links(b64(plain.body!.data!).toString("utf8"), false) : [];
}
// Gmail often sends a PDF as application/octet-stream: its name tells.
const typeOf = (p: Part) => (/\.pdf$/i.test(p.filename ?? "") ? "application/pdf" : (p.mimeType ?? "application/octet-stream"));
const files = (m: Msg) => flat(m.payload ?? {}).filter((p) => p.filename && p.body?.attachmentId);
// One email as it is: sender, date, subject, text, links and the list of its attachments (id = Gmail's part id).
export async function message(owner: string, id: string) {
  const m = (await (await api(owner, `${GMAIL}/messages/${encodeURIComponent(id)}?format=full`)).json()) as Msg;
  return {
    id, thread_id: m.threadId ?? "", message_id: header(m, "message-id"), from: header(m, "from"), date: header(m, "date"), subject: header(m, "subject"),
    text: bodyText(m.payload ?? {}), links: bodyLinks(m.payload ?? {}),
    attachments: files(m).slice(0, 20).map((p) => ({ id: p.partId ?? "", name: p.filename!, type: typeOf(p), size: p.body?.size ?? 0 })),
  };
}
// One attachment of an email, by the id that message() gave it.
export async function attachment(owner: string, id: string, part: string) {
  const m = (await (await api(owner, `${GMAIL}/messages/${encodeURIComponent(id)}?format=full`)).json()) as Msg;
  const p = files(m).find((x) => x.partId === part);
  if (!p) throw new Error("That email has no such attachment.");
  if ((p.body?.size ?? 0) > MAX_BYTES) throw new Error(`"${p.filename}" is too large (over 20 MB).`);
  const { data } = (await (await api(owner, `${GMAIL}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(p.body!.attachmentId!)}`)).json()) as { data: string };
  return { data: b64(data), type: typeOf(p), name: p.filename! };
}
// The PDF and image attachments (each up to 20 MB); when there are none, the body as text. For a full check of an email.
export async function attachments(owner: string, id: string) {
  const m = (await (await api(owner, `${GMAIL}/messages/${encodeURIComponent(id)}?format=full`)).json()) as Msg;
  const files: { data: Buffer; type: string; name: string }[] = [];
  for (const p of flat(m.payload ?? {})) {
    const type = typeOf(p);
    if (!p.filename || !p.body?.attachmentId || (type !== "application/pdf" && !type.startsWith("image/")) || (p.body.size ?? 0) > MAX_BYTES) continue;
    const { data } = (await (await api(owner, `${GMAIL}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(p.body.attachmentId)}`)).json()) as { data: string };
    files.push({ data: b64(data), type, name: p.filename });
  }
  // Bills are PDFs; images (logos, scans) only when there is no PDF.
  const pdfs = files.filter((f) => f.type === "application/pdf");
  const use = (pdfs.length ? pdfs : files).slice(0, 3);
  return { from: header(m, "from"), subject: header(m, "subject"), messageId: header(m, "message-id"), threadId: m.threadId ?? "", files: use, text: use.length ? undefined : bodyText(m.payload ?? {}) };
}

// --- Sending (gmail.send): only through agent.ts sendApprovedEmail. ---
export type Mail = { to: string; subject: string; text: string; attachments?: { name: string; type: string; data: Buffer }[]; inReplyTo?: string; threadId?: string };
const line = (v: string) => v.replace(/[\r\n]+/g, " ").trim(); // no header injection
const word = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v).toString("base64")}?=`); // RFC 2047, for non-ASCII headers
const wrap = (b: Buffer) => b.toString("base64").replace(/.{76}/g, "$&\r\n");
export const validTo = (to: string) => /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(to.trim());
// The message as RFC 2822 text (UTF-8 body and subject, optional attachments).
export function mime(m: Mail) {
  const h = [`To: ${line(m.to)}`, `Subject: ${word(line(m.subject))}`, "MIME-Version: 1.0"];
  if (m.inReplyTo) h.push(`In-Reply-To: ${line(m.inReplyTo)}`, `References: ${line(m.inReplyTo)}`);
  const body = ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap(Buffer.from(m.text, "utf8"))];
  if (!m.attachments?.length) return [...h, ...body].join("\r\n");
  const b = `pariti-${randomBytes(12).toString("hex")}`;
  const parts = m.attachments.map((a) => [`--${b}`, `Content-Type: ${line(a.type)}; name="${word(line(a.name))}"`, "Content-Transfer-Encoding: base64", `Content-Disposition: attachment; filename="${word(line(a.name))}"`, "", wrap(a.data)].join("\r\n"));
  return [...h, `Content-Type: multipart/mixed; boundary="${b}"`, "", `--${b}`, ...body, ...parts, `--${b}--`, ""].join("\r\n");
}
export async function sendMail(owner: string, m: Mail): Promise<{ id: string; threadId: string }> {
  if (!validTo(m.to)) throw new Error("That is not a valid email address.");
  if (!(await canSendGmail(owner))) throw new Error("Sending email is not allowed on this Google connection.");
  const raw = Buffer.from(mime(m)).toString("base64url");
  const res = await api(owner, `${GMAIL}/messages/send`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ raw, ...(m.threadId && { threadId: m.threadId }) }) });
  return (await res.json()) as { id: string; threadId: string };
}
