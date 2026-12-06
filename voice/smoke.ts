// End-to-end check of the agent server on this machine, with real Gemini and Clerk, and no WhatsApp or phone line.
//   cd voice && node --env-file=.env --env-file=../web/.env.local smoke.ts [bill.pdf]
// Starts server.ts on port 8799 with its own database, WhatsApp and SIP keys removed (sends are only logged),
// and a weekly check-in every 72 seconds. Checks: the routes, onboarding in the chat, a voice note understood,
// "dashboard" giving a Clerk sign-in link for the number, the onboarding call writing memory and deals,
// the call summary landing in the chat, the weekly check-in firing, a bill arriving by email.
// The test's Clerk user is deleted at the end (erase).

import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 8799;
const URL_ = `http://127.0.0.1:${PORT}`;
const SECRET = process.env.VOICE_SECRET || "smoke-secret";
const META_SECRET = process.env.META_APP_SECRET || "smoke-meta-secret";
const PHONE = `3620${Math.floor(1e6 + Math.random() * 9e6)}`; // a new person every run
const log: string[] = [];

const server = spawn(process.execPath, ["server.ts"], {
  cwd: import.meta.dirname,
  env: { ...process.env, PORT: String(PORT), DATA_DIR: mkdtempSync(join(tmpdir(), "pariti-smoke-")), VOICE_SECRET: SECRET, META_APP_SECRET: META_SECRET, META_TOKEN: "", META_PHONE_ID: "", SIP_USER: "", AGENT_URL: "http://127.0.0.1:9", WEEKLY_HOURS: "0.02" },
});
for (const s of [server.stdout, server.stderr]) s.on("data", (d) => (process.stdout.write(`  [server] ${d}`), log.push(String(d))));
process.on("exit", () => server.kill());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name: string, ok: unknown) => (console.log(`${ok ? "PASS" : "FAIL"} ${name}`), ok || failed++);
const call = (path: string, init: RequestInit = {}) => fetch(URL_ + path, { ...init, headers: { "content-type": "application/json", "x-voice-secret": SECRET, ...init.headers } });
const json = async (path: string, init?: RequestInit) => (await call(path, init)).json() as Promise<any>;
const post = (path: string, body: unknown) => json(path, { method: "POST", body: JSON.stringify(body) });
const waitFor = async (what: () => Promise<unknown> | unknown, seconds: number) => {
  for (let i = 0; i < seconds; i++, await sleep(1000)) if (await what()) return true;
  return false;
};

await waitFor(() => fetch(URL_).then(() => true, () => false), 30);

// Routes and their guards.
check("unknown path is 404", (await fetch(`${URL_}/nope`)).status === 404);
check("/settings without the secret is 401", (await fetch(`${URL_}/settings`)).status === 401);
check("/settings with a bad link is 403", (await call("/settings?t=bad")).status === 403);
check("/meta verification", process.env.META_VERIFY_TOKEN ? (await (await fetch(`${URL_}/meta?hub.mode=subscribe&hub.verify_token=${process.env.META_VERIFY_TOKEN}&hub.challenge=42`)).text()) === "42" : true);
check("/meta wrong verify token is 403", (await fetch(`${URL_}/meta?hub.verify_token=wrong&hub.challenge=1`)).status === 403);
const metaBody = (text: string) => JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: PHONE, text: { body: text } }] } }] }] });
const sig = (raw: string) => "sha256=" + createHmac("sha256", META_SECRET).update(raw).digest("hex");
check("/meta bad signature is 403", (await fetch(`${URL_}/meta`, { method: "POST", body: metaBody("hi"), headers: { "x-hub-signature-256": "sha256=0" } })).status === 403);

