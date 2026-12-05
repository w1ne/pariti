// The Google Drive files the person picked: the agent server downloads and checks them (at most 5).
import { callAgent } from "@/lib/agent";
import { signedOut, who } from "@/lib/who";

export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return signedOut();
  const { ids } = (await req.json().catch(() => ({}))) as { ids?: unknown };
  return callAgent("/account/google-files", { method: "POST", body: JSON.stringify({ ids, ...w }) });
}
