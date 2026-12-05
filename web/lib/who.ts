// The one place the website decides who is asking: the dashboard page and every dashboard API route call who().
// Either the dashboard link's cookie (lib/session.ts) or a Clerk sign-in. The agent server gets { owner } or { clerk }.
import { auth } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { clerkServerOn } from "./clerk";
import { identify, LINK_COOKIE, type Who } from "./session";

export type { Who };

// `req` is given by API routes: a POST on the cookie must come from this site (CSRF).
export async function who(req?: Request): Promise<Who | null> {
  return identify({
    req,
    cookie: (await cookies()).get(LINK_COOKIE)?.value,
    secret: process.env.VOICE_SECRET,
    clerk: async () => (clerkServerOn() ? (await auth()).userId : null),
  });
}

export const signedOut = () => Response.json({ error: "Sign in first." }, { status: 401 });
// For the agent server's query string.
export const whoQuery = (w: Who) => new URLSearchParams(w).toString();