// A new person writes "Hi": onboarding starts in the chat. Pariti's replies are logged (no WhatsApp keys).
const whatsappIn = async (text: string) => {
  const raw = metaBody(text);
  return (await fetch(`${URL_}/meta`, { method: "POST", body: raw, headers: { "x-hub-signature-256": sig(raw) } })).status;
};
const replies = () => log.join("").split("skipped a message to …").slice(1);
check("/meta takes a signed message", (await whatsappIn("Hi")) === 200);
check("onboarding reply introduces Pariti", await waitFor(() => replies().some((r) => /pariti/i.test(r)), 60));
console.log("  pariti>", replies().at(-1)?.slice(0, 300));

// A voice note is understood (Gemini writes it down), and the agent answers it like a typed message.
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "pariti-smoke-in-"));
const { transcribe } = await import("./whatsapp.ts");
const heard = await transcribe(readFileSync(join(import.meta.dirname, "..", "docs", "sample-voice-note.ogg")), "audio/ogg; codecs=opus");
console.log("  voice note:", heard);
check("voice note transcribed", /vodafone/i.test(heard));
await sleep(3000);
const before = replies().length;
await whatsappIn(`(voice message) ${heard}`);
check("the agent answers the voice note", await waitFor(() => replies().length > before, 60));
console.log("  pariti>", replies().at(-1)?.slice(0, 300));

