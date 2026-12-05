import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EmailIn, RichState, TapCtx } from "../rich.ts";

// Own DATA_DIR: agent.ts opens a LibSQL file there, and files sharing voice/.data lock each other (SQLITE_BUSY).
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "email-approval-"));
await import("../agent.ts"); // loads rich.ts in the order the server does
const { emailForApproval, tap } = await import("../rich.ts");

const mail: EmailIn = { to: "support@provider.example", subject: "Price", text: "Please lower my price." };
function setup() {
  const state: RichState = {};
  const sent: string[] = [];
  const said: string[] = [];
  const { card } = emailForApproval(state, "English", { deal: 1, mail });
  const ids = (card as any).buttons.map((b: any) => b.id as string);
  const ctx = {
    from: "36201234567", lang: "English", state, deals: [], send: async (_: string, t: string) => void said.push(t), setDeal: async () => {}, setName: async () => {},
    agent: async () => {}, mail: async (m: EmailIn) => (sent.push(m.to), { id: "m1", threadId: "t1" }),
  } as unknown as TapCtx;
  return { state, sent, said, ids, ctx, card: card as any };
}

test("the email is shown whole and nothing is sent by showing it", () => {
  const { card, sent } = setup();
  assert.match(card.body, /To: support@provider.example\nSubject: Price\n\nPlease lower my price\./);
  assert.deepEqual(card.buttons.map((b: any) => b.title), ["Send it", "Change", "Cancel"]);
  assert.deepEqual(sent, []);
});

test("sending is refused without the tap on Send it, and allowed once after it", async () => {
  const { ids, sent, ctx } = setup();
  const [ok, edit, no] = ids;
  assert.equal(await tap("a:forged:ok", ctx), true); // an id nobody issued
  assert.equal(await tap(no, ctx), true); // Cancel
  assert.deepEqual(sent, []);
  assert.equal(await tap(ok, ctx), true); // cancelled draft cannot be sent any more
  assert.deepEqual(sent, []);
  const again = setup();
  await tap(again.ids[1], again.ctx); // Change does not send either
  assert.deepEqual(again.sent, []);
  const fresh = setup();
  await tap(fresh.ids[0], fresh.ctx);
  assert.deepEqual(fresh.sent, ["support@provider.example"]);
  await tap(fresh.ids[0], fresh.ctx); // single use
  assert.equal(fresh.sent.length, 1);
  void edit;
});

test("a newer draft to the same recipient voids the older one", async () => {
  const { state, ids, sent, ctx } = setup();
  emailForApproval(state, "English", { deal: 1, mail: { ...mail, text: "Changed text." } });
  await tap(ids[0], ctx);
  assert.deepEqual(sent, []);
});
