// Test and demo Pariti's WhatsApp side without a phone.
//
// Starts the real server (server.ts) on a local port, posts fake Meta webhooks to it (text, button taps,
// list picks), and prints the exact JSON the bot would send to Meta instead of sending it.
// The person is the seeded DEMO person (scripts/seed-demo.ts); chats go to voice/.data/fake-meta-chats.json.
//
//   node scripts/fake-meta.ts                 type messages yourself (see "help")
//   node scripts/fake-meta.ts demo            deals → pick Yettel → Negotiate → Write to them → Approve
//   node scripts/fake-meta.ts edit            … → Edit → the change → Approve v2 → Cancel an old button
//   node scripts/fake-meta.ts call            … → Negotiate → Call them → the number → call card → Approve call
//   node scripts/fake-meta.ts call-result     … → Approve call → they allow the call → a call result with 2 offers → offers card
//   node scripts/fake-meta.ts story           the whole story: … → offers card → pick A → approve the yes → Done card
//
// Card pictures: run the site with the same secret (cd web && VOICE_SECRET=dev-secret npx next dev -p 3100).
// The harness asks it for each card and saves every picture it would upload to Meta in voice/.data/harness-cards/.
// CARDS_URL points elsewhere; without the site the bot carries on with text, as it would in production.
//   node scripts/fake-meta.ts busy            a tap on Approve while the agent is busy still works
//   node scripts/fake-meta.ts text            the same flow on a channel without buttons (Twilio): numbered text
//   add --new for a first-time person (no seeded data: onboarding), --hu for Hungarian, --raw for full JSON only, --live to use real Gemini (node --env-file=.env scripts/fake-meta.ts --live)
//
// Without --live the model is a scripted stand-in, so runs are free, fast and the same every time.

import { createHmac } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { rmSync } from "node:fs";
import { DEMO_NUMBER, seed } from "./seed-demo.ts";

const args = process.argv.slice(2);
const LIVE = args.includes("--live");
const HU = args.includes("--hu");
const RAW = args.includes("--raw");
const NEW = args.includes("--new"); // a first-time person: no seeded profile, deals or chat (onboarding)
const scenario = args.find((a) => !a.startsWith("--"));
const PORT = Number(process.env.HARNESS_PORT ?? 8799);

// Never the real chats, never the real Meta number.
// A fresh database for every run (agent.ts keeps people, deals and follow-ups in DATA_DIR/pariti.db).
const DATA_DIR = fileURLToPath(new URL("../.data/harness-db/", import.meta.url));
rmSync(DATA_DIR, { recursive: true, force: true });
process.env.DATA_DIR = DATA_DIR;
process.env.DEV_URL = ""; // never forward anything to the dev server
process.env.DEMO_COMMAND = "1";
process.env.PORT = String(PORT);
process.env.META_PHONE_ID = "FAKE_PHONE_ID";
process.env.META_TOKEN = "fake-token";
process.env.META_APP_SECRET = "fake-app-secret"; // the server takes only signed webhooks; this harness signs its own
process.env.WHATSAPP_POLL = ""; // never read or answer real Twilio WhatsApp messages from a test run
process.env.WEB_URL = process.env.CARDS_URL ?? "http://localhost:3100"; // where cards are drawn
process.env.VOICE_SECRET ??= "dev-secret";
const AGENT = process.env.AGENT_URL ?? "http://127.0.0.1:8788";
const CARD_DIR = fileURLToPath(new URL("../.data/harness-cards/", import.meta.url));
mkdirSync(CARD_DIR, { recursive: true });
let dialRef = "";
if (!LIVE) process.env.GEMINI_API_KEY = "stub-not-a-key";

