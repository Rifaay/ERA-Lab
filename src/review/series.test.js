import test from "node:test";
import assert from "node:assert/strict";
import { timings, jointSeries } from "./series.js";

test("shot timings are real seconds, and a missing mark gives nothing", () => {
  const ph = [{ key: "draw", start_s: 4 }, { key: "anchor", start_s: 8 }, { key: "release", start_s: 16 }];
  assert.deepEqual(timings(ph, 4), { draw: 1, hold: 2, total: 3 });
  assert.equal(timings([{ key: "release", start_s: 3 }], 1).hold, null);
});

test("a straight bow arm reads 180, a level draw forearm 0, and lost points leave a gap", () => {
  const points = { bow_shoulder: { 0: [0.4, 0.5] }, bow_elbow: { 0: [0.6, 0.5] }, bow_wrist: { 0: [0.8, 0.5] }, draw_wrist: { 0: [0.3, 0.5] }, draw_elbow: { 0: [0.1, 0.5] } };
  const s = jointSeries(points, 30, 1, 0, 20);
  assert.equal(Math.round(s.bow[0]), 180);
  assert.equal(Math.round(s.elbow[0]), 0);
  assert.equal(s.bow[20], null);
});
