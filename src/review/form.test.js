import test from "node:test";
import assert from "node:assert/strict";
import { formOf, MEASURES } from "./form.js";

const F = 30, AR = 16 / 9, REL = 90;
const phases = (extra = {}) => [["draw", 30], ["anchor", 45], ["release", REL]].map(([key, f]) => ({ key, start_frame: f, start_s: f / F, source: "coach", ...extra }));
// An archer facing right (flip: left), in heights of the picture. Hands level; the parts given move.
const shot = ({ flip = false, tilt = 0, elbowUp = 0, bowShoulderUp = 0, back = 0, creep = 0 } = {}) => {
  const pts = {}, c = Math.cos(tilt), s = Math.sin(tilt);
  for (let f = 40; f <= 110; f++) {
    const d = f > REL - 23 ? (creep * Math.min(1, (f - (REL - 23)) / 18)) : 0;
    const body = { bow_wrist: [1.1, 0.4], bow_elbow: [0.9, 0.4], bow_shoulder: [0.7 - back, 0.4 - bowShoulderUp], draw_shoulder: [0.5 - back, 0.4],
      draw_wrist: [0.6 + d, 0.4], draw_elbow: [0.35, 0.4 - elbowUp], bow_hip: [0.65, 0.8], draw_hip: [0.55, 0.8], head: [0.6, 0.25] };
    for (const [k, [x, y]] of Object.entries(body)) {
      const u = (flip ? 1.7 - x : x) - 0.8, v = y - 0.5, X = u * c - v * s + 0.8, Y = u * s + v * c + 0.5;
      (pts[k] ||= {})[f] = [X / AR, Y, "t"];
    }
  }
  return pts;
};
const read = (o, more) => formOf({ phases: phases(), points: shot(o), fps: F, ar: AR, view: "side", ...more });

test("a straight, level archer reads straight and level, facing either way", () => {
  for (const flip of [false, true]) {
    const m = read({ flip });
    assert.deepEqual([m.bow, m.line, m.shoulders, m.lean], [180, 0, 0, 0].map((v) => v || 0), `flip ${flip}`);
    assert.equal(m.length, 125);
    assert.deepEqual([m.draw, m.hold, m.creep], [0.5, 1.5, 0]);
  }
});

test("each fault shows with the right sign, facing either way", () => {
  for (const flip of [false, true]) {
    assert.ok(read({ flip, elbowUp: 0.05 }).line > 8, "draw elbow above the arrow");
    assert.ok(read({ flip, elbowUp: -0.05 }).line < -8, "draw elbow below it");
    assert.ok(read({ flip, bowShoulderUp: 0.04 }).shoulders > 8, "bow shoulder up");
    assert.ok(read({ flip, back: 0.05 }).lean > 5, "leaning away from the target");
    assert.ok(read({ flip, creep: 0.03 }).creep < -4, "the hands come together before the release");
  }
});

test("a phone held crooked changes only the trunk's lean", () => {
  const level = read(), tilted = read({ tilt: 0.09 });
  for (const m of MEASURES.filter((x) => x.key !== "lean")) assert.ok(Math.abs(level[m.key] - tilted[m.key]) <= 0.2, `${m.key}: ${level[m.key]} ${tilted[m.key]}`);
  assert.ok(Math.abs(tilted.lean) > 4);
});

test("nothing is measured from another view, without a release, or without points; guessed times are left out", () => {
  assert.equal(read({}, { view: "line" }), null);
  assert.equal(read({}, { view: "" }), null);
  assert.equal(read({}, { phases: phases().slice(0, 2) }), null);
  assert.equal(read({}, { points: {} , phases: phases({ source: "auto", confidence: 0.55 }) }), null);
  const guess = read({}, { phases: phases({ source: "auto", confidence: 0.55 }) });
  assert.deepEqual([guess.hold, guess.draw, guess.bow], [null, null, 180]);
});

test("a reading no archer can make is thrown away whole", () => {
  const points = shot();
  for (const f in points.bow_elbow) points.bow_elbow[f] = [0.72 / AR, 0.8, "t"]; // the bow arm folded in two: the tracker took another arm
  assert.equal(formOf({ phases: phases(), points, fps: F, ar: AR, view: "side" }), null);
});

test("nothing is measured from a release the app is unsure of, until the coach has placed it", () => {
  const ph = phases();
  Object.assign(ph[2], { source: "auto", confidence: 0.4, body: false });
  assert.equal(read({}, { phases: ph }), null);
  Object.assign(ph[2], { source: "coach", confidence: 1 });
  assert.ok(read({}, { phases: ph }));
});
