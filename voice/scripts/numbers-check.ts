// Check the phone numbers that the search for other providers finds, with the real model (web/lib/rivals.ts):
// for each contract, every company's number as found, and the number Pariti would dial in a real run (path.ts target).
//
//   node --env-file=.env scripts/numbers-check.ts "Yettel|home internet|HUF" "EE|mobile plan|GBP"
import { findRivals } from "../../web/lib/rivals.ts";
import { target } from "../path.ts";

const cases = process.argv.slice(2).map((a) => a.split("|"));
await Promise.all(
  cases.map(async ([provider, service, currency]) => {
    const t0 = Date.now();
    const r = await findRivals(provider, service, currency);
    const rows = [{ company: provider, phone: r.own.phone }, ...r.rivals].map((x) => `  ${x.company}: ${x.phone ?? "-"} -> ${target("real", "", x.phone) ?? "NOT CALLABLE"}`);
    console.log(`${provider} (${service}, ${currency}) in ${((Date.now() - t0) / 1000).toFixed(0)} s${r.failed ? " FAILED" : ""}\n${rows.join("\n")}`);
  }),
);
