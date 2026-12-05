// One-off: record the prices of every saved deal in the shared prices table (prices.ts). Safe to repeat.
//   cd voice && DATA_DIR=./.data node prices-backfill.ts
import { createClient } from "@libsql/client";
import { priceStore } from "./prices.ts";

const dir = process.env.DATA_DIR ?? new URL("./.data", import.meta.url).pathname;
const db = createClient({ url: `file:${dir}/pariti.db` });
const store = priceStore(dir);
const { rows } = await db.execute("SELECT workingMemory FROM mastra_resources WHERE workingMemory IS NOT NULL");
let deals = 0;
let added = 0;
for (const r of rows) {
  let list: unknown[] = [];
  try {
    list = JSON.parse(String(r.workingMemory)).deals ?? [];
  } catch {}
  for (const d of list) (deals++, (added += await store.recordDeal(d)));
}
console.log(`${deals} deals read, ${added} new prices recorded.`);
