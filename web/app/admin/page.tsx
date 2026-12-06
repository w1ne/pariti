// The owner's admin page: the test lock, which line places calls, whether it works, how much money is left.
// Server-rendered, nothing is sent to the browser but the finished page. Not a link anywhere; signed out, it shows the sign-in; signed in as anyone but the owner, a 404.
import { auth, currentUser } from "@clerk/nextjs/server";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ReactNode } from "react";
import { isAdmin } from "@/lib/admin";
import { clerkServerOn } from "@/lib/clerk";
import { callAgent } from "@/lib/agent";
import { AdminSignIn } from "./sign-in";
import { SiteLook } from "../site-look";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", robots: { index: false, follow: false } };

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const kv = (o: Record<string, unknown>, skip: string[]) => Object.entries(o).filter(([k, v]) => !skip.includes(k) && v != null && v !== "" && typeof v !== "object");

// The owner only, else a 404: for the page and for each form below (a form's action can be posted to directly).
async function adminOnly() {
  if (!clerkServerOn() || !(await auth()).userId) notFound();
  const u = await currentUser();
  const github = (u?.externalAccounts ?? []).filter((a) => a.provider.includes("github")).map((a) => a.username ?? "");
  const emails = (u?.emailAddresses ?? []).map((e) => ({ address: e.emailAddress, verified: e.verification?.status === "verified" }));
  if (!isAdmin({ emails, github })) notFound();
}

// Demo redirects (voice/redirects.ts): set or remove; an error comes back in the address.
async function setRedirect(f: FormData) {
  "use server";
  await adminOnly();
  const remove = f.get("remove");
  const res = await callAgent("/admin/redirects", { method: "POST", body: JSON.stringify(remove ? { remove } : { owner: f.get("owner"), number: f.get("number") }) });
  const r: any = await res.json();
  revalidatePath("/admin");
  redirect(r.error ? `/admin?redirectError=${encodeURIComponent(r.error)}` : "/admin");
}

// The test lock (voice/numbers.ts): on, negotiation calls ring the team's phones; off, real businesses.
async function setTestLock(f: FormData) {
  "use server";
  await adminOnly();
  await callAgent("/admin/test-lock", { method: "POST", body: JSON.stringify({ on: f.get("on") === "1" }) });
  revalidatePath("/admin");
  redirect("/admin");
}

const Section = ({ title, children, tone }: { title: string; children: ReactNode; tone?: "decision" }) => (
  <section className={`dashboard-section${tone ? ` dashboard-section-${tone}` : ""}`}>
    <h2 className="dashboard-section-title">{title}</h2>
    {children}
  </section>
);
const Row = ({ name, detail, right }: { name: ReactNode; detail?: ReactNode; right?: ReactNode }) => (
  <div className="dashboard-row">
    <div className="min-w-0">
      <div className="dashboard-row-name">{name}</div>
      {detail && <div className="dashboard-row-detail break-words">{detail}</div>}
    </div>
    {right}
  </div>
);
const Status = ({ ok, children }: { ok: boolean | "quiet"; children: ReactNode }) => (
  <span className={`dashboard-status${ok === "quiet" ? " dashboard-status-quiet" : ok ? "" : " dashboard-status-pending"}`}>{children}</span>
);
const Figure = ({ value, label }: { value: ReactNode; label: string }) => (
  <div>
    <div className="dashboard-money-figure">{value}</div>
    <div className="dashboard-money-label">{label}</div>
  </div>
);
const Unavailable = ({ r, render }: { r: { value?: any; error?: string }; render: (v: any) => ReactNode }) =>
  r.error ? <p className="dashboard-meta">unavailable: {r.error}</p> : render(r.value);
const perDay = (d?: { date: string; n: number }[]) => (d?.length ? d.map((x) => `${x.date.slice(5)}: ${x.n}`).join(" · ") : "none");
const sum = (d?: { n: number }[]) => (d ?? []).reduce((a, x) => a + x.n, 0);

