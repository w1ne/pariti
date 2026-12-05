import { test } from "node:test";
import assert from "node:assert/strict";

test("deploy status: a failed image build is an alert, and the running commit is compared with the newest", async () => {
  process.env.GIT_SHA = "aaaaaaa1";
  delete process.env.DEV_URL;
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const body = String(url).includes("/commits/")
      ? { sha: "bbbbbbb2", commit: { message: "Newest\nmore", committer: { date: "2026-12-05T23:00:00Z" } } }
      : { workflow_runs: [{ head_sha: "bbbbbbb2", status: "completed", conclusion: "failure", updated_at: "2026-12-05T23:05:00Z", html_url: "https://x" }] };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  try {
    const { deployStatus } = await import("../deploy.ts");
    const d = await deployStatus();
    assert.equal(d.branch, "main");
    assert.equal(d.running.sha, "aaaaaaa1");
    assert.equal(d.upToDate, false);
    assert.equal(d.latest?.message, "Newest");
    assert.match(d.alerts[0], /image build failed/);
  } finally {
    globalThis.fetch = real;
  }
});
