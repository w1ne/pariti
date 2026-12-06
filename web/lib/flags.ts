// Feature flags: the one place for them. Each is fixed when the site is built (next.config.ts `env`), so server and
// browser agree and the code behind an off flag is dead and left out of the bundle.

// The chat with Pariti on the website (the dashboard's chat panel, /api/chat, /api/push). Off unless the site is built
// with NEXT_PUBLIC_WEB_CHAT=1; off, "Talk to Pariti" opens the chat in WhatsApp.
export const webChat = process.env.WEB_CHAT === "1";
