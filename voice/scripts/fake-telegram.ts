// Test and demo Pariti on Telegram without a phone or a bot.
//
// Starts the real server (server.ts), posts fake Telegram updates to its webhook POST /telegram (with the
// secret header), and answers every Bot API call itself, printing the exact method and JSON Pariti sends.
// The person is a fresh Telegram user each run (database in voice/.data/harness-tg-db).
//
//   node scripts/fake-telegram.ts                 type messages yourself; /tap <n|title>, /flow <name>, /quit
//   node scripts/fake-telegram.ts demo            /start demo → Yettel → Negotiate → Write to them → Approve
//   node scripts/fake-telegram.ts edit            … → Edit → the change → Approve v2 → a late tap on the old Cancel
//   node scripts/fake-telegram.ts call-result     … → Call them → number → Approve call → a call result with 2 offers
//   node scripts/fake-telegram.ts story           the whole story: … → pick A → approve the yes → Done card
//   node scripts/fake-telegram.ts commands        /help, /deals, /demo off, a voice note, a bill as a PDF
//   node scripts/fake-telegram.ts no-line         Call them where no phone line is set up: said plainly
//   add --hu for a Hungarian Telegram user, --live for real Gemini (node --env-file=.env scripts/fake-telegram.ts --live)
//
// Card pictures: run the site with the same secret (cd web && VOICE_SECRET=dev-secret npx next dev -p 3100).

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { gemini, slowDown } from "./stand-in.ts";

const args = process.argv.slice(2);
const LIVE = args.includes("--live");
const HU = args.includes("--hu");
const RAW = args.includes("--raw");
const scenario = args.find((a) => !a.startsWith("--"));
const PORT = Number(process.env.HARNESS_PORT ?? 8796);
const USER = { id: 123456789, first_name: "Demo", language_code: HU ? "hu" : "en" };

// Never a real bot, a real WhatsApp number or a real phone line.
const DATA_DIR = fileURLToPath(new URL("../.data/harness-tg-db/", import.meta.url));
rmSync(DATA_DIR, { recursive: true, force: true });
Object.assign(process.env, {
  DATA_DIR,
  PORT: String(PORT),
  TELEGRAM_BOT_TOKEN: "123456:FAKE-TOKEN-FOR-THE-HARNESS",
  TELEGRAM_WEBHOOK_SECRET: "harness-secret",
  TELEGRAM_POLL: scenario === "poll" ? "1" : "",
  META_TOKEN: "",
  META_PHONE_ID: "",
  WHATSAPP_POLL: "",
  DEV_URL: "",
  DAILY_API_KEY: "",
  // A pretend phone line: the call goes to the voice agent's /dial, which is answered below. "no-line" clears it.
  SIP_USER: scenario === "no-line" ? "" : "harness-line",
  WEB_URL: process.env.CARDS_URL ?? "http://localhost:3100",
  VOICE_SECRET: process.env.VOICE_SECRET ?? "dev-secret",
});
if (!LIVE) process.env.GEMINI_API_KEY = "stub-not-a-key";
const AGENT = process.env.AGENT_URL ?? "http://127.0.0.1:8788";
const CARD_DIR = fileURLToPath(new URL("../.data/harness-cards-tg/", import.meta.url));
rmSync(CARD_DIR, { recursive: true, force: true });
mkdirSync(CARD_DIR, { recursive: true });

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const dim = (s: string) => (tty ? `\x1b[2m${s}\x1b[0m` : s);
const bold = (s: string) => (tty ? `\x1b[1m${s}\x1b[0m` : s);

