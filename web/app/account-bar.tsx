"use client";

// A thin bar at the top of the app's own pages (/app, /settings, /admin). The public pages (home, /privacy, /talk)
// have the shared site header instead.
// Sign-in and sign-up are on /app. WhatsApp people can also sign in with the link Pariti sends there.
import { Show, UserButton } from "@clerk/nextjs";
import { usePathname } from "next/navigation";

const PUBLIC = ["/", "/privacy", "/talk"];

export function AccountBar() {
  const path = usePathname();
  if (PUBLIC.includes(path)) return null;
  return (
    <div className="account-bar flex items-center justify-end gap-4 px-5 pt-3 text-sm">
      <a href="/app" className="text-muted hover:text-ink">
        Your Pariti
      </a>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </div>
  );
}
