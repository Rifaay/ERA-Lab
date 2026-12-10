// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { nextGear, gearSetup, gearLine } from "./gear.js";

const a = { bow: "Hoyt", drawWeight: "36", drawLength: "28", arrows: "X10", shaftMm: "5.5", notes: "" };

test("a new setup is added after the old one; a fix replaces the current one", () => {
  const one = nextGear([], a, "new", "2026-11-03", "g1");
  assert.deepEqual([one.length, one[0].from, one[0].id], [1, "2026-11-03", "g1"]);
  const two = nextGear(one, { ...a, drawWeight: "38" }, "new", "2026-12-09", "g2");
  assert.deepEqual(two.map((g) => g.drawWeight), ["36", "38"]);
  const fixed = nextGear(two, { ...a, drawWeight: "37" }, "fix", "2026-12-10", "g3");
  assert.deepEqual([fixed.length, fixed.at(-1).drawWeight, fixed.at(-1).id, fixed.at(-1).from], [2, "37", "g2", "2026-12-09"]);
  assert.equal(nextGear([], a, "fix", "2026-12-09", "g9").length, 1, "nothing to fix yet: it is added");
});

test("a session takes the current gear; an empty log gives blanks", () => {
  assert.deepEqual(gearSetup(a), { bowType: "", bow: "Hoyt", drawWeight: "36", arrows: "X10", drawLength: "28", eqNotes: "", shaftMm: "5.5", arrowCount: "" });
  assert.equal(gearSetup(null).shaftMm, "");
  assert.equal(gearLine(a), "Hoyt · 36 lb · X10 · 5.5 mm");
  assert.equal(gearLine(null), "");
});
