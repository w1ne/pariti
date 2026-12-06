"use client";

// /admin for someone not signed in with Clerk (the WhatsApp dashboard link is not enough): sign in with GitHub or
// the admin email, then the page checks who it is.
import { SignIn } from "@clerk/nextjs";

export function AdminSignIn() {
  return (
    <main className="page py-16">
      <SignIn routing="hash" fallbackRedirectUrl="/admin" />
    </main>
  );
}
