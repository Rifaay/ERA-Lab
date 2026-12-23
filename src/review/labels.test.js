import test from "node:test";
import assert from "node:assert/strict";
import { ptAt, enforceOrder, finishMotion, suggestPhases, isSwipeDown, hitPoint, hitShape, moveShape, phaseAt, blank, applySuggested, mergeTracked, pathOf, followBody } from "./labels.js";

test("a point between two marks is drawn on the line between them, faded", () => {
  const pts = { head: { 0: [0, 0, "m"], 10: [1, 1, "m"] } };
  assert.deepEqual(ptAt(pts, "head", 5, 10), [0.5, 0.5, "i"]);
  assert.equal(ptAt(pts, "head", 5), null, "a gap longer than a quarter second is left empty");
  assert.deepEqual(ptAt(pts, "head", 10), [1, 1, "m"]);
  assert.equal(ptAt(pts, "head", 11), null);
  assert.equal(ptAt({ head: { 0: [0, 0], 40: [1, 1] } }, "head", 20, 30), null, "too far apart to guess");
});

test("phases stay in order and the one on screen is found", () => {
  const ph = blank("c").phases;
  ph[0].start_frame = 5; ph[1].start_frame = 3;
  enforceOrder(ph, 30);
  assert.equal(ph[1].start_frame, 6);
  ph[0].start_s = 0; ph[1].start_s = 1;
  assert.equal(phaseAt(ph, 0.5), 0);
  assert.equal(phaseAt(ph, 1.2), 1);
});

test("a clip with a long still stretch gets its release at the end of it", () => {
  const f = 30, raw = [...Array(20).fill(0.8), ...Array(10).fill(0.05), ...Array(30).fill(0.9), ...Array(30).fill(0.02), ...Array(20).fill(1)];
  const m = finishMotion(raw, f);
  assert.equal(m.values.length, raw.length);
  const r = suggestPhases(m.values, f);
  assert.ok(Math.abs(r.sugg.release - 90) <= 2, `release at ${r.sugg.release}`);
  assert.ok(r.sugg.anchor < r.sugg.release && r.sugg.draw < r.sugg.anchor);
  assert.equal(suggestPhases(Array(60).fill(0.5), f), null, "no hold, no guess");
});

test("only a quick, mostly downward flick deletes", () => {
  assert.equal(isSwipeDown({ dx: 5, dy: 80, ms: 200 }), true);
  assert.equal(isSwipeDown({ dx: 5, dy: -80, ms: 200 }), false, "up");
  assert.equal(isSwipeDown({ dx: 60, dy: 80, ms: 200 }), false, "sideways");
  assert.equal(isSwipeDown({ dx: 0, dy: 30, ms: 200 }), false, "too short");
  assert.equal(isSwipeDown({ dx: 0, dy: 80, ms: 1500 }), false, "a slow drag");
});

test("presses find the point or drawing under the finger", () => {
  assert.equal(hitPoint({ a: [10, 10], b: [50, 50] }, 48, 52, 20), "b");
  assert.equal(hitPoint({ a: [10, 10] }, 100, 100, 20), null);
  const shapes = [{ t: "line", p: [[0, 0], [1, 1]] }, { t: "circle", p: [[0.5, 0.5], [0.6, 0.5]] }];
  assert.equal(hitShape(shapes, 60, 50, 6, 100, 100), 1, "on the circle's rim");
  assert.equal(hitShape(shapes, 20, 20, 6, 100, 100), 0, "on the line");
  assert.equal(hitShape(shapes, 90, 10, 6, 100, 100), -1);
  assert.deepEqual(moveShape(shapes[0], 0.1, 0).p, [[0.1, 0], [1.1, 1]]);
});

test("suggested phases replace the machine's, never the coach's", () => {
  const phases = [{ key: "anchor", source: "manual", start_frame: 10, start_s: 1 }, { key: "hold", source: "auto", start_frame: 3, start_s: 0.3 }, { key: "release", source: null, start_frame: null, start_s: null }];
  applySuggested(phases, { anchor: 40, release: 30 }, { release: 0.8 }, 10);
  assert.deepEqual(phases.map((p) => p.start_frame), [10, null, 30]);
  assert.equal(phases[2].confidence, 0.8);
});

