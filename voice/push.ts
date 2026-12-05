// Telling people who chat on the website that Pariti wrote while their page was closed: a browser notification
// (Web Push, the `web-push` library; subscriptions kept in their thread's metadata) and an email through the
// website (web/app/api/mail, Cloudflare Email Service), at most one every MAIL_GAP so a burst of messages is one email.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import webpush, { type PushSubscription } from "web-push";
import * as A from "./agent.ts";

const env = (k: string, d = "") => process.env[k] || d;
// The server's key pair (VAPID): from the environment, or made once and kept with the data.
const vapid = (() => {
  if (env("WEB_PUSH_PUBLIC_KEY") && env("WEB_PUSH_PRIVATE_KEY")) return { publicKey: env("WEB_PUSH_PUBLIC_KEY"), privateKey: env("WEB_PUSH_PRIVATE_KEY") };
  const dir = env("DATA_DIR", new URL("./.data", import.meta.url).pathname);
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/web-push.json`;
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(webpush.generateVAPIDKeys()), { mode: 0o600 });
  return JSON.parse(readFileSync(file, "utf8")) as { publicKey: string; privateKey: string };
})();
webpush.setVapidDetails(`mailto:${env("WEB_PUSH_CONTACT", "hello@pariti.co")}`, vapid.publicKey, vapid.privateKey);
export const pushKey = () => vapid.publicKey;

export async function subscribe(person: string, sub: PushSubscription) {
  if (!/^https:\/\//.test(sub?.endpoint ?? "") || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error("Not a push subscription.");
  const subs = ((await A.meta(person)).push ?? []) as PushSubscription[];
  await A.setMeta(person, { push: [...subs.filter((s) => s.endpoint !== sub.endpoint), sub].slice(-5) });
}
const MAIL_GAP = 30 * 60_000;
const WEB = env("WEB_URL", "https://pariti.co");

// A notification on each browser they turned them on in (subscriptions the browser dropped are removed), and an email.
export async function notify(person: string, text: string) {
  await Promise.all([pushAll(person, text), mail(person, text)]);
}

async function mail(person: string, text: string) {
  const m = await A.meta(person);
  if (m.mailed && Date.now() - m.mailed < MAIL_GAP) return;
  const to = await A.emailOf(person).catch(() => null);
  if (!to || !env("VOICE_SECRET")) return;
  await A.setMeta(person, { mailed: Date.now() });
  const body = `${text.replace(/\*/g, "").slice(0, 2000)}\n\nReply in your chat: ${env("APP_URL", WEB)}/app\n\n— Pariti`;
  const res = await fetch(`${env("APP_URL", WEB)}/api/mail`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-voice-secret": env("VOICE_SECRET") },
    body: JSON.stringify({ to, subject: "Pariti wrote to you", text: body }),
  }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }) as const);
  if (!res.ok) console.error(`email to …${A.digits(person).slice(-4)}: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

async function pushAll(person: string, text: string) {
  const subs = ((await A.meta(person)).push ?? []) as PushSubscription[];
  const gone: string[] = [];
  for (const sub of subs)
    await webpush.sendNotification(sub, JSON.stringify({ title: "Pariti", body: text.replace(/\*/g, "").slice(0, 180), url: "/app" }), { TTL: 7 * 86400 }).catch((e) => {
      if (e.statusCode === 404 || e.statusCode === 410) gone.push(sub.endpoint);
      else console.error(`push to …${A.digits(person).slice(-4)}: ${e.statusCode ?? e.message}`);
    });
  if (gone.length) await A.setMeta(person, { push: subs.filter((s) => !gone.includes(s.endpoint)) });
}
