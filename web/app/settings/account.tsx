"use client";

// What Pariti keeps about one person. Shown on the dashboard (/app) and on the settings page (WhatsApp link).
// Top to bottom: the money, offers waiting for their decision, one card per deal (its calls inside), other calls,
// then settings, folded. No chat here: "Talk to Pariti" opens it. In the home page's look (site-look.tsx).

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { header } from "@/content/site";
import { Logo } from "../(site)/blocks/logo";

export type DealFee = { currency: string; percent: number; months: number; mode: string; savingsMonth: number; feeMonth: number; upfront: number; monthsLeft: number; totalSaved: number };
type Offer = { label: string; amount?: number; detail?: string; lockInMonths?: number | null; permanent?: boolean };
type Deal = Account["deals"][number];
type CallRow = NonNullable<Account["calls"]>[number];

export type Account = {
  number: string;
  voices: string[];
  settings: { voice?: string; language?: string };
  memory: string[];
  deals: {
    id: number; what: string; other?: string; cost?: string; renews?: string; noticeDays?: number; status: string; evidence?: string; next?: string; at?: number; fee?: DealFee;
    amount?: number; newAmount?: number; currency?: string; period?: "month" | "year";
    emails?: { to: string; subject: string; at: number }[]; // sent from their Gmail
    documents?: { id: string; title: string; kind: string; status: string; created_at: number }[];
    offers?: Offer[];
  }[];
  billing?: { card: boolean; terms: { percent: number; months: number; mode: string }; charges: { id: string; dealId: number; period: string; amount: number; currency: string; status: string; createdAt: number; paidAt: number | null }[] };
  calls?: { id: string; counterpart: string; with: string; deal_id?: number | null; direction: "in" | "out"; kind: string; started_at: number; duration_s: number; transcript: string; summary: string; audio: boolean }[];
  chat?: { who: "you" | "pariti"; text: string; image?: string; buttons?: string[] }[]; // not sent to the dashboard
  document: string | null;
  email?: string;
  checkIn?: number | null;
  tasks?: { id: number; what: string; status: string; deal_id: number | null; note: string; updated_at: number }[]; // what Pariti still does for them, or waits for
  google: string | null;
  googleConnect: string | null;
  gmail?: boolean;
  gmailConnect?: string | null;
  gmailSend?: boolean;
  integrations: { name: string; state: "connected" | "waiting"; detail: string }[];
  web?: boolean; // signed up on the website: no phone number

  error?: string;
};