test("a new tracking run replaces tracked points and keeps marked ones", () => {
  const points = { wrist: { 0: [1, 1, "m"], 1: [2, 2, "t"], 2: [3, 3, "i"] } };
  mergeTracked(points, { wrist: { 0: [9, 9, "t"], 1: [4, 4, "t"] }, head: { 0: [5, 5, "t"] } });
  assert.deepEqual(points, { wrist: { 0: [1, 1, "m"], 1: [4, 4, "t"] }, head: { 0: [5, 5, "t"] } });
});

test("a point's path follows its marks and breaks at a long hole", () => {
  const points = { wrist: { 0: [0.1, 0.1, "m"], 2: [0.3, 0.3, "m"], 30: [0.5, 0.5, "m"] } };
  const runs = pathOf(points, "wrist", 30);
  assert.equal(runs.length, 2);
  assert.equal(runs[0].length, 3);
  assert.deepEqual(runs[1], [[0.5, 0.5]]);
  assert.deepEqual(pathOf(points, "head", 30), []);
});

test("a clip that starts at full draw gets no raise or draw, only hold, release and follow-through", () => {
  const f = 30, values = Array(300).fill(0.1), change = Array(300).fill(0.05);
  for (let i = 240; i < 260; i++) change[i] = 0.9;
  values[245] = 1;
  const r = suggestPhases(values, f, change);
  assert.equal(r.held, true);
  assert.deepEqual(r.sugg, { hold: 0, release: 245, follow: 247 });
  change[60] = 0.8; // something as big happened earlier: a draw, so not held
  assert.ok(!suggestPhases(values, f, change)?.held);
});

test("followed points move with the body and keep the coach's offset", () => {
  const points = { head: { 0: [0.5, 0.5, "m"], 1: [0.9, 0.9, "f"], 3: [0.7, 0.5, "m"] }, draw_hand: { 0: [0.2, 0.2, "m"] } };
  const pose = { head: { 0: [0.4, 0.5, "t"], 1: [0.42, 0.5, "t"], 2: [0.44, 0.5, "i"], 3: [0.46, 0.5, "t"], 4: [0.48, 0.5, "t"] } };
  assert.deepEqual(followBody(points, pose, ["head", "draw_hand"], 0), ["draw_hand"]);
  assert.deepEqual(points.head, { 0: [0.5, 0.5, "m"], 1: [0.52, 0.5, "f"], 2: [0.54, 0.5, "i"], 3: [0.7, 0.5, "m"], 4: [0.72, 0.5, "f"] });
});

test("a point follows the arm under the coach's mark, whichever side the AI called it, and never a far-off one", () => {
  const points = { draw_wrist: { 0: [0.7, 0.5, "m"] }, head: { 0: [0.1, 0.1, "m"] } };
  const pose = { draw_wrist: { 0: [0.3, 0.5, "t"], 1: [0.2, 0.5, "t"] }, bow_wrist: { 0: [0.7, 0.5, "t"], 1: [0.8, 0.5, "t"] }, head: { 0: [0.5, 0.5, "t"] } };
  assert.deepEqual(followBody(points, pose, ["draw_wrist", "head"], 0), ["head"]);
  assert.deepEqual(points.draw_wrist[1], [0.8, 0.5, "f"]);
});

test("hands touching at set-up don't flip one point to the other arm; a clear mix-up of both still does", () => {
  const pose = { draw_wrist: { 0: [0.5, 0.6, "t"], 1: [0.3, 0.5, "t"] }, bow_wrist: { 0: [0.52, 0.6, "t"], 1: [0.9, 0.5, "t"] },
    draw_elbow: { 0: [0.3, 0.7, "t"], 1: [0.2, 0.5, "t"] }, bow_elbow: { 0: [0.6, 0.7, "t"], 1: [0.8, 0.5, "t"] } };
  const marks = { draw_wrist: { 0: [0.52, 0.6, "m"] }, draw_elbow: { 0: [0.3, 0.7, "m"] }, draw_hand: { 0: [0.5, 0.6, "m"] } };
  assert.deepEqual(followBody(marks, pose, ["draw_wrist", "draw_elbow", "draw_hand"], 0), []);
  assert.deepEqual(marks.draw_wrist[1], [0.32, 0.5, "f"]);
  assert.deepEqual(marks.draw_hand[1], [0.3, 0.5, "f"]);
});
