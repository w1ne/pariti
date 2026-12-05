// The owner's pulse: which line places calls, whether it works, how much money is left. Server-rendered,
// nothing is sent to the browser but the finished page. Not a link anywhere; everyone but the owner gets a 404.
import { auth, currentUser } from "@clerk/nextjs/server";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { clerkServerOn } from "@/lib/clerk";
import { callAgent } from "@/lib/agent";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pulse", robots: { index: false, follow: false } };

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const kv = (o: Record<string, unknown>, skip: string[]) => Object.entries(o).filter(([k, v]) => !skip.includes(k) && v != null && v !== "");

const Part = ({ r, render }: { r: { value?: any; error?: string }; render: (v: any) => React.ReactNode }) =>
  r.error ? <p className="text-muted">unavailable: {r.error}</p> : render(r.value);
const Days = ({ label, d }: { label: string; d?: { date: string; n: number }[] }) =>
  d ? <p>{label}: {d.map((x) => `${x.date.slice(5)} ${x.n}`).join(" · ")}</p> : null;

export default async function Admin() {
  if (!clerkServerOn() || !(await auth()).userId) notFound();
  const u = await currentUser();
  const github = (u?.externalAccounts ?? []).filter((a) => a.provider.includes("github")).map((a) => a.username ?? "");
  const emails = (u?.emailAddresses ?? []).map((e) => ({ address: e.emailAddress, verified: e.verification?.status === "verified" }));
  if (!isAdmin({ emails, github })) notFound();

  const res = await callAgent("/admin/pulse");
  const p: any = await res.json();
  if (!res.ok) return <main className="page py-10">Pulse failed: {p.error ?? res.status}</main>;

  return (
    <main className="page py-10 space-y-8 text-sm">
      <h1 className="text-xl">Pulse <span className="text-muted">{new Date(p.at).toISOString().slice(0, 19)}Z, cached 60 s</span></h1>
      {p.alerts.map((a: string) => (
        <p key={a} className="font-semibold text-red-600">{a}</p>
      ))}
      {p.backup?.ok && <p className="text-muted">Backups: {p.backup.detail}</p>}

      {p.deploy && (
        <section>
          <h2 className="font-semibold">Deploy</h2>
          {p.deploy.alerts.map((a: string) => (
            <p key={a} className="font-semibold text-red-600">{a}</p>
          ))}
          <p>
            <b>{p.deploy.branch === "main" ? "Production" : "Dev"}</b> runs {p.deploy.running.sha.slice(0, 7)}, started {ago(Date.parse(p.deploy.running.startedAt))}
            {p.deploy.upToDate === true && " · up to date"}
            {p.deploy.upToDate === false && p.deploy.latest && ` · newest on ${p.deploy.branch} is ${p.deploy.latest.sha.slice(0, 7)}`}
          </p>
          {p.deploy.latest && <p className="text-muted">Newest commit: {p.deploy.latest.message}</p>}
          {p.deploy.build && (
            <p className="text-muted">
              Last image build: {p.deploy.build.sha.slice(0, 7)} {p.deploy.build.status === "completed" ? p.deploy.build.conclusion : p.deploy.build.status}, {ago(Date.parse(p.deploy.build.at))} ·{" "}
              <a className="underline" href={p.deploy.build.url}>run</a>
            </p>
          )}
          {p.deploy.dev && <p className="text-muted">Dev server: {p.deploy.dev.ok ? `runs ${String(p.deploy.dev.sha ?? "unknown").slice(0, 7)}` : `not answering${p.deploy.dev.error ? `: ${p.deploy.dev.error}` : ""}`}</p>}
          {p.deploy.error && <p className="text-muted">GitHub: {p.deploy.error}</p>}
        </section>
      )}

      <section>
        <h2 className="font-semibold">Lines</h2>
        {[...p.lines, ...p.other].map((l: any) => (
          <div key={l.provider} className="py-2">
            <b>{l.provider}</b> <span className="text-muted">{l.role}</span>
            {l.configured === false ? " not configured" : l.error ? ` error: ${l.error}` : " ok"}
            {l.balance && <b> {l.balance.amount} {l.balance.currency}</b>}
            <div className="text-muted">
              {kv(l, ["provider", "role", "configured", "balance", "error", "numbers", "sip_line"]).map(([k, v]) => `${k}: ${v}`).join(" · ")}
              {l.numbers?.map((n: any) => ` · ${n.number} (${n.status})`)}
              {l.sip_line && ` · line ${l.sip_line.id} ${l.sip_line.caller_id ?? ""}`}
            </div>
          </div>
        ))}
      </section>

      <section>
        <h2 className="font-semibold">Calls</h2>
        {Object.keys(p.calls).length === 0 && <p className="text-muted">none yet</p>}
        {Object.entries<any>(p.calls).map(([kind, c]) => (
          <p key={kind}>
            <b>{kind}</b> last {c.last ? `${ago(c.last.at)}, ${c.last.direction}, ${c.last.duration_s} s, ${c.last.ok ? "ok" : "failed"}` : "never"} · 24 h: {c.calls24h} calls, {c.failed24h} failed
          </p>
        ))}
      </section>

      <section>
        <h2 className="font-semibold">Website, last 7 days</h2>
        {!p.site.configured ? (
          <p className="text-muted">{p.site.note}</p>
        ) : (
          <>
            <p className="text-muted">{p.site.zone}</p>
            <Part r={p.site.days} render={(d: any[]) => d.map((x) => <p key={x.date}>{x.date} · {x.visitors} visitors · {x.pageViews} page views · {x.requests} requests</p>)} />
            <Part r={p.site.paths} render={(d: any[]) => <p>Top paths: {d.map((x) => `${x.name} ${x.requests}`).join(" · ")}</p>} />
            <Part r={p.site.countries} render={(d: any[]) => <p>Countries: {d.map((x) => `${x.name} ${x.requests}`).join(" · ")}</p>} />
            <Part r={p.site.referrers} render={(d: any[]) => <p>Referrers: {d.map((x) => `${x.name} ${x.requests}`).join(" · ")}</p>} />
            <Part r={p.site.worker} render={(d: any) => <p>Worker {p.site.worker.script}: {d.requests} invocations, {d.errors} errors</p>} />
          </>
        )}
      </section>

      <section>
        <h2 className="font-semibold">Billing</h2>
        <p className="text-muted">
          {p.billing.terms.percent}% for {p.billing.terms.months} months, {p.billing.terms.mode} · Stripe {p.billing.stripe}{p.billing.webhook ? "" : ", no webhook secret"} · {p.billing.cardsSaved} cards saved
        </p>
        {Object.keys(p.billing.byCurrency).length === 0 && <p className="text-muted">no won deals yet</p>}
        {Object.entries<any>(p.billing.byCurrency).map(([cur, b]) => (
          <p key={cur}>
            <b>{cur}</b> · {b.wonDeals} won · saved {Math.round(b.saved)} · fees pending {b.feesPending} · paid {b.feesPaid} · failed {b.feesFailed}
          </p>
        ))}
      </section>

      <section>
        <h2 className="font-semibold">Signups</h2>
        <Days label="Users created" d={p.users.createdPerDay} />
        <Days label="WhatsApp first messages" d={p.funnel.whatsappFirstMessagesPerDay} />
        <Days label="Calls" d={p.funnel.callsPerDay} />
        <p>{p.funnel.whatsappChats} WhatsApp chats, {p.funnel.googleConnected} with Google connected</p>
      </section>

      <section>
        <h2 className="font-semibold">Prices</h2>
        <p>{p.prices ? `${p.prices.count} prices from ${p.prices.providers.length} providers${p.prices.providers.length ? `: ${p.prices.providers.slice(0, 12).join(", ")}` : ""}` : "not available"}</p>
      </section>

      <section>
        <h2 className="font-semibold">Users</h2>
        <p>{p.users.error ?? (p.users.total == null ? "Clerk is not set up on the server" : `${p.users.total} total, ${p.users.active24h} active in 24 h`)}</p>
      </section>

      <section>
        <h2 className="font-semibold">Last errors</h2>
        {p.errors.length === 0 && <p className="text-muted">none since the server started</p>}
        {p.errors.map((e: any, i: number) => (
          <p key={i} className="font-mono text-xs">{ago(e.at)} {e.line}</p>
        ))}
      </section>
    </main>
  );
}
