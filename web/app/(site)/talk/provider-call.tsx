"use client";

import { useEffect, useRef, useState } from "react";
import type { ProviderOutcome } from "@/lib/negotiator";
import type { Rival } from "@/lib/rivals";
import type { ContractFacts } from "@/lib/schema";
import { startCall, type Pass, type Who } from "./live-call";

// Test page block: drop a contract. Pariti finds other providers and calls them first in the browser,
// then it plans and makes the call to the customer's own provider. The person at the microphone plays each provider.

type Line = { who: Who; text: string };
type Kind = "current" | "other";
type Report = { text: string; warnings: string[]; outcome: ProviderOutcome; ownText: string };
type Call = { company: string; kind: Kind; lines: Line[]; plan?: string; report?: Report; error?: string };
type Read = { facts: ContractFacts; rivals: Rival[]; searchFailed: boolean };
type Prepared = Pass & { facts: ContractFacts; plan: string };
type Offer = ProviderOutcome["offers"][number];
type CalledOffer = { company: string; plan: string; monthly: number; currency: string; terms?: string };
type Phase = "drop" | "reading" | "choose" | "planning" | "plan" | "connecting" | "live" | "reporting";

const TYPES = ["application/pdf", "image/jpeg", "image/png"];
const START = "The call has just been answered. Start speaking now.";

// 9990 -> "9 990". No rounding: prices are shown as given. Same as num() in lib/negotiator.ts.
const num = (n: number) => {
  const [whole, part] = String(n).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (part ? `.${part}` : "");
};

async function post<T>(url: string, body: FormData | string): Promise<T> {
  const res = await fetch(url, { method: "POST", body, headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined });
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

// The offers from the calls to other providers, in the shape that the route checks.
function calledOffers(calls: Call[]): CalledOffer[] {
  return calls.flatMap((c) =>
    c.kind !== "other" || !c.report
      ? []
      : c.report.outcome.offers.flatMap((o) => {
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
  const fileInput = useRef<HTMLInputElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const run = useRef(0); // bumped on start over and unmount: late answers of an old run are dropped

  const current = calls[calls.length - 1];
  const updateCurrent = (f: (c: Call) => Call) => setCalls((cs) => [...cs.slice(0, -1), f(cs[cs.length - 1])]);

  // Release the microphone when the page goes away.
  useEffect(
    () => () => {
      run.current++;
      stop.current?.();
    },
    [],
  );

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
        const report = await post<Report>("/api/talk/provider/report", JSON.stringify({ lines, kind, own }));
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

  async function callOther(name: string) {
    const company = name.trim().slice(0, 80);
    if (!facts || !company) return;
    const r = run.current;
    setError("");
    setPhase("connecting");
    const form = new FormData();
    form.append("kind", "other");
    form.append("company", company);
    form.append("language", language);
    form.append("facts", JSON.stringify(facts));
    try {
      const pass = await post<Pass>("/api/talk/provider", form);
      if (r !== run.current) return;
      await call(pass, company, "other", answerFirst ? undefined : START);
    } catch (e) {
      if (r !== run.current) return;
      setError(e instanceof Error ? e.message : "Could not prepare the call.");
      setPhase("choose");
    }
  }

  async function planCurrent() {
    if (!facts) return;
    const r = run.current;
    setError("");
    setPhase("planning");
    const form = new FormData();
    form.append("kind", "current");
    form.append("language", language);
    form.append("facts", JSON.stringify(facts));
    // Present, also as [], only when a call to another provider has a report: then the route knows that we called them.
    if (calls.some((c) => c.kind === "other" && c.report)) form.append("called", JSON.stringify(calledOffers(calls)));
    try {
      const p = await post<Prepared>("/api/talk/provider", form);
      if (r !== run.current) return;
      setPrepared(p);
      setPhase("plan");
    } catch (e) {
      if (r !== run.current) return;
      setError(e instanceof Error ? e.message : "Could not plan the call.");
      setPhase("choose");
    }
  }

  function startOver() {
    run.current++;
    stop.current?.();
    stop.current = null;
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

  const offers = calls.flatMap((c) => (c.report?.outcome.offers ?? []).map((o) => ({ company: c.company, o })));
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
            {isCurrent && (phase === "connecting" || phase === "live") ? (
              <p className="font-semibold text-rust">
                Pariti is calling {c.company}. You are the provider: answer as their customer service.
              </p>
            ) : (
              <h3 className="font-semibold">Call to {c.company}</h3>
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
          <button type="button" className="btn" onClick={() => call(prepared, prepared.facts.provider, "current", answerFirst ? undefined : START, prepared.plan)}>
            Agree and start the call
          </button>
        </div>
      )}

      {phase === "choose" && facts && (
        <div className="card space-y-3">
          <h3 className="font-semibold">Other providers first</h3>
          <p className="text-sm">
            Pariti calls other providers first. Then it calls {facts.provider} with their offers. You play each provider.
          </p>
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
            <button type="button" className="btn" onClick={planCurrent}>
              Call {facts.provider} now
            </button>
            <p className="text-sm text-muted">{otherHasOffer ? "Pariti will use the offers from the calls above." : "No offer from another provider yet."}</p>
          </div>
        </div>
      )}

      {phase === "planning" && facts && <p className="text-muted">Planning the call to {facts.provider}…</p>}

      {/* 6. Your options */}
      {facts && calls.some((c) => c.report) && (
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
