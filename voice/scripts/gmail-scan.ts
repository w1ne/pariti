// Time the first Gmail scan (agent.ts scanGmail) with the real model and a made-up mailbox: no Google account,
// no WhatsApp, no website. Prints every model step, every tool call and the time to the summary.
//
//   node --env-file=.env scripts/gmail-scan.ts          (needs GEMINI_API_KEY; GEMINI_TEXT_MODEL as on the server)
//
// The mailbox: bills of six providers (two with the amount only in a PDF), and everyday mail around them.
// PDFs are "read" by a stand-in that answers at once, so the time is the model's and Gmail's, not the PDF reader's.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "gmail-scan-"));
for (const k of ["META_TOKEN", "META_PHONE_ID", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "DEV_URL", "CLERK_SECRET_KEY", "COMPOSIO_API_KEY"]) delete process.env[k];
process.env.WEB_URL = "http://127.0.0.1:9"; // the website (found contracts) is answered below
process.env.TASK_CHECK = "0";
if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is needed: node --env-file=.env scripts/gmail-scan.ts");

const OWNER = "12025550123"; // a number reserved for fiction
const day = 86400_000;
const b = (t: string) => Buffer.from(t).toString("base64url");
type Mail = { from: string; subject: string; text: string; ago: number; pdf?: string };
const mails: Mail[] = [
  { from: "Yettel <ebill@yettel.hu>", subject: "Elkészült az elektronikus számlája", text: "Kedves Ügyfelünk! Elkészült 2026. novemberi számlája. Fizetendő: 12 990 Ft. Fizetési határidő: 2026.12.15. Díjcsomag: Yettel Home Internet 1000.", ago: 6 },
  { from: "Yettel <ebill@yettel.hu>", subject: "Elkészült az elektronikus számlája", text: "Kedves Ügyfelünk! Elkészült 2026. októberi számlája. Fizetendő: 12 990 Ft.", ago: 36 },
  { from: "MVM Next <ugyfelszolgalat@mvmnext.hu>", subject: "Áramszámla – 2026. november", text: "Tisztelt Ügyfelünk! Csatoltan küldjük számláját.", ago: 9, pdf: "MVM Next Energiakereskedelmi Zrt. Villamosenergia számla, időszak 2026.10.01-10.31, fizetendő 18 450 Ft, határidő 2026.12.10." },
  { from: "Netflix <info@account.netflix.com>", subject: "Your Netflix membership is changing", text: "From 1 January 2027 your Standard plan will cost 5 490 HUF a month (now 4 990 HUF).", ago: 12 },
  { from: "Generali <noreply@generali.hu>", subject: "Lakásbiztosítás évfordulós értesítő", text: "Tisztelt Ügyfelünk! Lakásbiztosítása 2027.02.01-jén évfordul. Az új éves díj: 64 800 Ft.", ago: 20 },
  { from: "Spotify <no-reply@spotify.com>", subject: "Your receipt from Spotify", text: "Premium Individual. Total: 1 890 HUF. Next payment on 3 January 2027.", ago: 3 },
  { from: "Főtáv <szamla@fotav.hu>", subject: "Távhő számla", text: "Számláját csatoltuk.", ago: 15, pdf: "FŐTÁV Zrt. távhő számla 2026. október, fizetendő 9 870 Ft." },
  { from: "Anna <anna@example.com>", subject: "Szombat?", text: "Megyünk szombaton a piacra?", ago: 1 },
  { from: "LinkedIn <messages-noreply@linkedin.com>", subject: "You appeared in 9 searches this week", text: "See who's looking.", ago: 2 },
  { from: "Booking.com <noreply@booking.com>", subject: "Your stay in Vienna", text: "Thanks for booking. Your receipt is attached.", ago: 40 },
  { from: "eMAG <noreply@emag.hu>", subject: "Rendelésed visszaigazolása", text: "Köszönjük a rendelést: USB kábel, 2 490 Ft.", ago: 25 },
  { from: "Google <no-reply@accounts.google.com>", subject: "Security alert", text: "A new sign-in on Linux.", ago: 0 },
];
const ids = mails.map((_, i) => `m${i}`);
const at = (m: Mail) => new Date(Date.now() - m.ago * day).toUTCString();
const head = (m: Mail, i: number) => [{ name: "From", value: m.from }, { name: "Subject", value: m.subject }, { name: "Date", value: at(m) }, { name: "Message-ID", value: `<${i}@mail.example>` }];
const full = (m: Mail, i: number) => ({
  id: ids[i], threadId: `t${i}`, snippet: m.text.slice(0, 120),
  payload: { mimeType: "multipart/mixed", headers: head(m, i), parts: [{ partId: "0", mimeType: "text/plain", body: { data: b(m.text) } }, ...(m.pdf ? [{ partId: "1", mimeType: "application/pdf", filename: "szamla.pdf", body: { attachmentId: "A", size: 40000 } }] : [])] },
});

const A = await import("../agent.ts");
const G = await import("../google.ts");
await G.tokenStore(process.env.DATA_DIR).save(OWNER, "someone@example.com", "refresh", [...G.SCOPES, G.GMAIL_SCOPE].join(" "));
G.auth.token = async () => "token";
A.reader.read = async (data) => `Key facts: ${data.toString()}`;

let steps = 0;
const t0 = Date.now();
const s = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://gmail.googleapis.com/")) {
    const u = new URL(url);
    const m = u.pathname.match(/messages\/(m\d+)(\/attachments\/A)?$/);
    if (!m) {
      const q = (u.searchParams.get("q") ?? "").toLowerCase();
      console.log(`  ${s()} gmail search ${JSON.stringify(q).slice(0, 160)}`);
      const max = Number(u.searchParams.get("maxResults") ?? 20);
      const order = mails.map((x, i) => ({ x, i })).sort((a, c) => a.x.ago - c.x.ago).map((o) => o.i);
      return Response.json({ messages: order.slice(0, max).map((i) => ({ id: ids[i], threadId: `t${i}` })) });
    }
    const i = ids.indexOf(m[1]);
    if (m[2] || u.searchParams.get("format") === "full") console.log(`  ${s()} gmail ${m[2] ? "attachment" : "read"} ${m[1]} (${mails[i].from.split(" <")[0]})`);
    if (m[2]) return Response.json({ data: b(mails[i].pdf ?? "") });
    return Response.json(full(mails[i], i));
  }
  if (url.startsWith("http://127.0.0.1:9")) return Response.json({ facts: null });
  if (url.includes("generativelanguage.googleapis.com") && /generateContent/i.test(url) && !/embed/i.test(url)) {
    const n = ++steps;
    const res = await realFetch(input, init);
    console.log(`  ${s()} model step ${n} answered`);
    return res;
  }
  return realFetch(input, init);
}) as typeof fetch;

const sent: string[] = [];
const send = Object.assign(async (_to: string, body: string, buttons?: string[]) => {
  sent.push(body);
  console.log(`\n← ${s()} ${body}${buttons ? ` [${buttons.join(" | ")}]` : ""}\n`);
}, { rich: async (_to: string, m: any) => void console.log(`\n← ${s()} (rich) ${m.body?.text ?? ""}\n`) });
await A.start(send);
await A.gmailGranted(OWNER);
const deals = await A.dealsOf(OWNER);
console.log(`\nDone in ${s()}: ${steps} model calls, ${sent.length} messages, ${deals.length} deals saved:`);
for (const d of deals) console.log(`  #${d.id} ${d.other ?? "?"}: ${d.cost ?? d.amount ?? "?"}${d.renews ? `, renews ${d.renews}` : ""}`);
process.exit(0);
