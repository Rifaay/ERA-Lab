import test from "node:test";
import assert from "node:assert/strict";
import { counted, fill } from "./fill.js";

test("a counted word agrees with its number, in both languages", () => {
  assert.equal(fill("{n} arrows", { n: 1 }), "1 arrow");
  assert.equal(fill("{n} arrows", { n: 21 }), "21 arrows");
  assert.equal(counted("1.1 arrows"), "1.1 arrows"); // a decimal is not one
  assert.equal(fill("{n} سهم", { n: 1 }), "سهم واحد");
  assert.equal(fill("{n} سهم", { n: 5 }), "5 أسهم");
  assert.equal(fill("{n} سهم", { n: 12 }), "12 سهماً");
  assert.equal(fill("{n} سهم", { n: 100 }), "100 سهم");
});

test("an Arabic pair changes its ending after a preposition", () => {
  assert.equal(fill("{n} يوم", { n: 2 }), "يومان");
  assert.equal(fill("قبل {n} يوم", { n: 2 }), "قبل يومين");
  assert.equal(fill("منذ {n} يوم", { n: 2 }), "منذ يومين");
});
