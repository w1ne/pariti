"use client";

// A thin bar at the top of every page rendered by the app (the home page is a plain HTML file).
// There is no sign-in form: the account is the WhatsApp number, and Pariti sends the sign-in link there.
import { Show, UserButton } from "@clerk/nextjs";

export function AccountBar() {
  return (
    <div className="flex items-center justify-end gap-4 px-5 pt-3 text-sm">
      <a href="/app" className="text-muted hover:text-ink">
        Your Pariti
      </a>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </div>
  );
}
