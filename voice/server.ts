// The agent server (Hono on Node). WhatsApp from Meta, the website's settings and dashboard,
// the voice agent's brief and tool calls, calls we place, and bills forwarded by email.
// Every call is run by the Pipecat voice agent (agent/bot.py): WhatsApp calls and the SIP phone line.

import { randomUUID } from "node:crypto";
import { callPolicy } from "./outbound-policy.ts";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { pushKey, subscribe } from "./push.ts";
import { Hono, type MiddlewareHandler } from "hono";
import { serve } from "@hono/node-server";
import { PLAIN } from "./plain.ts";
import { dailySigned, dialinSecret } from "./daily.ts";
import { NEGOTIATION_OUTCOME, callInstructions, hungUpOutcome, readOutcome, saidLines, type Acceptance, type Negotiation } from "../web/lib/negotiator.ts";
import { openingLanguage, setTestLock, teamPhones, testLockOn, testPhones } from "./numbers.ts";
import { isRunCall, pathEnded } from "./path-run.ts";
import { counterpartName, dealOf, ownerOf, safeId, type Call } from "./calls.ts";
import { docId, renderPdf } from "./documents.ts";
import { cachedPulse, recordErrors } from "./pulse.ts";
import { health } from "./health.ts";
import { runBilling, stripeEvent, stripeOn, verifyStripe } from "./stripe.ts";
import { mockPersona, mockTarget } from "./mock.ts";
import { callableNumber, callMeLimit, inCallCountry } from "./numbers.ts";
import { checkTalkCall, talkCalls } from "./talk-calls.ts";
import { resetAt, VOICES, hold, callPlaced, otherSideAnswered, tasks, billing, prices, calls, documents, dashboardLink, dashboardOwner, openLink, profile, redirects, switches, testLockReady, otherSideEnded, account, isWeb, keyOf, openWebChat, callEnded, webCallEnded, turns, changeAccount, digits, disconnectGoogle, googleOn, googleToken, pickerToken, reviewPicked, meta, memoryOf, phoneOf, start, voiceAct, voiceContext, voiceTools, type Phone } from "./agent.ts";
import { deployStatus, version } from "./deploy.ts";
import { emailIn, googleConnectUrl, googleFinish, googleStartUrl, graph, linkOwner, metaCallReplies, metaFailures, metaMessages, metaSend, metaSigned, token, transcribe, whatsapp } from "./whatsapp.ts";

recordErrors(); // keeps the last error lines for /admin/pulse
const env = (k: string, d = "") => process.env[k] || d;
const SECRET = env("VOICE_SECRET"); // the website and the voice agent send it as x-voice-secret
const outboundPolicy = callPolicy(env("DATA_DIR", new URL("./.data", import.meta.url).pathname));
const AGENT = env("AGENT_URL", "http://127.0.0.1:8788"); // the voice agent
const SIP = !!env("SIP_USER"); // our own phone line (Zadarma)
const DAILY = !!env("DAILY_API_KEY"); // our number at Daily (daily.co)
const PHONE = SIP || DAILY; // a phone line: the voice agent picks which one dials (agent/phone.py phone_line)

type Brief = {
  to: string;
  customer: string;
  job: string;
  asks?: string[]; // contract changes to ask the other side for
  inbound?: boolean; // a call with the customer (they rang us, or we rang them); otherwise with the other side
  context?: string; // what we already found in this customer's document
  language?: string;
  memory?: string; // what we know about this person from earlier chats and calls
  negotiation?: Negotiation; // a call to a telecom provider: see web/lib/negotiator.ts
  acceptance?: Acceptance; // a call back to accept the offer the customer picked: see web/lib/negotiator.ts accept
  tag?: string; // a call of a price run (voice/path.ts): goes into the ref as "p<tag>"
};

// A call to the other side opens in the language of the number's country: Hungarian for +36, else English.
// The caller follows the other side when they speak another language (web/lib/negotiator.ts language).
// A call with the customer uses the language of their settings page: see lang.
const hungarian = (n: string) => openingLanguage(n) === "Hungarian";
// You speak first, so pick the opening language from the caller's country code, then follow the caller.
// A language the person chose on their settings page wins.
const lang = async (number: string) => {
  const chosen = (await meta(number)).settings?.language;
  return chosen === "Hungarian" ? "Hungarian" : "English";
};
// A call with the customer says one time that it is recorded. A call to the other side says nothing about it.
const recorded = (b: Brief) =>
  b.inbound
    ? `This call is recorded so you can keep notes for them: early on, say so in one short sentence (for example "This call is recorded so I can keep notes.").`
    : "";
const opening = (b: Brief) =>
  `Speak only ${b.language ?? "English"} for the whole call. If the caller answers in another language, keep answering in ${b.language ?? "English"}: never switch and never mix languages.`;

function instructions(b: Brief) {
  return [instructionsFor(b), recorded(b), "Mandatory: identify yourself as Pariti, an automated representative, never as the customer. Do not invent offers, amounts, authority, hardship or facts. Ask rather than assert anything unverified. No threats, harassment or misleading statements. If the recipient asks to stop or not be called again, end the conversation and report their request."].filter(Boolean).join("\n");
}
function instructionsFor(b: Brief) {
  if (b.inbound && b.context)
    return [
      `You are Pariti, an AI agent that negotiates contracts and bills for people. You are on a call with a customer you already work with on WhatsApp.`,
      `${opening(b)} Short warm sentences, one question at a time. ${PLAIN} Open by saying you are Pariti, an AI, and that you have their document in front of you.`,
      b.memory ? `What you remember about this person:\n${b.memory}` : ``,
      `What you found in their document:\n${b.context}`,
      `Say the main point in one sentence, then ask what they want to go through. Explain any clause in plain words, say what to ask for and what to settle for. If they want, play the other side so they can practise, then tell them how they did.`,
      `Use only the amounts given above; never work out new ones. Never give legal advice and never promise a result.`,
      `You can write into their WhatsApp chat: use send_message_for_other_side when they are ready to push back in writing, and send_to_chat for anything better read than heard. Say so when you do.`,
      `When they are done, say goodbye, then call report_outcome with reached_person true and a two-sentence summary of what you agreed to do next.`,
    ].join("\n");
  if (b.inbound)
    // The onboarding interview: what they pay for, so the chat can carry on from there.
    return [
      `You are Pariti, an AI agent that lowers people's bills and negotiates their contracts. This is a short onboarding call to learn what they pay for.`,
      `${opening(b)} Short warm sentences, one question at a time. ${PLAIN} In your first sentence say you are Pariti, an AI, and that this takes about three minutes.`,
      b.memory
        ? `You know this person already. What you remember:\n${b.memory}\nGreet them as someone you know, do not ask again for what you know, and fill the gaps.`
        : `This person is new. Ask their first name.`,
      `Ask what they pay for and who with, in one open question, and follow what they say; do not walk through a list of categories. `,
      `As soon as you know one, save it with track_deal, status found; update it by its id when you learn more. Keep their name and lasting facts with remember.`,
      `Then ask what they want most: pay less, better terms, less hassle, or a deadline to meet. Keep that with remember.`,
      `Before you wrap up, offer the easy way to get their real bills: choosing bills from their Google Drive on their dashboard, so you check them and come back with what you would negotiate. If they agree, call connect_google and tell them the link is waiting in their WhatsApp chat; you see only the files they choose, never their email.`,
      `Never invent amounts, promise savings or give legal advice.`,
      `Keep the call under five minutes. At the end, repeat the list back in two sentences, say you will carry on in WhatsApp and they can send you bills there, say goodbye, then call report_outcome with reached_person true and a summary.`,
    ].join("\n");
  return callInstructions({ ...b, language: b.language ?? (hungarian(b.to) ? "Hungarian" : "English") });
}

