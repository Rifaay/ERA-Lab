import test from "node:test";
import assert from "node:assert/strict";
import { releaseMoves, usualMoves } from "./moves.js";

// A still archer whose bow hand drops 0.1 of the picture's height after the release at frame 30 (10 fps: 3 s).
const points = () => {
  const p = { bow_shoulder: {}, bow_elbow: {}, bow_wrist: {}, draw_elbow: {}, head: {} };
  for (let f = 0; f <= 60; f++) {
    p.bow_shoulder[f] = [0.3, 0.5, "t"]; p.bow_elbow[f] = [0.4, 0.5, "t"];
    p.bow_wrist[f] = [0.5, f > 30 ? 0.6 : 0.5, "t"]; p.draw_elbow[f] = [0.2, 0.5, "t"]; p.head[f] = [0.3, 0.4, "t"];
  }
  return p;
};

test("movement around the release is measured as a share of the bow arm", () => {
  const m = releaseMoves(points(), 3, 10, 1);
  assert.equal(m.steady, 0);
  assert.equal(m.elbow, 0);
  assert.equal(m.head, 0);
  assert.equal(m.bowArm, 50); // the hand dropped half the arm's length
});

test("no release, no arm or too few points give null instead of a number", () => {
  assert.equal(releaseMoves(points(), null, 10, 1), null);
  assert.equal(releaseMoves({ head: points().head }, 3, 10, 1), null);
  const p = points(); delete p.draw_elbow;
  assert.equal(releaseMoves(p, 3, 10, 1).elbow, null);
});

test("the usual value comes from this archer's other good shots, three or more", () => {
  const r = (id, v, over) => ({ id, athleteId: "a", verdict: "good", moves: { steady: v, bowArm: null, elbow: v, head: v }, ...over });
  const list = [r("1", 2), r("2", 4), r("3", 9), r("me", 90), r("4", 50, { verdict: "fault" }), r("5", 50, { athleteId: "b" })];
  assert.equal(usualMoves(list, "a", "me").steady, 4);
  assert.equal(usualMoves(list, "a", "me").bowArm, null);
  assert.equal(usualMoves(list.slice(0, 2), "a", "me").steady, null);
});
