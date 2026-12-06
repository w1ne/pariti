// Opening a link found in an email or a bill (agent.ts open_link): a plain GET with no cookies or credentials, only to
// public internet addresses. Every hop of a redirect is checked again, and the address is checked when it is resolved
// (the connection's own DNS lookup), so a name cannot point somewhere else between the check and the connection.
// What comes back is untrusted content.

import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";
import type { Readable } from "node:stream";

const env = (k: string) => process.env[k] ?? "";
const v4 = new net.BlockList();
const v6 = new net.BlockList(); // separate: one list would also match IPv4 addresses against IPv6 rules
for (const [a, p] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) v4.addSubnet(a, p, "ipv4");
// ::/96 and ::ffff:0:0/96 carry IPv4 addresses inside IPv6, 64:ff9b::/96 is NAT64: none is needed for a public site.
for (const [a, p] of [["::", 96], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) v6.addSubnet(a, p, "ipv6");
// A public internet address: not loopback, private, link-local, carrier NAT, multicast or reserved.
export const isPublic = (ip: string) => {
  const v = net.isIP(ip);
  return v === 4 ? !v4.check(ip, "ipv4") : v === 6 ? !v6.check(ip, "ipv6") && !/^::ffff:/i.test(ip) : false;
};

// The server's own hosts (its website, app and agent): never opened.
const ownHosts = () => ["WEB_URL", "APP_URL", "PUBLIC_URL", "AGENT_URL", "DEV_URL"].flatMap((k) => { try { return [new URL(env(k)).hostname.toLowerCase()]; } catch { return []; } });

// Why a URL may not be opened, or null when it may.
export function urlProblem(u: string, allowed = isPublic): string | null {
  let url: URL;
  try { url = new URL(u); } catch { return "not a valid link"; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "only http and https links can be opened";
  if (url.username || url.password) return "links with a user name or password are not opened";
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (ownHosts().includes(host)) return "that is Pariti's own address";
  if (net.isIP(host) && !allowed(host)) return "that is not a public internet address";
  return null;
}

export type Opened = { url: string; status: number; type: string; data: Buffer };
export type OpenOptions = { allowed?: (ip: string) => boolean; maxBytes?: number; timeoutMs?: number; redirects?: number };

// GET one URL, following at most `redirects` redirects; each hop is checked. Throws with a plain reason.
export async function openUrl(u: string, o: OpenOptions = {}): Promise<Opened> {
  const { allowed = isPublic, maxBytes = 10 * 1024 * 1024, timeoutMs = 15_000, redirects = 5 } = o;
  const signal = AbortSignal.timeout(timeoutMs);
  let url = u;
  for (let hop = 0; ; hop++) {
    const problem = urlProblem(url, allowed);
    if (problem) throw new Error(`Not opened: ${problem}.`);
    const res = await get(url, allowed, signal);
    const loc = res.headers.location;
    if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && loc) {
      res.resume();
      if (hop >= redirects) throw new Error("Not opened: too many redirects.");
      url = new URL(loc, url).href;
      continue;
    }
    const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
    const body: Readable = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : res;
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of body) {
      size += c.length;
      if (size > maxBytes) {
        res.destroy();
        throw new Error(`Not read: the file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`);
      }
      chunks.push(c);
    }
    return { url, status: res.statusCode ?? 0, type: String(res.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase(), data: Buffer.concat(chunks) };
  }
}

function get(u: string, allowed: (ip: string) => boolean, signal: AbortSignal) {
  // The connection resolves the name here: every address it may use must be public.
  const lookup = (host: string, opts: dns.LookupOptions, cb: (...a: any[]) => void) =>
    dns.lookup(host, { ...opts, all: true }, (err, addrs) => {
      if (err) return cb(err);
      if (!addrs.length || addrs.some((a) => !allowed(a.address))) return cb(new Error("Not opened: that is not a public internet address."));
      opts.all ? cb(null, addrs) : cb(null, addrs[0].address, addrs[0].family);
    });
  const mod = u.startsWith("https:") ? https : http;
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const req = mod.get(u, {
      lookup: lookup as any,
      signal,
      agent: false, // no shared connections, so a checked connection is never reused for another host
      headers: { "user-agent": "Mozilla/5.0 (compatible; Pariti)", accept: "text/html,application/pdf,image/*,*/*;q=0.5", "accept-encoding": "gzip, deflate, br", "accept-language": "en,hu;q=0.8" },
    }, resolve);
    req.on("error", (e) => reject(e.name === "AbortError" ? new Error("Not read: the site took too long.") : e));
  });
}

// --- Readable text and links of an HTML page or email. ---
const entities = (s: string) =>
  s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, "&");
export const htmlText = (html: string) => entities(html.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
// The http(s) links of an HTML page (with their text), or of plain text; relative links are made absolute with base.
export function links(content: string, html: boolean, base?: string, max = 40): { url: string; text: string }[] {
  const out = new Map<string, string>();
  const add = (href: string, text: string) => {
    try {
      const url = new URL(entities(href.trim()), base).href;
      if (/^https?:/.test(url) && !out.has(url)) out.set(url, text.slice(0, 120));
    } catch {}
  };
  if (html) for (const m of content.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) add(m[1], htmlText(m[2]));
  else for (const m of content.matchAll(/https?:\/\/[^\s<>"')\]]+/g)) add(m[0].replace(/[.,;:!?]+$/, ""), "");
  return [...out].slice(0, max).map(([url, text]) => ({ url, text }));
}
