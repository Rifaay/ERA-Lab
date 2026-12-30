import test from "node:test";
import assert from "node:assert/strict";
import { sampleFrames, drawnRuns, windowsOf, arrowsAt, readShots, armsSeen, framesOf, fillHalf, cameDown, overheadRuns, overheadShots } from "./shots.js";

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

// Made-up people who aren't shooting, through the same steps as a clip. arms(t): where [left, right] elbow and wrist are.
const person = (seconds, arms) => {
  const poses = Array.from({ length: seconds * F }, (_, i) => {
    const p = Array.from({ length: 33 }, () => ({ x: 0.4, y: 0.6, visibility: 0.9 })), at = (k, [x, y]) => { p[k] = { x, y, visibility: 0.9 }; };
    at(0, [0.42, 0.2]); at(11, [0.45, 0.35]); at(12, [0.35, 0.35]);
    const [le, lw, re, rw] = arms(i / F);
    at(13, le); at(15, lw); at(14, re); at(16, rw);
    return p;
  }), at = sampleFrames(poses.length, F), runs = drawnRuns(at, at.map((k) => poses[k]), F, 1);
  return { runs, poses, ...readShots(poses, runs, F, 1) };
};
const mix = (a, b, u) => a.map((p, i) => p.map((v, j) => v + (b[i][j] - v) * Math.min(1, Math.max(0, u))));
const DOWN = [[0.46, 0.48], [0.46, 0.6], [0.34, 0.48], [0.34, 0.6]];
const POINT = [[0.57, 0.33], [0.69, 0.31], [0.23, 0.3], [0.42, 0.27]]; // one arm out, the other hand at the chin
const FLICK = [[0.57, 0.33], [0.69, 0.31], [0.19, 0.4], [0.3, 0.28]];

test("waving, stretching, pointing and standing still are not shots, whatever the hand does after", () => {
  const wave = (t) => [DOWN[0], DOWN[1], [0.25, 0.32], [0.22 + 0.06 * Math.sin(t * 8), 0.15]];
  const up = (t) => [[0.45, 0.23], [0.45 + (t > 3 ? 0.05 * Math.sin(t * 9) : 0), 0.11], DOWN[2], DOWN[3]];
  // the hand goes to the chin, then the other arm swings up straight
  const raise = (t) => { const a = (Math.min(1, Math.max(0, (t - 2) / 0.6)) * 80 * Math.PI) / 180, out = (l) => [0.45 + l * Math.sin(a), 0.35 + l * Math.cos(a)]; return [out(0.12), out(0.24), ...mix(DOWN, POINT, (t - 1.6) / 0.6).slice(2)]; };
  const point = (t) => (t < 5 ? raise(t) : [...raise(5).slice(0, 2), ...mix(POINT, FLICK, (t - 5) / 0.1).slice(2)]);
  const lowered = (t) => (t < 5 ? raise(t) : raise(2.6 - (t - 5)));
  for (const [name, arms] of Object.entries({ wave, up, point, lowered, still: () => DOWN })) {
    const r = person(7, arms);
    assert.deepEqual([r.shots, r.drew, r.cut], [[], [], false], name);
    assert.equal(cameDown(r.poses, r.drew, F, 1), false, `${name}: not a let-down either`);
  }
  const p = person(7, point);
  assert.deepEqual([p.runs.length, p.drew.length], [1, 0], "pointing does look like full draw, so it is the draw that tells them apart");
  assert.equal(arrowsAt(p.poses, p.runs, F, 1).length, 1, "and its flick like a release");
});

test("a real draw is told from its beginning; one let down is a draw without an arrow", () => {
  const shot = read([{ at: 8 }, { at: 20 }], 24), a = readShots(shot.poses, shot.runs, F, 1);
  assert.deepEqual(a.shots, shot.arrows);
  assert.equal(a.drew.length, 2);
  const down = read([{ at: 8, down: true }], 12), b = readShots(down.poses, down.runs, F, 1);
  assert.deepEqual([b.shots.length, b.drew.length], [0, 1]);
});

test("a clip that starts at full draw is a shot only on the coach's word", () => {
  const poses = read([{ at: 8 }], 12).poses.slice(6 * F), at = sampleFrames(poses.length, F), runs = drawnRuns(at, at.map((k) => poses[k]), F, 1);
  assert.deepEqual([readShots(poses, runs, F, 1).shots, readShots(poses, runs, F, 1).cut], [[], true]);
  const told = readShots(poses, runs, F, 1, true);
  assert.ok(told.shots.length === 1 && Math.abs(told.shots[0].release - 2 * F) <= 1 && !told.cut);
});

test("arms outside the picture can't be judged", () => {
  const p = (y) => Array.from({ length: 33 }, () => ({ x: 0.5, y, visibility: 0.9 }));
  assert.equal(armsSeen([p(0.5), p(0.5), null]), true);
  assert.equal(armsSeen([p(1.2), p(1.2), p(1.2), null, p(0.5)]), false);
});

test("a release counts as seen only when the hand is seen, flies back and doesn't fall", () => {
  const { poses, runs } = read([{ at: 8 }], 12), sure = (change) => arrowsAt(poses.map((p, k) => p.map((q, i) => (i === 16 ? change(q, k / F - 8) : q))), runs, F, 1).map((a) => a.sure);
  assert.deepEqual(sure((q) => q), [true]);
  assert.deepEqual(sure((q, t) => ({ ...q, visibility: t < 0 ? 0.02 : 0.9 })), [false], "hidden through the hold, seen only as it comes down");
  assert.deepEqual(sure((q, t) => (t > 0 ? { ...q, y: q.y + Math.min(0.2, t) } : q)), [false], "the hand comes down");
  assert.deepEqual(sure((q, t) => (t > 0.1 ? { ...q, x: 0.42 } : q)), [false], "a twitch: the hand is back at the face");
});
