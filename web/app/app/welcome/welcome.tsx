"use client";

import { useClerk } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";

// Signs in with the one-time ticket (Clerk sign-in token) and opens the dashboard.
// The plain client calls (create, then setActive): the hook's ticket() never finished on some phones.
export function Welcome() {
  const clerk = useClerk();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (!clerk.loaded || started.current) return;
    started.current = true;
    (async () => {
      const ticket = new URLSearchParams(location.search).get("ticket") ?? "";
      if (!ticket) return setError("This link is incomplete.");
      // Someone else is signed in on this browser: sign them out, then come back to this link.
      if (clerk.user) return clerk.signOut({ redirectUrl: location.href });
      const res = await clerk.client?.signIn.create({ strategy: "ticket", ticket }).catch(() => null);
      if (res?.status !== "complete" || !res.createdSessionId) return setError("This link was used already or has expired.");
      await clerk.setActive({ session: res.createdSessionId });
      location.replace("/app");
    })();
  }, [clerk, clerk.loaded]);

  return (
    <main className="page py-16">
      {error ? (
        <>
          <p>{error} Write <span className="font-mono text-ink">dashboard</span> to Pariti on WhatsApp for a new one.</p>
          <a className="btn" href={`/wa?text=${encodeURIComponent("dashboard")}`}>
            Open WhatsApp
          </a>
        </>
      ) : (
        <p className="text-muted">Signing you in…</p>
      )}
    </main>
  );
}
