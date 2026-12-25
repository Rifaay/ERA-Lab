import test from "node:test";
import assert from "node:assert/strict";
import { sampleFrames, drawnRuns, windowsOf, arrowsAt, framesOf, fillHalf, cameDown, overheadRuns, overheadShots } from "./shots.js";

// A made-up archer facing right, shot after shot: hands together, draw, hold, let go. shake moves the whole picture.
const F = 30;
const body = (t, shots, shake) => {
  const p = Array.from({ length: 33 }, () => ({ x: 0.4, y: 0.6, visibility: 0.9 }));
  const s = shots.find((r) => t < r.at + 2) || shots.at(-1), d = t - s.at; // seconds from this shot's release
  const up = d > -4 && d < 1.2, drawn = d < -2.5 ? Math.max(0, (d + 4) / 1.5) : 1, gone = !s.down && d > 0 ? Math.min(1, d / 0.1) : 0;
  const o = shake * Math.sin(t * 9), at = (i, x, y) => { p[i] = { x: x + o, y: y + o, visibility: 0.9 }; };
  at(0, 0.42, 0.2); at(7, 0.4, 0.2); at(8, 0.4, 0.2);
  at(11, 0.45, 0.35); at(12, 0.35, 0.35); // left is the bow side
  if (up) { at(13, 0.57, 0.33); at(15, 0.69, 0.31); at(16, 0.65 - 0.23 * drawn - 0.09 * gone, 0.28); at(14, 0.5 - 0.27 * drawn, 0.3 + 0.08 * gone); }
  else { at(13, 0.47, 0.5); at(15, 0.5, 0.65); at(14, 0.33, 0.5); at(16, 0.33, 0.65); }
  return p;
};
const read = (shots, seconds, shake = 0) => {
  const poses = Array.from({ length: seconds * F }, (_, i) => body(i / F, shots, shake)), at = sampleFrames(poses.length, F), runs = drawnRuns(at, at.map((k) => poses[k]), F, 1);
  return { poses, runs, arrows: arrowsAt(poses, runs, F, 1) };
};

test("each arrow is found where the hand lets go, with the camera still or moving", () => {
  for (const shake of [0, 0.03]) {
    const { arrows } = read([{ at: 8 }, { at: 20 }], 24, shake);
    assert.equal(arrows.length, 2, `shake ${shake}`);
    assert.ok(Math.abs(arrows[0].release - 8 * F) <= 1 && Math.abs(arrows[1].release - 20 * F) <= 1, `shake ${shake}: ${arrows.map((a) => a.release)}`);
    assert.ok(arrows[1].from > arrows[0].release);
  }
});

test("a full draw brought down without shooting is not an arrow", () => {
  const { arrows, poses, runs } = read([{ at: 8, down: true }], 12);
  assert.deepEqual(arrows, []);
  assert.equal(cameDown(poses, runs, F, 1), true);
  const blind = poses.map((p) => p.map((q, i) => (i === 15 ? { ...q, visibility: 0.1 } : q)));
  assert.equal(cameDown(blind, runs, F, 1), false, "a hand that can't be seen proves nothing");
  assert.equal(cameDown(poses, [], F, 1), false);
});

test("only the time round each full draw is read in full, and stretches that meet are read once", () => {
  assert.deepEqual(windowsOf([[300, 400], [1000, 1100]], F, 2000), [[195, 445], [895, 1145]]);
  assert.deepEqual(windowsOf([[30, 90], [150, 200]], F, 210), [[0, 210]]);
});

test("the draw is read lightly, the end of a full draw frame by frame", () => {
  const got = framesOf([[0, 300]], [[120, 200]], 60);
  assert.deepEqual(got.filter((k) => k < 20), [0, 4, 8, 12, 16]);
  assert.ok(got.includes(130) && !got.includes(131));
  for (let k = 165; k < 254; k++) assert.ok(got.includes(k), `frame ${k}`);
  const slow = framesOf([[0, 300]], [[120, 200]], 30);
  assert.ok(!slow.includes(1) && slow.includes(121));
  const p = (x) => [{ x, y: 0, visibility: 1 }];
  const filled = fillHalf([p(0), null, p(1), null, null, p(2)]);
  assert.equal(filled[1][0].x, 0.5);
  assert.equal(filled[3], null, "a longer gap stays a gap");
});

test("filmed from above, the straight arm says where the arrows are and the first burst after stillness when they left", () => {
  const pose = (up) => Array.from({ length: 33 }, (_, i) => ({ x: 0.5, y: up && i === 13 ? 0.4 : up && i === 15 ? 0.2 : i === 13 ? 0.7 : i === 15 ? 0.6 : 0.6, visibility: 0.3 }));
  const at = Array.from({ length: 80 }, (_, i) => i * 10), runs = overheadRuns(at, at.map((k) => pose((k >= 100 && k <= 300) || (k >= 500 && k <= 700))), F, 1);
  assert.deepEqual(runs, [[100, 300], [500, 700]]);
  assert.deepEqual(drawnRuns(at, at.map(() => pose(true)), F, 1), []);
  const move = (calm) => Array.from({ length: 800 }, (_, k) => ((k >= 250 && k < 280) || (k >= 640 && k < 670) ? 0.15 : k < 180 || (k > 280 && k < 560) || k > 670 ? 0.12 : calm));
  assert.ok(overheadShots(move(0.02), runs, F).every((s, i) => Math.abs(s.release - [250, 640][i]) <= 1) && overheadShots(move(0.02), runs, F).length === 2);
  assert.deepEqual(overheadShots(move(0.08), runs, F), [], "a camera that never rests gives no marks");
});
