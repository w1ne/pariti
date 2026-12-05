"use client";

import { useEffect, useRef, useState } from "react";
import type { Plan, ProviderOutcome } from "@/lib/negotiator";
import type { Rival } from "@/lib/rivals";
import type { ContractFacts } from "@/lib/schema";
import { startCall, type Pass, type Who } from "./live-call";

// Test page block: drop a contract. Pariti finds other providers and calls them first, then it plans and makes
// the call to the customer's own provider, and it calls back to take an offer that the tester picks.
// The tester plays each provider: at the microphone in the browser, or on their own phone when they give a number.

type Line = { who: Who; text: string };
type Kind = "current" | "other" | "accept";
type Report = { text: string; warnings: string[]; outcome: ProviderOutcome; ownText: string };
// A phone call has no transcript: its report is what the agent gave to report_outcome, or the text of the voice server.
type PhoneReport = { text: string; outcome?: ProviderOutcome };
type Call = { company: string; kind: Kind; lines: Line[]; plan?: string; report?: Report; phoneReport?: PhoneReport; error?: string };
type Read = { facts: ContractFacts; rivals: Rival[]; searchFailed: boolean };
type Prepared = Pass & { facts: ContractFacts; plan: string; planData: Plan };
type PhoneState = { status: "ringing" | "ended" | "failed"; text: string; outcome?: ProviderOutcome };
type Offer = ProviderOutcome["offers"][number];
type CalledOffer = { company: string; plan: string; monthly: number; currency: string; terms?: string };
type Phase = "drop" | "reading" | "choose" | "planning" | "plan" | "connecting" | "live" | "reporting" | "phone";
type Running = "no" | "yes" | "stopping";

const TYPES = ["application/pdf", "image/jpeg", "image/png"];
const START = "The call has just been answered. Start speaking now.";
const POLL_MS = 3000;
const NEXT_CALL_MS = 8000;

// 9990 -> "9 990". No rounding: prices are shown as given. Same as num() in lib/negotiator.ts.
const num = (n: number) => {
  const [whole, part] = String(n).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (part ? `.${part}` : "");
};

async function post<T>(url: string, body: FormData | string): Promise<T> {
  return answer<T>(await fetch(url, { method: "POST", body, headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined }));
}

async function get<T>(url: string): Promise<T> {
  return answer<T>(await fetch(url, { cache: "no-store" }));
}

async function answer<T>(res: Response): Promise<T> {
  const r: unknown = await res.json().catch(() => ({ error: "The server did not answer. Try again." }));
  if (r && typeof r === "object" && "error" in r && typeof r.error === "string") throw new Error(r.error);
  if (!res.ok) throw new Error("The server did not answer. Try again.");
  return r as T;
}

// The conditions of an offer in a few words, for the plan of the call to the customer's own provider.
function offerTerms(o: Offer): string {
  const parts: string[] = [];
  if (o.loyalty_months !== undefined) parts.push(o.loyalty_months ? `${o.loyalty_months} months loyalty` : "no loyalty period");
  if (o.one_time_cost !== undefined) parts.push(o.one_time_cost ? `one-time cost ${num(o.one_time_cost)} ${o.currency}` : "no one-time cost");
  if (o.discount_months) parts.push(`for ${o.discount_months} months${o.price_after_discount !== undefined ? `, then ${num(o.price_after_discount)}` : ""}`);
  else if (o.price_after_discount !== undefined) parts.push(`then ${num(o.price_after_discount)}`);
  if (o.available_at_address !== undefined) parts.push(o.available_at_address ? "available at the address" : "not available at the address");
  if (o.valid_until) parts.push(`valid until ${o.valid_until}`);
  return parts.join(", ").slice(0, 300);
}

// The offer to take on a call back, from its numbers only: "7 490 HUF each month, 12 months loyalty".
function offerLine(o: Offer): string {
  const loyalty = o.loyalty_months === undefined ? "" : o.loyalty_months ? `, ${o.loyalty_months} months loyalty` : ", no loyalty period";
  return `${num(o.monthly_price)} ${o.currency} each month${loyalty}`;
}

