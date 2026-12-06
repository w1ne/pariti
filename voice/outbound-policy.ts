import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { callableNumber, inCallCountry } from "./numbers.ts";

export function destination(to: string, registry: Record<string,string>, now: Date, env: Record<string,string|undefined> = process.env) {
  const number = callableNumber(to.startsWith("+") ? to : "+" + to);
  if (!number || !inCallCountry(number, env)) throw new Error("Destination is not supported.");
  const zone = registry[number];
  if (!zone) throw new Error("Destination must be verified before calling.");
  const parts = new Intl.DateTimeFormat("en-GB", {timeZone: zone, weekday:"short", hour:"2-digit", hourCycle:"h23"}).formatToParts(now);
  const day = parts.find(p=>p.type==="weekday")?.value;
  const hour = Number(parts.find(p=>p.type==="hour")?.value);
  if (!day || !["Mon","Tue","Wed","Thu","Fri"].includes(day) || !(hour >= 9 && hour < 18)) throw new Error("Calls are allowed on business days, 09:00 to 18:00 recipient local time.");
  return number;
}

export function callPolicy(dir: string, env: Record<string,string|undefined> = process.env) {
  mkdirSync(dir,{recursive:true});
  const db = createClient({url: `file:${dir}/outbound-policy.db`});
  const ready = db.batch([
    "CREATE TABLE IF NOT EXISTS attempts (recipient TEXT NOT NULL, owner TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL)",
    "CREATE INDEX IF NOT EXISTS attempts_recipient ON attempts(recipient,at)",
    "CREATE INDEX IF NOT EXISTS attempts_owner ON attempts(owner,at)",
    "CREATE TABLE IF NOT EXISTS suppressed (recipient TEXT PRIMARY KEY)"
  ],"write");
  function check(to: string) {
    if(env.OUTBOUND_KILL_SWITCH === "1") throw new Error("Outbound contact temporarily unavailable.");
    const registry = JSON.parse(env.VERIFIED_CALL_DESTINATIONS || "{}");
    return destination(to, registry, new Date(), env);
  }
  return {
    async reserve(to:string, owner:string, kind: "call" | "permission" = "call", approvedCallback = false) {
      const n = check(to);
      const now = Date.now();
      await ready;
      // A single atomic write checks global recipient limits and per-account limits, even across concurrent requests.
      const result = await db.execute({sql: `INSERT INTO attempts(recipient,owner,at,kind) SELECT ?1,?2,?3,?7
        WHERE NOT EXISTS (SELECT 1 FROM suppressed WHERE recipient=?1)
        AND (SELECT COUNT(*) FROM attempts WHERE recipient=?1 AND at>?4)<2
        AND NOT EXISTS (SELECT 1 FROM attempts WHERE recipient=?1 AND at>?5 AND NOT (?8=1 AND kind=\'permission\' AND owner=?2))
        AND (SELECT COUNT(*) FROM attempts WHERE owner=?2 AND at>?4)<5
        AND (SELECT COUNT(*) FROM attempts WHERE at>?6)<30`,
        args:[n,owner,now,now-86400000,now-600000,now-3600000,kind,approvedCallback ? 1 : 0]});
      if(result.rowsAffected!==1) throw new Error("Recipient opted out or outbound contact limit reached.");
      await db.execute({sql:"DELETE FROM attempts WHERE at<?",args:[now-86400000]});
    },
    async suppress(to:string) {
      const n=callableNumber(to.startsWith("+")?to:"+"+to);
      if(!n) throw new Error("Invalid destination.");
      await ready;
      await db.execute({sql:"INSERT OR IGNORE INTO suppressed(recipient) VALUES (?)",args:[n]});
    }
  };
}
