// The clearly labelled DEMO person for scripts/fake-meta.ts. Its five deals are rich.ts DEMO_DEALS, the same
// ones the "demo" command loads (on unless DEMO_COMMAND=0), each marked demo: true and shown as DEMO DATA everywhere.
//
// Imported before the agent starts, so it only names things; seed() loads the agent when it runs.

// Not a real number: +36 00 000 0000.
export const DEMO_NUMBER = "36000000000";

export async function seed(language: "English" | "Hungarian" = "English") {
  const A = await import("../agent.ts");
  const R = await import("../rich.ts");
  await R.loadDemo(DEMO_NUMBER);
  await A.setMeta(DEMO_NUMBER, { settings: { voice: "auto", language } });
}
