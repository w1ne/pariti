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
// Countries a retention script call may ring: CALL_COUNTRIES (country codes, comma-separated), by default Hungary, the US and Canada.
export function inCallCountry(n: string, env: Record<string, string | undefined> = process.env) {
  const codes = (env.CALL_COUNTRIES || "36,1").split(",").map((c) => c.replace(/\D/g, "")).filter(Boolean);
  if (NANP_ABROAD.test(n)) return false;
  return codes.some((c) => n.startsWith("+" + c));
}
