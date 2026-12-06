// Which phone numbers Pariti may ring. Pure: no server, no storage, so tests can import it.

// A phone number as typed: "+36 20 123 4567", "06 20 123 4567" (Hungarian domestic) → "+36201234567".
export function phoneNumber(s: string) {
  const digits = s.replace(/[\s().\/-]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
  if (/^06\d{8,9}$/.test(digits)) return "+36" + digits.slice(2);
  if (/^00[1-9]\d{7,14}$/.test(digits)) return "+" + digits.slice(2);
  return null;
}

// Numbers Pariti will not ring, whatever was approved: Hungarian premium and special ranges (06 81/90/91),
// short codes, and international premium-rate ranges that toll fraud uses. Calls also have limits.
const PREMIUM = [/^\+3681/, /^\+3690/, /^\+3691/, /^\+44(9|87|70)/, /^\+1900/, /^\+1976/, /^\+882/, /^\+883/, /^\+881/, /^\+979/, /^\+808/];
// The number to dial, strictly parsed (E.164, digits only), or null when it is not one we may call.
export const callableNumber = (shown: string) => {
  const n = phoneNumber(shown);
  return n && !PREMIUM.some((r) => r.test(n)) ? n : null;
};
// +1 area codes outside the US and Canada (the Caribbean and Atlantic), dialed like US numbers and billed like international
// ones: the classic toll-fraud range.
const NANP_ABROAD = /^\+1(242|246|264|268|284|345|441|473|649|658|664|721|758|767|784|809|829|849|868|869|876)/;
// Countries an approved call to a business may ring: CALL_COUNTRIES (country codes, comma-separated), by default Hungary, the US and Canada.
export function inCallCountry(n: string, env: Record<string, string | undefined> = process.env) {
  const codes = (env.CALL_COUNTRIES || "36,1").split(",").map((c) => c.replace(/\D/g, "")).filter(Boolean);
  if (NANP_ABROAD.test(n)) return false;
  return codes.some((c) => n.startsWith("+" + c));
}

// "Call me" from the website (server.ts /call-me), over the calls placed on request in the last day: one call to a number
// in 10 minutes and three a day, and at most 30 calls an hour in all. The reason it may not ring now, or null.
export function callMeLimit(rang: { to: string; at: number }[], to: string, now: number): string | null {
  const same = rang.filter((r) => r.to === to && now - r.at < 86400_000);
  if (same.some((r) => now - r.at < 600_000)) return "We just called that number. Try again in ten minutes.";
  if (same.length >= 3) return "We called that number three times today. Try again tomorrow.";
  if (rang.filter((r) => now - r.at < 3600_000).length >= 30) return "Too many calls right now. Try again later.";
  return null;
}

// A goal as the person types it, worked out in code: "6500", "6 500 Ft", "-20%", "+8%", "8% more", "6500, max 7990".
// A percent needs the current amount. Without a sign, a percent lowers a bill and raises income.
// The second number is the limit: the most they would pay, or for income the least they would accept.
export function parseGoal(text: string, amount?: number, income = false): { target: number; limit?: number } | null {
  const t = text.replace(/(\d)[ .,  ](?=\d{3}(?!\d))/g, "$1");
  const pct = /([+-]?)\s*(\d+(?:[.,]\d+)?)\s*%/.exec(t);
  const rest = pct ? t.replace(pct[0], " ") : t;
  const nums = [...rest.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", ".")));
  let target: number | undefined;
  if (pct) {
    if (amount == null) return null;
    const p = Number(pct[2].replace(",", ".")) / 100;
    const up = pct[1] === "+" || (pct[1] !== "-" && (income || /\b(more|raise|increase|higher|up)\b/i.test(t)));
    target = Math.round(amount * (up ? 1 + p : 1 - p));
  } else target = nums.shift();
  if (target == null || !(target > 0)) return null;
  const limit = nums.find((n) => n > 0);
  return limit != null ? { target, limit } : { target };
}

// What is wrong with a goal for a deal, or null. Bills go down, income goes up; the limit lies between the goal and today.
export function goalProblem(g: { target: number; limit?: number }, amount?: number, income = false): string | null {
  if (amount != null) {
    if (!income && g.target >= amount) return "below";
    if (income && g.target <= amount) return "above";
  }
  if (g.limit != null) {
    if (!income && (g.limit < g.target || (amount != null && g.limit > amount))) return "limit";
    if (income && (g.limit > g.target || (amount != null && g.limit < amount))) return "limit";
  }
  return null;
}

// The goal Pariti uses when the person skips the question: a bill 20% lower (limit 10% lower), income 10% higher
// (at least 5% higher). Worked out in code from today's amount; null without one.
export const DEFAULT_GOAL = { bill: { target: -20, limit: -10 }, income: { target: 10, limit: 5 } };
export function defaultGoal(amount?: number, income = false): { target: number; limit: number } | null {
  if (amount == null || !(amount > 0)) return null;
  const g = income ? DEFAULT_GOAL.income : DEFAULT_GOAL.bill;
  return { target: Math.round(amount * (1 + g.target / 100)), limit: Math.round(amount * (1 + g.limit / 100)) };
}

// The test lock: while it is on, calls ring the team's test phones (voice/server.ts), and every call of a price run
// rings the person who started it (voice/path.ts target). NEGOTIATION_TEST_NUMBERS lists the team's phones; "off" there
// makes it off by default. The owner switches it on /admin (switches.ts), which outlasts restarts and overrides that default.
let lockSwitch: boolean | null = null;
export const setTestLock = (on: boolean | null) => void (lockSwitch = on);
export const testLockOn = (env: Record<string, string | undefined> = process.env) => lockSwitch ?? env.NEGOTIATION_TEST_NUMBERS !== "off";
// The team's own phones, whether or not the lock is on: their deals are test deals.
export const teamPhones = (env: Record<string, string | undefined> = process.env) =>
  (env.NEGOTIATION_TEST_NUMBERS ?? "").split(",").map((n) => n.replace(/\D/g, "")).filter(Boolean);
// The numbers a negotiation call may ring while the lock is on; none when it is off.
export const testPhones = (env: Record<string, string | undefined> = process.env) => (testLockOn(env) ? teamPhones(env) : []);

// The opening language of a call to the other side: the language of the dialed number's country (Hungarian for +36,
// else English). Never the chat's language or the person's setting: those are for calls with the person.
export const openingLanguage = (to: string): "Hungarian" | "English" => (to.replace(/\D/g, "").startsWith("36") ? "Hungarian" : "English");
