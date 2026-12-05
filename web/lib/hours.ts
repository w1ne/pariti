// Opening hours of a provider's customer service, and when a call may start. Pure: no server, no clock.
// The web search (rivals.ts) writes them; the chat (voice/path.ts) reads them to place calls only while a provider is open.

import { z } from "zod";

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const Time = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/);
export const OpeningHours = z
  .array(z.object({ days: z.array(z.enum(DAYS)).min(1).max(7), open: Time, close: Time }))
  .max(14);
export type OpeningHours = z.infer<typeof OpeningHours>;

// When the search found no hours: Monday to Friday, 9:00 to 17:00.
export const WORKDAYS: OpeningHours = [{ days: ["mon", "tue", "wed", "thu", "fri"], open: "09:00", close: "17:00" }];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const WEEKDAY: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

// The wall clock in a time zone at an instant: the date, the weekday (0 is Monday) and the minute of the day.
function wall(at: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { y: Number(get("year")), m: Number(get("month")), d: Number(get("day")), day: WEEKDAY[get("weekday")] ?? 0, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

// The difference between the wall clock in a time zone and UTC, at an instant.
function offset(at: number, tz: string) {
  const w = wall(at, tz);
  return Date.UTC(w.y, w.m - 1, w.d, 0, w.minute) - (at - (at % MINUTE));
}

// The instant of a wall clock time in a time zone. Two passes find the right offset around a daylight-saving change.
function instant(y: number, m: number, d: number, minute: number, tz: string) {
  const guess = Date.UTC(y, m - 1, d, 0, minute);
  const first = guess - offset(guess, tz);
  const second = guess - offset(first, tz);
  return second;
}

// True when the provider is open at `at` and stays open for at least `margin` milliseconds.
export function openNow(hours: OpeningHours, at: number, tz: string, margin = 0) {
  const w = wall(at, tz);
  const need = Math.ceil(margin / MINUTE);
  return hours.some((h) => h.days.includes(DAYS[w.day]) && w.minute >= minutes(h.open) && w.minute + need < minutes(h.close));
}

// The first instant from `at` on when the provider is open (with the margin), or null when it never opens in the next 8 days.
export function nextOpen(hours: OpeningHours, at: number, tz: string, margin = 0): number | null {
  if (openNow(hours, at, tz, margin)) return at;
  const need = Math.ceil(margin / MINUTE);
  const w = wall(at, tz);
  let best: number | null = null;
  for (let i = 0; i <= 8 && best === null; i++) {
    const date = new Date(Date.UTC(w.y, w.m - 1, w.d) + i * DAY);
    const day = (date.getUTCDay() + 6) % 7;
    for (const h of hours) {
      if (!h.days.includes(DAYS[day]) || minutes(h.close) - minutes(h.open) <= need) continue;
      const t = instant(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), minutes(h.open), tz);
      if (t > at && (best === null || t < best)) best = t;
    }
  }
  return best;
}
