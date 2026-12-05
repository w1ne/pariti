// The Worker's entry: the Next.js site built by OpenNext, plus mail and the health check. Cloudflare Email Routing sends
// bills+<id>@pariti.co here; the raw message goes to the agent server (/email), which reads it.
// Every 5 minutes (wrangler.jsonc `triggers`) it checks the agent server's /health from outside, and emails ALERT_EMAIL
// when the server is down, the database fails or backups stopped: at most once an hour while it lasts, and once when it is fixed.

// @ts-ignore .open-next/worker.js is made by the build
import { default as site } from "./.open-next/worker.js";

type Mailer = { send(m: { to: string; from: { email: string; name: string }; subject: string; text: string }): Promise<unknown> };
type Env = { VOICE_URL?: string; VOICE_SECRET?: string; ALERT_EMAIL?: string; EMAIL?: Mailer };

// What the last check found, kept in the Worker's cache (no database needed): "down since <ms>" or nothing.
const STATE = "https://health.pariti.internal/state";
const cache = () => (caches as unknown as { default: Cache }).default;
const remember = (v: string | null) =>
  v === null ? cache().delete(STATE) : cache().put(STATE, new Response(v, { headers: { "cache-control": "max-age=604800" } }));

async function check(env: Env) {
  if (!env.VOICE_URL) return;
  const res = await fetch(`${env.VOICE_URL}/health`, { signal: AbortSignal.timeout(10_000) }).catch((e) => e as Error);
  const body = res instanceof Error ? null : await res.json().catch(() => null);
  const problem =
    res instanceof Error ? `The agent server does not answer (${res.message}).`
    : !res.ok || !body?.ok ? [body?.database?.ok === false && `Database: ${body.database.detail}.`, body?.backup?.ok === false && `Backups: ${body.backup.detail}.`].filter(Boolean).join(" ") || `The agent server answered ${res.status}.`
    : "";
  const before = await cache().match(STATE).then((r: Response | undefined) => (r ? r.text() : ""));
  const [since, lastAlert] = before.split(",").map(Number);
  const now = Date.now();
  const mail = (subject: string, text: string) =>
    env.ALERT_EMAIL && env.EMAIL ? env.EMAIL.send({ to: env.ALERT_EMAIL, from: { email: "hello@pariti.co", name: "Pariti health" }, subject, text }) : Promise.resolve(console.error(subject, text));
  if (problem) {
    console.error(`health: ${problem}`);
    if (!lastAlert || now - lastAlert > 3600_000) {
      await mail(`Pariti is not healthy: ${problem.slice(0, 80)}`, `${problem}\n\nChecked ${env.VOICE_URL}/health at ${new Date(now).toISOString()}.\nWhat to do: docs/operations.md, "When something breaks".`);
      await remember(`${since || now},${now}`);
    } else await remember(`${since || now},${lastAlert}`);
  } else if (since) {
    await mail("Pariti is healthy again", `The agent server, database and backups are fine again since ${new Date(now).toISOString()} (problem started ${new Date(since).toISOString()}).`);
    await remember(null);
  }
}
type Mail = { to: string; raw: ReadableStream; rawSize: number; setReject(reason: string): void };

export default {
  fetch: site.fetch,
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(check(env));
  },
  async email(message: Mail, env: Env) {
    if (!env.VOICE_URL || !env.VOICE_SECRET) throw new Error("VOICE_URL or VOICE_SECRET is not set");
    if (message.rawSize > 25_000_000) return message.setReject("Message too large");
    const res = await fetch(`${env.VOICE_URL}/email`, {
      method: "POST",
      headers: { "content-type": "message/rfc822", "x-voice-secret": env.VOICE_SECRET, "x-to": message.to },
      body: await new Response(message.raw).arrayBuffer(),
    });
    if (res.status === 404) return message.setReject("Unknown address");
    // Anything else that failed is thrown, so the sender's server tries again later.
    if (!res.ok) throw new Error(`agent server answered ${res.status}`);
  },
};