// ---- The Bot API, answered here. Every call is printed (the token never: the URL is masked).
type Sent = { message_id: number; text?: string; reply_markup?: any };
const sent: Sent[] = [];
let calls = 0;
let msgId = 100;
let inflight = 0;
let dialRef = "";
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://api.telegram.org/file/")) {
    console.log(`\n${bold("← Pariti")} ${dim(`[file download] GET ${url.replace(/\/bot[^/]+\//, "/bot<token>/")}`)}`);
    return new Response(Buffer.from("%PDF-1.4 harness"), { headers: { "content-type": "application/pdf" } });
  }
  if (url.startsWith("https://api.telegram.org/")) {
    calls++;
    const path = url.replace(/\/bot[^/]+\//, "/bot<token>/");
    const method = path.split("/").pop()!;
    if (init?.body instanceof FormData) {
      // sendPhoto: a card picture
      const photo = init.body.get("photo") as Blob;
      const png = Buffer.from(await photo.arrayBuffer());
      const file = `${CARD_DIR}${String(sent.length + 1).padStart(2, "0")}.png`;
      writeFileSync(file, png);
      console.log(`\n${bold("← Pariti")} ${dim(`[${method}] POST ${path}`)}  chat_id ${init.body.get("chat_id")}, ${(png.length / 1024).toFixed(0)} KB PNG  ${dim(`saved: ${file}`)}`);
      const m = { message_id: ++msgId };
      sent.push(m);
      return Response.json({ ok: true, result: m });
    }
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (method === "getFile") return Response.json({ ok: true, result: { file_id: body.file_id, file_path: `documents/${body.file_id}.bin` } });
    if (method === "getMe") return Response.json({ ok: true, result: { id: 1, is_bot: true, username: "pariti_harness_bot" } });
    if (method === "getUpdates") {
      calls--; // a poll is not something Pariti said
      // Long polling: what is queued after `offset`, or an empty answer after a short wait.
      for (let i = 0; i < 10 && !queue.some((u) => u.update_id >= (body.offset ?? 0)); i++) await new Promise((r) => setTimeout(r, 100));
      return Response.json({ ok: true, result: queue.filter((u) => u.update_id >= (body.offset ?? 0)) });
    }
    show(method, path, body);
    if (method === "sendMessage") {
      const m = { message_id: ++msgId, text: body.text, reply_markup: body.reply_markup };
      sent.push(m);
      return Response.json({ ok: true, result: { ...m, chat: { id: body.chat_id, type: "private" } } });
    }
    return Response.json({ ok: true, result: true });
  }
  if (url.startsWith(`${AGENT}/dial`)) {
    const b = JSON.parse(String(init?.body ?? "{}"));
    dialRef = b.ref;
    console.log(`\n${bold("← Pariti")} ${dim(`[voice agent] POST /dial`)}  ${b.via ?? ""} to ${b.to} in ${b.language}, ref ${b.ref}`);
    return Response.json({ ok: true });
  }
  if (url.startsWith("https://graph.facebook.com") || url.startsWith("https://api.twilio.com")) {
    console.log(`\n${bold("✋ blocked")} ${dim(url.split("?")[0])}`);
    return Response.json({ error: { message: "blocked by the test harness" } }, { status: 403 });
  }
  if (!LIVE && url.includes("generativelanguage.googleapis.com")) return gemini(url, init, HU);
  if (url.startsWith(`http://127.0.0.1:${PORT}`)) return realFetch(input, init);
  inflight++; // the live model, the card site: waited for before the next step
  try {
    return await realFetch(input, init);
  } finally {
    inflight--;
  }
}) as typeof fetch;

function show(method: string, path: string, body: any) {
  console.log(`\n${bold("← Pariti")} ${dim(`[${method}] POST ${path}`)}`);
  if (!RAW && body.text) console.log(String(body.text).replace(/^/gm, "  ┃ "));
  if (!RAW && body.reply_markup?.inline_keyboard?.length)
    console.log("  " + body.reply_markup.inline_keyboard.flat().map((b: any, i: number) => `[${i + 1}. ${b.text}]`).join(" ") + dim("   callback_data: " + body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data).join(", ")));
  console.log(dim(JSON.stringify(body, null, RAW ? 2 : 0)));
}

