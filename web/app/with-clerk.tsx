// Clerk (sign-in) and the account bar, for the pages that use them: admin, settings, /app/welcome, the sign-in on /app.
// The public pages ((site): home, privacy, talk) have their own header and no Clerk.
// Not in the root layout: ClerkProvider loads Clerk's scripts on every page it wraps, and the dashboard opened from
// the WhatsApp link (a cookie, lib/session.ts) needs none. Without Clerk keys the pages are exactly as before.
import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";
import { AccountBar } from "./account-bar";
import { clerkOn } from "@/lib/clerk";

export function WithClerk({ children, accountBar = true }: { children: ReactNode; accountBar?: boolean }) {
  if (!clerkOn()) return children;
  return (
    <ClerkProvider
      appearance={{
        variables: { colorPrimary: "#d9663f", colorPrimaryForeground: "#faf5ec", colorForeground: "#1f3d36", colorMutedForeground: "#4f625c", colorBackground: "#fffdf8", colorInput: "#fffdf8", colorBorder: "#e3d8c3", fontFamily: "var(--font-inter), system-ui, sans-serif", borderRadius: "1rem" },
      }}
    >
      {accountBar && <AccountBar />}
      {children}
    </ClerkProvider>
  );
}

// A segment's layout that adds it.
export default function ClerkLayout({ children }: { children: ReactNode }) {
  return <WithClerk>{children}</WithClerk>;
}
