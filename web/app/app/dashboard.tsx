"use client";

import { useCallback, useEffect, useState } from "react";
import { AccountView, type Account } from "../settings/account";
import { WhatsappFirst } from "./whatsapp-first";

// Everything Pariti keeps for the signed-in person. A signed-in user that did not come from WhatsApp has no data.
export function Dashboard() {
  const [a, setA] = useState<(Account & { linked: true }) | { linked: false } | null>(null);
  const [error, setError] = useState("");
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
    load(fetch("/api/account"));
  }, [load]);

  const change = (body: object) =>
    load(fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const callMe = async () => {
    const r = await fetch("/api/account/call", { method: "POST" });
    const body = await r.json().catch(() => ({}));
    return body.message ?? body.error ?? "Failed.";
  };

  if (error && !a) return <main className="page py-16">{error}</main>;
  if (!a) return <main className="page py-16 text-muted">Loading…</main>;
  return a.linked ? <AccountView a={a} change={change} justConnected={justConnected} callMe={callMe} /> : <WhatsappFirst />;
}
