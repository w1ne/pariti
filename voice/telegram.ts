// Telegram: a second channel into the same agent, deals, rich flows and cards as WhatsApp.
//
// A Telegram user is one person, keyed "tg:<user id>". agent.ts stores that as "tg-<user id>" (A.digits):
// not digits, so no phone number from outside can ever become a Telegram person's key.
// Incoming messages, files and voice notes go through the same handler as WhatsApp (whatsapp.ts),
// taps on buttons too, so rich.ts and the agent work the same here.
//
// Two ways in: long polling (TELEGRAM_POLL=1, for a laptop) or the webhook POST /telegram (server.ts),
// checked with the X-Telegram-Bot-Api-Secret-Token header (TELEGRAM_WEBHOOK_SECRET).
// TELEGRAM_BOT_TOKEN is only read from the environment, and never logged: errors never carry a URL.
//
// Telegram limits (Bot API): message text 4096 characters, caption 1024, callback_data 1-64 bytes,
// and every callback query must be answered (answerCallbackQuery).

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as A from "./agent.ts";
import type { Phone, Send } from "./agent.ts";
import * as R from "./rich.ts";
import { mediaLoaders, whatsapp } from "./whatsapp.ts";

const env = (k: string, d = "") => process.env[k] || d;
export const telegramOn = () => !!env("TELEGRAM_BOT_TOKEN");
export const LIMITS = { text: 4096, caption: 1024, callbackData: 64 };

