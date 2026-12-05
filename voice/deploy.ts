// What is deployed: the commit this server's image was built from (GIT_SHA, baked in by .github/workflows/agent.yml),
// when it started, and how it compares with GitHub: the branch's newest commit and the last image build.
// The repo is public, so GitHub's API needs no token; answers are kept 5 minutes (60 calls an hour without one).

const REPO = "w1ne/pariti";
const STARTED = Date.now();

export const version = () => ({ sha: process.env.GIT_SHA || "unknown", startedAt: new Date(STARTED).toISOString() });
// prod runs main, dev runs dev (SETTINGS=dev comes with the dev server's .env).
export const branch = () => (process.env.SETTINGS === "dev" ? "dev" : "main");

const gh = async (path: string) => {
  const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, { headers: { accept: "application/vnd.github+json", "user-agent": "pariti-pulse" }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return res.json() as Promise<any>;
};

export type Deploy = {
  branch: string;
  running: { sha: string; startedAt: string };
  latest?: { sha: string; at: string; message: string };
  build?: { sha: string; status: string; conclusion: string | null; at: string; url: string };
  upToDate?: boolean;
  dev?: { sha?: string; ok?: boolean; error?: string };
  alerts: string[];
  error?: string;
};

let kept: { at: number; d: Deploy } | undefined;
export async function deployStatus(): Promise<Deploy> {
  if (kept && Date.now() - kept.at < 5 * 60_000) return { ...kept.d, running: version() };
  const b = branch();
  const d: Deploy = { branch: b, running: version(), alerts: [] };
  try {
    const [c, runs] = await Promise.all([gh(`commits/${b}`), gh(`actions/workflows/agent.yml/runs?branch=${b}&per_page=1`)]);
    d.latest = { sha: c.sha, at: c.commit?.committer?.date, message: String(c.commit?.message ?? "").split("\n")[0].slice(0, 120) };
    const r = runs.workflow_runs?.[0];
    if (r) d.build = { sha: r.head_sha, status: r.status, conclusion: r.conclusion, at: r.updated_at, url: r.html_url };
    d.upToDate = d.running.sha === d.latest.sha;
    if (r?.status === "completed" && r.conclusion !== "success") d.alerts.push(`The last ${b} image build failed (${r.head_sha.slice(0, 7)}): nothing newer is deployed.`);
    // Built well but still not running 10 minutes later: the server's update timer is stuck.
    else if (!d.upToDate && r?.conclusion === "success" && r.head_sha !== d.running.sha && Date.now() - Date.parse(r.updated_at) > 10 * 60_000)
      d.alerts.push(`${b} built ${r.head_sha.slice(0, 7)} more than 10 minutes ago, but this server still runs ${d.running.sha.slice(0, 7)}.`);
  } catch (e) {
    d.error = e instanceof Error ? e.message : String(e);
  }
  // Production also looks at the dev server it forwards testers to.
  if (b === "main" && process.env.DEV_URL) {
    d.dev = await fetch(`${process.env.DEV_URL}/health`, { signal: AbortSignal.timeout(5000) })
      .then(async (r) => {
        const h = (await r.json().catch(() => ({}))) as any;
        return { sha: h.version?.sha, ok: r.ok };
      })
      .catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    if (!d.dev.ok) d.alerts.push(`The dev server does not answer its health check${d.dev.error ? `: ${d.dev.error}` : ""}.`);
  }
  kept = { at: Date.now(), d };
  return d;
}
