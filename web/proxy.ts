// Clerk reads the sign-in on each request here. Without Clerk keys every request passes straight through, and so does
// a dashboard request with a valid dashboard-link cookie (lib/session.ts): lib/who.ts then never asks Clerk.
import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { clerkServerOn } from "@/lib/clerk";
import { LINK_COOKIE, verifySession } from "@/lib/session";

const clerk = clerkMiddleware();

// The dashboard and its API: what a link-cookie user opens. Other pages (admin) always go through Clerk.
const dashboard = (path: string) => path === "/app" || path.startsWith("/api/");

export default async function proxy(req: NextRequest, ev: NextFetchEvent) {
  // The WhatsApp link (app/l) never needs Clerk.
  if (!clerkServerOn() || req.nextUrl.pathname.startsWith("/l/")) return NextResponse.next();
  if (dashboard(req.nextUrl.pathname) && (await verifySession(req.cookies.get(LINK_COOKIE)?.value, process.env.VOICE_SECRET))) return NextResponse.next();
  return clerk(req, ev);
}

export const config = {
  // Pages (not Next.js files or static files) and the dashboard's API. The other API routes do not need it.
  matcher: ["/((?!_next|api|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/api/account/:path*", "/api/chat", "/api/push", "/api/talk/tool", "/api/talk/end", "/api/callme", "/api/voice"],
};