// One Bot API call. The token is in the URL, so errors are rebuilt without it.
export async function tg(method: string, body?: object | FormData): Promise<any> {
  const init: RequestInit =
    body instanceof FormData ? { method: "POST", body } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) };
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/${method}`, init);
  } catch {
    throw new Error(`Telegram ${method}: network error`);
  }
  const out = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: any; description?: string; error_code?: number };
  if (!out.ok) throw Object.assign(new Error(`Telegram ${method}: ${out.description ?? res.status}`), { code: out.error_code ?? res.status });
  return out.result;
}

// --- Who: "tg:<id>" outside, "tg-<id>" in storage. ---
export const isTelegram = (to: string) => /^\s*\+?\s*tg[:-]/i.test(to); // also "+tg-42"
const chatOf = (to: string) => A.digits(to).slice(A.TG_PREFIX.length);

// --- Text: WhatsApp's *bold* and _italic_ as Telegram HTML; long messages split on line breaks. ---
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const html = (s: string) =>
  esc(s)
    .replace(/\*([^*\n]+)\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/gm, "$1<i>$2</i>");
// Pieces short enough to stay under 4096 characters once formatted.
export function pieces(s: string, max = 3500) {
  const out: string[] = [];
  let rest = s;
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < max / 2) cut = rest.lastIndexOf(" ", max);
    if (cut < max / 2) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\s+/, "");
  }
  if (rest || !out.length) out.push(rest);
  return out;
}
type Keyboard = { inline_keyboard: { text: string; callback_data: string }[][] };
// A message; when Telegram refuses the formatting, the same text goes once more without it.
async function message(chat_id: string, text: string, keyboard?: Keyboard) {
  const markup = keyboard ? { reply_markup: keyboard } : {};
  return tg("sendMessage", { chat_id, text: html(text), parse_mode: "HTML", ...markup }).catch((e: Error & { code?: number }) => {
    if (e.code === 400 && /parse entities/i.test(e.message)) return tg("sendMessage", { chat_id, text, ...markup });
    throw e;
  });
}
// callback_data is 1-64 bytes. Our ids are short; one that is not cannot be a button.
const fits = (data: string) => data.length > 0 && Buffer.byteLength(data, "utf8") <= LIMITS.callbackData;

// --- Sending: the agent's Send, with rich.ts lists and buttons as inline keyboards, and card pictures. ---
export const tgSend: Send = async (to, body, buttons) => {
  const chat_id = chatOf(to);
  const parts = pieces(body);
  for (const [i, part] of parts.entries()) {
    // The agent's own buttons (ask_with_buttons): a tap comes back as the button's text, as on WhatsApp.
    const keyboard = i === parts.length - 1 && buttons?.length ? { inline_keyboard: buttons.slice(0, 3).map((t, j) => [{ text: t, callback_data: `t:${j}` }]) } : undefined;
    await message(chat_id, part, keyboard).catch((e) => console.error(`telegram send to …${chat_id.slice(-4)}: ${e.message}`));
  }
};
// rich.ts hands over Meta's interactive object (it is built for WhatsApp first); the same choices as a keyboard.
tgSend.rich = async (to, interactive: any) => {
  const chat_id = chatOf(to);
  const head = interactive.header?.text ? `*${interactive.header.text}*\n\n` : "";
  const foot = interactive.footer?.text ? `\n\n_${interactive.footer.text}_` : "";
  let text = head + (interactive.body?.text ?? "");
  let rows: { id: string; title: string }[];
  if (interactive.type === "list") {
    const items = (interactive.action?.sections ?? []).flatMap((s: any) => s.rows ?? []);
    // The descriptions go in the message, numbered like the buttons (button text is short on a phone).
    text += "\n\n" + items.map((r: any, i: number) => `${i + 1}. *${r.title}*${r.description ? ` · ${r.description}` : ""}`).join("\n");
    rows = items.map((r: any, i: number) => ({ id: r.id, title: `${i + 1}. ${r.title}` }));
  } else rows = (interactive.action?.buttons ?? []).map((b: any) => ({ id: b.reply.id, title: b.reply.title }));
  const bad = rows.find((r) => !fits(r.id));
  if (bad) throw new Error(`callback_data over ${LIMITS.callbackData} bytes: ${bad.id.length} characters`); // rich.ts falls back to numbered text
  await message(chat_id, text + foot, { inline_keyboard: rows.map((r) => [{ text: r.title, callback_data: r.id }]) });
};
// A card picture, uploaded (a laptop's card site is not reachable from Telegram's servers, so not by URL).
tgSend.image = async (to, png) => {
  const form = new FormData();
  form.append("chat_id", chatOf(to));
  form.append("photo", new Blob([new Uint8Array(png)], { type: "image/png" }), "card.png");
  await tg("sendPhoto", form);
};

// The phone, for every channel: nobody can ring a Telegram person (no number), wherever the request comes from
// (a follow-up, the agent, a scheduled check-in). Calls to the other side are not affected.
// A customer is rung only on a plain E.164 number: never a Telegram key, with or without a "+".
export const routePhone = (phone?: Phone): Phone | undefined =>
  phone && {
    ...phone,
    callCustomer: (to) =>
      isTelegram(to) || !/^\+?[1-9]\d{7,14}$/.test(to.replace(/[\s()-]/g, ""))
        ? Promise.resolve("FAILED: this person uses Telegram, where calls to them are not possible yet. Tell them plainly.")
        : phone.callCustomer(to),
  };

// One Send for every channel: Telegram people get Telegram, everyone else WhatsApp, as before.
export function route(wa: Send): Send {
  const send: Send = (to, body, buttons) => (isTelegram(to) ? tgSend(to, body, buttons) : wa(to, body, buttons));
  send.rich = (to, i) => (isTelegram(to) ? tgSend.rich!(to, i) : wa.rich ? wa.rich(to, i) : Promise.reject(new Error("no rich messages")));
  send.image = (to, png) => (isTelegram(to) ? tgSend.image!(to, png) : wa.image ? wa.image(to, png) : Promise.reject(new Error("no pictures")));
  return send;
}

// Files: whatsapp.ts downloads "tg:<file_id>" through here (up to 20 MB, Telegram's limit for bots).
mediaLoaders.tg = async (fileId: string) => {
  const f = await tg("getFile", { file_id: fileId });
  const res = await fetch(`https://api.telegram.org/file/bot${env("TELEGRAM_BOT_TOKEN")}/${f.file_path}`).catch(() => null);
  if (!res?.ok) throw new Error("Could not download the file from Telegram.");
  return Buffer.from(await res.arrayBuffer());
};

