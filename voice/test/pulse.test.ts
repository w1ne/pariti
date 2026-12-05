import { test } from "node:test";
import assert from "node:assert/strict";
import { alerts, callHealth, funnel, perDay, pulse, scrub, zadarmaAuth } from "../pulse.ts";

const NOW = 1_000_000_000_000;

test("calls are summed per kind: last call, calls and failures in 24 hours", () => {
  const h = callHealth(
    [
      { kind: "phone", direction: "out", started_at: NOW - 3600_000, duration_s: 40 },
      { kind: "phone", direction: "out", started_at: NOW - 7200_000, duration_s: 0 },
      { kind: "phone", direction: "in", started_at: NOW - 3 * 86400_000, duration_s: 0 },
      { kind: "daily", direction: "in", started_at: NOW - 2 * 86400_000, duration_s: 12 },
    ],
    NOW,
  );
  assert.deepEqual(h.phone, { last: { at: NOW - 3600_000, direction: "out", duration_s: 40, ok: true }, calls24h: 2, failed24h: 1 });
  assert.equal(h.daily.calls24h, 0);
  assert.equal(h.daily.last?.ok, true);
});

test("a balance below the threshold is an alert", () => {
  assert.deepEqual(alerts([{ provider: "Zadarma", balance: { amount: 3.2, currency: "USD" } }, { provider: "Daily", balance: null }], 5), ["Zadarma balance is 3.2 USD, below 5"]);
  assert.deepEqual(alerts([{ provider: "Zadarma", balance: { amount: 9, currency: "USD" } }], 5), []);
});

test("error lines lose phone numbers and tokens", () => {
  assert.equal(scrub("send to 36201234567 failed Bearer abc123"), "send to …4567 failed Bearer …");
});

test("Zadarma signature follows the documented scheme", () => {
  // base64(hex(hmac_sha1(secret, path + params + md5(params))))
  const auth = zadarmaAuth("key", "secret", "/v1/info/balance/");
  const [k, sign] = auth.split(":");
  assert.equal(k, "key");
  assert.match(Buffer.from(sign, "base64").toString(), /^[0-9a-f]{40}$/);
});

test("the pulse names what is missing and returns no key", async () => {
  const p = await pulse({ SIP_USER: "123456", GEMINI_API_KEY: "g-secret-value" }, [], [], NOW);
  const zad: any = p.lines.find((l: any) => l.provider === "Zadarma");
  assert.equal(zad.balance, null);
  assert.match(zad.note, /ZADARMA_KEY/);
  assert.equal(p.lines.find((l: any) => l.provider === "Daily")?.configured, false);
  assert.ok(!JSON.stringify(p).includes("g-secret-value"));
  assert.equal(p.other.find((l: any) => l.provider === "Gemini")?.balance, null);
});

test("signup numbers are counted per UTC day, oldest first", () => {
  const d = perDay([NOW, NOW - 100, NOW - 86400_000, NOW - 30 * 86400_000], NOW);
  assert.equal(d.length, 7);
  assert.deepEqual(d.slice(-2).map((x) => x.n), [1, 2]);
  const f = funnel([{ kind: "phone", direction: "in", started_at: NOW, duration_s: 5 }], [{ at: NOW, whatsapp: true, google: true }, { at: NOW, whatsapp: false, google: false }], NOW);
  assert.equal(f.whatsappChats, 1);
  assert.equal(f.googleConnected, 1);
  assert.equal(f.callsPerDay[6].n, 1);
});

test("without a Cloudflare token the site stats say what to add", async () => {
  const p: any = await pulse({}, [], [], NOW);
  assert.equal(p.site.configured, false);
  assert.match(p.site.note, /CF_ANALYTICS_TOKEN/);
});