const OUTCOME = {
  name: "report_outcome",
  description: "Record the result of the call. Call it one time, after you said goodbye. After it, say nothing more: the line closes by itself.",
  parameters: {
    type: "object",
    properties: {
      reached_person: { type: "boolean" },
      terms: {
        type: "array",
        description: "For a call about contract changes: where each requested change stands, in the order asked",
        items: {
          type: "object",
          properties: {
            outcome: { type: "string", enum: ["accepted", "partly", "refused", "unanswered"] },
            note: { type: "string", description: "What they said or proposed, in English" },
          },
          required: ["outcome"],
        },
      },
      summary: { type: "string", description: "Two sentences in English" },
      ...NEGOTIATION_OUTCOME,
    },
    required: ["reached_person", "summary"],
  },
};

// ---- Calls we place. The voice agent rings the number (SIP line or WhatsApp) and runs the call.
// Each call has a reference; its result goes to `report`. A call with the customer ends in their own chat.
type Placed = { report: (text: string, outcome?: any) => void; customer?: boolean }; // outcome: report_outcome's arguments
const placed = new Map<string, Placed>();
const reported = new Set<string>(); // negotiation calls whose outcome was already reported
const asked = new Map<string, { brief: Brief; p: Placed; owner: string; at: number }>(); // WhatsApp: their number -> the call waiting for their yes
const summaries = new Map<string, string>(); // a customer call's report_outcome summary, until the call ends
const outcomes = new Map<string, any>(); // every call's report_outcome arguments, until the call ends (kept with its record)

async function ring(brief: Brief, via: "phone" | "whatsapp" | "mock", p: Placed, owner = "", mock?: { provider: string; instructions: string }, deal?: number, approvedCallback = false) {
  if (via !== "mock") await outboundPolicy.reserve(brief.to, owner || digits(brief.to), "call", approvedCallback);
  // A negotiation call carries its customer (and its deal, when known) in the ref, so its result still reaches them
  // after a restart and its record is stored with the deal (calls.ts dealOf).
  // A call of a price run also carries its tag, so its result reaches the run after a restart (voiceTool).
  const ref = owner ? `${randomUUID()}~${digits(owner)}${deal != null && Number.isInteger(deal) ? `~${deal}` : ""}${brief.tag && /^[\d.]+$/.test(brief.tag) ? `~p${brief.tag}` : ""}` : randomUUID();
  placed.set(ref, p);
  placedAt.set(ref, Date.now());
  // A call for a deal: its tasks wait for the result (agent.ts callPlaced), and a lost result is noticed.
  const forDeal = owner && deal != null && Number.isInteger(deal) && !brief.inbound ? deal : undefined;
  if (forDeal != null) await callPlaced(owner, forDeal, Date.now(), ref).catch((e) => console.error("call placed:", e));
  const language = brief.language ?? (hungarian(brief.to) ? "Hungarian" : "English");
  const res = await fetch(`${AGENT}/dial`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-voice-secret": SECRET },
    body: JSON.stringify({
      via,
      to: digits(brief.to),
      ref,
      instructions: instructions({ ...brief, language }),
      language: language === "Hungarian" ? "hu-HU" : "en-US",
      voice: brief.inbound ? (await meta(brief.to)).settings?.voice || "auto" : "auto",
      tools: [OUTCOME, ...(brief.inbound ? await voiceTools() : [])],
      mock,
    }),
  }).catch(() => null);
  if (!res?.ok) {
    placed.delete(ref);
    if (forDeal != null) await tasks.endedCall(ref).then(() => otherSideAnswered(owner, forDeal)).catch(() => {}); // no call: nothing to wait for
    throw new Error(`The call could not start: ${res ? (await res.text()).slice(0, 200) : "the voice agent is not reachable"}`);
  }
}

const lastRung = new Map<string, number>(); // when each person was last called on WhatsApp
// WhatsApp lets a business call only people who agreed to it: ring them if they did, otherwise ask them.
async function viaWhatsapp(brief: Brief, p: Placed, owner = digits(brief.to)): Promise<string> {
  if (!env("META_PHONE_ID")) throw new Error("Calls are not set up on this server: no phone line and no WhatsApp number.");
  const to = digits(brief.to);
  // One call at a time: a second call while the first rings makes WhatsApp drop both.
  if (Date.now() - (lastRung.get(to) ?? 0) < 90_000) return "Not called again: a call to them started less than 90 seconds ago and may still be ringing. Tell them to pick it up.";
  const may = await graph(`call_permissions?user_wa_id=${to}`).catch(() => null);
  if (may?.actions?.find((a: any) => a.action_name === "start_call")?.can_perform_action) {
    asked.delete(to); // an earlier "may we call?" must not start a second call when they tap allow
    lastRung.set(to, Date.now());
    await ring(brief, "whatsapp", p, brief.inbound ? "" : owner);
    return "The WhatsApp call is being placed.";
  }
  const text = brief.inbound
    ? "Pariti, your AI agent, would like to call you here on WhatsApp for a short call about your bills and contracts."
    : `${brief.customer} asked Pariti, an AI assistant, to talk to you about: ${brief.job} May it call you here on WhatsApp?`;
  await outboundPolicy.reserve(brief.to, owner, "permission");
  try {
    await graph("messages", { recipient_type: "individual", to, type: "interactive", interactive: { type: "call_permission_request", action: { name: "call_permission_request" }, body: { text } } });
  } catch (e) {
    return `Not called. WhatsApp only lets us ask for a call after the person wrote to this number in the last 24 hours (${e instanceof Error ? e.message : "refused"}).`;
  }
  asked.set(to, { brief, p, owner, at: Date.now() });
  return "A call request was sent on WhatsApp. The call starts by itself when they tap allow.";
}

