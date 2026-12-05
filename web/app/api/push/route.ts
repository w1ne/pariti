// Browser notifications for the website chat: the server's public key, and this browser's subscription.
import { callAgent } from "@/lib/agent";
import { signedOut, who } from "@/lib/who";

export const GET = () => callAgent("/web/push");

export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return signedOut();
  const { subscription } = (await req.json().catch(() => ({}))) as { subscription?: object };
  return callAgent("/web/push", { method: "POST", body: JSON.stringify({ ...w, subscription }) });
}