// --- Words ---
const W = {
  English: {
    hello: (name: string) =>
      `Hi${name ? ` ${name}` : ""}! I'm *Pariti*, an AI agent that lowers your bills and contracts: phone, internet, energy, subscriptions, rent.\n\nI find what you really pay, then I write to them or call them for you. *You approve everything*: nothing is sent, accepted or signed without your tap.\n\nSend me a bill (photo or PDF), tell me what you pay for, or tap /deals.`,
    demo: "Here are five *DEMO* deals to try me with. They are clearly marked; /demo off removes only them.",
    help: "*Pariti* lowers your bills.\n\n/deals your contracts and bills\n/demo add five clearly marked demo deals (/demo off removes them)\n/help this message\n\nSend a bill as a photo or PDF, or a voice message. I'm an AI: you approve every message and call before it happens.",
    noCalls: "Calls to people on Telegram are not possible yet. I can write to you here, or you can call the WhatsApp number.",
  },
  Hungarian: {
    hello: (name: string) =>
      `Szia${name ? ` ${name}` : ""}! A *Pariti* vagyok, egy mesterséges intelligencia, amely lefaragja a számláidat és szerződéseidet: telefon, internet, energia, előfizetések, albérlet.\n\nMegnézem, mennyit fizetsz valójában, aztán írok vagy telefonálok helyetted. *Mindent te hagysz jóvá*: semmi nem megy el, semmit nem fogadok el és nem írok alá a koppintásod nélkül.\n\nKüldj egy számlát (fotó vagy PDF), írd meg, mire fizetsz, vagy koppints: /deals.`,
    demo: "Itt van öt *DEMÓ* szerződés, hogy kipróbálhass. Jól láthatóan jelölve vannak; a /demo off csak ezeket törli.",
    help: "A *Pariti* lefaragja a számláidat.\n\n/deals a szerződéseid és számláid\n/demo öt jelölt demó szerződés (a /demo off törli őket)\n/help ez az üzenet\n\nKüldj számlát fotóként vagy PDF-ként, vagy hangüzenetet. Mesterséges intelligencia vagyok: minden üzenetet és hívást te hagysz jóvá.",
    noCalls: "Telegramon még nem tudlak felhívni. Itt írhatok neked, vagy hívd a WhatsApp-számot.",
  },
};
export const COMMANDS = [
  { command: "deals", description: "Your contracts and bills · A szerződéseid" },
  { command: "demo", description: "Try it with 5 demo deals · Kipróbálás demóval" },
  { command: "help", description: "What Pariti does · Mit csinál a Pariti" },
];

// --- Incoming ---

// Telegram's language as a hint: Hungarian for "hu", else English. A language chosen in the settings wins (rich.ts).
async function hint(from: string, code?: string) {
  const lang = code?.toLowerCase().startsWith("hu") ? "Hungarian" : "English";
  if ((await A.meta(from)).lang !== lang) await A.setMeta(from, { lang });
  return R.langFor(from);
}

// People on Telegram have no phone number to call them on; calls to the other side work as on WhatsApp.
const forTelegram = (phone?: Phone): Phone | undefined => routePhone(phone);

// One person's updates are handled one after the other, as they arrived.
const lines = new Map<string, Promise<unknown>>();
export function handle(u: any, phone?: Phone) {
  const who = String(u.callback_query?.from?.id ?? u.message?.from?.id ?? "");
  if (!who) return Promise.resolve();
  const run = (lines.get(who) ?? Promise.resolve()).catch(() => {}).then(() => update(u, phone));
  lines.set(who, run);
  return run.catch((e) => console.error("telegram update:", e instanceof Error ? e.message : e)).finally(() => lines.get(who) === run && lines.delete(who));
}