// The checked report of a browser call, or the agent's own report of a phone call.
const outcomeOf = (c: Call): ProviderOutcome | undefined => c.report?.outcome ?? c.phoneReport?.outcome;
const hasReport = (c: Call) => !!(c.report || c.phoneReport);

// The offers from the calls to other providers, in the shape that the route checks.
function calledOffers(calls: Call[]): CalledOffer[] {
  return calls.flatMap((c) =>
    c.kind !== "other"
      ? []
      : (outcomeOf(c)?.offers ?? []).flatMap((o) => {
          const currency = o.currency.trim().slice(0, 8);
          if (!Number.isFinite(o.monthly_price) || o.monthly_price <= 0 || !currency) return [];
          const terms = offerTerms(o);
          return [{ company: c.company.slice(0, 80), plan: o.plan.slice(0, 120), monthly: o.monthly_price, currency, ...(terms ? { terms } : {}) }];
        }),
  );
}

// The plan text: a line in *stars* is a heading.
function PlanText({ text }: { text: string }) {
  return (
    <div className="text-sm">
      {text.split("\n").map((l, i) =>
        /^\*.*\*$/.test(l) ? (
          <h4 key={i} className="font-semibold">
            {l.slice(1, -1)}
          </h4>
        ) : l ? (
          <p key={i}>{l}</p>
        ) : (
          <br key={i} />
        ),
      )}
    </div>
  );
}

