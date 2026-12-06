// Browser notifications for the website chat: the server's public key, and this browser's subscription.
import { callAgent } from "@/lib/agent";
import { webChat } from "@/lib/flags";
import { signedOut, who } from "@/lib/who";

// Only the web chat uses these; off with it (lib/flags.ts).
const off = () => new Response("Not found", { status: 404 });

export const GET = () => (webChat ? callAgent("/web/push") : off());

export async function POST(req: Request) {
  if (!webChat) return off();
  const w = await who(req);
  if (!w) return signedOut();
  const { subscription } = (await req.json().catch(() => ({}))) as { subscription?: object };
  return callAgent("/web/push", { method: "POST", body: JSON.stringify({ ...w, subscription }) });
}
