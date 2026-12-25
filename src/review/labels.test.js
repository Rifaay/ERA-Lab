import test from "node:test";
import assert from "node:assert/strict";
import { ptAt, enforceOrder, finishMotion, suggestPhases, isSwipeDown, hitPoint, hitShape, moveShape, phaseAt, blank, applySuggested, mergeTracked, pathOf, followBody, arrowsFrom, fullDraw, viewOf, fromBody } from "./labels.js";
import { steer } from "./markers.js";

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

// Follow as the screen does it: the AI's paths become the tracked ones, and the coach's marks are laid over them.
const follow = (points, pose, keys, f0) => {
  const { paths, missed } = followBody(points, pose, keys, f0);
  return { shown: steer(points, paths, 30), paths, missed };
};
const near = (q, x, y) => assert.ok(Math.abs(q[0] - x) < 1e-4 && Math.abs(q[1] - y) < 1e-4, `${q} is not ${x}, ${y}`);

test("following keeps the coach's offset once, with one mark or two", () => {
  const pose = { head: Object.fromEntries([0, 1, 2, 3, 4].map((f) => [f, [0.4 + f * 0.02, 0.5, "t"]])) };
  const one = follow({ head: { 0: [0.5, 0.5, "m"] } }, pose, ["head", "draw_hand"], 0);
  assert.deepEqual(one.missed, ["draw_hand"]);
  near(one.shown.head[4], 0.58, 0.5);
  const two = follow({ head: { 0: [0.5, 0.5, "m"], 4: [0.52, 0.5, "m"] } }, pose, ["head"], 0);
  near(two.shown.head[2], 0.51, 0.5); // half way between +0.10 and +0.04
});

test("a point follows the arm under the coach's mark, whichever side the AI called it, and never a far-off one", () => {
  const points = { draw_wrist: { 0: [0.7, 0.5, "m"] }, head: { 0: [0.1, 0.1, "m"] } };
  const pose = { draw_wrist: { 0: [0.3, 0.5, "t"], 1: [0.2, 0.5, "t"] }, bow_wrist: { 0: [0.7, 0.5, "t"], 1: [0.8, 0.5, "t"] }, head: { 0: [0.5, 0.5, "t"] } };
  const r = follow(points, pose, ["draw_wrist", "head"], 0);
  assert.deepEqual(r.missed, ["head"]);
  near(r.shown.draw_wrist[1], 0.8, 0.5);
});

test("hands touching at set-up don't flip one point to the other arm; a clear mix-up of both still does", () => {
  const pose = { draw_wrist: { 0: [0.5, 0.6, "t"], 1: [0.3, 0.5, "t"] }, bow_wrist: { 0: [0.52, 0.6, "t"], 1: [0.9, 0.5, "t"] },
    draw_elbow: { 0: [0.3, 0.7, "t"], 1: [0.2, 0.5, "t"] }, bow_elbow: { 0: [0.6, 0.7, "t"], 1: [0.8, 0.5, "t"] } };
  const marks = { draw_wrist: { 0: [0.52, 0.6, "m"] }, draw_elbow: { 0: [0.3, 0.7, "m"] }, draw_hand: { 0: [0.5, 0.6, "m"] } };
  const r = follow(marks, pose, ["draw_wrist", "draw_elbow", "draw_hand"], 0);
  assert.deepEqual(r.missed, []);
  near(r.shown.draw_wrist[1], 0.32, 0.5);
  near(r.shown.draw_hand[1], 0.3, 0.5);
});

test("several arrows: the coach's marks stay on their arrow when the clip is read again", () => {
  const f = 30, shots = [18, 37].map((t) => ({ sugg: { release: t * f, follow: t * f + 3 }, conf: {} }));
  const arrows = arrowsFrom([], shots, f);
  Object.assign(arrows[1][6], { start_s: 36, start_frame: 1080, source: "coach" });
  const again = arrowsFrom(arrows, shots, f);
  assert.equal(again.length, 2);
  assert.equal(again[1][6].start_s, 36);
});