// ---- Incoming: Telegram updates, posted to the webhook as Telegram would (or, for "poll", handed out by getUpdates).
let updateId = 1000;
const POLL = scenario === "poll";
const queue: { update_id: number }[] = [];
async function post(update: object) {
  if (POLL) return void queue.push({ update_id: ++updateId, ...update });
  const res = await realFetch(`http://127.0.0.1:${PORT}/telegram`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": process.env.TELEGRAM_WEBHOOK_SECRET! },
    body: JSON.stringify({ update_id: ++updateId, ...update }),
  });
  if (!res.ok) console.log(`webhook answered ${res.status}`);
}
const chat = { id: USER.id, type: "private", first_name: USER.first_name };
const message = (extra: object) => ({ message: { message_id: ++msgId, from: USER, chat, date: Math.floor(Date.now() / 1000), ...extra } });
async function say(text: string) {
  console.log(`\n${bold("→ You")} ${dim("[message]")}  ${text}`);
  await post(message({ text }));
}
async function sendFile(kind: "voice" | "document", what: string) {
  console.log(`\n${bold("→ You")} ${dim(`[${kind}]`)}  ${what}`);
  await post(message(kind === "voice" ? { voice: { file_id: "VOICE1", mime_type: "audio/ogg", duration: 3 } } : { document: { file_id: "DOC1", file_name: "bill.pdf", mime_type: "application/pdf" }, caption: what }));
}
// Tap a button of the last message that has a keyboard: by number (1-based) or by the start of its text.
async function tapOn(which: string | number) {
  const m = [...sent].reverse().find((x) => x.reply_markup?.inline_keyboard?.length);
  if (!m) return console.log("No buttons to tap yet.");
  const buttons: any[] = m.reply_markup.inline_keyboard.flat();
  const b = typeof which === "number" ? buttons[which - 1] : buttons.find((x) => x.text.replace(/^\d+\.\s*/, "").toLowerCase().startsWith(String(which).toLowerCase())) ?? buttons[Number(which) - 1];
  if (!b) return console.log(`No button "${which}". Buttons: ${buttons.map((x) => x.text).join(", ")}`);
  console.log(`\n${bold("→ You")} ${dim("[callback_query]")}  tapped “${b.text}” ${dim(b.callback_data)}`);
  await post({ callback_query: { id: `cq${++updateId}`, from: USER, chat_instance: "1", data: b.callback_data, message: { message_id: m.message_id, chat, date: 0, text: m.text, reply_markup: m.reply_markup } } });
}
// The voice agent reports the end of the call: report_outcome with two offers (the negotiator's shape).
async function callEnds() {
  if (!dialRef) return console.log("No call was placed yet.");
  const outcome = {
    reached_person: true,
    summary: "Yettel offered two prices for the same 20 GB plan; they need an answer within a week.",
    offers: [
      { plan: "Same 20 GB", monthly_price: 7490, currency: "HUF", loyalty_months: 0, one_time_cost: 0, changes: "Nothing else changes; cancel any time", in_writing: true },
      { plan: "Same 20 GB", monthly_price: 6990, currency: "HUF", loyalty_months: 12, one_time_cost: 0, changes: "12-month loyalty contract", in_writing: true },
    ],
    blocker: "none",
  };
  console.log(`\n${bold("→ Voice agent")} ${dim("[POST /voice/tool report_outcome]")}  ${JSON.stringify(outcome)}`);
  const res = await realFetch(`http://127.0.0.1:${PORT}/voice/tool`, { method: "POST", headers: { "content-type": "application/json", "x-voice-secret": process.env.VOICE_SECRET! }, body: JSON.stringify({ ref: dialRef, name: "report_outcome", args: outcome }) });
  console.log(dim(`  /voice/tool answered ${res.status}`));
}