// ---- Outgoing: every call to graph.facebook.com is printed and answered here.
const outbox: any[] = [];
let uploads = 0;
let thinking = 0; // requests in flight to the model or the card site
const realFetch = globalThis.fetch;
const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const dim = (s: string) => (tty ? `\x1b[2m${s}\x1b[0m` : s);
const bold = (s: string) => (tty ? `\x1b[1m${s}\x1b[0m` : s);
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://graph.facebook.com") && init?.body instanceof FormData) {
    // A card picture uploaded to Meta: keep it, answer with a media id.
    const file = init.body.get("file") as Blob;
    const png = Buffer.from(await file.arrayBuffer());
    const path = `${CARD_DIR}${String(++uploads).padStart(2, "0")}.png`;
    writeFileSync(path, png);
    console.log(`\n${bold("← Pariti")} ${dim(`[upload media] POST /FAKE_PHONE_ID/media`)}  ${(png.length / 1024).toFixed(0)} KB PNG → MEDIA_${uploads}  ${dim(`saved: ${path}`)}`);
    return Response.json({ id: `MEDIA_${uploads}` });
  }
  if (url.startsWith("https://api.twilio.com")) {
    // A test run never sends SMS, WhatsApp or calls through Twilio.
    console.log(`\n${bold("✋ blocked")} ${dim(`Twilio ${init?.method ?? "GET"} ${url.replace(/AC[0-9a-f]{32}/, "AC…")}`)}`);
    return Response.json({ message: "blocked by the test harness" }, { status: 403 });
  }
  if (url.startsWith(`${AGENT}/dial`)) {
    // The voice agent (voice/agent/bot.py) placing the call: not run here.
    const b = JSON.parse(String(init?.body ?? "{}"));
    dialRef = b.ref;
    console.log(`\n${bold("← Pariti")} ${dim(`[voice agent] POST /dial`)}  to ${b.to} in ${b.language}, ref ${b.ref}`);
    return Response.json({ ok: true });
  }
  if (url.startsWith("https://graph.facebook.com")) {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (!body) console.log(`\n${bold("← Pariti")} ${dim(`[GET] ${url.replace(/^https:\/\/graph\.facebook\.com(\/v[\d.]+)?/, "")}`)}`);
    if (body) {
      outbox.push(body);
      show(body);
    }
    return Response.json({ messaging_product: "whatsapp", contacts: [{ wa_id: DEMO_NUMBER }], messages: [{ id: `wamid.OUT${outbox.length}` }] });
  }
  if (!LIVE && url.includes("generativelanguage.googleapis.com")) {
    const req = JSON.parse(String(init?.body ?? "{}"));
    // Memory recall asks for embeddings: any fixed vector will do for the stand-in.
    if (/:batchEmbedContents/.test(url)) return Response.json({ embeddings: (req.requests ?? [{}]).map(() => ({ values: Array(768).fill(0.01) })) });
    if (/:embedContent/.test(url)) return Response.json({ embedding: { values: Array(768).fill(0.01) } });
    const out = await stubModel(req);
    if (/:streamGenerateContent/.test(url))
      return new Response(`data: ${JSON.stringify({ ...out, usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } })}\n\n`, { headers: { "content-type": "text/event-stream" } });
    return Response.json({ ...out, usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } });
  }
  // Anything else (the live model, the card site): the harness waits for it before the next step.
  if (url.startsWith(`http://127.0.0.1:${PORT}`)) return realFetch(input, init);
  thinking++;
  try {
    return await realFetch(input, init);
  } finally {
    thinking--;
  }
}) as typeof fetch;

function show(body: any) {
  const head = body.type === "interactive" ? `interactive/${body.interactive?.type}` : body.type;
  console.log(`\n${bold("← Pariti")} ${dim(`[${head}] POST /FAKE_PHONE_ID/messages`)}`);
  if (!RAW && body.type === "text") console.log(body.text.body.replace(/^/gm, "  "));
  if (!RAW && body.type === "image") console.log(`  🖼  card picture ${body.image.id}`);
  if (!RAW && body.type === "interactive") {
    const i = body.interactive;
    if (i.header?.text) console.log(`  ┃ ${bold(i.header.text)}`);
    console.log(i.body.text.replace(/^/gm, "  ┃ "));
    if (i.footer) console.log(dim(`  ┃ ${i.footer.text}`));
    if (i.type === "button") console.log("  " + i.action.buttons.map((b: any, n: number) => `[${n + 1}. ${b.reply.title}]`).join(" ") + dim("   ids: " + i.action.buttons.map((b: any) => b.reply.id).join(", ")));
    if (i.type === "list") {
      console.log(`  [☰ ${i.action.button}]`);
      let n = 0;
      for (const s of i.action.sections) for (const r of s.rows) console.log(`    ${++n}. ${r.title}${r.description ? dim(" — " + r.description) : ""} ${dim(r.id)}`);
    }
  }
  if (RAW || body.type === "interactive") console.log(dim(JSON.stringify(body, null, RAW ? 2 : 0)));
}