test("a mark read off the body pushes a guess out of the way, never the other way round", () => {
  const ph = blank("").phases, at = (k) => ph.find((p) => p.key === k);
  Object.assign(at("raise"), { start_frame: 60, start_s: 2, source: "auto", confidence: 0.4, body: false });
  Object.assign(at("draw"), { start_frame: 40, start_s: 1.333, source: "auto", confidence: 0.6, body: true });
  enforceOrder(ph, 30);
  assert.deepEqual([at("raise").start_frame, at("draw").start_frame], [null, 40]);
  Object.assign(at("raise"), { start_frame: 60, start_s: 2, source: "coach" });
  enforceOrder(ph, 30);
  assert.deepEqual([at("raise").start_frame, at("draw").start_frame], [60, 61], "the coach's mark still stands");
});

test("a run over part of the clip leaves the points outside it alone", () => {
  const points = { head: { 1: [0, 0, "t"], 50: [0, 0, "t"], 51: [9, 9, "m"] } };
  mergeTracked(points, { head: { 52: [1, 1, "t"] } }, [[40, 60]]);
  assert.deepEqual(points.head, { 1: [0, 0, "t"], 51: [9, 9, "m"], 52: [1, 1, "t"] });
});

test("full draw is a straight level arm with the other hand at the face", () => {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.9 }));
  const at = (i, x, y) => (p[i] = { x, y });
  at(0, 0.5, 0.3); at(11, 0.55, 0.4); at(13, 0.65, 0.4); at(15, 0.75, 0.4); at(16, 0.5, 0.33);
  assert.equal(fullDraw(p, 1), true);
  at(15, 0.56, 0.6); at(13, 0.57, 0.5); // arm down
  assert.equal(fullDraw(p, 1), false);
  assert.equal(fullDraw(null, 1), false);
});

test("the camera view is read from the bow arm against the torso, and left open when unclear", () => {
  const body = (arm, shoulders = 0.15, hipSure = "t") => {
    const at = { head: [0.5, 0.2], bow_shoulder: [0.5, 0.3], draw_shoulder: [0.5 - shoulders, 0.3], bow_elbow: [0.5 + arm / 2, 0.3], bow_wrist: [0.5 + arm, 0.3], bow_hip: [0.5, 0.6] };
    return Object.fromEntries(Object.entries(at).map(([k, p]) => [k, { 0: [...p, k === "bow_hip" ? hipSure : "t"] }]));
  };
  assert.equal(viewOf(body(0.32), 1, 0, 1), "side");
  assert.equal(viewOf(body(0.1), 1, 0, 1), "line");
  assert.equal(viewOf(body(0.19), 1, 0, 1), null);
  assert.equal(viewOf(body(0.32, 0.6), 1, 0, 1), "close");
  assert.equal(viewOf(body(0.32, 0.55), 9 / 16, 0, 1), "close", "a portrait close-up");
  assert.equal(viewOf(body(0.26, 0.15, "i"), 1, 0, 1), "side", "an unsure hip is left out: the neck measures instead");
  assert.equal(viewOf({}, 1, 0, 1), null);
});

test("draw and anchor are read off the body, leaving the coach's marks", () => {
  const pts = { head: {}, bow_wrist: {}, draw_wrist: {} };
  for (let f = 0; f <= 120; f++) {
    const u = Math.min(1, Math.max(0, (f - 40) / 30)); // hands together until 40, at the face from 70
    pts.head[f] = [0.4, 0.3, "t"]; pts.bow_wrist[f] = [0.8, 0.3, "t"]; pts.draw_wrist[f] = [0.75 - 0.35 * u, 0.31, "t"];
  }
  const ph = blank("").phases, at = (k) => ph.find((p) => p.key === k);
  Object.assign(at("release"), { start_frame: 110, source: "auto" });
  assert.equal(fromBody(ph, pts, 1, 30), true);
  assert.ok(at("draw").start_frame >= 43 && at("draw").start_frame <= 49, `draw ${at("draw").start_frame}`);
  assert.ok(at("anchor").start_frame >= 66 && at("anchor").start_frame <= 71, `anchor ${at("anchor").start_frame}`);
  Object.assign(at("draw"), { start_frame: 20, source: "coach" });
  fromBody(ph, pts, 1, 30);
  assert.equal(at("draw").start_frame, 20);
});
