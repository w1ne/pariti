import { test } from "node:test";
import assert from "node:assert/strict";
import { WORKDAYS, nextOpen, openNow, type OpeningHours } from "../../web/lib/hours.ts";

const TZ = "Europe/Budapest";
const MIN = 60_000;

test("workdays: open on a weekday afternoon, closed in the evening and at the weekend", () => {
  assert.equal(openNow(WORKDAYS, Date.UTC(2026, 11, 7, 13, 0), TZ), true); // Monday 14:00 in Budapest
  assert.equal(openNow(WORKDAYS, Date.UTC(2026, 11, 7, 16, 0), TZ), false); // Monday 17:00: closed
  assert.equal(openNow(WORKDAYS, Date.UTC(2026, 11, 5, 11, 0), TZ), false); // Saturday noon
});

test("a margin: a call does not start just before closing", () => {
  const at = Date.UTC(2026, 11, 7, 15, 50); // Monday 16:50
  assert.equal(openNow(WORKDAYS, at, TZ), true);
  assert.equal(openNow(WORKDAYS, at, TZ, 15 * MIN), false);
  assert.equal(nextOpen(WORKDAYS, at, TZ, 15 * MIN), Date.UTC(2026, 11, 8, 8, 0)); // Tuesday 09:00
});

test("around midnight: Friday 23:59 opens again on Monday 09:00", () => {
  const friday = Date.UTC(2026, 11, 11, 22, 59); // Friday 23:59 in Budapest
  assert.equal(nextOpen(WORKDAYS, friday, TZ), Date.UTC(2026, 11, 14, 8, 0));
  const nights: OpeningHours = [{ days: ["sat"], open: "00:00", close: "24:00" }];
  assert.equal(nextOpen(nights, friday, TZ), Date.UTC(2026, 11, 11, 23, 0)); // Saturday 00:00
  assert.equal(openNow(nights, Date.UTC(2026, 11, 12, 22, 59), TZ), true); // Saturday 23:59
});

test("the weekend: Saturday hours count, Sunday opens on Monday", () => {
  const hours: OpeningHours = [...WORKDAYS, { days: ["sat"], open: "10:00", close: "14:00" }];
  assert.equal(nextOpen(hours, Date.UTC(2026, 11, 5, 7, 0), TZ), Date.UTC(2026, 11, 5, 9, 0)); // Saturday 08:00 -> 10:00
  assert.equal(nextOpen(hours, Date.UTC(2026, 11, 6, 11, 0), TZ), Date.UTC(2026, 11, 7, 8, 0)); // Sunday -> Monday 09:00
});

test("the daylight-saving change moves the hour in UTC, not on the wall clock", () => {
  // Summer time starts on Sunday 29 March 2026: Monday 09:00 is 07:00 UTC, the Friday before was 08:00 UTC.
  assert.equal(nextOpen(WORKDAYS, Date.UTC(2026, 2, 26, 17, 0), TZ), Date.UTC(2026, 2, 27, 8, 0));
  assert.equal(nextOpen(WORKDAYS, Date.UTC(2026, 2, 28, 12, 0), TZ), Date.UTC(2026, 2, 30, 7, 0));
  // Winter time starts on Sunday 25 October 2026: Monday 09:00 is 08:00 UTC again.
  assert.equal(nextOpen(WORKDAYS, Date.UTC(2026, 9, 24, 12, 0), TZ), Date.UTC(2026, 9, 26, 8, 0));
});

test("no hours at all: never open", () => {
  assert.equal(nextOpen([], Date.UTC(2026, 11, 7, 9, 0), TZ), null);
});