export default async function Admin({ searchParams }: { searchParams: Promise<{ redirectError?: string }> }) {
  if (clerkServerOn() && !(await auth()).userId) return <AdminSignIn />; // not signed in: the sign-in, then the check below
  await adminOnly();
  const { redirectError } = await searchParams;

  const [res, rd, tl] = await Promise.all([callAgent("/admin/pulse"), callAgent("/admin/redirects"), callAgent("/admin/test-lock")]);
  const p: any = await res.json();
  const redirects: { owner: string; number: string; at: number }[] = rd.ok ? ((await rd.json()) as any).list : [];
  const lock: { on: boolean; phones: number; set: { value: string; at: number } | null } | null = tl.ok ? await tl.json() : null;

  return (
    <SiteLook>
      <main className="dashboard-main pb-16">
        <div className="dashboard-title">
          <h1>Admin</h1>
          {res.ok && <span className="dashboard-meta">{p.deploy?.branch === "dev" ? "Dev" : "Production"} · {new Date(p.at).toISOString().slice(11, 16)} UTC, cached 60 s</span>}
        </div>
        {!res.ok && <p className="dashboard-error">The agent server did not answer: {p.error ?? res.status}</p>}

        {res.ok && (p.alerts.length > 0 || p.deploy?.alerts?.length > 0) && (
          <section className="dashboard-section" style={{ borderColor: "var(--flow-block-ink)" }}>
            <h2 className="dashboard-section-title" style={{ color: "var(--flow-block-ink)" }}>Needs attention</h2>
            <ul className="dashboard-tasks">
              {[...p.alerts, ...(p.deploy?.alerts ?? [])].map((a: string) => <li key={a}>{a}</li>)}
            </ul>
          </section>
        )}

        <Section title="Calls to businesses" tone="decision">
          {!lock ? (
            <p className="dashboard-meta">The test lock is unavailable on this server.</p>
          ) : (
            <form action={setTestLock} className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="dashboard-row-name">{lock.on ? "Test lock on" : "Live: real providers"}</span>
                  <Status ok={!lock.on}>{lock.on ? "test" : "live"}</Status>
                </div>
                <p className="dashboard-row-detail">
                  {lock.on
                    ? lock.phones
                      ? `Negotiation calls ring the team's ${lock.phones} test phone${lock.phones === 1 ? "" : "s"}, not the business.`
                      : "No test phone is set, so negotiation calls ring nobody."
                    : "Pariti calls the real businesses for every customer."}{" "}
                  {lock.set ? `Switched ${ago(lock.set.at)}.` : "Server default."}
                </p>
              </div>
              <input type="hidden" name="on" value={lock.on ? "0" : "1"} />
              <button className={`dashboard-button dashboard-button-sm${lock.on ? "" : " dashboard-button-outline"}`}>{lock.on ? "Go live" : "Back to test phones"}</button>
            </form>
          )}
          <p className="dashboard-footnote">Demo redirects below still win for their user. Before going live, clear the team's test deals.</p>
        </Section>

        {res.ok && (
          <>
            <Section title="Today">
              <div className="dashboard-money" style={{ marginBottom: 0 }}>
                <Figure value={p.users.total ?? "–"} label={`users, ${p.users.active24h ?? 0} active in 24 h`} />
                <Figure value={Object.values<any>(p.calls).reduce((a, c) => a + (c.calls24h ?? 0), 0)} label={`calls in 24 h, ${Object.values<any>(p.calls).reduce((a, c) => a + (c.failed24h ?? 0), 0)} failed`} />
                <Figure value={p.funnel.whatsappChats} label={`WhatsApp chats, ${p.funnel.googleConnected} with Google`} />
              </div>
            </Section>

            <Section title="Deploy">
              {p.deploy ? (
                <>
                  <Row
                    name={`Runs ${p.deploy.running.sha.slice(0, 7)}`}
                    detail={`Started ${ago(Date.parse(p.deploy.running.startedAt))}${p.deploy.latest ? ` · newest: ${p.deploy.latest.message}` : ""}`}
                    right={p.deploy.upToDate === true ? <Status ok>up to date</Status> : p.deploy.upToDate === false ? <Status ok={false}>behind {p.deploy.latest?.sha.slice(0, 7)}</Status> : null}
                  />
                  {p.deploy.build && (
                    <Row
                      name="Last image build"
                      detail={<>{p.deploy.build.sha.slice(0, 7)}, {ago(Date.parse(p.deploy.build.at))} · <a className="underline" href={p.deploy.build.url}>run</a></>}
                      right={<Status ok={p.deploy.build.conclusion === "success" ? true : p.deploy.build.status !== "completed" ? "quiet" : false}>{p.deploy.build.status === "completed" ? p.deploy.build.conclusion : p.deploy.build.status}</Status>}
                    />
                  )}
                  {p.deploy.dev && <Row name="Dev server" detail={p.deploy.dev.ok ? `runs ${String(p.deploy.dev.sha ?? "unknown").slice(0, 7)}` : p.deploy.dev.error} right={<Status ok={!!p.deploy.dev.ok}>{p.deploy.dev.ok ? "ok" : "down"}</Status>} />}
                  <Row name="Backups" detail={p.backup?.detail} right={<Status ok={!!p.backup?.ok}>{p.backup?.ok ? "ok" : "check"}</Status>} />
                  {p.deploy.error && <p className="dashboard-error">GitHub: {p.deploy.error}</p>}
                </>
              ) : (
                <Row name="Backups" detail={p.backup?.detail} right={<Status ok={!!p.backup?.ok}>{p.backup?.ok ? "ok" : "check"}</Status>} />
              )}
            </Section>

            <Section title="Lines">
              {[...p.lines, ...p.other].map((l: any) => (
                <Row
                  key={l.provider}
                  name={<>{l.provider} <span className="dashboard-meta">{l.role}</span></>}
                  detail={[
                    ...kv(l, ["provider", "role", "configured", "balance", "error", "numbers", "sip_line"]).map(([k, v]) => `${k}: ${v}`),
                    ...(l.numbers ?? []).map((n: any) => `${n.number} (${n.status})`),
                    ...(l.sip_line ? [`line ${l.sip_line.id} ${l.sip_line.caller_id ?? ""}`] : []),
                    ...(l.error ? [l.error] : []),
                  ].join(" · ")}
                  right={
                    <div className="flex shrink-0 items-center gap-2">
                      {l.balance && <span className="dashboard-row-name">{l.balance.amount} {l.balance.currency}</span>}
                      <Status ok={l.configured === false ? "quiet" : !l.error}>{l.configured === false ? "off" : l.error ? "error" : "ok"}</Status>
                    </div>
                  }
                />
              ))}
            </Section>

            <Section title="Calls">
              {Object.keys(p.calls).length === 0 && <p className="dashboard-meta">None yet.</p>}
              {Object.entries<any>(p.calls).map(([kind, c]) => (
                <Row
                  key={kind}
                  name={kind}
                  detail={c.last ? `Last ${ago(c.last.at)}, ${c.last.direction}, ${c.last.duration_s} s` : "Never"}
                  right={<span className="dashboard-meta"><strong>{c.calls24h}</strong> in 24 h{c.failed24h ? `, ${c.failed24h} failed` : ""}</span>}
                />
              ))}
            </Section>

            <Section title="Demo redirects">
              <p className="dashboard-text mb-4">Every call Pariti places to a business for this user rings this number instead. Their prices stay out of the price table.</p>
              {redirects.map((r) => (
                <form key={r.owner} action={setRedirect}>
                  <Row name={`+${r.owner} → ${r.number}`} detail={`since ${ago(r.at)}`} right={<button name="remove" value={r.owner} className="dashboard-link">Remove</button>} />
                </form>
              ))}
              <form action={setRedirect} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input name="owner" required placeholder="User's phone, +36 20 123 4567" className="min-h-11 rounded-md border border-(--border) bg-(--background) px-3 text-sm" />
                <input name="number" required placeholder="Ring instead, +36 30 765 4321" className="min-h-11 rounded-md border border-(--border) bg-(--background) px-3 text-sm" />
                <button className="dashboard-button dashboard-button-outline dashboard-button-sm">Set</button>
              </form>
              {redirectError && <p className="dashboard-error">{redirectError}</p>}
            </Section>

            <Section title="Signups, last 7 days">
              <Row name={`${sum(p.users.createdPerDay)} users created`} detail={perDay(p.users.createdPerDay)} />
              <Row name={`${sum(p.funnel.whatsappFirstMessagesPerDay)} first WhatsApp messages`} detail={perDay(p.funnel.whatsappFirstMessagesPerDay)} />
              <Row name={`${sum(p.funnel.callsPerDay)} calls`} detail={perDay(p.funnel.callsPerDay)} />
              {p.users.error && <p className="dashboard-error">{p.users.error}</p>}
            </Section>

            <Section title="Billing">
              <p className="dashboard-meta mb-3">
                {p.billing.terms.percent}% for {p.billing.terms.months} months, {p.billing.terms.mode} · Stripe {p.billing.stripe}
                {p.billing.webhook ? "" : ", no webhook secret"} · {p.billing.cardsSaved} cards saved
              </p>
              {Object.keys(p.billing.byCurrency).length === 0 && <p className="dashboard-meta">No won deals yet.</p>}
              {Object.entries<any>(p.billing.byCurrency).map(([cur, b]) => (
                <Row key={cur} name={`${cur}: ${b.wonDeals} won, saved ${Math.round(b.saved)}`} detail={`Fees pending ${b.feesPending} · paid ${b.feesPaid} · failed ${b.feesFailed}`} />
              ))}
            </Section>

            <Section title="Website, last 7 days">
              {!p.site.configured ? (
                <p className="dashboard-meta">{p.site.note}</p>
              ) : (
                <>
                  <Unavailable r={p.site.days} render={(d: any[]) => d.map((x) => <Row key={x.date} name={x.date} right={<span className="dashboard-meta"><strong>{x.visitors}</strong> visitors · {x.pageViews} views</span>} />)} />
                  <div className="dashboard-subsection dashboard-list space-y-1">
                    <Unavailable r={p.site.paths} render={(d: any[]) => <p>Top paths: {d.map((x) => `${x.name} ${x.requests}`).join(" · ")}</p>} />
                    <Unavailable r={p.site.countries} render={(d: any[]) => <p>Countries: {d.map((x) => `${x.name} ${x.requests}`).join(" · ")}</p>} />
                    <Unavailable r={p.site.referrers} render={(d: any[]) => <p>Referrers: {d.map((x) => `${x.name} ${x.requests}`).join(" · ")}</p>} />
                    <Unavailable r={p.site.worker} render={(d: any) => <p>Worker {p.site.worker.script}: {d.requests} invocations, {d.errors} errors</p>} />
                  </div>
                </>
              )}
            </Section>

            <Section title="Prices">
              <p className="dashboard-text">{p.prices ? `${p.prices.count} prices from ${p.prices.providers.length} providers${p.prices.providers.length ? `: ${p.prices.providers.slice(0, 12).join(", ")}` : ""}` : "Not available."}</p>
            </Section>

            <Section title={`Last errors${p.errors.length ? ` (${p.errors.length})` : ""}`}>
              {p.errors.length === 0 ? (
                <p className="dashboard-meta">None since the server started.</p>
              ) : (
                <details className="dashboard-fold">
                  <summary className="dashboard-meta">Newest: {ago(p.errors[0].at)}. Show all</summary>
                  <div className="space-y-2">
                    {p.errors.map((e: any, i: number) => (
                      <p key={i} className="font-mono text-xs break-all"><span className="text-(--muted-foreground)">{ago(e.at)}</span> {e.line}</p>
                    ))}
                  </div>
                </details>
              )}
            </Section>
          </>
        )}
      </main>
    </SiteLook>
  );
}
