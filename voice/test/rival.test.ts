import { test } from "node:test";
import assert from "node:assert/strict";
import { currentNegotiation } from "../../web/lib/path.ts";

const facts = { customer: "Anna", service: "mobile plan", monthly: 9990, currency: "HUF", offers: [] as any[] } as any;
const now = { company: "Yettel", monthly: 9990, currency: "HUF" };
const plan = {} as any;

test("the rival is the cheapest offer from our calls to other providers", () => {
  const cheapest = { company: "One", plan: "20GB", monthly: 6990, currency: "HUF" } as any;
  const n = currentNegotiation(facts, "Yettel", now, plan, [cheapest], cheapest);
  assert.deepEqual(n.rival, { company: "One", monthly: 6990, currency: "HUF" });
  assert.equal(n.cheaper, true);
});

test("without such a call, a lower price of another company named on the bill; never the provider's own plan", () => {
  const offers = [
    { company: "Yettel", plan: "Own cheaper plan", monthly: 5990, currency: "HUF", where: "page 2" },
    { company: "One", plan: "20GB", monthly: 7000, currency: "HUF", where: "page 3" },
    { company: "Telekom", plan: "20GB", monthly: 12000, currency: "HUF", where: "page 3" },
  ];
  const n = currentNegotiation({ ...facts, offers }, "Yettel", now, plan, undefined, undefined);
  assert.deepEqual(n.rival, { company: "One", monthly: 7000, currency: "HUF" });
  assert.equal(currentNegotiation(facts, "Yettel", now, plan, undefined, undefined).rival, undefined);
});