// Our own test phones (the team's), the only numbers a negotiation call may ring while the test lock is on. They come
// from the server's keys (GitHub secret SERVER_ENV), never from this public code. The owner switches the lock on /admin
// (numbers.ts testLockOn): off lets Pariti call real businesses. On with no test phone set, a negotiation call rings nobody.
// The business a negotiation call goes to, for the mock provider's persona: the customer's deal with that number,
// else the open deal whose provider the job names, else their only open deal.
async function providerOf(b: { to: string; job: string; for?: string; negotiation?: Negotiation; acceptance?: Acceptance }) {
  if (b.acceptance?.provider) return b.acceptance.provider;
  if (b.negotiation?.company) return b.negotiation.company;
  const deals = b.for ? ((await profile(b.for)).deals ?? []).filter((d) => d.other) : [];
  const job = b.job.toLowerCase();
  const d = deals.find((x) => x.otherPhone && digits(x.otherPhone) === digits(b.to)) ?? deals.find((x) => job.includes(x.other!.toLowerCase())) ?? (deals.length === 1 ? deals[0] : undefined);
  return d?.other ?? "the provider";
}
// What the chat agent may do on the phone.
const phone: Phone = {
  async callCustomer(to, o = {}) {
    const brief: Brief = { to, customer: "", job: "", inbound: true, context: o.fresh ? "" : await voiceContext(to), memory: o.fresh ? "" : await memoryOf(to), language: await lang(to) };
    const p: Placed = { customer: true, report: (t) => void metaSend(digits(to), `I tried to call you: ${t} Reply *call me* to try again.`) };
    // WhatsApp first: free, works in any country and shows Pariti's own number. The phone line is the fallback.
    // META_CALLING=0: the WhatsApp number has no calling (Meta refuses it for some numbers), so use the phone line.
    if (env("META_PHONE_ID") && env("META_CALLING") !== "0") return viaWhatsapp(brief, p);
    await ring(brief, "phone", p);
    return "Their phone is ringing.";
  },
  async callOtherSide(b, report) {
    const asked = b.to; // the number the customer gave, before the test lock below
    // Test lock: until we call real businesses, every negotiation call rings one of our own test phones instead.
    // A call that the person approved with a tap (anyNumber) may ring any number: the tap's code already refused premium-rate numbers and limits calls.
    // A demo redirect from /admin (redirects.ts): this person's calls ring that number, also past the lock and the mock.
    const demo = b.for ? await redirects.of(b.for) : null;
    if (demo) {
      console.log(`negotiation call to …${digits(b.to).slice(-4)} redirected (demo) to …${digits(demo).slice(-4)}`);
      b = { ...b, to: demo };
    } else if (!b.anyNumber && testLockOn() && !testPhones().includes(digits(b.to)) && !mockTarget(b.to)) {
      const team = testPhones();
      if (!team.length) return "Not called: calls to businesses are switched off on this server for now (no test phone is set). Tell the customer, and offer to write to them instead.";
      console.log(`negotiation call to …${digits(b.to).slice(-4)} redirected to test phone …${team[0].slice(-4)}`);
      b = { ...b, to: "+" + team[0] };
    }
    const p = { report };
    // Tests: a pretend provider in a Daily room instead of the phone (mock.ts). Never on unless the env says so.
    if (!demo && mockTarget(b.to)) {
      const provider = await providerOf({ ...b, to: asked });
      const language = b.language ?? (hungarian(b.to) ? "Hungarian" : "English"); // as ring() picks it
      await ring(b, "mock", p, b.for, { provider, instructions: mockPersona(provider, language) }, b.deal);
      return `The call to ${provider} (a mock provider, for testing) is being placed. The customer gets the result when it ends.`;
    }
    // A real phone line rings anyone; WhatsApp only people who agreed to be called.
    if (PHONE) {
      await ring(b, "phone", p, b.for, undefined, b.deal);
      return "The call is being placed from our number. The customer gets the result when it ends.";
    }
    return viaWhatsapp(b, p, b.for || digits(b.to));
  },
};
await testLockReady; // the owner's last switch of the test lock, before any call can be placed
await start(metaSend, phone); // follow-ups and check-ins wake the agent and reach people on WhatsApp

// What the settings page and the dashboard show for one person.
async function settingsPage(who: string, googleConnect: string | null, gmailConnect: string | null) {
  const a = await account(who);
  const web = isWeb(who);
  return {
    number: web ? "Website account" : `+${who.slice(0, -4).replace(/\d/g, "•")}${who.slice(-4)}`,
    voices: VOICES,
    web,
    integrations: [
      web
        ? { name: "WhatsApp", state: "waiting", detail: "You chat with Pariti here on the website." }
        : { name: "WhatsApp", state: "connected", detail: "Chat and calls with Pariti on this number." },
      { name: "Google", state: a.google ? "connected" : "waiting", detail: googleOn() ? (a.google ? `The Drive files you choose, of ${a.google}. Pariti only sees files you pick.${a.gmail ? a.gmailSend ? " Gmail: Pariti reads it only to find bills and emails providers for you from your address (the first email to each one after your tap), telling you each time." : " Gmail is read-only and used only to find bills." : ""}` : "Lets you hand Pariti bills from Google Drive. Pariti only sees files you pick.") : "Google sign-in is being set up." },
      { name: "Phone calls", state: PHONE ? "connected" : "waiting", detail: PHONE ? "Pariti calls and answers from its own number." : "Pariti's own phone number is being set up." },
    ],
    googleConnect,
    gmailConnect: a.google && !(a.gmail && a.gmailSend) ? gmailConnect : null, // the Gmail step, once Google is connected (also for those who only gave read access before sending existed)
    ...a,
  };
}
// A change from the settings page or the dashboard: voice, language, forget a fact or a deal, disconnect Google, delete everything.
async function change(who: string, body: any) {
  if (body.disconnectGoogle || body.erase) await disconnectGoogle(who);
  await changeAccount(who, body);
}

