// Pariti answers a voice message with a voice message: Gemini reads the reply aloud, opusenc makes it
// a WhatsApp voice note (Ogg/Opus). The text still follows, for links and for reading back.
import { spawn } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import type { Send } from "./agent.ts";

const env = (k: string, d = "") => process.env[k] ?? d;
const MAX = 900; // longer replies (a report, a list of offers) are read, not listened to

// What is read aloud: the words, without WhatsApp formatting, links or button hints.
export function spoken(text: string) {
  const t = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_~`]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return t.length && t.length <= MAX && /\p{L}/u.test(t) ? t : "";
}

// Gemini's audio (a WAV file, or raw 16-bit mono PCM) to Ogg/Opus, the format WhatsApp plays as a voice note.
function opus(audio: Buffer, rate: number) {
  const raw = audio.subarray(0, 4).toString("latin1") === "RIFF" ? [] : ["--raw", "--raw-bits", "16", "--raw-rate", String(rate), "--raw-chan", "1"];
  return new Promise<Buffer>((ok, fail) => {
    const p = spawn("opusenc", ["--quiet", ...raw, "--speech", "-", "-"]);
    const out: Buffer[] = [];
    p.stdout.on("data", (d) => out.push(d));
    p.on("error", fail);
    p.on("close", (code) => (code === 0 ? ok(Buffer.concat(out)) : fail(new Error(`opusenc exited ${code}`))));
    p.stdin.on("error", () => {});
    p.stdin.end(audio);
  });
}

export async function speak(text: string) {
  const ai = new GoogleGenAI({ apiKey: env("GEMINI_API_KEY"), httpOptions: { apiVersion: "v1beta" } });
  const res = await ai.models.generateContent({
    model: env("GEMINI_TTS_MODEL", "gemini-3.8-flash-tts"),
    contents: [{ parts: [{ text: `Say in a warm, calm voice, as a helpful assistant on WhatsApp:\n${text}` }] }],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: env("GEMINI_TTS_VOICE", "Charon") } } },
    },
  });
  const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part?.inlineData?.data) throw new Error("speech: no audio in the answer");
  const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? "")?.[1] ?? 24000);
  return opus(Buffer.from(part.inlineData.data, "base64"), rate);
}

type Voice = (to: string, data: Buffer) => Promise<unknown>;

// `send`, but each reply is first said as a voice note. If speaking fails, the text still goes.
export function withVoice(send: Send, voice: Voice): Send {
  const out = (async (to: string, body: string, buttons?: string[]) => {
    const words = spoken(body);
    if (words) await speak(words).then((ogg) => voice(to, ogg)).catch((e) => console.error("voice reply:", e.message));
    return send(to, body, buttons);
  }) as Send;
  return Object.assign(out, send); // keeps send.card and the other ways to send
}
