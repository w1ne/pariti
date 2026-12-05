"use client";

// What Pariti keeps about one person, and their settings. Shown on the settings page (WhatsApp link)
// and on the dashboard (/app, signed in on the website).

import { useState, useSyncExternalStore, type ReactNode } from "react";

export type DealFee = { currency: string; percent: number; months: number; mode: string; savingsMonth: number; feeMonth: number; upfront: number; monthsLeft: number; totalSaved: number };
const money = (n: number, cur: string) => `${n.toLocaleString("en-GB")} ${cur}`;
// Dates in the reader's own time zone and format, which the server does not know: the server-rendered page (and the
// hydration that follows it) shows UTC, then the browser's own right after.
const noop = () => () => {};
const useInBrowser = () => useSyncExternalStore(noop, () => true, () => false);
function When({ ms, date = false }: { ms: number; date?: boolean }) {
  const local = useInBrowser();
  const o: Intl.DateTimeFormatOptions = date ? { dateStyle: "medium" } : { dateStyle: "medium", timeStyle: "short" };
  return <>{local ? new Date(ms).toLocaleString(undefined, o) : `${new Date(ms).toLocaleString("en-GB", { ...o, timeZone: "UTC" })}${date ? "" : " UTC"}`}</>;
}
type CallRow = NonNullable<Account["calls"]>[number];

// One call: who, when, how long and the summary; opened, the recording and the transcript.
function CallItem({ c, audioUrl, change }: { c: CallRow; audioUrl?: (id: string) => string; change: (body: object) => Promise<unknown> }) {
  return (
    <details>
      <summary className="cursor-pointer">
        <span className="text-ink">{c.with || (c.counterpart ? `+${c.counterpart}` : "Unknown number")}</span>
        <span className="text-sm text-muted">
          {" "}· {c.direction === "in" ? "incoming" : "outgoing"} · <When ms={c.started_at} /> · {Math.floor(c.duration_s / 60)}:{String(c.duration_s % 60).padStart(2, "0")}
        </span>
        {c.summary && <span className="block text-sm text-muted">{c.summary}</span>}
      </summary>
      {c.audio && audioUrl && <audio className="mt-3 w-full" controls preload="none" src={audioUrl(c.id)} />}
      <p className="mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap text-sm">{c.transcript || "Nothing was said."}</p>
      <button className="danger mt-2 text-sm" onClick={() => confirm("Delete this call, its recording and transcript?") && change({ deleteCall: c.id })}>
        Delete
      </button>
    </details>
  );
}

export type Account = {
  number: string;
  voices: string[];
  settings: { voice?: string; language?: string };
  memory: string[];
  deals: {
    id: number; what: string; other?: string; cost?: string; renews?: string; status: string; evidence?: string; next?: string; at?: number; fee?: DealFee;
    amount?: number; newAmount?: number; currency?: string;
    documents?: { id: string; title: string; kind: string; status: string; created_at: number }[];
    offers?: { label: string; amount?: number; detail?: string; lockInMonths?: number | null; permanent?: boolean }[];
  }[];
  billing?: { card: boolean; terms: { percent: number; months: number; mode: string }; charges: { id: string; dealId: number; period: string; amount: number; currency: string; status: string; createdAt: number; paidAt: number | null }[] };
  calls?: { id: string; counterpart: string; with: string; direction: "in" | "out"; kind: string; started_at: number; duration_s: number; transcript: string; summary: string; audio: boolean }[];
  chat: { who: "you" | "pariti"; text: string; image?: string; buttons?: string[] }[];
  document: string | null;
  email?: string;
  checkIn?: number | null;
  google: string | null;
  googleConnect: string | null;
  integrations: { name: string; state: "connected" | "waiting"; detail: string }[];
  web?: boolean; // signed up on the website: no phone number

  error?: string;
};

// Shared classes from globals.css.
const card = "card";
const h2 = "label";

