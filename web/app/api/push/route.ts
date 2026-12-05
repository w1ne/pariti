// Browser notifications for the website chat: the server's public key, and this browser's subscription.
import { auth } from "@clerk/nextjs/server";
import { callAgent } from "@/lib/agent";
import { clerkServerOn } from "@/lib/clerk";

export const GET = () => callAgent("/web/push");

export async function POST(req: Request) {
  const userId = clerkServerOn() ? (await auth()).userId : null;
  if (!userId) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { subscription } = (await req.json().catch(() => ({}))) as { subscription?: object };
  return callAgent("/web/push", { method: "POST", body: JSON.stringify({ clerk: userId, subscription }) });
}