// Money the way Pariti writes it in WhatsApp (voice/rich.ts price): "20 297 Ft".
function price(n: number, currency = "HUF") {
  if (currency === "HUF") return `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} Ft`;
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n)} ${currency}`;
  }
}
// Several currencies stay apart: "1 807 Ft + €4".
const total = (rows: { amount: number; currency: string }[]) => {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.currency, (by.get(r.currency) ?? 0) + r.amount);
  return [...by].filter(([, n]) => n > 0).map(([c, n]) => price(n, c)).join(" + ");
};
const TASK_STATE: Record<string, string> = { open: "working on it", waiting_customer: "waiting for you", waiting_other_side: "waiting for the other side" };
const perMonth = (n: number, period?: string) => (period === "year" ? n / 12 : n);
const DONE = ["agreed", "no_deal", "dropped"];
const openOffers = (d: Deal) => (DONE.includes(d.status) ? [] : (d.offers ?? []));
const name = (d: Deal) => d.other ?? d.what;
const wa = (text: string) => `/wa?text=${encodeURIComponent(text)}`;
const minutes = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// Dates in the reader's own time zone and format, which the server does not know: the server-rendered page (and the
// hydration that follows it) shows UTC, then the browser's own right after.
const noop = () => () => {};
const useInBrowser = () => useSyncExternalStore(noop, () => true, () => false);
function When({ ms, date = false }: { ms: number; date?: boolean }) {
  const local = useInBrowser();
  const o: Intl.DateTimeFormatOptions = date ? { dateStyle: "medium" } : { dateStyle: "medium", timeStyle: "short" };
  return <>{local ? new Date(ms).toLocaleString(undefined, o) : `${new Date(ms).toLocaleString("en-GB", { ...o, timeZone: "UTC" })}${date ? "" : " UTC"}`}</>;
}

// Shared classes (the home page's palette, from site.css variables).
const card = "rounded-2xl border border-(--border) bg-(--card) p-5";
const label = "text-xs font-semibold uppercase tracking-wider text-(--muted-foreground)";
const muted = "text-sm text-(--muted-foreground)";
const primary = "inline-flex h-10 items-center justify-center rounded-md bg-(--primary) px-4 text-sm font-medium text-(--primary-foreground) hover:opacity-90 disabled:opacity-50";
const quiet = "inline-flex h-10 items-center justify-center rounded-md border border-(--border) bg-(--card) px-4 text-sm font-medium hover:bg-(--accent)";
const small = "text-sm text-(--muted-foreground) underline-offset-4 hover:text-(--foreground) hover:underline";

// The money: what Pariti saved and what they owe it, from fee plans, agreed deals and charges. Nothing won yet: the
// best open offer. Only figures that exist; no line at all when there are none.
function MoneyLine({ a }: { a: Account }) {
  const won = a.deals.flatMap((d) => {
    if (d.fee) return [{ amount: d.fee.savingsMonth, currency: d.fee.currency, saved: d.fee.totalSaved }];
    if (d.status === "agreed" && d.amount != null && d.newAmount != null && d.newAmount < d.amount)
      return [{ amount: perMonth(d.amount - d.newAmount, d.period), currency: d.currency ?? "HUF", saved: 0 }];
    return [];
  });
  const owed = (a.billing?.charges ?? []).filter((c) => c.status === "pending" || c.status === "failed");
  const figures = [
    won.length && { n: total(won), what: "saved a month" },
    won.some((w) => w.saved > 0) && { n: total(won.map((w) => ({ amount: w.saved, currency: w.currency }))), what: "saved so far" },
    owed.length && { n: total(owed), what: "you owe Pariti" },
  ].filter((f): f is { n: string; what: string } => !!f && !!f.n);
  if (figures.length)
    return (
      <section className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        {figures.map((f) => (
          <div key={f.what}>
            <div className="font-display text-2xl font-bold sm:text-3xl">{f.n}</div>
            <div className={muted}>{f.what}</div>
          </div>
        ))}
      </section>
    );
  // The open offer that saves the most against what they pay now.
  const best = a.deals
    .flatMap((d) => openOffers(d).filter((o) => o.amount != null && d.amount != null && o.amount < d.amount).map((o) => ({ d, o, saves: d.amount! - o.amount! })))
    .sort((x, y) => y.saves - x.saves)[0];
  if (!best) return null;
  return (
    <section>
      <div className="font-display text-xl font-bold sm:text-2xl">
        {name(best.d)}: {price(best.d.amount!, best.d.currency)} → {price(best.o.amount!, best.d.currency)} offered
      </div>
      <div className={muted}>Waiting for your yes.</div>
    </section>
  );
}

function offerText(o: Offer, d: Deal) {
  return [o.amount != null ? `${price(o.amount, d.currency)}${d.period === "year" ? " a year" : " a month"}` : o.label, (o.lockInMonths ?? 0) > 0 ? `${o.lockInMonths}-month commitment` : o.lockInMonths === 0 ? "no commitment" : "", o.permanent === false ? "temporary price" : ""].filter(Boolean).join(", ");
}

// Offers waiting for their choice. The answer goes to Pariti in WhatsApp, prefilled, where the same rules as a tapped
// button apply: nothing is accepted before they approve the message to the provider.
function Decision({ d, web }: { d: Deal; web?: boolean }) {
  const offers = openOffers(d);
  return (
    <section className={`${card} border-(--primary)`}>
      <h2 className={label}>Needs your decision</h2>
      <p className="mt-2 font-display text-lg font-bold">
        {name(d)}
        {d.other && <span className="font-normal text-(--muted-foreground)"> · {d.what}</span>}
      </p>
      {d.amount != null && <p className={muted}>You pay {price(d.amount, d.currency)}{d.period === "year" ? " a year" : " a month"} now.</p>}
      <ul className="mt-3 space-y-3">
        {offers.map((o, i) => (
          <li key={i} className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div>
                {offers.length > 1 && <span className="font-semibold">{"ABC"[i] ?? i + 1}: </span>}
                {offerText(o, d)}
              </div>
              {o.detail && <div className={muted}>{o.detail}</div>}
            </div>
            {!web && (
              <a className={primary} href={wa(`Accept the ${name(d)} offer${offers.length > 1 ? ` ${"ABC"[i]}` : ""}: ${o.amount != null ? price(o.amount, d.currency) : o.label}`)}>
                Accept
              </a>
            )}
          </li>
        ))}
      </ul>
      {web ? (
        <p className={`mt-3 ${muted}`}>Tell Pariti which one: tap Talk to Pariti.</p>
      ) : (
        <a className={`${quiet} mt-4`} href={wa(`Push ${name(d)} for a better offer on my ${d.what}`)}>
          Push for more
        </a>
      )}
    </section>
  );
}

// One call: when, how long, what came of it; the recording loads only when played, the transcript when opened.
function CallItem({ c, audioUrl, change, who = false }: { c: CallRow; who?: boolean; audioUrl?: (id: string) => string; change: (body: object) => Promise<unknown> }) {
  return (
    <li className="py-3">
      <div className="text-sm">
        {who && <span>{c.with || (c.counterpart ? `+${c.counterpart}` : "Unknown number")} · </span>}
        <When ms={c.started_at} /> · {minutes(c.duration_s)} · {c.direction === "in" ? "incoming" : "outgoing"}
      </div>
      {c.summary && <p className="mt-1 text-sm">{c.summary}</p>}
      {c.audio && audioUrl && <audio className="mt-2 h-10 w-full" controls preload="none" src={audioUrl(c.id)} />}
      <details className="mt-1">
        <summary className={`cursor-pointer ${small}`}>Transcript</summary>
        <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap text-sm">{c.transcript || "Nothing was said."}</p>
        <button className={`mt-2 ${small}`} onClick={() => confirm("Delete this call, its recording and transcript?") && change({ deleteCall: c.id })}>
          Delete call
        </button>
      </details>
    </li>
  );
}

type Charge = NonNullable<Account["billing"]>["charges"][number];

// Everything about one deal: the price, dates, the fee and its charges, its calls, its documents.
function DealCard({ d, calls, charges, audioUrl, docUrl, change }: { d: Deal; calls: CallRow[]; charges: Charge[]; audioUrl?: (id: string) => string; docUrl?: (id: string) => string; change: (body: object) => Promise<unknown> }) {
  const per = d.period === "year" ? " a year" : " a month";
  const won = d.status === "agreed" && d.amount != null && d.newAmount != null && d.newAmount !== d.amount;
  const dates = [d.renews && `renews ${d.renews}`, d.noticeDays != null && `${d.noticeDays} days' notice`].filter(Boolean).join(" · ");
  return (
    <li className={card}>
      <details>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-lg font-bold">
          {name(d)}
          {d.other && <span className="font-normal text-(--muted-foreground)"> · {d.what}</span>}
        </h3>
        <span className="shrink-0 text-sm text-(--muted-foreground)">{d.status.replace(/_/g, " ")} · <span aria-hidden="true">⌄</span></span>
      </div>
      <p className="mt-1">
        {won ? (
          <>
            {price(d.amount!, d.currency)} → <strong>{price(d.newAmount!, d.currency)}</strong>
            {per}
          </>
        ) : d.amount != null ? (
          `${price(d.amount, d.currency)}${per}`
        ) : (
          d.cost
        )}
      </p>
      </summary>
      <div className="mt-3 border-t border-line pt-3 space-y-2">
      {dates && <p className={muted}>{dates}</p>}
      {d.fee && (
        <p className={muted}>
          Saving {price(d.fee.savingsMonth, d.fee.currency)} a month · fee {d.fee.mode === "upfront" ? `${price(d.fee.upfront, d.fee.currency)} once` : `${price(d.fee.feeMonth, d.fee.currency)} a month`} · {d.fee.monthsLeft} of {d.fee.months} months left · saved so far {price(d.fee.totalSaved, d.fee.currency)}
        </p>
      )}
      {charges.length > 0 && (
        <ul className="mt-1 text-sm text-(--muted-foreground)">
          {charges.map((c) => (
            <li key={c.id}>
              {c.period === "upfront" ? "Fee, once" : `Fee ${c.period}`}: {price(c.amount, c.currency)} · {c.status}
            </li>
          ))}
        </ul>
      )}
      {d.evidence && <p className={`mt-2 ${muted}`}>Their words: “{d.evidence}”</p>}
      {d.at && d.next && (
        <p className={`mt-2 ${muted}`}>
          Next, <When ms={d.at} />: {d.next}
        </p>
      )}
      {calls.length > 0 && (
        <ul className="mt-2 divide-y divide-(--border) border-t border-(--border)">
          {calls.map((c) => (
            <CallItem key={c.id} c={c} audioUrl={audioUrl} change={change} />
          ))}
        </ul>
      )}
      {/* The deal's documents (written by the agent). */}
      {docUrl && d.documents?.length ? (
        <ul className="mt-2 space-y-1 border-t border-(--border) pt-3 text-sm">
          {d.documents.map((x) => (
            <li key={x.id}>
              {x.title} <span className="text-(--muted-foreground)">· {x.status}</span> ·{" "}
              <a className="underline" href={`${docUrl(x.id)}?pdf=1`} target="_blank" rel="noreferrer">open</a> ·{" "}
              <a className="underline" href={`${docUrl(x.id)}?pdf=1&download=1`}>PDF</a>
            </li>
          ))}
        </ul>
      ) : null}
      {d.emails?.length ? (
        <ul className="mt-2 space-y-1 border-t border-(--border) pt-3 text-sm">
          {d.emails.map((x) => (
            <li key={x.at}>
              Emailed {x.to}: {x.subject} <span className="text-(--muted-foreground)">· {new Date(x.at).toLocaleDateString()}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <button className={`mt-3 ${small}`} onClick={() => confirm(`Remove ${d.what}${d.other ? ` with ${d.other}` : ""} from your deals?`) && change({ forgetDeal: d.id })}>
        Remove
      </button>
      </div>
      </details>
    </li>
  );
}

// `callMe`: a button that has Pariti ring their linked number (dashboard). `audioUrl`, `docUrl`: where recordings and
// documents come from (dashboard). `children`: the dashboard's "Talk to Pariti" (talk-button.tsx).
// Google Picker (Google's own script): the person chooses bills in their Drive; Pariti sees only those files.
const PICKER_KEY = process.env.NEXT_PUBLIC_GOOGLE_PICKER_KEY;
const PICKER_APP = process.env.NEXT_PUBLIC_GOOGLE_APP_ID;
const loadPicker = () =>
  new Promise<void>((resolve, reject) => {
    const w = window as any;
    const ready = () => w.gapi.load("picker", { callback: resolve, onerror: reject });
    if (w.gapi) return ready();
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.onload = ready;
    s.onerror = reject;
    document.head.append(s);
  });
function DrivePicker() {
  const [msg, setMsg] = useState("");
  const open = async () => {
    setMsg("");
    try {
      const { token } = await (await fetch("/api/account/google-token")).json();
      if (!token) throw new Error("no token");
      await loadPicker();
      const g = (window as any).google;
      const view = new g.picker.DocsView().setIncludeFolders(false).setMimeTypes("application/pdf,image/png,image/jpeg,image/webp");
      new g.picker.PickerBuilder()
        .addView(view)
        .enableFeature(g.picker.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(token)
        .setDeveloperKey(PICKER_KEY)
        .setAppId(PICKER_APP)
        .setCallback(async (d: any) => {
          if (d.action !== g.picker.Action.PICKED) return;
          const ids = d.docs.slice(0, 5).map((f: { id: string }) => f.id);
          const r = await fetch("/api/account/google-files", { method: "POST", body: JSON.stringify({ ids }) });
          setMsg(r.ok ? "Got it. Pariti is checking them and will write to you." : "Pariti could not read those files. Try again.");
        })
        .build()
        .setVisible(true);
    } catch {
      setMsg("Google Drive did not open. Try again.");
    }
  };
  return (
    <div className="mt-2">
      <button type="button" className="btn-quiet" onClick={open}>
        Choose bills from Google Drive
      </button>
      {msg && <p className={`mt-1 ${muted}`}>{msg}</p>}
    </div>
  );
}

export function AccountView({ a, change, justConnected, callMe, audioUrl, docUrl, picker, accountView = false, actionError, signOut, children }: { a: Account; picker?: boolean; accountView?: boolean; actionError?: string; signOut?: ReactNode; change: (body: object) => Promise<unknown>; justConnected: boolean; callMe?: () => Promise<string>; audioUrl?: (id: string) => string; docUrl?: (id: string) => string; children?: ReactNode }) {
  const [saved, setSaved] = useState(false);
  const [calling, setCalling] = useState("");

  async function setSetting(k: "voice" | "language", v: string) {
    await change({ settings: { ...a.settings, [k]: v } });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  const calls = a.calls ?? [];
  // A call belongs to the deal it was stored with (calls.deal_id); every other call is in "Other calls".
  const ofDeal = (d: Deal) => calls.filter((c) => c.deal_id === d.id);
  const other = calls.filter((c) => c.deal_id == null || !a.deals.some((d) => d.id === c.deal_id));
  const charges = (d: Deal) => (a.billing?.charges ?? []).filter((c) => c.dealId === d.id);
  const deciding = a.deals.filter((d) => openOffers(d).length);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-4 pb-28 pt-5 sm:px-6">
      <header className="flex items-center justify-between gap-4">
        <Logo logo={header.logo} />
        <div className="flex items-center gap-3">
          {accountView ? <a href="/app" className={quiet}>Back to deals</a> : <a href="/app?view=account" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-(--border) hover:bg-(--accent)" aria-label="My account" title="My account"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg></a>}
        </div>
      </header>
      {justConnected && a.google && <p className="text-sm font-semibold">Google connected as {a.google}.</p>}

      {actionError && <p role="alert" className="text-sm text-rust">{actionError}</p>}
      {accountView && <div><h1 className="font-display text-2xl font-bold">My account</h1><p className={muted}>{a.number}</p></div>}
      {!accountView && <>
      <MoneyLine a={a} />

      {deciding.map((d) => (
        <Decision key={d.id} d={d} web={a.web} />
      ))}

      <section className="space-y-3">
        <h2 className={label}>Your deals</h2>
        {a.deals.length === 0 && <p className={muted}>None yet. Tell Pariti what you pay for, or send a bill.</p>}
        <ul className="space-y-3">
          {a.deals.map((d) => (
            <DealCard key={d.id} d={d} calls={ofDeal(d)} charges={charges(d)} audioUrl={audioUrl} docUrl={docUrl} change={change} />
          ))}
        </ul>
        {(a.tasks?.length ?? 0) > 0 && (
          <div className="space-y-1">
            <h3 className={label}>Pariti is on it</h3>
            <ul className="space-y-1 text-sm">
              {a.tasks!.map((t) => (
                <li key={t.id}>
                  {t.what} <span className={muted}>({TASK_STATE[t.status] ?? t.status}{t.note ? `: ${t.note}` : ""})</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {a.checkIn && (
          <p className={muted}>
            Weekly check-in {a.web ? "in the chat" : "on WhatsApp"}: next on <When ms={a.checkIn} date />.
          </p>
        )}
      </section>

      {other.length > 0 && (
        <details className={card}>
          <summary className="cursor-pointer font-medium">Other calls ({other.length})</summary>
          <ul className="divide-y divide-(--border)">
            {other.map((c) => (
              <CallItem key={c.id} c={c} audioUrl={audioUrl} change={change} who />
            ))}
          </ul>
        </details>
      )}

      </>}
      {accountView && <section className={card}>
        <h2 className="font-display text-lg font-bold">Account settings</h2>
        <div className="mt-4 space-y-5">
          {callMe && !a.web && (
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm">Call me now: Pariti asks what you pay for, and carries on in WhatsApp.</p>
              <button
                className={`${quiet} shrink-0`}
                disabled={calling === "…"}
                onClick={async () => {
                  setCalling("…");
                  setCalling(await callMe());
                }}
              >
                Call me
              </button>
            </div>
          )}
          {calling && calling !== "…" && <p className={muted}>{calling}</p>}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm">
              Voice on calls {saved && <span className="text-(--muted-foreground)">· saved</span>}
              <select className="mt-1 w-full rounded-md border border-(--border) bg-(--card) px-3 py-2" value={a.settings.voice ?? "auto"} onChange={(e) => setSetting("voice", e.target.value)}>
                {a.voices.map((v) => (
                  <option key={v} value={v}>
                    {v === "auto" ? "Let Pariti choose" : v}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Language
              <select className="mt-1 w-full rounded-md border border-(--border) bg-(--card) px-3 py-2" value={a.settings.language ?? "auto"} onChange={(e) => setSetting("language", e.target.value)}>
                <option value="auto">From my phone number</option>
                <option value="Hungarian">Hungarian</option>
                <option value="English">English</option>
              </select>
            </label>
          </div>

          <ul className="divide-y divide-(--border)">
            {a.integrations.map((i) => (
              <li key={i.name} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <div>{i.name}</div>
                  <div className={muted}>{i.detail}</div>
                  {picker && PICKER_KEY && i.name === "Google" && a.google && <DrivePicker />}
                  {i.name === "Google" && a.google && a.gmailConnect && (
                    <a className={`${primary} mt-2 inline-block`} href={a.gmailConnect}>
                      {a.gmail ? "Also let Pariti email providers for you" : "Let Pariti find bills and email providers from your Gmail"}
                    </a>
                  )}
                </div>
                {i.name === "Google" && a.google ? (
                  <button className={`shrink-0 ${small}`} onClick={() => change({ disconnectGoogle: true })}>
                    Disconnect
                  </button>
                ) : i.name === "Google" && a.googleConnect ? (
                  <a className={`${primary} shrink-0`} href={a.googleConnect}>
                    Connect
                  </a>
                ) : (
                  <span className="shrink-0 text-sm text-(--muted-foreground)">{i.state === "connected" ? "Connected" : "Waiting"}</span>
                )}
              </li>
            ))}
          </ul>
          {a.email && (
            <p className={muted}>
              Forward bills to <span className="select-all font-mono text-(--foreground)">{a.email}</span> and Pariti checks them.
            </p>
          )}

          <div>
            <h3 className={label}>Billing</h3>
            <p className={`mt-1 ${muted}`}>
              Free unless Pariti saves you money: then {a.billing?.terms.percent ?? 25}% of what you save, for {a.billing?.terms.months ?? 12} months. {a.billing?.card ? "A card is saved." : "No card saved yet."}
            </p>
          </div>

          <div>
            <h3 className={label}>What Pariti remembers</h3>
            {a.memory.length === 0 && <p className={`mt-1 ${muted}`}>Nothing yet.</p>}
            <ul className="mt-2 space-y-2 text-sm">
              {a.memory.map((m, i) => (
                <li key={i} className="flex items-start justify-between gap-4">
                  <span>{m}</span>
                  <button className={`shrink-0 ${small}`} onClick={() => change({ forget: i })}>
                    Forget
                  </button>
                </li>
              ))}
            </ul>
            {a.document && <p className={`mt-2 ${muted}`}>Current document: {a.document}</p>}
          </div>

          <button
            className={small}
            onClick={() => {
              if (confirm("Permanently delete your Pariti account, conversation, memory and settings? This cannot be undone.")) change({ erase: true });
            }}
          >
            Delete my account
          </button>
          {signOut && <div>{signOut}</div>}
        </div>
      </section>}

      {/* The dashboard's "Talk to Pariti" (chat and voice) comes as children; the settings page links to WhatsApp. */}
      {children ??
        (!a.web && (
        <a href={wa("Hi Pariti")} className="fixed bottom-5 right-5 z-10 inline-flex h-12 items-center rounded-full bg-(--primary) px-5 font-medium text-(--primary-foreground) shadow-lg">
          Talk to Pariti
        </a>
        ))}
    </main>
  );
}
