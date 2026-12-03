// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bareShaft } from "./tuning.js";
import { newSession, record, finish } from "./range.js";

const adult = { id: "a1", name: "Sam", dob: "1990-01-01" };
// A 40 cm face at 18 m: radius 20 cm, so 0.05 is 1 cm. dx, dy: where the bare group sits against the fletched one, cm.
const shot = (dx, dy, { hand = "right", bare = 3, loose = 0, distance = "18" } = {}) => {
  const s = newSession({ athlete: adult, setup: { distance, face: "40", perEnd: "12", type: "Technical", tuning: true, hand }, now: 1000 });
  let t = 2000;
  const add = (kind, x, y) => record(s, 0, null, { x: x / 20, y: y / 20, score: "9", kind }, (t += 1000));
  for (const i of [-1, 0, 1]) add("fletched", i * (0.5 + loose), 0);
  for (let i = 0; i < bare; i++) add("bare", dx + (i - 1) * (0.5 + loose), dy);
  return s;
};

test("three of each are needed", () => {
  assert.deepEqual(bareShaft(shot(0, 0, { bare: 2 })), { ready: false, counts: { fletched: 3, bare: 2 } });
});

test("groups together are tuned; a bare shaft a little low and stiff is normal", () => {
  assert.equal(bareShaft(shot(0, 0)).tuned, true);
  assert.equal(bareShaft(shot(-5, -5)).tuned, true);
});

test("left and right of the fletched group: stiff or weak, mirrored for a left-handed archer", () => {
  assert.equal(bareShaft(shot(-8, 0)).spine, "stiff");
  assert.equal(bareShaft(shot(8, 0)).spine, "weak");
  assert.equal(bareShaft(shot(-8, 0, { hand: "left" })).spine, "weak");
  assert.equal(bareShaft(shot(8, 0, { hand: "left" })).spine, "stiff");
});

test("above the fletched group: nocking point low; well below: high", () => {
  assert.equal(bareShaft(shot(0, 5)).nock, "low");
  assert.equal(bareShaft(shot(0, -8)).nock, "high");
});

test("more than 15 cm to a side at 18 m calls for an equipment change; the limit grows with distance", () => {
  assert.equal(bareShaft(shot(14, 0)).equipment, false);
  assert.equal(bareShaft(shot(16, 0)).equipment, true);
  assert.equal(bareShaft(shot(16, 0, { distance: "30" })).equipment, false);
});

test("loose groups and unusual distances are said", () => {
  assert.equal(bareShaft(shot(0, 0, { loose: 14 })).scattered, true);
  assert.equal(bareShaft(shot(0, 0)).scattered, false);
  assert.equal(bareShaft(shot(0, 0, { distance: "70" })).farDistance, true);
});

test("a saved test counts its arrows but no score, and keeps out of averages and plots", () => {
  const e = finish(shot(0, 0), "x");
  assert.deepEqual([e.arrows, e.score, e.outOf, "range" in e, e.test.tuning.hand], ["6", "", "", false, "right"]);
});
