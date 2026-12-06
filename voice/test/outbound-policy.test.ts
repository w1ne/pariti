import { test } from "node:test";
import assert from "node:assert/strict";
import { destination } from "../outbound-policy.ts";
const env = {CALL_COUNTRIES:"36"};
const number = "+3612345678";
const registry = {[number]:"Europe/Budapest"};
test("verified business during local working hours",()=>{
 assert.equal(destination(number,registry,new Date("2026-12-07T09:00:00Z"),env),number);
});
test("reject night, weekend, unknown destination and premium number",()=>{
 for(const stamp of ["2026-12-07T02:00:00Z","2026-12-06T10:00:00Z","2026-12-07T17:00:00Z"]) assert.throws(()=>destination(number,registry,new Date(stamp),env));
 assert.throws(()=>destination(number,{},new Date("2026-12-07T09:00:00Z"),env));
 assert.throws(()=>destination("+3690123456",{},new Date("2026-12-07T09:00:00Z"),env));
});
test("DST shifts local boundary",()=>{
 assert.equal(destination(number,registry,new Date("2026-07-06T07:00:00Z"),env),number);
 assert.throws(()=>destination(number,registry,new Date("2026-12-07T07:00:00Z"),env));
});
