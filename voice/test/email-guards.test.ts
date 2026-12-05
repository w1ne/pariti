import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RequestContext } from "@mastra/core/request-context";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "email-guards-"));
const A = await import("../agent.ts");
const R = await import("../rich.ts");

// Gmail is replaced: what would have been sent is kept here.
const sent: string[] = [];
A.mailer.send = async (_owner, m) => (sent.push(m.to), { id: `m${sent.length}`, threadId: `t${sent.length}` });

function person(from: string) {
  const said: string[] = [];
  const cards: any[] = [];
  const send = Object.assign(async (_: string, t: string) => void said.push(t), { rich: async (_: string, i: any) => void cards.push(i) });
  const c = { requestContext: new RequestContext([["who", { from, send }]]) };
  const tool = (A.toolsFor({ drive: true, gmail: true, send: true }) as any).sendEmail;
  const email = (to: string) => tool.execute({ to, subject: "Lower my price", text: "Please lower my price." }, c) as Promise<string>;
  return { send, said, cards, email };
}

test("the first email to a business is a card for their tap; the tap sends it and trusts the business", async () => {
  const p = person("000000000000001");
  sent.length = 0;
  assert.match(await p.email("support@provider.example"), /approval \(new recipient\)/);
  assert.deepEqual(sent, []);
  const ok = p.cards[0].action.buttons[0].reply.id as string;
  const state = (await A.meta("000000000000001")).rich!;
  const ctx = { from: "000000000000001", lang: "English", state, deals: [], send: p.send, setDeal: async () => {}, setName: async () => {}, agent: async () => {}, mail: (m: any, d?: number) => A.sendApprovedEmail("000000000000001", m, d, { approved: true, send: p.send }) } as unknown as import("../rich.ts").TapCtx;
  assert.equal(await R.tap(ok, ctx), true);
  assert.deepEqual(sent, ["support@provider.example"]);
  assert.ok(p.said.includes("Sent from your Gmail to support@provider.example: Lower my price"));
  // Later emails to that business go at once, and are told by code.
  assert.match(await p.email("billing@provider.example"), /^Sent to billing@provider\.example/);
  assert.deepEqual(sent, ["support@provider.example", "billing@provider.example"]);
  assert.ok(p.said.includes("Sent from your Gmail to billing@provider.example: Lower my price"));
  // Another business is new again.
  assert.match(await p.email("sales@other.example"), /new recipient/);
  assert.equal(sent.length, 2);
});

test("a tap on a webmail address trusts that address only", async () => {
  await A.setMeta("000000000000002", { trustedTo: [A.recipientKey("landlord@gmail.com")] });
  const p = person("000000000000002");
  sent.length = 0;
  assert.match(await p.email("someone.else@gmail.com"), /new recipient/);
  assert.match(await p.email("Landlord@gmail.com"), /^Sent to/);
});

test("at most five emails a person in 24 hours", async () => {
  const from = "000000000000003";
  const now = Date.now();
  await A.setMeta(from, { emailsSent: [now - 25 * 3600_000, now - 1000, now - 2000, now - 3000, now - 4000] });
  sent.length = 0;
  const m = { to: "support@provider.example", subject: "s", text: "t" };
  await A.sendApprovedEmail(from, m, undefined, { send: async () => {} }); // four in the last day: the fifth goes
  await assert.rejects(A.sendApprovedEmail(from, m, undefined, { send: async () => {} }), /at most 5 emails a day/);
  assert.equal(sent.length, 1);
});
