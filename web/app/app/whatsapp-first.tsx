"use client";

// /app for someone not signed in: sign up or sign in on the website (Clerk), or use Pariti on WhatsApp.
// WhatsApp people sign in with the link Pariti sends there ("dashboard").
import { SignIn } from "@clerk/nextjs";

export function WhatsappFirst() {
  return (
    <main className="page py-16">
      <h1 className="title">Chat with Pariti</h1>
      <p>Sign up to chat with Pariti here: tell it what you pay for, attach a bill or contract, and it negotiates for you.</p>
      <SignIn routing="hash" withSignUp fallbackRedirectUrl="/app" signUpFallbackRedirectUrl="/app" />
      <p className="text-sm text-muted">
        Already use Pariti on WhatsApp? Write <span className="font-mono text-ink">dashboard</span> there and it sends you a link that signs you in here.{" "}
        <a className="link" href={`/wa?text=${encodeURIComponent("dashboard")}`}>Open WhatsApp</a>
      </p>
    </main>
  );
}