const app = new Hono();
// Deploys wait while work runs here (update.sh asks GET /busy): open requests and turns of the agent.
let requests = 0;
app.use("*", async (c, next) => {
  if (c.req.path === "/busy" || c.req.path === "/health") return next();
  requests++;
  try {
    await next();
  } finally {
    requests--;
  }
});
app.get("/busy", (c) => (SECRET && c.req.header("x-voice-secret") === SECRET ? c.json({ busy: requests + turns(), requests, turns: turns() }) : c.json({}, 401)));
const body = (c: { req: { json(): Promise<any> } }) => c.req.json().catch(() => ({}) as any);
const secret: MiddlewareHandler = async (c, next) => (SECRET && c.req.header("x-voice-secret") === SECRET ? next() : c.json({ error: "Wrong or missing secret." }, 401));
for (const path of ["/settings", "/account", "/account/*", "/link/*", "/web/*", "/voice/*", "/call-me", "/talk/*", "/email", "/admin/*"]) app.use(path, secret);

// Dev shares production's WhatsApp number: a webhook whose senders are all listed in DEV_NUMBERS goes to DEV_URL.
const DEV_NUMBERS = env("DEV_NUMBERS").split(",").map((n) => digits(n)).filter(Boolean);
function toDev(b: any) {
  if (!env("DEV_URL") || !DEV_NUMBERS.length) return false;
  // The person in each event: who wrote, who a status is about, and the other party of a call (either direction).
  const people = (b.entry ?? []).flatMap((e: any) =>
    (e.changes ?? []).flatMap(({ value: v = {} }: any) => {
      const ours = digits(v.metadata?.display_phone_number ?? "");
      const calls = (v.calls ?? []).flatMap((x: any) => [x.from, x.to]).filter((n: any) => n && digits(String(n)) !== ours);
      return [...(v.messages ?? []).map((m: any) => m.from), ...(v.statuses ?? []).map((x: any) => x.recipient_id), ...calls];
    }),
  );
  return people.length > 0 && people.every((n: unknown) => DEV_NUMBERS.includes(digits(String(n))));
}

// WhatsApp from Meta. GET is Meta checking the address is ours; POST is messages, call events and delivery statuses.
app.get("/meta", (c) => {
  const ok = env("META_VERIFY_TOKEN") && c.req.query("hub.verify_token") === env("META_VERIFY_TOKEN");
  return ok ? c.text(c.req.query("hub.challenge") ?? "") : c.text("", 403);
});
app.post("/meta", async (c) => {
  const raw = await c.req.text();
  if (!metaSigned(raw, c.req.header("x-hub-signature-256") ?? "")) return c.json({}, 403);
  const b = JSON.parse(raw || "{}");
  if (toDev(b)) {
    // Testers (DEV_NUMBERS) use the shared number with the dev server: their events go there unchanged.
    // Meta hears "delivered" only when dev took it: while dev restarts, Meta gets a 503 and sends it again later.
    const ok = await fetch(`${env("DEV_URL")}/meta`, { method: "POST", body: raw, headers: { "content-type": "application/json", "x-hub-signature-256": c.req.header("x-hub-signature-256") ?? "" }, signal: AbortSignal.timeout(8000) })
      .then((r) => r.ok || (console.error(`dev forward: ${r.status}; Meta will send it again`), false), (e) => (console.error(`dev forward: ${e.message}; Meta will send it again`), false));
    return c.body(null, ok ? 200 : 503);
  }
  // The other side answered "may Pariti call you?".
  for (const r of metaCallReplies(b)) {
    const o = asked.get(r.from);
    if (!o) continue;
    asked.delete(r.from);
    if (Date.now() - o.at > 15 * 60_000) continue;
    if (r.yes && Date.now() - (lastRung.get(r.from) ?? 0) < 90_000) continue; // already called them meanwhile
    if (r.yes) lastRung.set(r.from, Date.now());
    if (r.yes) ring(o.brief, "whatsapp", o.p, o.brief.inbound ? "" : o.owner, undefined, undefined, true).catch((e) => o.p.report(e instanceof Error ? e.message : "The call could not start."));
    else o.p.report("They declined the call on WhatsApp.");
  }
  metaFailures(b); // a message Meta could not deliver, e.g. outside the 24-hour window
  // WhatsApp's own word on each call (ringing, accepted, rejected, why it ended): the only way to see why a call failed.
  for (const e of b.entry ?? [])
    for (const ch of e.changes ?? []) {
      for (const k of ch.value?.calls ?? []) console.log(`whatsapp call ${k.event ?? "?"} …${String(k.to ?? k.from ?? "").slice(-4)}${k.status ? ` status ${JSON.stringify(k.status)}` : ""}${k.terminate_reason ? ` reason ${k.terminate_reason}` : ""}${k.duration != null ? ` ${k.duration}s` : ""}${k.errors ? ` errors ${JSON.stringify(k.errors).slice(0, 300)}` : ""}`);
      for (const st of ch.value?.statuses ?? []) if (st.type === "call" || st.call_id || /RINGING|ACCEPTED|REJECTED/.test(String(st.status))) console.log(`whatsapp call status …${String(st.recipient_id ?? "").slice(-4)} ${st.status}${st.errors ? ` errors ${JSON.stringify(st.errors).slice(0, 300)}` : ""}`);
    }
  for (const p of metaMessages(b)) whatsapp(p, metaSend, phone).catch((e) => console.error("whatsapp", e));
  // A voice call to our WhatsApp number: the voice agent answers it.
  if (b.entry?.some((e: any) => e.changes?.some((ch: any) => ch.value?.calls?.length)))
    fetch(`${AGENT}/call`, { method: "POST", headers: { "content-type": "application/json", "x-voice-secret": SECRET }, body: raw }).catch((e) => console.error("voice agent:", e.message));
  return c.body(null, 200);
});

// A call to our Daily number (pinless dial-in webhook, signed with the config's hmac). The voice agent
// creates a room, joins it and Daily puts the held call through. Tester callers (DEV_NUMBERS) go to dev unchanged.
app.post("/daily/dialin", async (c) => {
  const raw = await c.req.text();
  const ts = c.req.header("x-pinless-timestamp") ?? "";
  const sig = c.req.header("x-pinless-signature") ?? "";
  if (!DAILY || !dailySigned(raw, ts, sig, dialinSecret(env("DAILY_API_KEY"), env("DAILY_DIALIN_HMAC")))) return c.json({}, 401);
  const b = JSON.parse(raw);
  if (!b.callId) return c.json({ ok: true }); // Daily's {"test":"test"} when the config is saved
  if (env("DEV_URL") && DEV_NUMBERS.includes(digits(String(b.From ?? "")))) {
    const r = await fetch(`${env("DEV_URL")}/daily/dialin`, { method: "POST", body: raw, headers: { "content-type": "application/json", "x-pinless-timestamp": ts, "x-pinless-signature": sig }, signal: AbortSignal.timeout(6000) }).catch((e) => (console.error(`dev forward: ${e.message}`), null));
    return c.json({ ok: !!r?.ok }, r?.ok ? 200 : 502);
  }
  const r = await fetch(`${AGENT}/daily/dialin`, { method: "POST", headers: { "content-type": "application/json", "x-voice-secret": SECRET }, body: raw, signal: AbortSignal.timeout(6000) }).catch((e) => (console.error("voice agent:", e.message), null));
  return c.json({ ok: !!r?.ok }, r?.ok ? 200 : 502);
});

