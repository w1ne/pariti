import { clearSessionCookie, sameOrigin } from "@/lib/session";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response("Forbidden", { status: 403 });
  return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": clearSessionCookie() } });
}
