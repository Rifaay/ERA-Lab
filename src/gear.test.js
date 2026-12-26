// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { nextGear, gearSetup, gearLine, gearChanges, gearIn } from "./gear.js";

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
  assert.deepEqual(gearSetup(a), { bowType: "", bow: "Hoyt", drawWeight: "36", arrows: "X10", drawLength: "28", eqNotes: "", shaftMm: "5.5", arrowCount: "", braceHeight: "", tiller: "", nocking: "", button: "" });
  assert.equal(gearSetup(null).shaftMm, "");
  assert.equal(gearLine(a), "Hoyt · 36 lb · X10 · 5.5 mm");
  assert.equal(gearLine(null), "");
});

test("the history says what each setup changed, tuning included", () => {
  const q = new Proxy({}, { get: (_, k) => k });
  const two = nextGear(nextGear([], { ...a, tiller: "4", notes: "x" }, "new", "2026-11-03", "g1"), { ...a, tiller: "0", button: "5 turns" }, "new", "2026-12-09", "g2");
  assert.deepEqual(gearChanges(two[0], two[1], q), [["tiller", "0 mm"], ["button", "5 turns"], ["notes", "–"]]);
});

test("the report shows the setup of its period, or the one the sessions were shot with", () => {
  const log = [{ from: "2026-01-01", bow: "A" }, { from: "2026-06-10", bow: "B" }, { from: "2026-09-01", bow: "C" }], june = { from: "2026-06-01", to: "2026-06-30" };
  const g = gearIn(log, [], june);
  assert.deepEqual([g.now.bow, g.changes.map((c) => c.g.bow)], ["B", ["B"]]);
  assert.equal(gearIn(log, [], { from: "2025-01-01", to: "2025-12-31" }).now, null);
  const s = (date, start_ms, bow) => ({ date, range: { start_ms, equipment: { bow, tiller_mm: 3 } } });
  const own = gearIn(undefined, [s("2026-06-20", 2, "Y"), s("2026-06-02", 1, "X"), s("2026-06-21", 3, "Y")], june);
  assert.deepEqual([own.now.bow, own.now.tiller, own.changes.map((c) => c.g.from)], ["Y", "3", ["2026-06-20"]]);
  assert.equal(gearIn([], [s("2026-06-20", 2, "")].map((x) => ({ ...x, range: { ...x.range, equipment: {} } })), june).now, null);
});