// ---- Incoming: fake Meta webhooks, signed like Meta signs them when META_APP_SECRET is set.
let seq = 0;
async function post(message: Record<string, unknown>) {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "FAKE_WABA", changes: [{ field: "messages", value: {
      messaging_product: "whatsapp",
      metadata: { display_phone_number: "15556530920", phone_number_id: "FAKE_PHONE_ID" },
      contacts: [{ profile: { name: "Demo Dóra" }, wa_id: DEMO_NUMBER }],
      messages: [{ from: DEMO_NUMBER, id: `wamid.IN${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), ...message }],
    } }] }],
  });
  const secret = process.env.META_APP_SECRET;
  const sig = secret ? "sha256=" + createHmac("sha256", secret).update(body).digest("hex") : "";
  const res = await realFetch(`http://127.0.0.1:${PORT}/meta`, { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": sig }, body });
  if (!res.ok) console.log(`webhook answered ${res.status}`);
}
// The other side taps "allow" on "may Pariti call you?".
async function theyAllow(number: string) {
  console.log(`\n${bold("→ Them")} ${dim("[call_permission_reply]")}  +${number} taps “Allow”`);
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "FAKE_WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "FAKE_PHONE_ID" }, messages: [{ from: number, id: `wamid.IN${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "interactive", interactive: { type: "call_permission_reply", call_permission_reply: { response: "accept" } } }] } }] }] });
  const secret = process.env.META_APP_SECRET;
  const sig = secret ? "sha256=" + createHmac("sha256", secret).update(body).digest("hex") : "";
  await realFetch(`http://127.0.0.1:${PORT}/meta`, { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": sig }, body });
}
// What the voice agent sends when the call ends: report_outcome, here with two offers (made up for the demo).
export const FAKE_OUTCOME = {
  reached_person: true,
  summary: "Yettel offered two prices for the same 20 GB plan; they need an answer within a week.",
  quoted_price: 7490,
  currency: "HUF",
  // The negotiator's offer shape (voice/negotiator.ts NEGOTIATION_OUTCOME).
  offers: [
    { plan: "Same 20 GB", monthly_price: 7490, currency: "HUF", loyalty_months: 0, one_time_cost: 0, changes: "Nothing else changes; cancel any time", valid_until: "12 December 2026", in_writing: true },
    { plan: "Same 20 GB", monthly_price: 6990, currency: "HUF", loyalty_months: 12, one_time_cost: 0, changes: "12-month loyalty contract", valid_until: "12 December 2026", in_writing: true },
  ],
  blocker: "none",
};
async function callEnds(outcome: object = FAKE_OUTCOME) {
  if (!dialRef) return console.log("No call was placed yet.");
  console.log(`\n${bold("→ Voice agent")} ${dim("[POST /voice/tool report_outcome]")}  ${JSON.stringify(outcome)}`);
  const res = await realFetch(`http://127.0.0.1:${PORT}/voice/tool`, { method: "POST", headers: { "content-type": "application/json", "x-voice-secret": process.env.VOICE_SECRET! }, body: JSON.stringify({ ref: dialRef, name: "report_outcome", args: outcome }) });
  console.log(dim(`  /voice/tool answered ${res.status} ${await res.text()}`));
}

const lastInteractive = () => [...outbox].reverse().find((b) => b.type === "interactive")?.interactive;

async function say(text: string) {
  console.log(`\n${bold("→ You")} ${dim("[text]")}  ${text}`);
  await post({ type: "text", text: { body: text } });
}
// Tap a button or list row of the last interactive message: by number (1-based) or by the start of its title.
async function tapOn(which: string | number) {
  const i = lastInteractive();
  if (!i) return console.log("No buttons or list to tap yet.");
  const opts: any[] = i.type === "button" ? i.action.buttons.map((b: any) => b.reply) : i.action.sections.flatMap((s: any) => s.rows);
  const o = typeof which === "number" ? opts[which - 1] : opts.find((x) => x.title.toLowerCase().startsWith(String(which).toLowerCase())) ?? opts[Number(which) - 1];
  if (!o) return console.log(`No choice "${which}". Choices: ${opts.map((x) => x.title).join(", ")}`);
  console.log(`\n${bold("→ You")} ${dim(`[${i.type === "button" ? "button_reply" : "list_reply"}]`)}  tapped “${o.title}” ${dim(o.id)}`);
  const reply = i.type === "button" ? { type: "button_reply", button_reply: { id: o.id, title: o.title } } : { type: "list_reply", list_reply: { id: o.id, title: o.title, description: o.description } };
  await post({ type: "interactive", context: { from: "15556530920", id: `wamid.OUT${outbox.length}` }, interactive: reply });
}

// Wait until the bot has answered (live: up to 2 minutes for the model) and then been quiet for a moment.
async function settle(quiet = LIVE ? 3000 : 700, from = outbox.length) {
  const deadline = Date.now() + (LIVE ? 120_000 : 10_000);
  while ((LIVE || thinking > 0) && outbox.length === from && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
  let n = outbox.length;
  let still = 0;
  while ((still < quiet || thinking > 0) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
    still = outbox.length === n && thinking === 0 ? still + 100 : 0;
    n = outbox.length;
  }
}

// ---- The scripted stand-in for Gemini. It only knows the demo flows.
const DRAFTS: Record<string, { text: string; en?: string }> = {
  Yettel: {
    text: "Tisztelt Yettel Ügyfélszolgálat!\n\nA hűségidőm lejárt, és havonta 9 990 Ft-ot fizetek a mobilcsomagomért. Szeretnék maradni, de új ügyfélként ugyanezt olcsóbban kapnám meg. Kérem, ajánljanak kedvezőbb díjat a jelenlegi csomagomra.\n\nKöszönöm,\nDemo Dóra",
    en: "Dear Yettel Customer Service, my loyalty period has ended and I pay 9 990 Ft a month for my mobile plan. I'd like to stay, but as a new customer I would get the same for less. Please offer me a better price on my current plan. Thank you, Demo Dóra",
  },
  n8n: { text: "Hi n8n team,\n\nOur team plan renews on 28 December at €50 a month. We'd like to stay, but only at up to €40 a month. Can you offer that, or a smaller plan that fits our use?\n\nThanks,\nDemo Dóra" },
};
// The demo's change, worked into the text the way the real model is asked to (no PS).
const CHANGES: Record<string, { find: string; hu: string; en: string }> = {
  "customer for 6 years": { find: "A hűségidőm lejárt,", hu: "Hat éve vagyok az ügyfeletek, a hűségidőm lejárt,", en: "I have been your customer for six years, my loyalty period has ended" },
};
let slowNext = false;
async function stubModel(req: any) {
  const contents: any[] = req.contents ?? [];
  const last = contents.at(-1);
  const said = (last?.parts ?? []).map((p: any) => p.text ?? "").join("");
  const reply = (parts: any[]) => ({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }] });
  const call = (name: string, a: object) => ({ functionCall: { name, args: a } });
  const hu = /Írj nekik|Tárgyald le|Hungarian/.test(said) || HU;
  const tag = hu ? "(modell-csonk)" : "(stub model)";
  if (slowNext) {
    slowNext = false;
    await new Promise((r) => setTimeout(r, 3000));
  }
  const fr = (last?.parts ?? []).find((p: any) => p.functionResponse)?.functionResponse;
  if (fr) {
    const monthly = /in 720 hours|2027|2026/.test(JSON.stringify(fr)) && /Check that the next bill/.test(JSON.stringify(contents.at(-2) ?? {}));
    const msg = monthly ? (hu ? "Egy hónap múlva megnézem, hogy a számlán már az új ár szerepel-e." : "I'll check in a month that your bill shows the new price.") : hu ? "Holnap rákérdezek, válaszoltak-e." : "I'll check tomorrow whether they answered.";
    return reply([{ text: fr.name === "follow_up" ? `${tag} ${msg}` : "" }]);
  }
  const deal = /deal #(\d+)/.exec(said)?.[1];
  if (said.startsWith("[Tapped “") && /Write to them|Írj nekik/.test(said)) {
    const other = /deal #\d+ \([^,]+, ([^)]+)\)/.exec(said)?.[1] ?? "";
    const d = DRAFTS[other] ?? { text: `Hello ${other || "there"},\n\nI'd like to review the price of my plan before it continues. Can you offer a better rate?\n\nThanks,\nDemo Dóra` };
    return reply([
      { text: `${tag} ${hu ? "A hűségidő lejárt, ez a legjobb pillanat: kérjük az új ügyfeles árat. Itt a levél, nézd át." : "Your loyalty period is over, so this is the moment: ask for the price new customers get. Here's the message, have a look."}` },
      call("approve_draft", { deal_id: Number(deal), text: d.text, ...(d.en && !hu ? { translation: d.en } : {}) }),
    ]);
  }
  if (said.startsWith("[They tapped Edit")) {
    const original = said.split("):\n")[1]?.split("\n\nTheir change:")[0] ?? "";
    const change = /Their change: ([\s\S]*?)\nRewrite/.exec(said)?.[1] ?? "";
    const known = Object.entries(CHANGES).find(([k]) => change.toLowerCase().includes(k) || change.includes("6 éve"))?.[1];
    const text = known ? original.replace(known.find, known.hu) : original;
    const en = DRAFTS.Yettel.en!.replace("my loyalty period has ended", known?.en ?? "my loyalty period has ended");
    return reply([call("approve_draft", { deal_id: Number(deal), text, ...(hu ? {} : { translation: en }) })]);
  }
  if (said.startsWith("[They picked offer")) {
    const amount = /offer [A-C]: ([\d\s ]+Ft)/.exec(said)?.[1]?.trim() ?? "";
    return reply([
      call("approve_draft", {
        deal_id: Number(deal),
        text: `Tisztelt Yettel Ügyfélszolgálat!\n\nKöszönöm a telefonos ajánlatot. Elfogadom a havi ${amount} díjat ugyanarra a 20 GB-os csomagra, hűségidő nélkül. Kérem, küldjék el írásban a visszaigazolást.\n\nKöszönöm,\nDemo Dóra`,
        ...(hu ? {} : { translation: `Dear Yettel Customer Service, thank you for the offer on the phone. I accept the monthly price of ${amount} for the same 20 GB plan, with no commitment. Please confirm it in writing. Thank you, Demo Dóra` }),
      }),
    ]);
  }
  if (said.startsWith("[They approved accepting")) return reply([call("follow_up", { deal_id: Number(deal), in_hours: 24 * 30, why: "Check that the next bill shows the new price." })]);
  if (said.startsWith("[They approved draft")) return reply([call("follow_up", { deal_id: Number(deal), in_hours: 24, why: "Check whether they answered the approved message." })]);
  if (said.startsWith("[The person approved the call")) return reply([{ text: `${tag} ${hu ? "Elküldtem nekik WhatsAppon a kérést, hogy felhívhassuk őket. Amint elfogadják, indul a hívás, és utána szólok." : "I've asked them on WhatsApp for permission to call. As soon as they tap allow, the call starts, and I'll tell you how it went."}` }]);
  if (said.startsWith("[")) return reply([{ text: `${tag} ${said.slice(0, 120)}` }]);
  return reply([{ text: `${tag} You wrote: ${said.slice(0, 200)}` }]);
}

// ---- Run
const { whatsapp } = await import("../whatsapp.ts");
await import("../server.ts");
if (!NEW) await seed(HU ? "Hungarian" : "English");
await new Promise((r) => setTimeout(r, 300));
console.log(dim(`fake Meta → http://127.0.0.1:${PORT}/meta · person +${DEMO_NUMBER} (${NEW ? "NEW, no data" : "DEMO DATA"}) · model: ${LIVE ? "Gemini (live)" : "scripted stand-in"} · data: ${DATA_DIR}`));

const step = async (f: () => Promise<unknown>) => {
  const from = outbox.length;
  await f();
  await settle(undefined, from);
};
const flows: Record<string, () => Promise<void>> = {
  async demo() {
    await step(() => say("deals"));
    await step(() => tapOn("Yettel"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(2)); // Write to them
    await step(() => tapOn(1)); // Approve
  },
  async call() {
    await step(() => say("deals"));
    await step(() => tapOn("Yettel"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(1)); // Call them: no number on the deal yet
    await step(() => say("+36 1 000 0000"));
    await step(() => tapOn(1)); // Approve call
  },
  async "call-result"() {
    await flows.call();
    await step(() => theyAllow("3610000000"));
    await step(() => callEnds());
  },
  async story() {
    await flows["call-result"]();
    await step(() => tapOn(1)); // A
    await step(() => tapOn(1)); // Approve the yes
  },
  async "demo-command"() {
    // "demo" (on unless DEMO_COMMAND=0) loads the five DEMO deals into the person's own list, "demo off" removes only them.
    await step(() => say("demo off"));
    await step(() => say("demo"));
  },
  async edit() {
    await step(() => say("deals"));
    await step(() => tapOn("Yettel"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(2)); // Write to them
    const v1 = lastInteractive();
    await step(() => tapOn(2)); // Edit
    await step(() => say(HU ? "Írd bele, hogy 6 éve vagyok ügyfél." : "Say I've been a customer for 6 years."));
    await step(() => tapOn(1)); // Approve v2
    console.log(dim("\n— the Cancel button of the first draft, tapped late (single use, replaced by v2):"));
    outbox.push({ type: "interactive", interactive: v1 }); // put v1 back as "last" so we can tap it
    await step(() => tapOn(3));
  },
  async busy() {
    await step(() => say("deals"));
    await step(() => tapOn("n8n"));
    await step(() => tapOn(1)); // Negotiate
    await step(() => tapOn(2)); // Write to them → draft with Approve
    const draft = lastInteractive();
    slowNext = true;
    console.log(dim("\n— the agent is now busy for 3 s with a new message; the Approve tap comes in meanwhile:"));
    await say("And what about my Make.com subscription?");
    await new Promise((r) => setTimeout(r, 300));
    outbox.push({ type: "interactive", interactive: draft });
    await tapOn(1);
    await settle(LIVE ? 6000 : 3500);
  },
  async text() {
    // The Twilio path: a plain sender without buttons. Messages print as WhatsApp text.
    const plain = async (to: string, body: string) => console.log(`\n${bold("← Pariti")} ${dim("[Twilio text]")}\n${body.replace(/^/gm, "  ")}`);
    const send = (body: string) => (console.log(`\n${bold("→ You")}  ${body}`), whatsapp({ From: DEMO_NUMBER, Body: body, NumMedia: "0" }, plain));
    await send("deals");
    await send("1"); // Yettel
    await send("1"); // Negotiate
    await send("2"); // Write to them
    await send("1"); // Approve
  },
};

if (scenario && flows[scenario]) {
  await flows[scenario]();
  if (LIVE) await settle(20_000, outbox.length - 1); // let the model's last words arrive
  process.exit(0);
} else {
  if (scenario) console.log(`Unknown scenario "${scenario}". Try: ${Object.keys(flows).join(", ")}`);
  console.log(`Type a message, or: /tap <n|title>, /flow <${Object.keys(flows).join("|")}>, /quit`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  for await (const line of rl) {
    const l = line.trim();
    if (l === "/quit") process.exit(0);
    else if (l.startsWith("/tap ")) await step(() => tapOn(/^\d+$/.test(l.slice(5)) ? Number(l.slice(5)) : l.slice(5)));
    else if (l.startsWith("/flow ") && flows[l.slice(6)]) await flows[l.slice(6)]();
    else if (l) await step(() => say(l));
  }
}
