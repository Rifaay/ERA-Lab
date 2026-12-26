import test from "node:test";
import assert from "node:assert/strict";
import { guide } from "./guide.js";

test("the help page has the same topics and steps in both languages", () => {
  const shape = (l) => ["coach", "archer"].map((who) => guide[l][who].map((x) => x.p.length));
  assert.deepEqual(shape("ar"), shape("en"));
});