export default function ProviderCall() {
  const [phase, setPhase] = useState<Phase>("drop");
  const [error, setError] = useState("");
  const [language, setLanguage] = useState("English");
  const [facts, setFacts] = useState<ContractFacts | null>(null);
  const [rivals, setRivals] = useState<Rival[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [answerFirst, setAnswerFirst] = useState(false);
  const [calls, setCalls] = useState<Call[]>([]);
  const [otherName, setOtherName] = useState("");
  const [phone, setPhone] = useState("");
  const [running, setRunning] = useState<Running>("no");
  const fileInput = useRef<HTMLInputElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const run = useRef(0); // bumped on start over and unmount: late answers of an old run are dropped
  const stopAsked = useRef(false); // "Stop": the run of all calls ends after the call in progress
  const timers = useRef(new Set<number>());

  const current = calls[calls.length - 1];
  const updateCurrent = (f: (c: Call) => Call) => setCalls((cs) => [...cs.slice(0, -1), f(cs[cs.length - 1])]);

  // Release the microphone and stop the timers when the page goes away.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      run.current++;
      stop.current?.();
      pending.forEach((t) => window.clearTimeout(t));
      pending.clear();
    };
  }, []);

  function wait(ms: number) {
    return new Promise<void>((done) => {
      const t = window.setTimeout(() => {
        timers.current.delete(t);
        done();
      }, ms);
      timers.current.add(t);
    });
  }

  useEffect(() => {
    const el = transcript.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [current?.lines]);

  async function read(files: FileList | null) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    if (list.some((f) => !TYPES.includes(f.type))) return setError("Use a PDF, JPG or PNG file.");
    const r = run.current;
    setError("");
    setPhase("reading");
    const form = new FormData();
    list.forEach((f) => form.append("files", f));
    form.append("kind", "read");
    form.append("language", language);
    try {
      const answer = await post<Read>("/api/talk/provider", form);
      if (r !== run.current) return;
      setFacts(answer.facts);
      setRivals(answer.rivals);
      setSearchFailed(answer.searchFailed);
      setPhase("choose");
    } catch (e) {
      if (r !== run.current) return;
      setError(e instanceof Error ? e.message : "Could not read the contract.");
      setPhase("drop");
    }
  }

  async function call(pass: Pass, company: string, kind: Kind, startText: string | undefined, plan?: string) {
    const r = run.current;
    setError("");
    setPhase("connecting");
    const lines: Line[] = [];
    let own: Record<string, unknown> | null = null;
    setCalls((cs) => [...cs, { company, kind, lines: [], plan }]);

    const finish = async () => {
      stop.current = null;
      if (r !== run.current) return;
      setPhase("reporting");
      try {
        const report = await post<Report>("/api/talk/provider/report", JSON.stringify({ lines, kind: kind === "other" ? "other" : "current", own }));
        if (r !== run.current) return;
        updateCurrent((c) => ({ ...c, report }));
      } catch (e) {
        if (r !== run.current) return;
        updateCurrent((c) => ({ ...c, error: e instanceof Error ? e.message : "Could not read the call." }));
      }
      setPhase("choose");
    };

    try {
      stop.current = await startCall(pass, {
        startText,
        onText(who, text) {
          const last = lines[lines.length - 1];
          if (last?.who === who) last.text += text;
          else lines.push({ who, text });
          const copy = lines.map((l) => ({ ...l }));
          updateCurrent((c) => ({ ...c, lines: copy }));
        },
        onReport: (args) => (own = args),
        onEnd: () => void finish(),
        onError: (m) => setError(m),
      });
      if (r !== run.current) return stop.current?.();
      setPhase("live");
    } catch (e) {
      if (r !== run.current) return;
      setError(e instanceof Error ? e.message : "Could not start the call.");
      setCalls((cs) => cs.slice(0, -1));
      setPhase(kind === "current" ? "plan" : "choose");
    }
  }

  // A call on the tester's phone: start it, ask for its state every few seconds until it ends.
  // Resolves with the finished call, or null when the page started over in the meantime.
  async function phoneCall(form: FormData, company: string, kind: Kind, plan?: string): Promise<Call | null> {
    const r = run.current;
    setError("");
    setPhase("phone");
    let call: Call = { company, kind, lines: [], plan };
    setCalls((cs) => [...cs, call]);
    const show = (c: Call) => {
      call = c;
      updateCurrent(() => c);
    };
    form.append("phone", phone);
    try {
      const started = await post<{ call: string }>("/api/talk/provider", form);
      for (;;) {
        await wait(POLL_MS);
        if (r !== run.current) return null;
        const state = await get<PhoneState>(`/api/talk/provider/call?id=${encodeURIComponent(started.call)}`);
        if (r !== run.current) return null;
        if (state.status === "failed") show({ ...call, error: state.text || "The call failed." });
        if (state.status === "ended") show({ ...call, phoneReport: { text: state.text, outcome: state.outcome } });
        if (state.status !== "ringing") break;
      }
    } catch (e) {
      if (r !== run.current) return null;
      show({ ...call, error: e instanceof Error ? e.message : "Could not make the call." });
    }
    setPhase("choose");
    return call;
  }

  function otherForm(company: string) {
    const form = new FormData();
    form.append("kind", "other");
    form.append("company", company);
    form.append("language", language);
    form.append("facts", JSON.stringify(facts));
    return form;
  }

  async function callOther(name: string): Promise<Call | null> {
    const company = name.trim().slice(0, 80);
    if (!facts || !company) return null;
    if (phone.trim()) return phoneCall(otherForm(company), company, "other");
    const r = run.current;
    setError("");
    setPhase("connecting");
    try {
      const pass = await post<Pass>("/api/talk/provider", otherForm(company));
      if (r !== run.current) return null;
      await call(pass, company, "other", answerFirst ? undefined : START);
    } catch (e) {
      if (r !== run.current) return null;
      setError(e instanceof Error ? e.message : "Could not prepare the call.");
      setPhase("choose");
    }
    return null;
  }

  // Every found provider with no report yet, one after another on the tester's phone, then the plan for the own provider.
  async function callAll() {
    const r = run.current;
    stopAsked.current = false;
    setRunning("yes");
    let list = calls;
    const todo = rivals.filter((x) => !calls.some((c) => c.kind === "other" && hasReport(c) && c.company.toLowerCase() === x.company.toLowerCase()));
    for (const [i, rival] of todo.entries()) {
      if (i > 0) await wait(NEXT_CALL_MS);
      if (r !== run.current || stopAsked.current) break;
      const done = await callOther(rival.company);
      if (r !== run.current) return;
      if (done) list = [...list, done];
    }
    if (r !== run.current) return;
    const stopped = stopAsked.current;
    setRunning("no");
    if (!stopped) await planCurrent(list);
  }

  function currentForm(list: Call[]) {
    const form = new FormData();
    form.append("kind", "current");
    form.append("language", language);
    form.append("facts", JSON.stringify(facts));
    // Present, also as [], only when a call to another provider has a report: then the route knows that we called them.
    if (list.some((c) => c.kind === "other" && hasReport(c))) form.append("called", JSON.stringify(calledOffers(list)));
    return form;
  }

  async function planCurrent(list: Call[] = calls) {
    if (!facts) return;
    const r = run.current;
    setError("");
    setPhase("planning");
    try {
      const p = await post<Prepared>("/api/talk/provider", currentForm(list));
      if (r !== run.current) return;
      setPrepared(p);
      setPhase("plan");
    } catch (e) {
      if (r !== run.current) return;
      setError(e instanceof Error ? e.message : "Could not plan the call.");
      setPhase("choose");
    }
  }

  // The plan that the tester agreed to goes with the phone call, so the call uses that plan and no new one.
  function startCurrent(p: Prepared) {
    if (!phone.trim()) return void call(p, p.facts.provider, "current", answerFirst ? undefined : START, p.plan);
    const form = currentForm(calls);
    form.append("plan", JSON.stringify(p.planData));
    void phoneCall(form, p.facts.provider, "current", p.plan);
  }

  // The call back to the provider that made the offer: the customer wants to take it.
  async function takeOffer(company: string, o: Offer) {
    if (!facts) return;
    const form = new FormData();
    form.append("kind", "accept");
    form.append("company", company);
    form.append("offer", offerLine(o));
    form.append("language", language);
    form.append("facts", JSON.stringify(facts));
    if (phone.trim()) return void (await phoneCall(form, company, "accept"));
    const r = run.current;
    setError("");
    setPhase("connecting");
    try {
      const pass = await post<Pass>("/api/talk/provider", form);
      if (r !== run.current) return;
      await call(pass, company, "accept", answerFirst ? undefined : START);
    } catch (e) {
      if (r !== run.current) return;
      setError(e instanceof Error ? e.message : "Could not prepare the call.");
      setPhase("choose");
    }
  }

  function startOver() {
    run.current++;
    stop.current?.();
    stop.current = null;
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current.clear();
    stopAsked.current = false;
    setRunning("no");
    setPhone("");
    setFacts(null);
    setRivals([]);
    setSearchFailed(false);
    setPrepared(null);
    setCalls([]);
    setError("");
    setPhase("drop");
    setOtherName("");
    if (fileInput.current) fileInput.current.value = "";
  }

  // A call back reports the offer that it took: it is not a new option.
  const offers = calls.flatMap((c) => (c.kind === "accept" ? [] : (outcomeOf(c)?.offers ?? []).map((o) => ({ company: c.company, o }))));
  const idle = phase === "choose" && running === "no";
  const otherHasOffer = calledOffers(calls).length > 0;
  const called = (company: string) => calls.some((c) => c.kind === "other" && c.company.toLowerCase() === company.toLowerCase());

  return (
    <section className="space-y-4">
      {/* 1. Drop zone */}
      <div className="card space-y-3">
        <div
          className="rounded-xl border-2 border-dashed border-line p-6 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (phase === "drop") read(e.dataTransfer.files);
          }}
        >
          {phase === "reading" ? (
            <p className="text-muted">Reading the contract and looking for other providers…</p>
          ) : (
            <p>
              Drop the contract here, or{" "}
              <button type="button" className="underline" disabled={phase !== "drop"} onClick={() => fileInput.current?.click()}>
                choose a file
              </button>{" "}
              <span className="text-muted">(PDF, JPG, PNG)</span>
            </p>
          )}
          <input ref={fileInput} type="file" hidden accept="application/pdf,image/jpeg,image/png" onChange={(e) => read(e.target.files)} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          Language of the call
          <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={phase !== "drop"} className="rounded border border-line bg-paper px-2 py-1">
            <option>English</option>
            <option>Hungarian</option>
          </select>
        </label>
      </div>

      {error && <p className="text-rust">{error}</p>}

      {/* 2. What Pariti read */}
      {facts && (
        <div className="card space-y-2">
          <h3 className="font-semibold">What Pariti read</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Customer: {facts.customer}</li>
            <li>Provider: {facts.provider}</li>
            <li>
              Plan: {[facts.plan, facts.service, facts.detail].filter(Boolean).join(", ")}
            </li>
            <li>
              Price each month: {num(facts.monthly)} {facts.currency}
            </li>
            {facts.loyalty && <li>Loyalty period: {facts.loyalty}</li>}
            {facts.customerNumber && <li>Customer number: {facts.customerNumber}</li>}
            {facts.address && <li>Address: {facts.address}</li>}
            {facts.since && <li>Customer since: {facts.since}</li>}
            {facts.offers.length > 0 && (
              <li>
                Other prices in the document:
                <ul className="list-disc pl-5">
                  {facts.offers.map((o, i) => (
                    <li key={i}>
                      {o.company}, {o.plan}: {num(o.monthly)} {o.currency} each month{o.terms ? `, ${o.terms}` : ""} ({o.where})
                    </li>
                  ))}
                </ul>
              </li>
            )}
          </ul>
        </div>
      )}

      {/* 4 and 5. Each call, with its transcript and report */}
      {calls.map((c, i) => {
        const isCurrent = i === calls.length - 1;
        return (
          <div key={i} className="card space-y-3">
            {isCurrent && phase === "phone" ? (
              <p className="font-semibold text-rust">Calling your phone as a call to {c.company}...</p>
            ) : isCurrent && (phase === "connecting" || phase === "live") ? (
              <p className="font-semibold text-rust">
                Pariti is calling {c.company}. You are the provider: answer as their customer service.
              </p>
            ) : (
              <h3 className="font-semibold">
                {c.kind === "accept" ? "Call back to" : "Call to"} {c.company}
              </h3>
            )}
            {c.plan && (
              <div className="space-y-1">
                <h4 className="font-semibold">What Pariti will try</h4>
                <PlanText text={c.plan} />
              </div>
            )}
            {isCurrent && phase === "connecting" && <p className="text-muted">Connecting…</p>}
            {c.lines.length > 0 && (
              <div ref={isCurrent ? transcript : undefined} className="max-h-80 space-y-2 overflow-y-auto text-sm">
                {c.lines.map((l, j) => (
                  <p key={j}>
                    <span className="font-semibold">{l.who === "agent" ? "Pariti" : "Provider (you)"}:</span> {l.text}
                  </p>
                ))}
              </div>
            )}
            {isCurrent && phase === "live" && (
              <button type="button" className="btn" onClick={() => stop.current?.()}>
                End call
              </button>
            )}
            {isCurrent && phase === "reporting" && <p className="text-muted">Reading the call…</p>}
            {c.error && <p className="text-rust">{c.error}</p>}
            {c.phoneReport && (
              <div className="space-y-2 text-sm">
                <h4 className="font-semibold">The agent&apos;s own report</h4>
                <p className="whitespace-pre-line">{c.phoneReport.text || "No offers were found in the call."}</p>
              </div>
            )}
            {c.report && (
              <div className="space-y-2 text-sm">
                <h4 className="font-semibold">Report of the call</h4>
                <p className="whitespace-pre-line">{c.report.text || "No offers were found in the call."}</p>
                {c.report.warnings.map((w, j) => (
                  <p key={j} className="text-rust">
                    Check: {w}
                  </p>
                ))}
                {c.report.ownText && c.report.ownText !== c.report.text && (
                  <>
                    <h4 className="font-semibold">The agent&apos;s own report</h4>
                    <p className="whitespace-pre-line">{c.report.ownText}</p>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* 3. What Pariti will try, before the call to the customer's own provider */}
      {phase === "plan" && prepared && (
        <div className="card space-y-3">
          <h3 className="font-semibold">What Pariti will try</h3>
          <PlanText text={prepared.plan} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={answerFirst} onChange={(e) => setAnswerFirst(e.target.checked)} />I answer first (as on a real call)
          </label>
          <button type="button" className="btn" onClick={() => startCurrent(prepared)}>
            Agree and start the call
          </button>
        </div>
      )}

      {running !== "no" && (
        <div className="card flex flex-wrap items-center gap-3 text-sm">
          <p>{running === "stopping" ? "Pariti stops after the call in progress." : "Pariti calls the providers one after another."}</p>
          {running === "yes" && (
            <button
              type="button"
              className="btn-quiet"
              onClick={() => {
                stopAsked.current = true;
                setRunning("stopping");
              }}
            >
              Stop
            </button>
          )}
        </div>
      )}

      {idle && facts && (
        <div className="card space-y-3">
          <h3 className="font-semibold">Other providers first</h3>
          <p className="text-sm">
            Pariti calls other providers first. Then it calls {facts.provider} with their offers. You play each provider.
          </p>
          <div className="space-y-1">
            <label className="flex flex-wrap items-center gap-2 text-sm">
              Your phone number (Pariti calls it)
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+36 20 123 4567" className="rounded border border-line bg-paper px-2 py-1" />
            </label>
            <p className="text-sm text-muted">Leave it empty to talk in the browser.</p>
            {phone.trim() && rivals.length > 0 && (
              <button type="button" className="btn" onClick={() => void callAll()}>
                Call all on my phone
              </button>
            )}
          </div>
          {rivals.length > 0 ? (
            <div className="space-y-2 text-sm">
              <p>Found on the web:</p>
              {rivals.map((r) => (
                <div key={r.company} className="flex flex-wrap items-center gap-3">
                  <p>
                    <span className="font-semibold">{r.company}</span>
                    {called(r.company) && <span className="text-muted"> (called)</span>}: {r.why}{" "}
                    <a href={r.source} target="_blank" rel="noreferrer" className="underline">
                      Source
                    </a>
                  </p>
                  <button type="button" className="btn-quiet" onClick={() => callOther(r.company)}>
                    Call {r.company}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">
              {searchFailed
                ? "Pariti could not search the web for other providers this time. Type a name."
                : "Pariti found no other provider on the web. Type a name."}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              Another provider
              <input value={otherName} onChange={(e) => setOtherName(e.target.value)} className="rounded border border-line bg-paper px-2 py-1" />
            </label>
            <button type="button" className="btn-quiet" onClick={() => callOther(otherName)}>
              Call
            </button>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={answerFirst} onChange={(e) => setAnswerFirst(e.target.checked)} />I answer first (as on a real call)
          </label>
          <div className="space-y-1">
            <button type="button" className="btn" onClick={() => void planCurrent()}>
              Call {facts.provider} now
            </button>
            <p className="text-sm text-muted">{otherHasOffer ? "Pariti will use the offers from the calls above." : "No offer from another provider yet."}</p>
          </div>
        </div>
      )}

      {phase === "planning" && facts && <p className="text-muted">Planning the call to {facts.provider}…</p>}

      {/* 6. Your options */}
      {facts && calls.some(hasReport) && (
        <div className="space-y-3">
          <h3 className="font-semibold">Your options</h3>
          {offers.map(({ company, o }, i) => (
            <div key={i} className="card space-y-1 text-sm">
              <p className="font-semibold">
                {company}: {o.plan}
              </p>
              <p>
                {num(o.monthly_price)} {o.currency} each month
                {o.discount_months ? ` for ${o.discount_months} months` : ""}
                {o.price_after_discount !== undefined ? `, then ${num(o.price_after_discount)} ${o.currency}` : ""}
              </p>
              {o.loyalty_months !== undefined && <p>{o.loyalty_months ? `${o.loyalty_months} months loyalty` : "No loyalty period"}</p>}
              {o.one_time_cost !== undefined && <p>{o.one_time_cost ? `One-time cost: ${num(o.one_time_cost)} ${o.currency}` : "No one-time cost"}</p>}
              {o.valid_until && <p>Valid until {o.valid_until}</p>}
              {o.how_to_accept && <p>To accept: {o.how_to_accept}</p>}
              {idle && (
                <button type="button" className="btn-quiet" onClick={() => void takeOffer(company, o)}>
                  Take this offer
                </button>
              )}
            </div>
          ))}
          <div className="card space-y-1 text-sm">
            <p className="font-semibold">Keep what you have</p>
            <p>
              {facts.provider}
              {facts.plan ? `: ${facts.plan}` : ""}
            </p>
            <p>
              {num(facts.monthly)} {facts.currency} each month
            </p>
          </div>
          <p className="text-muted">Nothing is agreed. You decide.</p>
        </div>
      )}

      {phase !== "drop" && phase !== "reading" && (
        <button type="button" className="btn-quiet" onClick={startOver} disabled={phase === "connecting"}>
          Start over
        </button>
      )}
    </section>
  );
}
