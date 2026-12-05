// End-to-end test of a negotiation call without a phone: a mock provider (mock.ts, agent/bot.py mock_dial)
// answers instead of a business. Run it against a running server and voice agent with MOCK_PROVIDERS=1,
// on the machine that holds the server's database (inside the server container on the dev box):
//   cd ~/pariti-dev/voice && docker compose exec server node mock-loop.ts [customerDigits] [provider] [what] [cost]
// The transcript message to the customer is a WhatsApp send, not in the database: docker compose logs server | grep -i transcript
// Locally: node --env-file=.env mock-loop.ts (server on PORT, agent running, DATA_DIR the server's).
//   node mock-loop.ts [customerDigits] [provider] [what] [cost]   (defaults: 3600000001 Digi "home internet, 1 Gbit/s" "9 990 Ft a month")
// It gives a fake customer (default 3600000001, so WhatsApp sends just fail) a deal with the provider, starts the call
// (POST /voice/negotiate, as the approved call of a deal card does), then waits for: the call record with
// transcript and audio, and the agent's follow-up turn in the customer's chat (track_deal + a message).

import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const CUSTOMER = (process.argv[2] ?? "3600000001").replace(/\D/g, "");
// The deal being negotiated: the mock provider takes its name from it (any provider works).
const PROVIDER = process.argv[3] ?? "Digi";
const WHAT = process.argv[4] ?? "home internet, 1 Gbit/s";
const COST = process.argv[5] ?? "9 990 Ft a month";
const SERVER = process.env.MOCK_LOOP_SERVER ?? `http://127.0.0.1:${process.env.PORT ?? 8787}`;
const DATA = process.env.DATA_DIR ?? new URL("./.data", import.meta.url).pathname;
const WAIT_S = Number(process.env.MOCK_LOOP_WAIT_S ?? 600);
const db = createClient({ url: `file:${DATA}/pariti.db` });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = async (path: string, body: unknown) => {
  const r = await fetch(SERVER + path, { method: "POST", headers: { "content-type": "application/json", "x-voice-secret": process.env.VOICE_SECRET ?? "" }, body: JSON.stringify(body) });
  const out = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(out)}`);
  return out;
};
let failed = 0;
const check = (name: string, ok: unknown) => (console.log(`${ok ? "PASS" : "FAIL"} ${name}`), ok || failed++);

const t0 = Date.now();
console.log(`customer ${CUSTOMER}, server ${SERVER}, data ${DATA}`);
console.log("deal:", (await post("/voice/tool", { from: CUSTOMER, name: "track_deal", args: { what: WHAT, other_side: PROVIDER, cost: COST, status: "negotiating" } })).result);
console.log(
  "call:",
  (
    await post("/voice/negotiate", {
      for: CUSTOMER,
      provider: PROVIDER, // the server stores the call with this deal
      to: "+3612651234",
      customer: "Kiss Anna",
      job: `${PROVIDER} ${WHAT}, ${COST}, the loyalty period has ended. Kiss Anna wants to pay less.`,
      asks: ["A lower monthly price for the same service, or a cheaper plan with at least as much"],
    })
  ).result,
);

// 1. The call record: transcript and audio.
let call: any;
for (let i = 0; i < WAIT_S && !call; i++, await sleep(1000)) {
  const { rows } = await db.execute({ sql: "SELECT * FROM calls WHERE owner = ? AND started_at >= ? AND audio_path != '' ORDER BY started_at DESC LIMIT 1", args: [CUSTOMER, t0 - 5000] });
  call = rows[0];
}
check("call record with audio", call);
if (call) {
  const audio = join(DATA, "calls", String(call.audio_path));
  const size = existsSync(audio) ? statSync(audio).size : 0;
  console.log(`  id ${call.id} kind ${call.kind} direction ${call.direction} counterpart …${String(call.counterpart).slice(-4)} duration ${call.duration_s}s audio ${call.audio_path} ${size} bytes`);
  console.log(`  summary: ${call.summary}`);
  console.log(`  outcome: ${call.outcome}`);
  console.log("  transcript:\n    " + String(call.transcript).split("\n").join("\n    "));
  check("kind is negotiation", call.kind === "negotiation");
  check("stored with its deal", call.deal_id != null);
  check("transcript has both voices", /^Pariti:/m.test(call.transcript) && /^Them:/m.test(call.transcript));
  check("audio file is there", size > 10_000);
}

// 2. The follow-up: the agent's turn in the customer's chat after the call (track_deal, then a message).
const since = new Date(t0).toISOString();
const followUp = async () => {
  const { rows } = await db.execute({ sql: `SELECT role, content, "createdAt" FROM mastra_messages WHERE thread_id = ? AND "createdAt" >= ? ORDER BY "createdAt"`, args: [`chat-${CUSTOMER}`, since] });
  return rows;
};
// Mastra keeps each message as {format: 2, parts: [...]}; a tool call is a part with toolInvocation (the tool's key in
// agent.ts TOOLS, e.g. trackDeal), the text the agent wrote is a text part.
const parts = (r: any) => {
  try {
    return (JSON.parse(String(r.content)).parts ?? []) as any[];
  } catch {
    return [];
  }
};
let rows: any[] = [];
const toolCalls = () => rows.flatMap((r) => parts(r).filter((p) => p.type === "tool-invocation").map((p) => p.toolInvocation));
const prompted = () => rows.some((r) => /phone call you placed/.test(String(r.content)));
for (let i = 0; i < 180; i++, await sleep(1000)) {
  rows = await followUp();
  if (prompted() && toolCalls().some((t) => t.toolName === "trackDeal") && rows.at(-1)?.role === "assistant" && parts(rows.at(-1)).some((p) => p.type === "text")) break;
}
check("follow-up turn in the customer's chat", prompted());
for (const t of toolCalls()) console.log(`  tool ${t.toolName} ${JSON.stringify(t.args).slice(0, 400)}`);
for (const r of rows.filter((r) => r.role === "assistant")) for (const p of parts(r)) if (p.type === "text" && p.text?.trim()) console.log(`  pariti> ${p.text.trim().slice(0, 600)}`);
check("track_deal called after the call", toolCalls().some((t) => t.toolName === "trackDeal"));
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
