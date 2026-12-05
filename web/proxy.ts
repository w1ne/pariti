// Clerk reads the sign-in on each request here. Without Clerk keys every request passes straight through.
import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { clerkServerOn } from "@/lib/clerk";

const clerk = clerkMiddleware();

export default function proxy(req: NextRequest, ev: NextFetchEvent) {
  return clerkServerOn() ? clerk(req, ev) : NextResponse.next();
}

export const config = {
  // Pages (not Next.js files or static files) and the dashboard's API. The other API routes do not need it.
  matcher: ["/((?!_next|api|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/api/account/:path*", "/api/chat", "/api/push", "/api/talk/tool", "/api/voice"],
};
