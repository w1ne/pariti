// The scripted stand-in for Gemini, shared by scripts/fake-meta.ts and scripts/fake-telegram.ts.
// It only knows the demo flows, so harness runs are free, fast and the same every time.

// Answers a request to Gemini's REST API the way Gemini would: chat (plain or streamed) and embeddings.
export async function gemini(url: string, init: RequestInit | undefined, HU: boolean) {
  const req = JSON.parse(String(init?.body ?? "{}"));
  // Memory recall asks for embeddings: any fixed vector will do for the stand-in.
  if (/:batchEmbedContents/.test(url)) return Response.json({ embeddings: (req.requests ?? [{}]).map(() => ({ values: Array(768).fill(0.01) })) });
  if (/:embedContent/.test(url)) return Response.json({ embedding: { values: Array(768).fill(0.01) } });
  const out = { ...(await stubModel(req, HU)), usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } };
  if (/:streamGenerateContent/.test(url)) return new Response(`data: ${JSON.stringify(out)}

`, { headers: { "content-type": "text/event-stream" } });
  return Response.json(out);
}

const DRAFTS: Record<string, { text: string; en?: string }> = {
  Yettel: {
    text: "Tisztelt Yettel Ügyfélszolgálat!\n\nA hűségidőm lejárt, és havonta 9 990 Ft-ot fizetek a mobilcsomagomért. Szeretnék maradni, de új ügyfélként ugyanezt olcsóbban kapnám meg. Kérem, ajánljanak kedvezőbb díjat a jelenlegi csomagomra.\n\nKöszönöm,\nDemo Dóra",
    en: "Dear Yettel Customer Service, my loyalty period has ended and I pay 9 990 Ft a month for my mobile plan. I'd like to stay, but as a new customer I would get the same for less. Please offer me a better price on my current plan. Thank you, Demo Dóra",
  },
  n8n: { text: "Hi n8n team,\n\nOur team plan renews on 28 December at €50 a month. We'd like to stay, but only at up to €40 a month. Can you offer that, or a smaller plan that fits our use?\n\nThanks,\nDemo Dóra" },
};
// The demo's change, worked into the text the way the real model is asked to (no PS).
const CHANGES: Record<string, { find: string; hu: string; en: string }> = {
  "customer for 6 years": { find: "A hűségidőm lejárt,", hu: "Hat éve vagyok az ügyfeletek, a hűségidőm lejárt,", en: "I have been your customer for six years, my loyalty period has ended" },
};
let slowNext = false;
// The next model call takes 3 s (the "busy" flows: a tap arrives while the agent is thinking).
export const slowDown = () => void (slowNext = true);
export async function stubModel(req: any, HU = false) {
  const contents: any[] = req.contents ?? [];
  const last = contents.at(-1);
  const said = (last?.parts ?? []).map((p: any) => p.text ?? "").join("");
  const reply = (parts: any[]) => ({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }] });
  const call = (name: string, a: object) => ({ functionCall: { name, args: a } });
  const hu = /Írj nekik|Tárgyald le|Hungarian/.test(said) || HU;
  const tag = hu ? "(modell-csonk)" : "(stub model)";
  if (slowNext) {
    slowNext = false;
    await new Promise((r) => setTimeout(r, 3000));
  }
  const fr = (last?.parts ?? []).find((p: any) => p.functionResponse)?.functionResponse;
  if (fr) {
    const monthly = /in 720 hours|2027|2026/.test(JSON.stringify(fr)) && /Check that the next bill/.test(JSON.stringify(contents.at(-2) ?? {}));
    const msg = monthly ? (hu ? "Egy hónap múlva megnézem, hogy a számlán már az új ár szerepel-e." : "I'll check in a month that your bill shows the new price.") : hu ? "Holnap rákérdezek, válaszoltak-e." : "I'll check tomorrow whether they answered.";
    return reply([{ text: fr.name === "follow_up" ? `${tag} ${msg}` : "" }]);
  }
  const deal = /deal #(\d+)/.exec(said)?.[1];
  if (said.startsWith("[Tapped “") && /Write to them|Írj nekik/.test(said)) {
    const other = /deal #\d+ \([^,]+, ([^)]+)\)/.exec(said)?.[1] ?? "";
    const d = DRAFTS[other] ?? { text: `Hello ${other || "there"},\n\nI'd like to review the price of my plan before it continues. Can you offer a better rate?\n\nThanks,\nDemo Dóra` };
    return reply([
      { text: `${tag} ${hu ? "A hűségidő lejárt, ez a legjobb pillanat: kérjük az új ügyfeles árat. Itt a levél, nézd át." : "Your loyalty period is over, so this is the moment: ask for the price new customers get. Here's the message, have a look."}` },
      call("approve_draft", { deal_id: Number(deal), text: d.text, ...(d.en && !hu ? { translation: d.en } : {}) }),
    ]);
  }
  if (said.startsWith("[They tapped Edit")) {
    const original = said.split("):\n")[1]?.split("\n\nTheir change:")[0] ?? "";
    const change = /Their change: ([\s\S]*?)\nRewrite/.exec(said)?.[1] ?? "";
    const known = Object.entries(CHANGES).find(([k]) => change.toLowerCase().includes(k) || change.includes("6 éve"))?.[1];
    const text = known ? original.replace(known.find, known.hu) : original;
    const en = DRAFTS.Yettel.en!.replace("my loyalty period has ended", known?.en ?? "my loyalty period has ended");
    return reply([call("approve_draft", { deal_id: Number(deal), text, ...(hu ? {} : { translation: en }) })]);
  }
  if (said.startsWith("[They picked offer")) {
    const amount = /offer [A-C]: ([\d\s ]+Ft)/.exec(said)?.[1]?.trim() ?? "";
    return reply([
      call("approve_draft", {
        deal_id: Number(deal),
        text: `Tisztelt Yettel Ügyfélszolgálat!\n\nKöszönöm a telefonos ajánlatot. Elfogadom a havi ${amount} díjat ugyanarra a 20 GB-os csomagra, hűségidő nélkül. Kérem, küldjék el írásban a visszaigazolást.\n\nKöszönöm,\nDemo Dóra`,
        ...(hu ? {} : { translation: `Dear Yettel Customer Service, thank you for the offer on the phone. I accept the monthly price of ${amount} for the same 20 GB plan, with no commitment. Please confirm it in writing. Thank you, Demo Dóra` }),
      }),
    ]);
  }
  if (said.startsWith("[They approved accepting")) return reply([call("follow_up", { deal_id: Number(deal), in_hours: 24 * 30, why: "Check that the next bill shows the new price." })]);
  if (said.startsWith("[They approved draft")) return reply([call("follow_up", { deal_id: Number(deal), in_hours: 24, why: "Check whether they answered the approved message." })]);
  if (said.startsWith("[The person approved the call")) return reply([{ text: `${tag} ${hu ? "Úton van a hívás. Utána elmondom, mi történt." : "The call to them is on its way. I'll tell you how it went."}` }]);
  if (said.startsWith("[")) return reply([{ text: `${tag} ${said.slice(0, 120)}` }]);
  return reply([{ text: `${tag} You wrote: ${said.slice(0, 200)}` }]);
}