// Google sign-in. The browser comes here directly; the signed token and state are the proof.
app.get("/google/start", async (c) => {
  const to = await googleStartUrl(c.req.query("t") ?? "", c.req.query("back") ?? "", c.req.query("gmail") === "1").catch(() => null);
  return to ? c.redirect(to) : c.json({ error: "This link has expired, or Google is not set up. Send “dashboard” to Pariti on WhatsApp for a new one." }, 403);
});
app.get("/google/callback", async (c) => {
  try {
    return c.redirect(await googleFinish(c.req.query("state") ?? "", c.req.query("error") ? "" : (c.req.query("code") ?? "")));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Google did not connect." }, 400);
  }
});

// Who the website says is asking (web/lib/who.ts): `owner`, the number of a dashboard link's cookie, or `clerk`, a Clerk
// user id. keyOf gives someone who signed up on the website a web key; known() never makes one.
const linkedOwner = (b: any) => (/^\d{8,15}$/.test(String(b.owner ?? "")) ? String(b.owner) : null);
async function asker(b: any) {
  return linkedOwner(b) ?? (b.clerk ? await keyOf(String(b.clerk)) : null);
}
async function known(b: any) {
  return linkedOwner(b) ?? (b.clerk ? await phoneOf(String(b.clerk)) : null);
}
const askerOf = (c: any, b: any) => ({ owner: b.owner ?? c.req.query("owner"), clerk: b.clerk ?? c.req.query("clerk") });

// The settings page (web/app/settings), through the website with the shared secret.
app.on(["GET", "POST"], "/settings", async (c) => {
  const b = c.req.method === "POST" ? await body(c) : {};
  const t = b.t ?? c.req.query("t") ?? "";
  const who = linkOwner(t);
  if (!who) return c.json({ error: "This link has expired. Send “dashboard” to Pariti on WhatsApp for a new one." }, 403);
  if (c.req.method === "POST") await change(who, b);
  return c.json(await settingsPage(who, googleConnectUrl(t), googleConnectUrl(t, "", true)));
});

// The website dashboard (web/app/app). The website checks who is asking (web/lib/who.ts) and sends owner or clerk;
// the Clerk user's external_id is the WhatsApp number it was made for, or the web key of someone who signed up there.
app.on(["GET", "POST"], "/account", async (c) => {
  const b = c.req.method === "POST" ? await body(c) : {};
  const a = askerOf(c, b);
  if (!a.owner && !a.clerk) return c.json({ error: "Need owner or clerk." }, 400);
  const who = await asker(a);
  if (!who) return c.json({ linked: false });
  if (c.req.method === "POST") await change(who, b);
  if (b.erase) return c.json({ linked: false });
  // Google sign-in opens in the browser, so it gets a token of its own that works for one hour.
  return c.json({ linked: true, ...(await settingsPage(who, googleConnectUrl(token(who, 3600), "app"), googleConnectUrl(token(who, 3600), "app", true))) });
});

// Google Drive: a short-lived token for the Picker (narrowed to Drive files: it goes to the browser), and the files the person picked (checked like any bill).
app.get("/account/google-token", async (c) => {
  const who = await asker(askerOf(c, {}));
  const token = who && (await pickerToken(who).catch((e) => (console.error("picker token:", e.message), null)));
  return token ? c.json({ token }) : c.json({ error: "Google is not connected." }, 404);
});
app.post("/account/google-files", async (c) => {
  const b = await body(c);
  const who = await asker(b);
  const ids = Array.isArray(b.ids) ? b.ids.filter((x: unknown) => typeof x === "string").slice(0, 5) : [];
  if (!who || !ids.length) return c.json({ error: "Nothing chosen." }, 400);
  if (!(await googleToken(who).catch(() => null))) return c.json({ error: "Google is not connected." }, 404);
  return c.json(await reviewPicked(who, ids).catch((e) => (console.error("google files:", e.message), { error: "Could not read those files." })));
});

// The website chat (web/app/app/chat.tsx, AI SDK useChat). One message in, the same handling as a WhatsApp message,
// and everything Pariti sends during it comes back as an AI SDK UI message stream: one text part per message,
// and reply buttons as a data part. Files come as data URLs.
app.post("/web/chat", async (c) => {
  const b = await body(c);
  const who = await asker(b);
  if (!who) return c.json({ error: "Need owner or clerk." }, 400);
  const files = (Array.isArray(b.files) ? b.files : [])
    .map((f: any) => String(f?.url ?? "").match(/^data:([^;,]+);base64,(.*)$/))
    .filter(Boolean)
    .slice(0, 5)
    .map((m: RegExpMatchArray) => ({ type: m[1], data: Buffer.from(m[2], "base64") }));
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const close = openWebChat(who, ({ text, buttons, image }) => {
        const id = randomUUID();
        if (image) writer.write({ type: "file", url: image, mediaType: "image/png" });
        if (!text) return;
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: text });
        writer.write({ type: "text-end", id });
        if (buttons?.length) writer.write({ type: "data-buttons", data: buttons });
      });
      try {
        await whatsapp({ From: who, Body: String(b.text ?? ""), NumMedia: String(files.length) }, metaSend, phone, files.length ? files : undefined);
      } finally {
        close();
      }
    },
  });
  return createUIMessageStreamResponse({ stream });
});

// Browser notifications for the website chat (conversation.ts): the server's public key, and a browser's subscription.
app.get("/web/push", (c) => c.json({ key: pushKey() }));
app.post("/web/push", async (c) => {
  const b = await body(c);
  const who = await asker(b);
  if (!who) return c.json({ error: "Need owner or clerk." }, 400);
  await subscribe(who, b.subscription);
  return c.json({ ok: true });
});
// A voice call in the browser for someone signed in on the website (web/app/talk.tsx with `mine`):
// the same brief and tools as a phone call, and the tool calls come back through /web/tool.
app.post("/web/brief", async (c) => {
  const b = await body(c);
  const who = await asker(b);
  if (!who) return c.json({ error: "Need owner or clerk." }, 400);
  return c.json(await brief(who));
});
app.post("/web/tool", async (c) => {
  const b = await body(c);
  const who = await asker(b);
  if (!who) return c.json({ error: "Need owner or clerk." }, 400);
  return c.json(await voiceTool(who, String(b.name ?? ""), b.args ?? {}, ""));
});