async function update(u: any, phone?: Phone) {
  const send = tgSend; // a Telegram person always gets Telegram
  const tphone = forTelegram(phone);

  // A tap on an inline button: always answered, the keyboard removed so it cannot be tapped twice,
  // then the same path as a WhatsApp tap (rich.ts first, then the agent).
  if (u.callback_query) {
    const q = u.callback_query;
    const from = `tg:${q.from.id}`;
    await tg("answerCallbackQuery", { callback_query_id: q.id }).catch((e) => console.error(e.message));
    if (q.message) await tg("editMessageReplyMarkup", { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    if (q.message?.chat?.type && q.message.chat.type !== "private") return;
    const button = (q.message?.reply_markup?.inline_keyboard ?? []).flat().find((b: any) => b.callback_data === q.data);
    const title = String(button?.text ?? "").replace(/^\d+\.\s*/, "");
    await hint(from, q.from.language_code);
    // The agent's own buttons come back as their text; ours carry their id, as on WhatsApp.
    if (String(q.data).startsWith("t:")) return whatsapp({ From: from, Body: title, NumMedia: "0" }, send, tphone);
    return whatsapp({ From: from, Body: title, NumMedia: "0", Reply: String(q.data), ProfileName: q.from.first_name ?? "" }, send, tphone);
  }

  const m = u.message;
  if (!m?.from || m.chat?.type !== "private") return; // one person, one private chat; groups are not served
  const from = `tg:${m.from.id}`;
  const lang = await hint(from, m.from.language_code);
  const w = W[lang];
  let text: string = m.text ?? m.caption ?? "";

  // Commands: /start (and the link t.me/<bot>?start=demo), /deals, /demo, /help.
  const cmd = /^\/(\w+)(?:@\w+)?(?:\s+(.*))?$/s.exec(text.trim());
  if (cmd) {
    const [, name, arg = ""] = cmd;
    const c = name.toLowerCase();
    if (c === "start") {
      await A.setMeta(from, { lastHeard: Date.now() });
      await send(from, w.hello(m.from.first_name ?? ""));
      if (arg.trim().toLowerCase() !== "demo") return;
      await R.loadDemo(from);
      await send(from, w.demo);
      return whatsapp({ From: from, Body: "my deals", NumMedia: "0" }, send, tphone);
    }
    if (c === "help") return void (await send(from, w.help));
    if (c === "deals") return whatsapp({ From: from, Body: "my deals", NumMedia: "0" }, send, tphone);
    if (c === "demo") {
      if (/^(off|ki)$/i.test(arg.trim())) {
        await R.removeDemo(from);
        return void (await send(from, R.text(lang).demoOff));
      }
      await R.loadDemo(from);
      await send(from, w.demo);
      return whatsapp({ From: from, Body: "my deals", NumMedia: "0" }, send, tphone);
    }
    text = text.replace(/^\/\w+(@\w+)?\s*/, ""); // an unknown command: the rest goes to the agent
  }

  // Files: the biggest size of a photo, a document (PDF or image), a voice note or audio.
  const photo = m.photo?.at?.(-1);
  const file = photo ? { id: photo.file_id, type: "image/jpeg" } : m.document ? { id: m.document.file_id, type: m.document.mime_type ?? "application/octet-stream" } : m.voice ?? m.audio ? { id: (m.voice ?? m.audio).file_id, type: (m.voice ?? m.audio).mime_type ?? "audio/ogg" } : null;
  return whatsapp(
    { From: from, Body: text, NumMedia: file ? "1" : "0", ...(file ? { MediaUrl0: `tg:${file.id}`, MediaContentType0: file.type } : {}), ProfileName: m.from.first_name ?? "" },
    send,
    tphone,
  );
}

// --- Long polling (a laptop): one poller at a time, held by a lock file next to the database. ---
export async function poll(phone?: Phone, dataDir = env("DATA_DIR", new URL("./.data", import.meta.url).pathname)) {
  const lock = join(dataDir, "telegram-poll.lock");
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, "utf8"));
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = pid !== process.pid;
    } catch {}
    if (alive) throw new Error(`Telegram: another process (pid ${pid}) is already polling. Stop it first.`);
  }
  writeFileSync(lock, String(process.pid));
  const unlock = () => rmSync(lock, { force: true });
  process.on("exit", unlock);
  for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => (unlock(), process.exit(0)));

  const me = await tg("getMe");
  await tg("setMyCommands", { commands: COMMANDS }).catch((e) => console.error(e.message));
  console.log(`telegram: polling as @${me.username} (try https://t.me/${me.username}?start=demo)`);
  let offset = 0;
  for (;;) {
    try {
      const updates = await tg("getUpdates", { offset, timeout: 50, allowed_updates: ["message", "callback_query"] });
      for (const u of updates) {
        offset = u.update_id + 1;
        void handle(u, phone);
      }
    } catch (e) {
      const code = (e as { code?: number }).code;
      if (code === 409) {
        // Telegram allows one getUpdates at a time, and none while a webhook is set.
        console.error("telegram: polling stopped. Another process polls this bot, or a webhook is set for it (scripts/telegram-webhook.ts info). Use a separate test bot, or delete the webhook.");
        unlock();
        return;
      }
      if (code === 401) {
        console.error("telegram: the bot token was refused. Check TELEGRAM_BOT_TOKEN.");
        unlock();
        return;
      }
      console.error(e instanceof Error ? e.message : e);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
