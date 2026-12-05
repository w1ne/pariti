import { test } from "node:test";
import assert from "node:assert/strict";
import { goalProblem, parseGoal } from "../numbers.ts";

test("goals as people type them", () => {
  assert.deepEqual(parseGoal("6500", 9990), { target: 6500 });
  assert.deepEqual(parseGoal("6 500 Ft, max 7 990", 9990), { target: 6500, limit: 7990 });
  assert.deepEqual(parseGoal("-20%", 9990), { target: 7992 });
  assert.deepEqual(parseGoal("20%", 9990), { target: 7992 }); // a bill goes down
  assert.deepEqual(parseGoal("8%", 400000, true), { target: 432000 }); // income goes up
  assert.deepEqual(parseGoal("+8%, at least 420 000", 400000, true), { target: 432000, limit: 420000 });
  assert.deepEqual(parseGoal("10% more", 1000), { target: 1100 });
  assert.equal(parseGoal("-20%"), null); // a percent needs today's amount
  assert.equal(parseGoal("no idea", 9990), null);
});

test("a goal must move the right way, with the limit in between", () => {
  assert.equal(goalProblem({ target: 6500, limit: 7990 }, 9990), null);
  assert.equal(goalProblem({ target: 10990 }, 9990), "below");
  assert.equal(goalProblem({ target: 6500, limit: 6000 }, 9990), "limit");
  assert.equal(goalProblem({ target: 432000, limit: 420000 }, 400000, true), null);
  assert.equal(goalProblem({ target: 380000 }, 400000, true), "above");
  assert.equal(goalProblem({ target: 432000, limit: 390000 }, 400000, true), "limit");
});
