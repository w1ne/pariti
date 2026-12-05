// The dashboard. People get here from the sign-in link Pariti sends on WhatsApp; anyone else is asked to message Pariti.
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
