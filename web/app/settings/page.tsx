"use client";

import { useEffect, useState } from "react";
import { AccountView, type Account } from "./account";

// The settings page, opened from the private link Pariti sends on WhatsApp (?t=...).
export default function Settings() {
  const [t, setT] = useState("");
  const [a, setA] = useState<Account | null>(null);
  const [error, setError] = useState("");
  const [justConnected, setJustConnected] = useState(false);

  async function load(res: Promise<Response>) {
    const r = await res;
    const body = await r.json().catch(() => ({ error: "Failed." }));
    if (!r.ok) return setError(body.error ?? "Failed.");
    setA(body);
  }
  useEffect(() => {
    const token = new URLSearchParams(location.search).get("t") ?? "";
    setT(token);
    setJustConnected(new URLSearchParams(location.search).get("google") === "connected");
    if (!token) { location.replace("/app?view=account"); return; }
    load(fetch(`/api/settings?t=${encodeURIComponent(token)}`));
  }, []);
  const change = (body: object) =>
    load(fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t, ...body }) }));

  if (error) return <main className="dashboard-main dashboard-state">{error}</main>;
  if (!a) return <main className="dashboard-main dashboard-state text-(--muted-foreground)">Loading…</main>;
  return <AccountView accountView a={a} change={change} justConnected={justConnected} />;
}
