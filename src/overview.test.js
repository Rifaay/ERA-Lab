import test from "node:test";
import assert from "node:assert/strict";
import { overview, dispersion, pageCuts, drillKey } from "./overview.js";

const end = (n, scores, x = 0) => ({ end: n, arrows: scores.map((score, i) => ({ arrow: i + 1, score, x: score === "M" ? null : x + i * 0.01, y: 0 })) });
const session = (ends, perEnd = 3) => ({ session_id: "s", start_ms: 0, end_ms: 60000, context: { face: "122", distance_m: 70, arrows_per_end: perEnd }, ends });

test("best run is the longest streak of 9 or better in shooting order, across ends", () => {
  assert.equal(overview(session([end(1, ["7", "9", "X"]), end(2, ["10", "9", "8"])])).bestRun, 4);
});

test("end spread compares full ends only; hit rate and 9-and-better count arrows", () => {
  const o = overview(session([end(1, ["9", "9", "9"]), end(2, ["8", "7", "M"]), end(3, ["10"])]));
  assert.equal(o.endSpread, 12);
  assert.deepEqual([o.hitRate, o.nineUp], [6 / 7, 4 / 7]);
  assert.equal(overview(session([end(1, ["9", "9", "9"])])).endSpread, null);
});

test("group size and distance off centre are in cm on the real face; ends too thin to judge have no size", () => {
  const o = overview(session([end(1, ["9", "9", "9"], 0.2), end(2, ["9", "9"], 0.2)]));
  assert.ok(Math.abs(o.offCm - 0.208 * 61) < 0.1, String(o.offCm));
  assert.ok(o.byEnd[0].groupCm > 0);
  assert.equal(o.byEnd[1].groupCm, null);
  assert.deepEqual(o.byPosition.map((p) => p.n), [1, 2, 3]);
});

test("the dispersion pattern keeps fletched and bare shafts apart and follows every plotted arrow", () => {
  const s = session([end(1, ["9", "9", "9"], 0.1), end(2, ["8", "8", "8"], -0.2)]);
  assert.equal(dispersion(s).groups[0].n, 6);
  s.tuning = true; s.ends[1].arrows.forEach((a) => { a.kind = "bare"; });
  assert.deepEqual(dispersion(s).groups.map((g) => [g.kind, g.n]), [["fletched", 3], ["bare", 3]]);
  assert.equal(dispersion(session([end(1, ["M"])])).groups.length, 0);
});

test("PDF pages break between blocks, and inside one only when it is taller than a page", () => {
  assert.deepEqual(pageCuts([0, 40, 90, 160], 200, 100), [0, 90, 160, 200]);
  assert.deepEqual(pageCuts([0], 250, 100), [0, 100, 200, 250]);
});

test("each kind of main problem has the coach's drill; causes with no drill have none", () => {
  assert.deepEqual([{ kind: "aim" }, { kind: "shape", wide: true }, { kind: "shape", wide: false }, { kind: "position" }, { kind: "leak", cause: "fliers" }, { kind: "leak", cause: "fault" }, null].map(drillKey),
    ["aim", "wide", "tall", "position", "fliers", null, null]);
});

test("a session with no start time still gives an overview (it used to loop forever)", () => {
  const s = { ...session([end(1, ["9", "9", "9"])]), start_ms: undefined };
  assert.equal(overview(s).problem, null);
});