// The voice agent asks what to say to a caller, and hands back every tool call.
async function brief(from: string) {
  const language = await lang(from);
  const b: Brief = { to: from, customer: "", job: "", inbound: true, context: await voiceContext(from), memory: await memoryOf(from), language };
  return {
    instructions: instructions(b),
    language: language === "Hungarian" ? "hu-HU" : "en-US",
    voice: (await meta(from)).settings?.voice || "auto",
    tools: [OUTCOME, ...(await voiceTools())],
  };
}
app.get("/voice/brief", async (c) => c.json(await brief(c.req.query("from") ?? "")));
app.post("/voice/tool", async (c) => {
  const b = await body(c);
  // A call someone made to us has no ref: the voice agent sends null, which must not reach the string code below.
  return c.json(await voiceTool(String(b.from ?? ""), String(b.name ?? ""), b.args ?? {}, String(b.ref ?? "")));
});
// When each call we placed started (until it ends): a call placed before the person cleared everything keeps nothing.
const placedAt = new Map<string, number>();
async function voiceTool(from: string, name: string, args: any, ref: string): Promise<{ result: string; hangup?: boolean }> {
  // After a restart the map is empty: a negotiation call's ref still names its customer.
  const owner = ref.includes("~") ? ref.split("~")[1] : "";
  // The person cleared everything while this call ran (agent.ts reset): the call ends by itself, and its record,
  // its result and its messages are dropped.
  if (owner && (resetAt(owner) ?? 0) > (placedAt.get(ref) ?? Infinity)) {
    if (name === "call_ended" || name === "call_failed") [placed, placedAt, outcomes].forEach((m) => m.delete(ref)), reported.delete(ref);
    return name === OUTCOME.name ? { result: "Recorded. Say nothing more: the line closes by itself.", hangup: true } : { result: "ok", ...(name === "call_failed" ? { hangup: true } : {}) };
  }
  if (name === "call_ended" || name === "call_failed") placedAt.delete(ref);
  // A call of a price run (voice/path.ts) goes back to its run, by its tag.
  const tag = ref.split("~").slice(2).find((x) => x.startsWith("p"))?.slice(1);
  const lost = tag ? (_t: string, o?: any) => void hold(pathEnded(owner, tag, o)).catch((e) => console.error("path result:", e)) : (t: string, o?: any) => void otherSideEnded(owner, t, o).catch((e) => console.error("call result:", e));
  const p = ref ? (placed.get(ref) ?? (owner ? { report: lost } : undefined)) : undefined;
  const key = ref || `in-${digits(from)}`;
  // The call is over (sent by the voice agent at hang-up, whoever hung up). A call with the customer
  // goes into their chat: the agent saves what it learned and writes the next step.
  if (name === "call_ended" || name === "call_failed") if (ref) await tasks.endedCall(ref).catch((e) => console.error("call ended:", e)); // no longer in progress
  if (name === "call_ended") {
    const outcome = outcomes.get(key);
    outcomes.delete(key);
    // The record of the call (kept even when there is no audio): its audio arrives next, at /voice/recording.
    const c = args.call ?? {};
    const customer = ownerOf(ref, from);
    console.log(`call ${String(c.id ?? "?").slice(0, 8)} ended: ${c.direction ?? "?"} ${c.kind ?? "?"} …${customer.slice(-4) || "nobody"}, ${c.duration_s ?? "?"}s${customer && typeof c.id === "string" ? "" : " (not saved: no number or id)"}`);
    if (customer && typeof c.id === "string")
      await calls
        .save({ id: c.id, owner: customer, counterpart: String(c.counterpart ?? ""), direction: c.direction, kind: ref.includes("~") ? "negotiation" : c.kind, deal_id: dealOf(ref), started_at: Number(c.started_at) || undefined, duration_s: Number(c.duration_s) || 0, transcript: String(args.transcript ?? ""), summary: String(outcome?.summary ?? ""), outcome })
        .catch((e) => console.error("call record:", e));
    // A negotiation call that ended before report_outcome (they hung up): report it from the transcript.
    // Held: deploys wait for it (it reads the transcript with the model before the result's turn is queued).
    if (p && !p.customer && (placed.has(ref) || owner) && !reported.has(ref)) void hold(reportHungUp(p, String(args.transcript ?? "")));
    reported.delete(ref);
    if (ref) placed.delete(ref);
    const summary = summaries.get(key);
    summaries.delete(key);
    if (from && (!ref || p?.customer)) hold(callEnded(from, String(args.transcript ?? ""), summary)).catch((e) => console.error("call ended:", e));
    return { result: "ok" };
  }
  if (name === "call_failed") {
    if (ref) placed.delete(ref);
    p?.report(`The call did not connect: ${args.reason ?? "no answer"}.`);
    return { result: "ok", hangup: true };
  }
  if (name === OUTCOME.name) {
    outcomes.set(key, args);
    if (p && !p.customer) {
      // A call to the other side: its result goes to the customer who asked for it.
      placed.delete(ref);
      reported.add(ref);
      p.report(`The call ended. ${args.summary ?? ""}`, args);
    } else if (args.summary) summaries.set(key, String(args.summary));
    return { result: "Recorded. Say nothing more: the line closes by itself.", hangup: true };
  }
  return { result: String(await voiceAct(from, name, args, metaSend).catch((e) => `Failed: ${e instanceof Error ? e.message : e}`)) };
}

// A call to the other side that ended before report_outcome: the text model reads the offers and the reason from the
// transcript, so the customer gets a result as from any call. If that fails, the transcript itself.
async function reportHungUp(p: Placed, transcript: string) {
  const lines = saidLines(transcript);
  try {
    const out = hungUpOutcome(await readOutcome(lines, "current"), lines);
    p.report(`The call ended. ${out.summary}\n\nTranscript:\n${transcript.slice(-8000)}`, out);
  } catch (e) {
    console.error("hung-up call report:", e);
    p.report(`No outcome was recorded. Transcript:\n${transcript.slice(-8000)}`);
  }
}

