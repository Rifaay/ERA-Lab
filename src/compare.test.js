import test from "node:test";
import assert from "node:assert/strict";
import { releaseOf, sideOf, span, positions, pickList, timingRow, overlayFit, formRows } from "./compare.js";

const clip = (id, over = {}, phases = { anchor: 2, release: 3.5 }, dur = 6) => ({
  id, athleteId: "a1", recordedAt: Number(id.slice(1)), durationS: dur,
  labels: { playback_fps: 30, duration_s: dur, phases: Object.entries(phases).map(([key, start_s]) => ({ key, start_s })) }, ...over,
});

test("a clip with no labels or no release has no release", () => {
  assert.equal(releaseOf({ id: "x" }), null);
  assert.equal(releaseOf(clip("c1", {}, { anchor: 2 })), null);
  assert.deepEqual(releaseOf(clip("c1")), { t: 3.5, fps: 30 });
  assert.equal(sideOf(clip("c1", { labels: { phases: [{ key: "release", start_s: 1 }] }, durationS: 0 })), null);
});

test("the scrubber reaches 2 s before and 1 s after, less where the clips run out", () => {
  assert.deepEqual(span({ rel: 3.5, dur: 6 }, { rel: 4, dur: 7 }), [-2, 1]);
  assert.deepEqual(span({ rel: 1, dur: 6 }, { rel: 0.5, dur: 1.2 }), [-1, 1]);
  assert.deepEqual(span({ rel: 3, dur: 3.5 }, { rel: 5, dur: 5.25 }), [-2, 0.5]);
});

test("each clip is placed from its own release and held inside its own length", () => {
  const a = { rel: 3.5, dur: 6 }, b = { rel: 1, dur: 2 };
  assert.deepEqual(positions(0, a, b), [3.5, 1]);
  assert.deepEqual(positions(1, a, b), [4.5, 2]);   // b has run out: holds its last frame
  assert.deepEqual(positions(-2, a, b), [1.5, 0]);  // b has not started: holds its first
});

test("the pick list drops the open clip and free clips, and suggests the opposite verdict", () => {
  const clips = [clip("c1"), clip("c2"), clip("c3"), clip("c4", { free: true }), clip("c5", { athleteId: "a2" }), clip("c6", {}, { anchor: 2 })];
  const reviews = { c1: { verdict: "good" }, c2: { verdict: "good" }, c3: { verdict: "fault", faults: ["Head moved"] }, c6: { verdict: "fault" } };
  const rows = pickList({ clips, reviews, current: "c1", archerId: "a1" });
  assert.deepEqual(rows.map((r) => r.id), ["c3", "c6", "c2"]);   // c6 is newer than c3 but not ready, c3 is suggested
  assert.equal(rows[0].suggested, true);
  assert.equal(rows.filter((r) => r.suggested).length, 1);
  assert.equal(rows.find((r) => r.id === "c6").ready, false);
  assert.deepEqual(pickList({ clips, reviews, current: "c1", archerId: "a2" }).map((r) => r.id), ["c5"]);
});

test("no suggestion when the open clip has no verdict", () => {
  const rows = pickList({ clips: [clip("c1"), clip("c2")], reviews: { c2: { verdict: "fault" } }, current: "c1", archerId: "a1" });
  assert.equal(rows.some((r) => r.suggested), false);
});

test("timing row gives hold and draw for each clip and the gap, null when missing", () => {
  const a = clip("c1", {}, { draw: 1, anchor: 2, release: 3.5 }), b = clip("c2", {}, { draw: 1.5, anchor: 2.5, release: 3.5 });
  assert.deepEqual(timingRow(a, b), { a: { hold: 1.5, draw: 1 }, b: { hold: 1, draw: 1 }, diff: { hold: -0.5, draw: 0 } });
  const c = clip("c3", {}, { release: 3 });
  assert.deepEqual(timingRow(a, c).diff, { hold: null, draw: null });
});

test("a slow-motion clip is lined up and timed in real seconds", () => {
  const a = { rel: 4, dur: 8, slow: 4 }, b = { rel: 2, dur: 3 };
  assert.deepEqual(positions(0.5, a, b), [6, 2.5]);
});

test("the overlay puts one archer's head and bow shoulder on the other's", () => {
  const a = [[0.5, 0.2], [0.5, 0.4]], b = [[0.2, 0.5], [0.2, 0.6]];
  const fit = overlayFit(a, b, [100, 100], 1, 1);
  assert.equal(Math.round(fit.s), 2);
  assert.deepEqual([Math.round(fit.s * 20 + fit.x), Math.round(fit.s * 50 + fit.y)], [50, 20]);
  assert.equal(overlayFit(null, b, [100, 100], 1, 1).lined, false);
});

test("form is compared only for one archer read by one tracker, on the arrow shown", () => {
  const clip = (id, athleteId = "a") => ({ id, athleteId, labels: { phases: [{ key: "release", start_s: 4 }] } });
  const rv = (engine, bow) => ({ engine, forms: [{ at: 1, bow: 100 }, { at: 4, bow, head: 1 }] });
  const rows = formRows(clip("1"), clip("2"), { 1: rv("rtm", 170), 2: rv("rtm", 160) });
  assert.deepEqual(rows.map((r) => [r.key, r.diff, r.clear]), [["bow", -10, true], ["head", 0, false]]);
  assert.deepEqual(formRows(clip("1"), clip("2"), { 1: rv("rtm", 170), 2: rv("mediapipe", 160) }), []);
  assert.deepEqual(formRows(clip("1"), clip("2", "b"), { 1: rv("rtm", 170), 2: rv("rtm", 160) }), []);
});
