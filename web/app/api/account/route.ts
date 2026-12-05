// The dashboard's data (/app), for whoever lib/who.ts finds: the dashboard link's cookie or a Clerk sign-in.
import { callAgent } from "@/lib/agent";
import { clearSessionCookie } from "@/lib/session";
import { signedOut, who, whoQuery } from "@/lib/who";

export async function GET(req: Request) {
  const w = await who(req);
  if (!w) return signedOut();
  return callAgent(`/account?${whoQuery(w)}`);
}

export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return signedOut();
  // Identity comes only from who(): an owner or clerk in the body is dropped.
  const { owner: _o, clerk: _c, ...body } = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const res = await callAgent("/account", { method: "POST", body: JSON.stringify({ ...body, ...w }) });
  // Everything was deleted: the link's cookie goes with it.
  if ("owner" in w && body.erase) res.headers.append("set-cookie", clearSessionCookie());
  return res;
}
