import test from "node:test";
import assert from "node:assert/strict";
import { steer, trackedIn, marksOnly } from "./markers.js";
import { snapTo } from "./sheetSnap.js";

test("the notes sheet rests closed, half or full, and a flick carries it on", () => {
  assert.equal(snapTo(400, 0, 800), "half");
  assert.equal(snapTo(650, 0, 800), "full");
  assert.equal(snapTo(150, 0, 800), "closed");
  assert.equal(snapTo(350, -1.5, 800), "full");
  assert.equal(snapTo(350, 1.5, 800), "closed");
});

const path = (n, at) => Object.fromEntries(Array.from({ length: n }, (_, f) => [f, [...at(f), "t"]]));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, `${a} is not ${b}`);

test("a correction is carried forward along the tracker's path and can be changed or taken back", () => {
  const tracked = { wrist: path(20, (f) => [0.2 + f * 0.001, 0.5]) };
  const shown = steer({ wrist: { 5: [0.305, 0.6, "m"] } }, tracked, 30);
  near(shown.wrist[4][0], 0.204); // before the mark: the tracker's own
  assert.deepEqual(shown.wrist[5], [0.305, 0.6, "m"]);
  near(shown.wrist[19][0], 0.319); near(shown.wrist[19][1], 0.6);
  assert.deepEqual(steer(shown, tracked, 30), shown, "running it again adds nothing");
  delete shown.wrist[5];
  assert.deepEqual(steer(shown, tracked, 30).wrist, tracked.wrist, "without the mark the tracker's path is back");
});

test("two marks blend their offsets; the offset fades once the tracker jumps onto the corrected path", () => {
  const still = { p: path(11, () => [0.5, 0.5]) };
  const two = steer({ p: { 0: [0.6, 0.5, "m"], 10: [0.5, 0.7, "m"] } }, still, 30);
  near(two.p[5][0], 0.55); near(two.p[5][1], 0.6);
  const jumps = { p: path(30, (f) => (f < 10 ? [0.3, 0.5] : [0.4, 0.5])) };
  const fixed = steer({ p: { 2: [0.4, 0.5, "m"] } }, jumps, 30);
  near(fixed.p[9][0], 0.4);
  assert.ok(fixed.p[10][0] < 0.5, "not doubled once the tracker is right");
  near(fixed.p[20][0], 0.4);
});

test("a mark with no tracking near it stays on its own frame", () => {
  const shown = steer({ p: { 100: [0.1, 0.1, "m"] } }, { p: path(5, () => [0.5, 0.5]) }, 30);
  near(shown.p[4][0], 0.5);
});

test("opening points saved in the old form moves none of them", () => {
  const old = { p: { 0: [0.1, 0.1, "m"], 1: [0.2, 0.2, "f"], 2: [0.5, 0.5, "f"], 3: [0.9, 0.9, "m"], 4: [0.8, 0.8, "f"] }, q: { 7: [0.3, 0.3, "m"] } };
  const tracked = trackedIn(old);
  assert.deepEqual(steer(old, tracked, 30), old);
  assert.deepEqual(tracked.q, {});
});

test("on a close-up only the coach's own points are left", () => {
  assert.deepEqual(marksOnly({ head: { 1: [0.1, 0.2, "f"], 2: [0.3, 0.4, "m"] } }), { head: { 2: [0.3, 0.4, "m"] } });
});
