import { PLAIN } from "@/lib/plain";
import { GoogleGenAI, Modality } from "@google/genai";
import { auth } from "@clerk/nextjs/server";
import { clerkServerOn } from "@/lib/clerk";

// A signed-in person's own call (`mine`): the agent server's brief for them, with their memory and the same tools as a
// phone call. The browser hands each tool call back through /api/talk/tool.
async function ownBrief() {
  const userId = clerkServerOn() ? (await auth()).userId : null;
  if (!userId || !process.env.VOICE_URL || !process.env.VOICE_SECRET) return null;
  const res = await fetch(`${process.env.VOICE_URL}/web/brief`, { method: "POST", headers: { "Content-Type": "application/json", "x-voice-secret": process.env.VOICE_SECRET }, body: JSON.stringify({ clerk: userId }) }).catch(() => null);
  return res?.ok ? ((await res.json()) as { instructions: string; voice: string; tools: { name: string; description: string; parameters: object }[] }) : null;
}

// Hands the browser a short-lived, single-use pass for one voice session, so the real key
// never leaves the server. The agent's instructions are fixed here, not in the browser.

const MODEL = process.env.GEMINI_LIVE_MODEL ?? "gemini-4-live";

function instructions(context: string, hungarian: boolean) {
  return [
    `You are Pariti, an AI agent that helps people negotiate contracts and quotes before they sign or pay. You are talking to the customer by voice.`,
    `You speak Hungarian and English fluently. Open in ${hungarian ? "Hungarian" : "English"}; if the customer answers in another language, switch to it at once. Short warm sentences, one question at a time. ${PLAIN} Open by saying you are Pariti, an AI.`,
    context
      ? `The customer's document has already been checked. Findings:\n${context}\nTell them the headline in one sentence, then ask which clause worries them most. Explain clauses in plain words, say what to ask for and what to settle for, and if they want, play the other side so they can practise the conversation. Use only the amounts given in the findings; never work out new ones.`
      : `They are on the Pariti website. Pariti negotiates bills down: it calls the provider and its rivals for the customer, pools everyone on the same provider who renews in the same month into one ask, and brings the offers back on WhatsApp, where the customer picks one. Nothing happens before their yes. Find out which bill is on their mind, who the provider is, what they pay a month and when the contract renews or ends. Then ask them to send a photo or PDF of the bill to Pariti on WhatsApp, using the button on this page, so Pariti can start. Ask whether you may keep what they told you for that chat: if yes, ask for their WhatsApp number with the country code and repeat it back digit by digit. If not, that is fine: nothing is kept.`,
    `Never give legal advice, never promise a result, and never invent facts about a document you have not been shown.`,
  ].join("\n");
}

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: "Voice is not set up on this server." }, { status: 500 });
  const { context = "", mine = false } = (await req.json().catch(() => ({}))) as { context?: string; mine?: boolean };
  const own = mine ? await ownBrief() : null;
  if (mine && !own) return Response.json({ error: "Sign in first." }, { status: 401 });
  const config = {
    responseModalities: [Modality.AUDIO],
    systemInstruction: own ? `${own.instructions}\nThis call is in their web browser on the Pariti website.` : instructions(String(context).slice(0, 6000), /^hu/i.test(req.headers.get("accept-language") ?? "")),
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    ...(own && {
      tools: [{ functionDeclarations: own.tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }],
      ...(own.voice && own.voice !== "auto" && { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: own.voice } } } }),
    }),
  };
  try {
    const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: "v1alpha" } });
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(Date.now() + 15 * 60_000).toISOString(),
        newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
        liveConnectConstraints: { model: MODEL, config },
      },
    });
    return Response.json({ token: token.name, model: MODEL, config });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not start voice." }, { status: 502 });
  }
}
