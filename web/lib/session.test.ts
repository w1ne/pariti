// node --test lib/ (npm test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { identify, sameOrigin, sessionCookie, signSession, verifySession } from "./session.ts";

const S = "voice-secret-for-tests";
const now = Date.UTC(2026, 11, 5);
const exp = now + 7 * 86400_000;

test("a signed session stands for its owner until it expires", async () => {
  const v = await signSession("36201234567", exp, S);
  assert.equal(await verifySession(v, S, now), "36201234567");
  assert.equal(await verifySession(v, S, exp - 1), "36201234567");
  assert.equal(await verifySession(v, S, exp), null);
  assert.equal(await verifySession(v, S, exp + 1), null);
});

test("anything forged, changed or signed with another secret is refused", async () => {
  const v = await signSession("36201234567", exp, S);
  const [, owner, e, sig] = v.split(".");
  assert.equal(await verifySession(v, "other-secret", now), null);
  assert.equal(await verifySession(`v1.36201234568.${e}.${sig}`, S, now), null); // another number
  assert.equal(await verifySession(`v1.${owner}.${Number(e) + 86400_000}.${sig}`, S, now), null); // longer life
  assert.equal(await verifySession(`v1.${owner}.${e}.${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`, S, now), null);
  for (const bad of [undefined, "", "v1", `v2.${owner}.${e}.${sig}`, `${v}.x`, "v1.1.1.x"]) assert.equal(await verifySession(bad, S, now), null);
  assert.equal(await verifySession(v, undefined, now), null); // no secret, no session
  await assert.rejects(signSession("not-a-number", exp, S));
});

test("the cookie is httpOnly, Secure, SameSite=Lax and lasts only as long as the link", () => {
  const c = sessionCookie("v", exp, now);
  assert.match(c, /^pariti_link=v; Path=\/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax$/);
  assert.match(sessionCookie("v", now - 1, now), /Max-Age=0;/);
});

const req = (method: string, headers: Record<string, string> = {}) => new Request("https://dev.pariti.co/api/account", { method, headers });

test("a change on the cookie must come from the site itself", () => {
  assert.equal(sameOrigin(req("POST", { "sec-fetch-site": "same-origin" })), true);
  assert.equal(sameOrigin(req("POST", { "sec-fetch-site": "cross-site" })), false);
  assert.equal(sameOrigin(req("POST", { "sec-fetch-site": "same-site" })), false);
  assert.equal(sameOrigin(req("POST", { origin: "https://dev.pariti.co" })), true);
  assert.equal(sameOrigin(req("POST", { origin: "https://evil.example" })), false);
  assert.equal(sameOrigin(req("POST")), false);
});

test("identify: the link cookie first, else Clerk, and cross-site changes on the cookie are refused", async () => {
  const cookie = await signSession("36201234567", exp, S);
  let asked = 0;
  const clerk = async () => (asked++, "user_1");
  assert.deepEqual(await identify({ cookie, secret: S, clerk, now }), { owner: "36201234567" });
  assert.deepEqual(await identify({ req: req("GET"), cookie, secret: S, clerk, now }), { owner: "36201234567" });
  assert.deepEqual(await identify({ req: req("POST", { "sec-fetch-site": "same-origin" }), cookie, secret: S, clerk, now }), { owner: "36201234567" });
  assert.equal(await identify({ req: req("POST", { "sec-fetch-site": "cross-site" }), cookie, secret: S, clerk, now }), null);
  assert.equal(asked, 0); // a valid cookie never asks Clerk
  assert.deepEqual(await identify({ cookie: "forged", secret: S, clerk, now }), { clerk: "user_1" });
  assert.deepEqual(await identify({ cookie, secret: S, clerk, now: exp }), { clerk: "user_1" }); // expired: Clerk decides
  assert.equal(await identify({ secret: S, clerk: async () => null, now }), null);
});
