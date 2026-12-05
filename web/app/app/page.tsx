// The web app: chat with Pariti and see what it keeps. Signed out: sign up or sign in (or the link Pariti sends on WhatsApp).
import { auth } from "@clerk/nextjs/server";
import { notFound } from "next/navigation";
import { clerkServerOn } from "@/lib/clerk";
import { Dashboard } from "./dashboard";
import { WhatsappFirst } from "./whatsapp-first";

export const metadata = { title: "Your Pariti" };
// Decided per request: the sign-in is read when the page is opened, not when the site is built.
export const dynamic = "force-dynamic";

export default async function AppPage() {
  if (!clerkServerOn()) notFound();
  const { userId } = await auth();
  return userId ? <Dashboard /> : <WhatsappFirst />;
}
