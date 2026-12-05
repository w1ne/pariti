// Google sign-in and Drive (only files the person picked). Calendar can return after Google verifies the app.
// Scopes are minimal on purpose: no Gmail. The refresh token is kept encrypted in the same LibSQL file as the rest.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { OAuth2Client } from "google-auth-library";

const env = (k: string, d = "") => process.env[k] || d;
export const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive.file"];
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
  const ready = db.execute("CREATE TABLE IF NOT EXISTS google_tokens (owner TEXT PRIMARY KEY, email TEXT NOT NULL, refresh TEXT NOT NULL, scopes TEXT NOT NULL, created_at INTEGER NOT NULL)");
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
      await db.execute({ sql: "DELETE FROM google_tokens WHERE owner = ?", args: [owner] });
    },
  };
}

const store = tokenStore(env("DATA_DIR", new URL("./.data", import.meta.url).pathname));
const client = () => new OAuth2Client({ clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET"), redirectUri: `${env("APP_URL", env("WEB_URL", "https://pariti.co"))}/api/google/callback` });

export const authUrl = (state: string) => client().generateAuthUrl({ access_type: "offline", prompt: "consent", include_granted_scopes: true, scope: SCOPES, state });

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
export const connected = async (owner: string) => !!(await email(owner));

// A fresh access token (about an hour), or null when they have not connected or took the access back.
export async function accessToken(owner: string) {
  const row = await store.get(owner);
  if (!row) return null;
  const c = client();
  c.setCredentials({ refresh_token: row.refresh });
  try {
    return (await c.getAccessToken()).token ?? null;
  } catch (e) {
    if (!/invalid_grant/.test(String((e as Error).message))) throw e;
    await store.remove(owner); // taken back at Google
    return null;
  }
}
export async function disconnect(owner: string) {
  const row = await store.get(owner);
  if (row) await client().revokeToken(row.refresh).catch(() => {});
  await store.remove(owner);
}

async function api(owner: string, url: string, init?: RequestInit) {
  const token = await accessToken(owner);
  if (!token) throw new Error("Google is not connected.");
  const res = await fetch(url, { ...init, headers: { ...init?.headers, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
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