// "dashboard": a link that signs this number into the website, through a Clerk user whose external_id is the number.
await sleep(2000);
await whatsappIn("dashboard");
let ticket = "";
// The chat gets a short link (/l/<code>); the website asks the server where it goes: the Clerk sign-in page with a ticket.
let code = "";
await waitFor(() => (code = log.join("").match(/\/l\/(\w+)/)?.[1] ?? ""), 30);
const opened = code ? ((await (await fetch(`${URL_}/link/${code}`, { headers: { "x-voice-secret": SECRET } })).json()) as { url?: string }) : {};
ticket = decodeURIComponent(opened.url?.match(/ticket=([\w.%-]+)/)?.[1] ?? "");
check("dashboard link with a Clerk ticket", ticket.split(".").length === 3);
const clerkApi = async (path: string) => (await fetch(`https://api.clerk.com/v1${path}`, { headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` } })).json() as Promise<any>;
const users = await clerkApi(`/users?external_id=${PHONE}`);
const CLERK = users[0]?.id;
check("Clerk user with external_id = the number", users.length === 1 && users[0].external_id === PHONE);
// The ticket signs in, as the browser would (Clerk's frontend API; a dev instance needs a dev-browser token first).
const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
const fapi = `https://${Buffer.from(pk.split("_")[2] ?? "", "base64").toString().replace(/\$$/, "")}`;
const db = pk.startsWith("pk_test_") ? (await (await fetch(`${fapi}/v1/dev_browser`, { method: "POST" })).json() as any).token : "";
const signIn = await (await fetch(`${fapi}/v1/client/sign_ins${db ? `?__clerk_db_jwt=${db}` : ""}`, { method: "POST", body: new URLSearchParams({ strategy: "ticket", ticket }) })).json() as any;
if (signIn.errors) console.log("  clerk:", JSON.stringify(signIn.errors));
check("the ticket signs that user in", signIn.response?.status === "complete" && signIn.client?.sessions?.some((x: any) => x.user?.id === CLERK));
const acc = await json(`/account?clerk=${CLERK}`);
check("/account for that Clerk user is this number's data", acc.linked && acc.number.endsWith(PHONE.slice(-4)) && acc.deals.some((d: any) => /vodafone|\bone\b/i.test(`${d.other} ${d.what}`)));
check("/account for a Clerk user not from WhatsApp is empty", ((n) => n.linked === false || /no user was found/i.test(n.error ?? ""))(await json(`/account?clerk=user_nobody`)));
check("/call-me without a phone line or WhatsApp fails cleanly", (await call("/call-me", { method: "POST", body: JSON.stringify({ clerk: CLERK }) })).status === 503);

// The onboarding call, as the voice agent runs it: brief, tool calls, then hang-up with the transcript.
const brief = await json(`/voice/brief?from=${PHONE}`);
check("/voice/brief is the onboarding interview", /onboarding/.test(brief.instructions) && brief.tools.some((t: any) => t.name === "track_deal"));
const tool = (name: string, args: object) => post("/voice/tool", { from: PHONE, name, args });
await tool("remember", { fact: "Name is Anna; wants to pay less" });
await tool("track_deal", { what: "mobile plan", other_side: "Yettel", cost: "12 990 Ft a month", renews_on: "2027-03-01", status: "found" });
check("report_outcome hangs up", (await tool("report_outcome", { reached_person: true, summary: "Anna pays Yettel 12 990 Ft a month and Digi 8 000 Ft for internet." })).hangup === true);
await tool("call_ended", {
  transcript: "Pariti: Hi, I'm Pariti, an AI. What do you pay for?\nThem: Yettel mobile, 12 990 a month, ends in March. And Digi home internet, 8 000 forint a month, no contract.\nPariti: Got it. Anything else?\nThem: Netflix, 4 490 a month. I want to pay less.",
});
const after = await waitFor(async () => (await json(`/account?clerk=${CLERK}`)).deals?.some((d: any) => /yettel/i.test(`${d.other} ${d.what}`)), 120);
const a = await json(`/account?clerk=${CLERK}`);
console.log("  deals:", a.deals.map((d: any) => `${d.id} ${d.what} ${d.other ?? ""} ${d.cost ?? ""} ${d.status}`).join(" | "));
console.log("  memory:", a.memory.join(" | "));
check("call saved deals into Mastra memory", after && a.deals.some((d: any) => /yettel/i.test(`${d.other} ${d.what}`)));
check("call facts in memory", a.memory.some((m: string) => /anna|pay less/i.test(m)));
check("chat continues from the call", a.chat.some((m: any) => m.who === "pariti"));
check("weekly check-in planned (or already fired: 72 s in this test)", !!a.checkIn || log.some((l) => l.includes("weekly check-in for")));
check("bills address shown", /^bills\+[a-z0-9]{8}@pariti\.co$/.test(a.email));

// Memory on the dashboard: forget one deal.
const n = a.deals.length;
await post("/account", { clerk: CLERK, forgetDeal: a.deals[a.deals.length - 1].id });
check("forget a deal", (await json(`/account?clerk=${CLERK}`)).deals.length === n - 1);

// A bill forwarded by email.
const pdf = readFileSync(process.argv[2] ?? join(import.meta.dirname, "..", "docs", "sample-bill.pdf")).toString("base64");
const mime = [
  `From: Anna <anna@example.com>`, `To: ${a.email}`, `Subject: Fwd: Yettel invoice`, `MIME-Version: 1.0`, `Content-Type: multipart/mixed; boundary="b1"`, ``,
  `--b1`, `Content-Type: text/plain; charset=utf-8`, ``, `My phone bill, can you check it?`, ``,
  `--b1`, `Content-Type: application/pdf; name="invoice.pdf"`, `Content-Disposition: attachment; filename="invoice.pdf"`, `Content-Transfer-Encoding: base64`, ``, pdf.replace(/(.{76})/g, "$1\n"), `--b1--`, ``,
].join("\r\n");
const mail = (to: string) => fetch(`${URL_}/email`, { method: "POST", body: mime, headers: { "x-voice-secret": SECRET, "x-to": to } });
check("/email to an unknown address is 404", (await mail("bills+zzzzzzzz@pariti.co")).status === 404);
const got = await (await mail(a.email)).json();
check("/email takes the PDF", got.ok && got.files === 1);
check("the document check ran on it", await waitFor(async () => (await json(`/account?clerk=${CLERK}`)).document, 240));

// The weekly check-in fires (every 72 seconds in this test).
check("weekly check-in fired", await waitFor(() => log.some((l) => l.includes("weekly check-in for")), 150));
check("its message was attempted and skipped cleanly", await waitFor(() => log.join("").includes("whatsapp: not set up on this server"), 60));

check("erase deletes the Clerk user", (await post("/account", { clerk: CLERK, erase: true })).linked === false && (await clerkApi(`/users?external_id=${PHONE}`)).length === 0);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
