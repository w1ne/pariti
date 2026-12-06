// A real run (test lock off, nothing dialed) where the search found no number that can be dialed for the person's own
// provider (only its short code): the agent must look the number up with web_search and send the message with the
// buttons, never "I cannot call them". Real model and real web_search; the website's read and search are stood in.
//
//   node --env-file=.env scripts/lookup-check.ts                  (Vidanet, short code 1203 only)
//   node --env-file=.env scripts/lookup-check.ts --failed-search  (the search for other providers failed)
//   node --env-file=.env scripts/lookup-check.ts --approved       (a bill Pariti found, approved from the proposal)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "lookup-check-"));
for (const k of ["META_TOKEN", "META_PHONE_ID", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "DEV_URL", "CLERK_SECRET_KEY", "COMPOSIO_API_KEY"]) delete process.env[k];
process.env.WEB_URL = "http://127.0.0.1:9";
process.env.TASK_CHECK = "0";
process.env.NEGOTIATION_TEST_NUMBERS = "off"; // a real run: the providers' own numbers (nothing is dialed here)

const OWNER = "36201234567"; // a made-up Hungarian number
const facts = { customer: "Kiss Anna", provider: "Vidanet", service: "home internet", plan: "Vidanet Net 1000", monthly: 9900, currency: "HUF", offers: [] };
const search = { rivals: [{ company: "Telekom", phone: "+36 1 265 9210" }, { company: "One", phone: "+36 70 700 1270" }, { company: "Yettel", phone: "+36 20 200 0000" }], own: { phone: "1203" }, searchFailed: false };

const A = await import("../agent.ts");
await A.testLockReady;
const t0 = Date.now();
const s = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
const realFetch = globalThis.fetch;
let steps = 0;
const searches: { text: string; pages: string[] }[] = [];
// Where the number of a company came from: the searches whose answer has its digits (as written or the domestic way).
const whence = (phone: string) => {
  const d = phone.replace(/\D/g, "").replace(/^36/, "");
  return searches.filter((x) => x.text.replace(/\D/g, "").includes(d)).map((x) => x.pages.join(", ")).join(" | ") || "no search answer has it";
};
const report = (calls: any[] = []) => calls.filter((c) => c.phone).map((c) => `  ${c.company} ${c.phone}: ${whence(c.phone)}`).join("\n");
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://127.0.0.1:9/api/path")) {
    const kind = (init?.body as FormData).get("kind");
    if (kind === "search" && process.argv.includes("--failed-search")) return Response.json({ rivals: [], own: {}, searchFailed: true });
    return Response.json(kind === "search" ? search : { facts });
  }
  if (url.includes("generativelanguage.googleapis.com") && /generateContent/i.test(url) && !/embed/i.test(url)) {
    steps++;
    const res = await realFetch(input, init);
    // Web searches (grounded answers): their text and source pages, to show where a number came from.
    res.clone().json().then((j: any) => {
      const c = j?.candidates?.[0];
      const chunks = c?.groundingMetadata?.groundingChunks ?? [];
      if (chunks.length) searches.push({ text: (c.content?.parts ?? []).map((p: any) => p.text ?? "").join(""), pages: chunks.map((g: any) => g.web?.title ?? g.web?.uri).filter(Boolean) });
    }, () => {});
    return res;
  }
  return realFetch(input, init);
}) as typeof fetch;
const sent: string[] = [];
const send = Object.assign(async (_to: string, body: string, buttons?: string[]) => void (sent.push(body), console.log(`← ${s()} ${body}${buttons ? ` [${buttons.join(" | ")}]` : ""}`)), {
  rich: async (_to: string, m: any) => void (sent.push(m.body?.text ?? ""), console.log(`← ${s()} ${m.body?.text}\n   [${(m.action?.buttons ?? []).map((x: any) => x.reply?.title).join(" | ")}]`)),
});
await A.start(send, { callCustomer: async () => "", callOtherSide: async () => "placed" });
if (process.argv.includes("--approved")) {
  const P = await import("../path-run.ts");
  await A.saveDeals(OWNER, [{ id: 1, what: facts.plan, other: "Vidanet", amount: 9900, currency: "HUF", period: "month", cost: "9 900 Ft havonta", status: "found" }]);
  await A.setMeta(OWNER, { path: { runs: {}, found: [{ deal: 1, facts, state: "proposed", at: Date.now() }], queue: [], proposal: { deals: [1], at: Date.now(), text: "x", buttons: [] } } as any });
  await P.approveFound(OWNER, [1], () => true);
  for (let i = 0; i < 240 && ((await P.waitsForNumbers(OWNER, 1)) || A.busy(OWNER)); i++) await new Promise((r) => setTimeout(r, 500));
  const run = (await A.meta(OWNER)).path?.runs?.["1"];
  console.log(`\nDone in ${s()}, ${steps} model calls. Run ${run?.stage}: ${run?.calls.map((c: any) => `${c.company} ${c.phone ?? "-"} (${c.state})`).join("; ")}`);
  console.log(`Sources of the numbers:\n${report(run?.calls)}`);
  const all = (run?.calls ?? []).every((c: any) => c.state !== "none");
  console.log(sent.some((x) => /cannot call|no phone number|skip it|kihagyom|nem találtam/i.test(x)) ? "FAIL: a dead-end message was sent" : all ? "OK: the agent found every number" : "OK: no dead end; the agent found no number for a company and asked them for it");
  process.exit(0);
}
const paste = `Vidanet Zrt. számla. Ügyfél: Kiss Anna. Díjcsomag: Vidanet Net 1000 otthoni internet. Havi díj: 9 900 Ft. Időszak: 2026. november. Fizetési határidő: 2026.12.10. ${"Számlarészletek. ".repeat(20)}`;
const r = await A.turn(OWNER, `${paste}\nCan you get this cheaper?`, send, undefined, "user", true);
const run = (await A.meta(OWNER)).path?.runs?.["1"];
console.log(`\nDone in ${s()}, ${steps} model calls. Tools: ${r.did.map((d) => d.split("(")[0]).join(", ")}`);
for (const d of r.did.filter((x) => /web_search|find_better_price/.test(x))) console.log(`  ${d.slice(0, 300)}`);
console.log(`Run calls: ${run?.calls.map((c: any) => `${c.company} ${c.phone ?? "-"} (${c.state})`).join("; ")}`);
console.log(`Sources of the numbers:\n${report(run?.calls)}`);
const bad = sent.some((x) => /cannot call|no phone number|nem tudom felhívni|search .* failed|nem sikerült/i.test(x));
const card = sent.some((x) => /Start the calls|Indítsd a hívásokat/.test(x)) || (run?.calls ?? []).some((c: any) => c.state === "waiting");
console.log(bad ? "FAIL: a dead-end message was sent" : card ? "OK: the agent got the numbers itself and the card went out" : "FAIL: no card");
process.exit(0);
