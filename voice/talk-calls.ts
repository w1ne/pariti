// Calls that the /talk test page starts on a phone (server.ts /talk/call): the tester's phone plays the provider.
// Pure: no server, no storage, so tests can import it. Times are parameters, so tests need no clock.

import { randomUUID } from "node:crypto";
import { callableNumber, inCallCountry } from "./numbers.ts";

const HOUR = 3600_000;
const LOST = 15 * 60_000; // a call with no report after this counts as ended, so a lost call never blocks the number
const PER_NUMBER = 12;
const TOTAL = 40;

export type TalkCallStatus = "ringing" | "ended" | "failed";
export type TalkCallView = { status: TalkCallStatus; text?: string; outcome?: unknown };
type Entry = { status: TalkCallStatus; to: string; at: number; text?: string; outcome?: unknown };

const digits = (s: string) => s.replace(/\D/g, "");

// The page is public, so it rings only the team's own phones, also when Pariti calls real businesses. No phones, no calls.
export function mayRing(to: string, teamPhones: string[]) {
  return teamPhones.includes(digits(to));
}

export type TalkCallBody = { to?: unknown; customer?: unknown; language?: unknown; negotiation?: unknown; acceptance?: unknown };
type Checked = { to: string; customer: string; language: "English" | "Hungarian" } | { error: string; status: 400 | 403 };

const isObject = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);

// The body of POST /talk/call: the number to ring, or why not.
export function checkTalkCall(b: TalkCallBody, teamPhones: string[], env: Record<string, string | undefined> = process.env): Checked {
  const to = typeof b.to === "string" ? callableNumber(b.to) : null;
  if (!to || !inCallCountry(to, env)) return { error: "This number cannot be called from here.", status: 400 };
  if (!mayRing(to, teamPhones)) return { error: "Calls from this page ring only the team's test phones.", status: 403 };
  if (isObject(b.negotiation) === isObject(b.acceptance)) return { error: "Send a negotiation or an acceptance, not both and not none.", status: 400 };
  const customer = typeof b.customer === "string" ? b.customer.trim() : "";
  if (!customer || customer.length > 80) return { error: "The customer name must have 1 to 80 characters.", status: 400 };
  if (b.language !== "English" && b.language !== "Hungarian") return { error: "The language must be English or Hungarian.", status: 400 };
  return { to, customer, language: b.language };
}

export function talkCalls() {
  const calls = new Map<string, Entry>();

  function tidy(now: number) {
    for (const [id, c] of calls) {
      if (now - c.at > HOUR) calls.delete(id);
      else if (c.status === "ringing" && now - c.at > LOST) calls.set(id, { ...c, status: "ended", text: "The call ended with no report." });
    }
  }

  return {
    start(to: string, now: number): { id: string } | { error: string } {
      tidy(now);
      const all = [...calls.values()];
      const mine = all.filter((c) => digits(c.to) === digits(to));
      if (mine.some((c) => c.status === "ringing")) return { error: "A call to this number is still in progress. Wait until it ends." };
      if (mine.length >= PER_NUMBER) return { error: `This number had ${PER_NUMBER} calls in the last hour. Try again later.` };
      if (all.length >= TOTAL) return { error: `${TOTAL} calls were started in the last hour. Try again later.` };
      const id = randomUUID();
      calls.set(id, { status: "ringing", to, at: now });
      return { id };
    },
    end(id: string, text: string, outcome?: unknown) {
      const c = calls.get(id);
      if (c) calls.set(id, { ...c, status: "ended", text, outcome });
    },
    fail(id: string, message: string) {
      const c = calls.get(id);
      if (c) calls.set(id, { ...c, status: "failed", text: message });
    },
    get(id: string, now: number): TalkCallView | undefined {
      tidy(now);
      const c = calls.get(id);
      if (!c) return undefined;
      return { status: c.status, ...(c.text !== undefined ? { text: c.text } : {}), ...(c.outcome !== undefined ? { outcome: c.outcome } : {}) };
    },
  };
}
