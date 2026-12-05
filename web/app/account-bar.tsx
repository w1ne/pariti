"use client";

// A thin bar at the top of every page rendered by the app (the home page is a plain HTML file).
// Sign-in and sign-up are on /app. WhatsApp people can also sign in with the link Pariti sends there.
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
