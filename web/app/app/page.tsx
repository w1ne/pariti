// The web app: chat with Pariti and see what it keeps. Signed out: sign up or sign in (or the link Pariti sends on WhatsApp).
// Rendered on the server with the account in it, so the dashboard shows before any script runs.
import { notFound } from "next/navigation";
import { callAgent } from "@/lib/agent";
import { clerkServerOn } from "@/lib/clerk";
import { who, whoQuery } from "@/lib/who";
import { SiteLook } from "../site-look";
import { WithClerk } from "../with-clerk";
import { Dashboard } from "./dashboard";
import { WhatsappFirst } from "./whatsapp-first";

export const metadata = { title: "Your Pariti" };
// Decided per request: the sign-in is read when the page is opened, not when the site is built.
export const dynamic = "force-dynamic";

export default async function AppPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const accountView = (await searchParams).view === "account";
  const w = await who();
  if (!w) {
    if (!clerkServerOn()) notFound();
    return (
      <WithClerk>
        <WhatsappFirst />
      </WithClerk>
    );
  }
  const res = await callAgent(`/account?${whoQuery(w)}`);
  const body = await res.json();
  // The conversation is not shown on the dashboard: not sent either.
  if (res.ok) delete body.chat;
  const dashboard = (
    <SiteLook>
      <Dashboard accountView={accountView} linkSession={"owner" in w} initial={res.ok ? body : null} initialError={res.ok ? "" : (body.error ?? "Failed.")} />
    </SiteLook>
  );
  // Opened from the WhatsApp link (a cookie): no Clerk on the page at all.
  return "owner" in w ? dashboard : <WithClerk accountBar={false}>{dashboard}</WithClerk>;
}
