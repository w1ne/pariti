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
export const wa = (text: string) => `/wa?text=${encodeURIComponent(text)}`;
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

// Shared classes: the design prototype's dashboard pieces (globals.css .dashboard-*, inside .site-look).
const label = "dashboard-section-title";
const muted = "dashboard-text";
const primary = "dashboard-button dashboard-button-sm";
const quiet = "dashboard-button dashboard-button-outline dashboard-button-sm";
const small = "dashboard-link";
// A deal's status chip: settled or found in the default colour, closed without a deal quiet, everything else pending.
const chip = (status: string) => `dashboard-status${["no_deal", "dropped"].includes(status) ? " dashboard-status-quiet" : ["agreed", "found", "new"].includes(status) ? "" : " dashboard-status-pending"}`;
const Chevron = () => (
  <svg className="dashboard-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
);
const Check = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
);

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
      <section className="dashboard-money">
        {figures.map((f) => (
          <div key={f.what}>
            <div className="dashboard-money-figure">{f.n}</div>
            <div className="dashboard-money-label">{f.what}</div>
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
    <section className="dashboard-money-best">
      <div className="dashboard-money-offer">
        {name(best.d)}: {price(best.d.amount!, best.d.currency)} → {price(best.o.amount!, best.d.currency)} offered
      </div>
      <div className="dashboard-money-label">Waiting for your yes.</div>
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
    <section className="dashboard-section dashboard-section-decision" aria-labelledby={`decision-${d.id}`}>
      <h2 id={`decision-${d.id}`} className={label}>Needs your decision</h2>
      <h3 className="dashboard-deal-name">
        {name(d)}
        {d.other && <span className="text-(--muted-foreground)"> · {d.what}</span>}
      </h3>
      {d.amount != null && <p className="dashboard-meta mt-1">You pay {price(d.amount, d.currency)}{d.period === "year" ? " a year" : " a month"} now.</p>}
      <div className="dashboard-deal-detail">
        <ul>
          {offers.map((o, i) => (
            <li key={i} className="dashboard-row">
              <div>
                <div className="dashboard-row-name">
                  {offers.length > 1 && <span className="font-semibold">{"ABC"[i] ?? i + 1}: </span>}
                  {offerText(o, d)}
                </div>
                {o.detail && <div className="dashboard-row-detail">{o.detail}</div>}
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
          <p className="dashboard-footnote">Tell Pariti which one: tap Talk to Pariti.</p>
        ) : (
          <div>
            <a className={quiet} href={wa(`Push ${name(d)} for a better offer on my ${d.what}`)}>
              Push for more
            </a>
          </div>
        )}
      </div>
    </section>
  );
}

// One call: when, how long, what came of it; the recording loads only when played, the transcript when opened.
function CallItem({ c, audioUrl, change, who = false }: { c: CallRow; who?: boolean; audioUrl?: (id: string) => string; change: (body: object) => Promise<unknown> }) {
  return (
    <li className="dashboard-call dashboard-call-record">
      <p className="text-(--foreground)">
        {who && <span>{c.with || (c.counterpart ? `+${c.counterpart}` : "Unknown number")} · </span>}
        <When ms={c.started_at} /> · {minutes(c.duration_s)} · {c.direction === "in" ? "incoming" : "outgoing"}
      </p>
      {c.summary && <p>{c.summary}</p>}
      {c.audio && audioUrl && <audio className="dashboard-audio" controls preload="none" src={audioUrl(c.id)} />}
      <details className="dashboard-call-detail">
        <summary>
          <Chevron />
          Transcript
        </summary>
        <p className="max-h-72 overflow-y-auto whitespace-pre-wrap">{c.transcript || "Nothing was said."}</p>
        <button className={small} onClick={() => confirm("Delete this call, its recording and transcript?") && change({ deleteCall: c.id })}>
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
    <li className="dashboard-deal">
      <details>
      <summary className="dashboard-deal-summary">
      <div className="min-w-0">
        <h3 className="dashboard-deal-name">
          {name(d)}
          {d.other && <span className="text-(--muted-foreground)"> · {d.what}</span>}
        </h3>
        <p className="dashboard-meta mt-1">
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
      </div>
      <span className="dashboard-deal-state"><span className={chip(d.status)}>{d.status.replace(/_/g, " ")}</span><Chevron /></span>
      </summary>
      <div className="dashboard-deal-detail">
      {dates && <p className="dashboard-meta">{dates}</p>}
      {d.fee && (
        <p className="dashboard-meta">
          Saving {price(d.fee.savingsMonth, d.fee.currency)} a month · fee {d.fee.mode === "upfront" ? `${price(d.fee.upfront, d.fee.currency)} once` : `${price(d.fee.feeMonth, d.fee.currency)} a month`} · {d.fee.monthsLeft} of {d.fee.months} months left · saved so far {price(d.fee.totalSaved, d.fee.currency)}
        </p>
      )}
      {charges.length > 0 && (
        <ul className="dashboard-list">
          {charges.map((c) => (
            <li key={c.id}>
              {c.period === "upfront" ? "Fee, once" : `Fee ${c.period}`}: {price(c.amount, c.currency)} · {c.status}
            </li>
          ))}
        </ul>
      )}
      {d.evidence && <p className="dashboard-quote">Their words: “{d.evidence}”</p>}
      {d.at && d.next && (
        <p className="dashboard-meta">
          Next, <When ms={d.at} />: {d.next}
        </p>
      )}
      {calls.length > 0 && (
        <ul className="dashboard-calls">
          {calls.map((c) => (
            <CallItem key={c.id} c={c} audioUrl={audioUrl} change={change} />
          ))}
        </ul>
      )}
      {/* The deal's documents (written by the agent). */}
      {docUrl && d.documents?.length ? (
        <ul className="dashboard-list dashboard-footnote-rule">
          {d.documents.map((x) => (
            <li key={x.id}>
              <span className="dashboard-list-item">{x.title}</span> · {x.status} ·{" "}
              <a href={`${docUrl(x.id)}?pdf=1`} target="_blank" rel="noreferrer">open</a> ·{" "}
              <a href={`${docUrl(x.id)}?pdf=1&download=1`}>PDF</a>
            </li>
          ))}
        </ul>
      ) : null}
      {d.emails?.length ? (
        <ul className="dashboard-list dashboard-footnote-rule">
          {d.emails.map((x) => (
            <li key={x.at}>
              <span className="dashboard-list-item">Emailed {x.to}: {x.subject}</span> · {new Date(x.at).toLocaleDateString()}
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <button className={small} onClick={() => confirm(`Remove ${d.what}${d.other ? ` with ${d.other}` : ""} from your deals?`) && change({ forgetDeal: d.id })}>
          Remove
        </button>
      </div>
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
    <div className="mt-3">
      <button type="button" className={quiet} onClick={open}>
        Choose bills from Google Drive
      </button>
      {msg && <p className="dashboard-row-detail">{msg}</p>}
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
    <div className="dashboard-page">
      <header className="dashboard-header">
        <Logo logo={header.logo} />
        <div className="flex items-center gap-3">
          {accountView ? <a href="/app" className={quiet}>Back to deals</a> : <a href="/app?view=account" className="dashboard-avatar-link" aria-label="My account" title="My account"><span className="dashboard-avatar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg></span></a>}
        </div>
      </header>
      <main className="dashboard-main">
      {justConnected && a.google && <p className="dashboard-notice">Google connected as {a.google}.</p>}

      {actionError && <p role="alert" className="dashboard-error">{actionError}</p>}
      {accountView && <div className="dashboard-title"><h1>My account</h1><p className="text-xs text-(--muted-foreground)">{a.number}</p></div>}
      {!accountView && <>
      <MoneyLine a={a} />

      {deciding.map((d) => (
        <Decision key={d.id} d={d} web={a.web} />
      ))}

      <section className="dashboard-section" aria-labelledby="deals-title">
        <h2 id="deals-title" className={label}>Your deals</h2>
        {a.deals.length === 0 && <p className={muted}>None yet. Tell Pariti what you pay for, or send a bill.</p>}
        <ul>
          {a.deals.map((d) => (
            <DealCard key={d.id} d={d} calls={ofDeal(d)} charges={charges(d)} audioUrl={audioUrl} docUrl={docUrl} change={change} />
          ))}
        </ul>
        {(a.tasks?.length ?? 0) > 0 && (
          <div className="dashboard-subsection">
            <h3 className={label}>Pariti is on it</h3>
            <ul className="dashboard-tasks">
              {a.tasks!.map((t) => (
                <li key={t.id}>
                  {t.what} <span className="text-(--muted-foreground)">({TASK_STATE[t.status] ?? t.status}{t.note ? `: ${t.note}` : ""})</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {a.checkIn && (
          <p className="dashboard-footnote">
            Weekly check-in {a.web ? "in the chat" : "on WhatsApp"}: next on <When ms={a.checkIn} date />.
          </p>
        )}
      </section>

      {other.length > 0 && (
        <details className="dashboard-section dashboard-fold">
          <summary className={label}>Other calls ({other.length})<Chevron /></summary>
          <ul>
            {other.map((c) => (
              <CallItem key={c.id} c={c} audioUrl={audioUrl} change={change} who />
            ))}
          </ul>
        </details>
      )}

      </>}
      {accountView && <section aria-labelledby="settings-title">
        <div className="dashboard-section">
          <h2 id="settings-title" className={label}>Account settings</h2>
          {callMe && !a.web && (
            <div className="dashboard-row">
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
          {calling && calling !== "…" && <p className="dashboard-notice">{calling}</p>}

          <div className={`dashboard-settings ${callMe && !a.web ? "mt-4" : ""}`}>
            <label>
              <span>Voice on calls {saved && <span className="text-(--muted-foreground)">· saved</span>}</span>
              <select value={a.settings.voice ?? "auto"} onChange={(e) => setSetting("voice", e.target.value)}>
                {a.voices.map((v) => (
                  <option key={v} value={v}>
                    {v === "auto" ? "Let Pariti choose" : v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Language
              <select value={a.settings.language ?? "auto"} onChange={(e) => setSetting("language", e.target.value)}>
                <option value="auto">From my phone number</option>
                <option value="Hungarian">Hungarian</option>
                <option value="English">English</option>
              </select>
            </label>
          </div>
        </div>

        <div className="dashboard-section">
          <ul>
            {a.integrations.map((i) => (
              <li key={i.name} className="dashboard-row">
                <div>
                  <h3 className="dashboard-row-name">{i.name}</h3>
                  <p className="dashboard-row-detail">{i.detail}</p>
                  {picker && PICKER_KEY && i.name === "Google" && a.google && <DrivePicker />}
                  {i.name === "Google" && a.google && a.gmailConnect && (
                    <a className={`${primary} dashboard-button-wrap mt-3`} href={a.gmailConnect}>
                      {a.gmail ? "Also let Pariti email providers for you" : "Let Pariti find bills and email providers from your Gmail"}
                    </a>
                  )}
                </div>
                {i.name === "Google" && a.google ? (
                  <button className={`shrink-0 ${small}`} onClick={() => change({ disconnectGoogle: true })}>
                    Disconnect
                  </button>
                ) : i.name === "Google" && a.googleConnect ? (
                  <a className={`${quiet} shrink-0`} href={a.googleConnect}>
                    Connect
                  </a>
                ) : (
                  <span className={`dashboard-status${i.state === "connected" ? "" : " dashboard-status-pending"}`}>{i.state === "connected" ? <><Check />Connected</> : "Waiting"}</span>
                )}
              </li>
            ))}
          </ul>
          {a.email && (
            <p className="dashboard-footnote dashboard-footnote-rule">
              Forward bills to <span className="select-all break-all font-mono text-(--foreground)">{a.email}</span> and Pariti checks them.
            </p>
          )}
        </div>

        <section className="dashboard-section" aria-labelledby="billing-title">
          <h3 id="billing-title" className={label}>Billing</h3>
          <p className={muted}>
            Free unless Pariti saves you money: then {a.billing?.terms.percent ?? 25}% of what you save, for {a.billing?.terms.months ?? 12} months. {a.billing?.card ? "A card is saved." : "No card saved yet."}
          </p>
        </section>

        <section className="dashboard-section" aria-labelledby="memory-title">
          <h3 id="memory-title" className={label}>What Pariti remembers</h3>
          {a.memory.length === 0 && <p className={muted}>Nothing yet.</p>}
          <ul>
            {a.memory.map((m, i) => (
              <li key={i} className="dashboard-memory">
                <span>{m}</span>
                <button className={`shrink-0 ${small}`} onClick={() => change({ forget: i })}>
                  Forget
                </button>
              </li>
            ))}
          </ul>
          {a.document && <p className="dashboard-footnote">Current document: {a.document}</p>}
        </section>

        <div className="dashboard-account-actions">
          <button
            className={small}
            onClick={() => {
              if (confirm("Remove all your deals, calls, conversation and memory? Your account, settings and connections stay. This cannot be undone.")) change({ reset: true });
            }}
          >
            Clear everything
          </button>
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
      </main>

      {/* The dashboard's "Talk to Pariti" (chat and voice) comes as children; the settings page links to WhatsApp. */}
      {children ??
        (!a.web && (
        <a href={wa("Hi Pariti")} className="dashboard-button dashboard-talk">
          Talk to Pariti
        </a>
        ))}
    </div>
  );
}
