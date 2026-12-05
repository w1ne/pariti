// Points the Telegram bot at the server's webhook, or away from it, and sets the bot's command menu.
//
//   node --env-file=.env scripts/telegram-webhook.ts set [url]   # default url: PUBLIC_URL/telegram
//   node --env-file=.env scripts/telegram-webhook.ts info
//   node --env-file=.env scripts/telegram-webhook.ts delete      # needed before polling with the same bot
//
// Needs TELEGRAM_BOT_TOKEN, and TELEGRAM_WEBHOOK_SECRET for set (1-256 characters: A-Z a-z 0-9 _ -).
// Telegram sends that secret back in the X-Telegram-Bot-Api-Secret-Token header; server.ts checks it.
// The token is never printed.

const token = process.env.TELEGRAM_BOT_TOKEN ?? "";
if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set.");
const [what = "info", arg] = process.argv.slice(2);

async function tg(method: string, body: object = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const out = (await res?.json().catch(() => ({}))) as { ok?: boolean; result?: any; description?: string } | undefined;
  if (!out?.ok) throw new Error(`Telegram ${method}: ${out?.description ?? "network error"}`);
  return out.result;
}

const me = await tg("getMe");
if (what === "set") {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) throw new Error("TELEGRAM_WEBHOOK_SECRET must be 1-256 characters of A-Z a-z 0-9 _ -.");
  const url = arg ?? `${(process.env.PUBLIC_URL ?? "").replace(/\/$/, "")}/telegram`;
  if (!url.startsWith("https://")) throw new Error(`Telegram needs an https address; got "${url}". Set PUBLIC_URL or pass the address.`);
  await tg("setWebhook", { url, secret_token: secret, allowed_updates: ["message", "callback_query"] });
  // The same menu as telegram.ts COMMANDS (not imported: that would start the agent and its database).
  await tg("setMyCommands", {
    commands: [
      { command: "deals", description: "Your contracts and bills · A szerződéseid" },
      { command: "demo", description: "Try it with 5 demo deals · Kipróbálás demóval" },
      { command: "help", description: "What Pariti does · Mit csinál a Pariti" },
    ],
  });
  console.log(`@${me.username}: webhook set to ${url}`);
} else if (what === "delete") {
  await tg("deleteWebhook", { drop_pending_updates: false });
  console.log(`@${me.username}: webhook removed; polling (TELEGRAM_POLL=1) can be used now`);
} else {
  const i = await tg("getWebhookInfo");
  console.log(`@${me.username}: webhook ${i.url || "(none: polling possible)"}, ${i.pending_update_count} waiting${i.last_error_message ? `, last error: ${i.last_error_message}` : ""}`);
}