// `callMe` is given on the dashboard: a button that has Pariti ring the person's linked number.
// `audioUrl` is given on the dashboard: where a call's recording plays from.
// `children` is the dashboard's chat: shown at the top, in place of the read-only conversation.
export function AccountView({ a, change, justConnected, callMe, audioUrl, docUrl, children }: { a: Account; change: (body: object) => Promise<unknown>; justConnected: boolean; callMe?: () => Promise<string>; audioUrl?: (id: string) => string; docUrl?: (id: string) => string; children?: ReactNode }) {
  const [saved, setSaved] = useState(false);
  const [calling, setCalling] = useState("");

  async function setSetting(k: "voice" | "language", v: string) {
    await change({ settings: { ...a.settings, [k]: v } });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  const select = "field";
  return (
    <main className="page">
      <header className="flex items-baseline justify-between">
        <h1 className="title">Your Pariti</h1>
        <span className="text-sm text-muted">{a.number}</span>
      </header>

      {children}

      {callMe && !a.web && (
        <section className={card}>
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm">A three-minute call: Pariti asks what you pay for, and carries on in WhatsApp.</p>
            <button
              className="btn shrink-0"
              disabled={calling === "…"}
              onClick={async () => {
                setCalling("…");
                setCalling(await callMe());
              }}
            >
              Call me now
            </button>
          </div>
          {calling && calling !== "…" && <p className="mt-3 text-sm text-muted">{calling}</p>}
        </section>
      )}

      <section className={card}>
        <div className="flex items-center justify-between">
          <h2 className={h2}>Voice</h2>
          {saved && <span className="chip">Saved</span>}
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="text-sm">
            Voice on calls
            <select className={select} value={a.settings.voice ?? "auto"} onChange={(e) => setSetting("voice", e.target.value)}>
              {a.voices.map((v) => (
                <option key={v} value={v}>
                  {v === "auto" ? "Let Pariti choose" : v}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Language
            <select className={select} value={a.settings.language ?? "auto"} onChange={(e) => setSetting("language", e.target.value)}>
              <option value="auto">From my phone number</option>
              <option value="Hungarian">Hungarian</option>
              <option value="English">English</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-sm text-muted">Used from your next call.</p>
      </section>

      <section className={card}>
        <h2 className={h2}>Connected</h2>
        {justConnected && a.google && <p className="mt-3 text-sm font-semibold text-clay">Google connected as {a.google}.</p>}
        <ul className="mt-3 divide-y divide-line">
          {a.integrations.map((i) => (
            <li key={i.name} className="flex items-center justify-between gap-4 py-3">
              <div>
                <div className="text-ink">{i.name}</div>
                <div className="text-sm text-muted">{i.detail}</div>
              </div>
              {i.name === "Google" && a.google ? (
                <button className="danger shrink-0 text-sm underline" onClick={() => change({ disconnectGoogle: true })}>
                  Disconnect
                </button>
              ) : i.name === "Google" && a.googleConnect ? (
                <a className="btn text-sm" href={a.googleConnect}>
                  Connect Google
                </a>
              ) : (
                <span className={i.state === "connected" ? "chip" : "chip bg-mist text-muted"}>
                  {i.state === "connected" ? "Connected" : "Waiting"}
                </span>
              )}
            </li>
          ))}
        </ul>
        {a.email && (
          <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
            Forward bills and contracts to <span className="select-all font-mono text-ink">{a.email}</span> and Pariti checks them.
          </p>
        )}
      </section>

      <section className={card}>
        <h2 className={h2}>Your deals</h2>
        {a.deals.length === 0 && <p className="mt-3 text-sm text-muted">None yet. Tell Pariti what you pay for, or send a contract.</p>}
        <ul className="mt-3 divide-y divide-line">
          {a.deals.map((d) => {
            const dealCalls = (a.calls ?? []).filter((c) => d.other && c.with === d.other);
            return (
              <li key={d.id} className="py-3">
                <details>
                  <summary className="cursor-pointer list-none">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-ink">
                        {d.what}
                        {d.other ? <span className="text-muted"> · {d.other}</span> : null}
                      </span>
                      <span className="chip shrink-0">{d.status.replace(/_/g, " ")}</span>
                    </div>
                    <div className="text-sm text-muted">
                      {[d.cost, d.renews && `renews ${d.renews}`, dealCalls.length && `${dealCalls.length} call${dealCalls.length > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}
                    </div>
                  </summary>
                  <div className="mt-2 space-y-2 border-l-2 border-line pl-3 text-sm">
                    {d.fee && (
                      <p className="text-muted">
                        Saving {money(d.fee.savingsMonth, d.fee.currency)}/month · fee {d.fee.mode === "upfront" ? `${money(d.fee.upfront, d.fee.currency)} once` : `${money(d.fee.feeMonth, d.fee.currency)}/month`} · {d.fee.monthsLeft} of {d.fee.months} months left · saved so far {money(d.fee.totalSaved, d.fee.currency)}
                      </p>
                    )}
                    {d.status === "agreed" && d.amount != null && d.newAmount != null && (
                      <p>
                        Won: {money(d.amount, d.currency ?? "HUF")} → <strong>{money(d.newAmount, d.currency ?? "HUF")}</strong>
                      </p>
                    )}
                    {d.offers?.length && !["agreed", "no_deal", "dropped"].includes(d.status) ? (
                      <div>
                        <p className="text-ink">Offers on the table</p>
                        <ul className="mt-1 space-y-1">
                          {d.offers.map((o, i) => (
                            <li key={i} className="text-muted">
                              {"ABC"[i] ?? i + 1}: {o.amount != null ? money(o.amount, d.currency ?? "HUF") : o.label}
                              {(o.lockInMonths ?? 0) > 0 ? `, ${o.lockInMonths}-month commitment` : ", no commitment"}
                              {o.permanent === false ? ", temporary price" : ""}
                              {o.detail ? ` · ${o.detail}` : ""}
                            </li>
                          ))}
                        </ul>
                        <a className="link mt-1 inline-block" href={`/wa?text=${encodeURIComponent(`offers`)}`}>
                          Choose one in WhatsApp
                        </a>
                      </div>
                    ) : null}
                    {d.evidence && <p>Their words: “{d.evidence}”</p>}
                    {d.at && <p className="text-muted">Next, <When ms={d.at} />: {d.next}</p>}
                    {dealCalls.length > 0 && (
                      <ul className="space-y-2">
                        {dealCalls.map((c) => (
                          <li key={c.id}>
                            <CallItem c={c} audioUrl={audioUrl} change={change} />
                          </li>
                        ))}
                      </ul>
                    )}
                    {docUrl && d.documents?.length ? (
                      <div>
                        <p className="text-muted">Documents</p>
                        <ul className="space-y-1">
                          {d.documents.map((x) => (
                            <li key={x.id}>
                              {x.title} <span className="chip">{x.status}</span>{" "}
                              <a className="underline" href={`${docUrl(x.id)}?pdf=1`} target="_blank" rel="noreferrer">open</a> ·{" "}
                              <a className="underline" href={`${docUrl(x.id)}?pdf=1&download=1`}>download PDF</a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {!d.evidence && !d.at && !dealCalls.length && !d.fee && !d.offers?.length && !d.documents?.length && <p className="text-muted">Nothing more yet.</p>}
                    <button className="danger text-sm" onClick={() => confirm(`Remove ${d.what}${d.other ? ` with ${d.other}` : ""} from your deals?`) && change({ forgetDeal: d.id })}>
                      Remove
                    </button>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        {a.checkIn && <p className="mt-3 text-sm text-muted">Weekly check-in {a.web ? "in the chat" : "on WhatsApp"}: next on <When ms={a.checkIn} date />.</p>}
      </section>

      <section className={card}>
        <h2 className={h2}>Billing</h2>
        <p className="mt-3 text-sm text-muted">
          Free unless Pariti saves you money: then {a.billing?.terms.percent ?? 25}% of what you save, for {a.billing?.terms.months ?? 12} months. {a.billing?.card ? "A card is saved." : "No card saved yet."}
        </p>
        {!a.billing?.charges.length && <p className="mt-3 text-sm text-muted">No charges yet.</p>}
        <ul className="mt-3 divide-y divide-line">
          {a.billing?.charges.map((c) => (
            <li key={c.id} className="flex items-baseline justify-between gap-4 py-2 text-sm">
              <span>{c.period === "upfront" ? "Fee, once" : c.period} · {a.deals.find((d) => d.id === c.dealId)?.what ?? `deal ${c.dealId}`}</span>
              <span className="flex shrink-0 gap-3">
                {money(c.amount, c.currency)}
                <span className="chip">{c.status}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h2 className={h2}>Calls</h2>
        {!a.calls?.length && <p className="mt-3 text-sm text-muted">No calls yet. Every call is recorded and transcribed, and shows up here.</p>}
        <ul className="mt-3 divide-y divide-line">
          {a.calls?.map((c) => (
            <li key={c.id} className="py-3">
              <CallItem c={c} audioUrl={audioUrl} change={change} />
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h2 className={h2}>What Pariti remembers</h2>
        {a.memory.length === 0 && <p className="mt-3 text-sm text-muted">Nothing yet.</p>}
        <ul className="mt-3 space-y-2">
          {a.memory.map((m, i) => (
            <li key={i} className="flex items-start justify-between gap-4">
              <span>{m}</span>
              <button className="danger shrink-0 text-sm" onClick={() => change({ forget: i })}>
                Forget
              </button>
            </li>
          ))}
        </ul>
        {a.document && <p className="mt-4 text-sm text-muted">Current document: {a.document}</p>}
      </section>

      {!children && <section className={card}>
        <h2 className={h2}>Conversation</h2>
        {a.chat.length === 0 && <p className="mt-3 text-sm text-muted">No messages yet.</p>}
        <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
          {a.chat.map((m, i) => (
            <div key={i} className={m.who === "you" ? "ml-10 rounded-xl bg-bubble p-3" : "mr-10 rounded-xl border border-line bg-cream p-3"}>
              <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{m.text}</p>
            </div>
          ))}
        </div>
      </section>}

      <button
        className="danger text-sm underline"
        onClick={() => {
          if (confirm("Delete your conversation, memory and settings? This cannot be undone.")) change({ erase: true });
        }}
      >
        Delete everything Pariti keeps about me
      </button>
    </main>
  );
}
