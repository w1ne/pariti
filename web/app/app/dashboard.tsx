"use client";

import { useCallback, useEffect, useState } from "react";
import { AccountView, type Account } from "../settings/account";
import { SignOutButton } from "@clerk/nextjs";
import { TalkButton } from "./talk-button";

// The signed-in person's Pariti: everything Pariti keeps for them.
// People who signed up here get a website account on the first visit; WhatsApp people see the same conversation as there.
// `initial` is the account as the server rendered it (page.tsx); the page fetches it itself only when that failed.
type Loaded = (Account & { linked: true }) | { linked: false };
export function Dashboard({ initial = null, initialError = "", accountView = false, linkSession = false }: { initial?: Loaded | null; initialError?: string; accountView?: boolean; linkSession?: boolean }) {
  const [a, setA] = useState<Loaded | null>(initial);
  const [error, setError] = useState(initialError);
  const [justConnected, setJustConnected] = useState(false);

  const load = useCallback(async (res: Promise<Response>) => {
    const r = await res;
    const body = await r.json().catch(() => ({ error: "Failed." }));
    if (!r.ok) return setError(body.error ?? "Failed.");
    setError("");
    setA(body);
  }, []);
  useEffect(() => {
    setJustConnected(new URLSearchParams(location.search).get("google") === "connected");
    if (!initial) load(fetch("/api/account"));
  }, [load, initial]);

  const change = (body: object) =>
    load(fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const callMe = async () => {
    const r = await fetch("/api/account/call", { method: "POST" });
    const body = await r.json().catch(() => ({}));
    return body.message ?? body.error ?? "Failed.";
  };

  if (error && !a) return <main className="dashboard-main dashboard-state"><p>{error}</p><div className="mt-3 flex flex-wrap items-center gap-4"><button className="dashboard-button dashboard-button-sm" onClick={() => load(fetch("/api/account"))}>Retry</button> <a className="dashboard-link" href="/app">Back to Pariti</a></div></main>;
  if (!a) return <main className="dashboard-main dashboard-state text-(--muted-foreground)">Loading…</main>;
  // Everything was deleted (and the website account with it).
  if (!a.linked) return <main className="dashboard-main dashboard-state">Deleted. <a className="dashboard-link" href="/">Back to Pariti</a></main>;
  // No chat on the page itself: "Talk to Pariti" opens it, with the voice call (talk-button.tsx).
  return (
    <AccountView signOut={accountView ? (linkSession ? <form action="/api/account/logout" method="POST"><button className="dashboard-button dashboard-button-outline dashboard-button-sm" type="submit">Sign out</button></form> : <SignOutButton redirectUrl="/"><button type="button" className="dashboard-button dashboard-button-outline dashboard-button-sm">Sign out</button></SignOutButton>) : undefined} actionError={error} picker accountView={accountView} a={a} change={change} justConnected={justConnected} callMe={callMe} audioUrl={(id) => `/api/account/calls/${id}/audio`} docUrl={(id) => `/api/account/documents/${id}`}>
      {!accountView && <TalkButton callMe={callMe} web={a.web} />}
    </AccountView>
  );
}
