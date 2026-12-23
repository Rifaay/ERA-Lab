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

test("no draw or hold time from marks only motion placed", () => {
  const p = (key, start_s, source, body) => ({ key, start_s, source, body });
  const guess = [p("draw", 0, "auto"), p("anchor", 2, "auto"), p("release", 4, "auto")];
  assert.deepEqual(timings(guess), { draw: null, hold: null, total: null });
  assert.equal(timings([guess[0], p("anchor", 2, "auto", true), guess[2]]).hold, 2);
  assert.equal(timings([p("draw", 1, "coach"), p("anchor", 2, "coach"), guess[2]]).total, 3);
});

test("a body-read mark saved before the flag existed still counts", () => {
  const p = (key, start_s, confidence) => ({ key, start_s, source: "auto", confidence });
  assert.equal(timings([p("draw", 1, 0.6), p("anchor", 2, 0.6), p("release", 4, 0.8)]).draw, 1);
});
