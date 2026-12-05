// The end of a browser voice session on /talk: kept in the signed-in person's own memory; anonymous visitors' are not kept.
import { callAgent } from "@/lib/agent";
import { signedOut, who } from "@/lib/who";

export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return signedOut();
  const { transcript = "" } = (await req.json().catch(() => ({}))) as { transcript?: string };
  return callAgent("/voice/web", { method: "POST", body: JSON.stringify({ ...w, transcript: String(transcript).slice(0, 20000) }) });
}