// The audio of a call (agent/bot.py sends it after call_ended): the body is the file, ogg or wav.
// Tests (voice/mock-loop.ts): start a call about contract changes for a customer, as the approved call of a deal card does.
// Only with MOCK_PROVIDERS=1, so it reaches the mock provider and never a phone.
app.post("/voice/negotiate", async (c) => {
  if (env("MOCK_PROVIDERS") !== "1") return c.json({ error: "Mock providers are off (MOCK_PROVIDERS=1)." }, 404);
  const b = await body(c);
  const owner = digits(String(b.for ?? ""));
  if (!owner || !b.to) return c.json({ error: "for and to are needed" }, 400);
  // The deal: given, or the customer's open deal with the named provider.
  const deal = Number.isInteger(b.deal) ? Number(b.deal) : b.provider ? ((await profile(owner)).deals ?? []).find((d) => d.other?.toLowerCase() === String(b.provider).toLowerCase() && !["agreed", "no_deal", "dropped"].includes(d.status))?.id : undefined;
  const brief = { to: String(b.to), customer: String(b.customer ?? "the customer"), job: String(b.job ?? ""), asks: Array.isArray(b.asks) ? b.asks.map(String) : [], for: owner, deal };
  try {
    return c.json({ result: await phone.callOtherSide(brief, (t, o) => void otherSideEnded(owner, t, o).catch((e) => console.error("call result:", e))) });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
});
app.post("/voice/recording", async (c) => {
  const id = c.req.query("id") ?? "";
  const data = Buffer.from(await c.req.arrayBuffer());
  let call = await calls.attach(id, c.req.query("ext") ?? "", data);
  // Every call is kept, whoever it was with: when its record is missing (call_ended did not save it), the
  // recording makes one, under the number on the line (an unknown caller too, e.g. a verification-code call).
  if (!call && safeId(id)) {
    const from = digits(c.req.query("from") ?? "");
    console.warn(`call ${id.slice(0, 8)}: no record at upload; saving it under …${from.slice(-4) || "unknown"}`);
    await calls.save({ id, owner: from || "unknown", counterpart: from, direction: c.req.query("direction") === "out" ? "out" : "in", kind: (["daily", "phone", "whatsapp"].includes(c.req.query("kind") ?? "") ? c.req.query("kind") : "phone") as Call["kind"], deal_id: null, started_at: Date.now(), duration_s: 0, transcript: "", summary: "", outcome: null }).catch((e) => console.error("call record:", e));
    call = await calls.attach(id, c.req.query("ext") ?? "", data);
  }
  if (call) fillTranscript(call).then(sendCallFiles).catch((e) => console.error("call files:", e.message));
  return call ? c.json({ ok: true }) : c.json({ error: "No such call." }, 404);
});
// A short dashboard link (links.ts): whose it is and until when, for the website's /l/<code> to sign into its cookie.
app.get("/link/:code/owner", async (c) => {
  const l = await dashboardOwner(c.req.param("code"));
  return l ? c.json(l, 200, { "cache-control": "no-store" }) : c.json({ error: "This link has expired." }, 404);
});
// The same, signed in with Clerk (the website before the link cookie): where it goes, for the website's /l/<code> to redirect to.
app.get("/link/:code", async (c) => {
  const url = await openLink(c.req.param("code")).catch((e) => (console.error("link:", e.message), null));
  return url ? c.json({ url }) : c.json({ error: "This link has expired." }, 404);
});
// The live transcript misses what is not a person talking (a carrier's recorded announcement, a menu):
// when it has nothing from the other side, it is written again from the recording.
const CALL_TRANSCRIPT = "Write down everything audible in this phone call, word for word, in the language spoken. One line per turn: 'Pariti: ' for the AI assistant that placed the call, 'Them: ' for the other side, and '[Recording] ' for a recorded announcement, menu or voicemail greeting. Output only the lines.";
async function fillTranscript(c: Call) {
  if (/^Them:/m.test(c.transcript) || !c.audio_path) return c;
  const audio = await calls.audio(c.id, c.owner);
  const text = audio && (await transcribe(audio.data, audio.type, CALL_TRANSCRIPT).catch((e) => (console.error("call transcript:", e.message), "")));
  if (!text) return c;
  await calls.setTranscript(c.id, text);
  return { ...c, transcript: text };
}
// A negotiation call's recording and transcript stay on the dashboard (inside its deal): the customer gets one short
// message with the link, not the files in the chat.
async function sendCallFiles(c: Call) {
  if (c.kind !== "negotiation" || isWeb(c.owner) || c.duration_s < 3) return;
  // A call of a price run sends nothing by itself: its offers message names where the recordings are (voice/path.ts).
  if (await isRunCall(c.owner, c.deal_id, c.started_at)) return;
  const who = counterpartName((await profile(c.owner)).deals ?? [], c);
  await metaSend(c.owner, `Recording and transcript of the call with ${who}: ${await dashboardLink(c.owner)}`);
}
// A call's audio, for its owner only (the website's route has checked the Clerk sign-in).
app.get("/account/calls/:id/audio", async (c) => {
  const owner = await known(askerOf(c, {}));
  const a = owner ? await calls.audio(c.req.param("id"), owner) : null;
  return a ? c.body(new Uint8Array(a.data), 200, { "content-type": a.type, "cache-control": "private, no-store" }) : c.json({}, 404);
});

// A document's text, or its PDF (?pdf=1), for its owner only (the website's route has checked who is asking).
app.get("/account/documents/:id", async (c) => {
  const owner = await known(askerOf(c, {}));
  const id = c.req.param("id");
  const d = owner && docId(id) ? await documents.get(id, owner) : null;
  if (!d) return c.json({}, 404);
  if (c.req.query("pdf")) return c.body(new Uint8Array(await renderPdf(d)), 200, { "content-type": "application/pdf", "cache-control": "private, no-store" });
  return c.json({ id: d.id, deal_id: d.deal_id, title: d.title, kind: d.kind, body: d.body, to: d.to, status: d.status, created_at: d.created_at, sent_at: d.sent_at });
});

// The website's browser voice session ended (web/app/talk.tsx): kept only for the signed-in person who had it.
app.post("/voice/web", async (c) => {
  const b = await body(c);
  const who = await asker(b);
  if (!who) return c.json({ error: "Need owner or clerk." }, 400);
  return c.json({ kept: await webCallEnded(who, String(b.transcript ?? "")) });
});

// "Call me": from the dashboard (the signed-in person's linked number) or a number typed on the site.
// A typed number is rung only if it is callable and in a country we call, and the call knows that number's memory only
// when the person signed in on the site (`by`, from the website's who()) is the one it belongs to.
const rang: { to: string; at: number }[] = []; // calls placed on request in the last day
app.post("/call-me", async (c) => {
  const b = await body(c);
  const signedIn = !!(b.clerk || b.owner);
  const linked = signedIn ? await known(b) : null;
  if (signedIn && !linked) return c.json({ error: "Message Pariti on WhatsApp first." }, 400);
  if (linked && isWeb(linked)) return c.json({ error: "Pariti has no phone number for you. Talk to it by voice at pariti.co/talk." }, 400);
  const typed = linked ? null : callableNumber(String(b.to ?? ""));
  if (!linked && (!typed || !inCallCountry(typed))) return c.json({ error: "Enter the number with its country code, like +36 20 123 4567. Pariti does not call premium-rate numbers or numbers in some countries." }, 400);
  const to = linked ? `+${linked}` : typed!;
  const by = b.by ? await known(b.by) : null;
  const theirs = !!linked || by === digits(to);
  if (!theirs) return c.json({ error: "Verify and link your own number before requesting a callback." }, 403);
  const now = Date.now();
  while (rang.length && now - rang[0].at > 86400_000) rang.shift();
  const limit = callMeLimit(rang, to, now);
  if (limit) return c.json({ error: limit }, 429);
  rang.push({ to, at: now });
  try {
    return c.json({ ok: true, message: await phone.callCustomer(to, { fresh: !theirs }) });
  } catch (e) {
    console.error("call-me:", e instanceof Error ? e.message : e);
    return c.json({ error: e instanceof Error ? e.message : "The call could not start." }, 503);
  }
});

// The /talk test page (web/app/api/talk/provider): ring the tester's phone as a call to a provider, then read the result.
const talk = talkCalls();
app.post("/talk/call", async (c) => {
  const b = await body(c);
  const ok = checkTalkCall(b, teamPhones()); // the team's phones only, whatever the test lock says
  if ("error" in ok) return c.json({ error: ok.error }, ok.status);
  const started = talk.start(ok.to, Date.now());
  if ("error" in started) return c.json({ error: started.error }, 429);
  try {
    await phone.callOtherSide({ ...ok, job: "", asks: [], negotiation: b.negotiation, acceptance: b.acceptance }, (text, outcome) => talk.end(started.id, text, outcome));
    return c.json({ id: started.id });
  } catch (e) {
    const message = e instanceof Error ? e.message : "The call could not start.";
    talk.fail(started.id, message);
    return c.json({ error: message }, 502);
  }
});
app.get("/talk/call/:id", (c) => {
  const call = talk.get(c.req.param("id"), Date.now());
  return call ? c.json(call) : c.json({ error: "No such call." }, 404);
});

// A bill forwarded to bills+<id>@pariti.co. The website's Worker receives it (Cloudflare Email Routing)
// and posts the raw message here, with the address it was sent to in x-to.
app.post("/email", async (c) => {
  const r = await emailIn(await c.req.arrayBuffer(), c.req.header("x-to") ?? "", metaSend, phone);
  return c.json(r, r.ok ? 200 : 404);
});

// Checked every 5 minutes from outside by the website Worker (web/worker.ts `scheduled`), which emails the owner when it fails.
app.get("/health", async (c) => {
  const h = await health(() => calls.since(Date.now()));
  return c.json({ ...h, version: version() }, h.ok ? 200 : 503); // version: the commit this server runs (deploy.ts)
});

// The owner's pulse for the website's /admin page (the site has checked who is signed in).
app.get("/admin/pulse", async (c) => c.json({ ...(await cachedPulse(process.env, () => calls.since(Date.now() - 7 * 86400_000), () => calls.chats())), billing: await billingPulse(), prices: await prices.pulse(), deploy: await deployStatus() }));
// Demo redirects (redirects.ts) for the /admin page: list, set { owner, number }, remove { owner }.
app.get("/admin/redirects", async (c) => c.json({ list: await redirects.list() }));
app.post("/admin/redirects", async (c) => {
  const b = await body(c);
  if (b.remove) return await redirects.remove(String(b.remove)), c.json({ ok: true });
  const error = await redirects.set(String(b.owner ?? ""), String(b.number ?? ""));
  return error ? c.json({ error }, 400) : c.json({ ok: true });
});
// The test lock for the /admin page: its state, and { on: true | false } to switch it (kept in switches.ts).
const lockState = async () => ({ on: testLockOn(), phones: teamPhones().length, set: await switches.get("test_lock") });
app.get("/admin/test-lock", async (c) => c.json(await lockState()));
app.post("/admin/test-lock", async (c) => {
  const b = await body(c);
  if (typeof b.on !== "boolean") return c.json({ error: "on: true or false" }, 400);
  await switches.set("test_lock", b.on ? "on" : "off");
  setTestLock(b.on);
  console.log(`test lock switched ${b.on ? "on" : "off"} from /admin`);
  return c.json(await lockState());
});
// Savings and fees (billing.ts): also under /admin/billing on its own.
const billingPulse = async () => ({ ...(await billing.summary()), stripe: stripeOn() ? (/^[sr]k_live_/.test(process.env.STRIPE_SECRET_KEY!) ? "live" : "test") : "off", webhook: !!process.env.STRIPE_WEBHOOK_SECRET });
app.get("/admin/billing", async (c) => c.json({ ...(await billingPulse()), list: await billing.charges() }));

// Stripe tells us a card was saved or a charge settled. Signed with STRIPE_WEBHOOK_SECRET; no secret header, so outside the secret middleware.
app.post("/stripe/webhook", async (c) => {
  const raw = await c.req.text();
  if (!verifyStripe(raw, c.req.header("stripe-signature"), env("STRIPE_WEBHOOK_SECRET"))) return c.json({ error: "Bad signature." }, 400);
  try {
    await stripeEvent(billing, JSON.parse(raw));
  } catch (e) {
    console.error("stripe webhook:", e instanceof Error ? e.message : e);
    return c.json({ error: "Failed." }, 500); // Stripe retries
  }
  return c.json({ ok: true });
});

// Fees: once an hour (idempotent) create the charges that came due and charge saved cards. Without a Stripe key charges just stay pending.
const bill = () => runBilling(billing).then((r) => r.charged && console.log(`billing: charged ${r.charged}, ${r.waiting} waiting for a card`)).catch((e) => console.error("billing job:", e instanceof Error ? e.message : e));
setTimeout(bill, 30_000);
setInterval(bill, 3600_000);

app.notFound((c) => c.json({}, 404));
app.onError((e, c) => c.json({ error: e instanceof Error ? e.message : "Failed." }, 500));

const PORT = Number(env("PORT", "8787"));
const server = serve({ fetch: app.fetch, port: PORT }, () => console.log(`agent server on :${PORT}, phone line ${SIP ? "SIP" : ""}${SIP && DAILY ? " + " : ""}${DAILY ? "Daily" : ""}${PHONE ? "" : "off"}, WhatsApp ${env("META_PHONE_ID") ? "on" : "off"}`));
// Stopped for a deploy (compose.yml stop_grace_period): take no new requests, let the open ones finish, then exit.
for (const sig of ["SIGTERM", "SIGINT"] as const)
  process.on(sig, () => {
    console.log(`${sig}: finishing open requests`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 25_000).unref();
  });