// Wait until the bot has answered and been quiet for a moment (live: up to 2 minutes for the model).
async function settle(quiet = LIVE ? 3000 : 700, from = calls) {
  const deadline = Date.now() + (LIVE ? 120_000 : 15_000);
  while ((LIVE || inflight > 0) && calls === from && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
  let n = calls;
  let still = 0;
  while ((still < quiet || inflight > 0) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
    still = calls === n && inflight === 0 ? still + 100 : 0;
    n = calls;
  }
}
const step = async (f: () => Promise<unknown>) => {
  const from = calls;
  await f();
  await settle(undefined, from);
};

// ---- Run
await import("../server.ts");
await new Promise((r) => setTimeout(r, 300));
// The webhook refuses anything without Telegram's secret header.
for (const h of [{}, { "x-telegram-bot-api-secret-token": "wrong" }] as Record<string, string>[]) {
  const r = await realFetch(`http://127.0.0.1:${PORT}/telegram`, { method: "POST", headers: { "content-type": "application/json", ...h }, body: "{}" });
  console.log(dim(`webhook ${"x-telegram-bot-api-secret-token" in h ? "with a wrong secret" : "without the secret"}: ${r.status}`));
}
console.log(dim(`fake Telegram → http://127.0.0.1:${PORT}/telegram · user ${USER.id} (tg:${USER.id}, ${USER.language_code}) · model: ${LIVE ? "Gemini (live)" : "scripted stand-in"} · data: ${DATA_DIR}`));

const flows: Record<string, () => Promise<void>> = {
  async demo() {
    await step(() => say("/start demo"));
    await step(() => tapOn("Yettel"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(2)); // Write to them
    await step(() => tapOn(1)); // Approve
  },
  async edit() {
    await step(() => say("/start demo"));
    await step(() => tapOn("Yettel"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(2)); // Write to them
    const v1 = [...sent].reverse().find((x) => x.reply_markup?.inline_keyboard?.length)!;
    await step(() => tapOn(2)); // Edit
    await step(() => say(HU ? "Írd bele, hogy 6 éve vagyok ügyfél." : "Say I've been a customer for 6 years."));
    await step(() => tapOn(1)); // Approve v2
    console.log(dim("\n— the Cancel button of the first draft, tapped late (its keyboard was removed; a stale client could still send it):"));
    sent.push(v1);
    await step(() => tapOn(3));
  },
  async "call-result"() {
    await step(() => say("/start demo"));
    await step(() => tapOn("Yettel"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(1)); // Call them
    await step(() => say("+36 1 000 0000"));
    await step(() => tapOn(1)); // Approve call
    await step(() => callEnds());
  },
  async story() {
    await flows["call-result"]();
    await step(() => tapOn(1)); // A
    await step(() => tapOn(1)); // Approve the yes
  },
  async commands() {
    await step(() => say("/help"));
    await step(() => say("/demo"));
    await step(() => say("/deals"));
    await step(() => say("/demo off"));
    await step(() => sendFile("document", "my internet bill"));
    await step(() => sendFile("voice", "a voice note"));
  },
  async "no-line"() {
    await step(() => say("/start demo"));
    await step(() => tapOn("Yettel"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(1)); // Call them: no phone line here
  },
  // TELEGRAM_POLL=1: the server polls getUpdates (answered above) instead of receiving the webhook.
  async poll() {
    await step(() => say("/start demo"));
    await step(() => tapOn("Yettel"));
    await step(() => tapOn(1)); // Negotiate
  },
  async busy() {
    await step(() => say("/start demo"));
    await step(() => tapOn("n8n"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(2)); // Write to them
    slowDown();
    console.log(dim("\n— the agent is busy for 3 s with a new message; the Approve tap comes in meanwhile:"));
    const draft = [...sent].reverse().find((x) => x.reply_markup?.inline_keyboard?.length)!;
    await say("And what about my Make.com subscription?");
    await new Promise((r) => setTimeout(r, 300));
    sent.push(draft);
    await tapOn(1);
    await settle(3500);
  },
};

if (scenario && flows[scenario]) {
  await flows[scenario]();
  if (LIVE) await settle(20_000, calls - 1);
  process.exit(0);
} else {
  if (scenario) console.log(`Unknown scenario "${scenario}". Try: ${Object.keys(flows).join(", ")}`);
  console.log(`Type a message (/start demo, /deals …), or: /tap <n|title>, /flow <${Object.keys(flows).join("|")}>, /quit`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  for await (const line of rl) {
    const l = line.trim();
    if (l === "/quit") process.exit(0);
    else if (l.startsWith("/tap ")) await step(() => tapOn(/^\d+$/.test(l.slice(5)) ? Number(l.slice(5)) : l.slice(5)));
    else if (l.startsWith("/flow ") && flows[l.slice(6)]) await flows[l.slice(6)]();
    else if (l) await step(() => say(l));
  }
}
