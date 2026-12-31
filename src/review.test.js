// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { archerOf, reviewFromLabels, mergeReview, catchUp, reviewFacts } from "./review.js";

const athletes = [{ id: "a", name: "Test Archer A" }, { id: "b", name: "Test Archer B" }];
const sessions = [{ athleteId: "b", range: { session_id: "S1" } }];
const ctx = { sessions, athletes, selectedId: "a" };
const labels = (extra = {}) => ({
  clip: "2026-11-07_092804_TestArcherA_side_slowmo240.mp4", athlete: "Test Archer A", date: "2026-11-07", camera_angle: "Bow-arm side",
  phases: [{ key: "anchor", start_s: 4.2 }, { key: "release", start_s: 7.05 }, { key: "follow", start_s: null }],
  verdict: "fault", faults: ["Plucked release"], notes: "late clicker", labelled_at: "2026-11-13T10:00:00.000Z", ...extra,
});

test("the linked arrow's session decides whose clip it is, before the file name or the archer on screen", () => {
  assert.equal(archerOf(labels({ shot: { session_id: "S1" } }), ctx), "b");
  assert.equal(archerOf(labels(), ctx), "a");
  assert.equal(archerOf(labels({ athlete: "testarchera" }), { ...ctx, selectedId: "" }), "a");
  assert.equal(archerOf(labels({ athlete: "Someone Else" }), ctx), "a");
  assert.equal(archerOf(labels({ athlete: "Someone Else" }), { ...ctx, selectedId: "" }), "");
});

test("a review keeps the verdict, faults, hold time and linked arrow, not the frame data", () => {
  const r = reviewFromLabels(labels({ shot: { session_id: "S1", end: 2, arrow: 3, score: "9", x: 0.1 }, points: { head: {} }, motion: [1, 2] }), ctx);
  assert.deepEqual([r.id, r.athleteId, r.date, r.verdict, r.holdS, r.phasesMarked], [labels().clip, "b", "2026-11-07", "fault", 2.85, 2]);
  assert.deepEqual(r.shot, { session_id: "S1", end: 2, arrow: 3, score: "9" });
  assert.equal("points" in r || "motion" in r, false);
});

test("hold time needs both anchor and release", () => {
  assert.equal(reviewFromLabels(labels({ phases: [{ key: "anchor", start_s: 4 }] }), ctx).holdS, null);
});

test("review facts count clips, faults and the most common fault for one archer", () => {
  const mk = (id, athleteId, verdict, faults, holdS, savedAt) => ({ id, athleteId, verdict, faults, holdS, savedAt });
  const all = [
    mk("1", "a", "fault", ["Plucked release", "Head moved"], 2, "2026-11-10"),
    mk("2", "a", "fault", ["Plucked release"], 3, "2026-11-12"),
    mk("3", "a", "good", [], null, "2026-11-11"),
    mk("4", "b", "fault", ["Short draw"], 1, "2026-11-13"),
  ];
  const f = reviewFacts(all, "a");
  assert.deepEqual([f.count, f.faulty, f.topFault, f.avgHold, f.last.id], [3, 2, { name: "Plucked release", count: 2 }, 2.5, "2"]);
  assert.deepEqual([reviewFacts(all, "c").count, reviewFacts(all, "c").topFault], [0, null]);
});

test("analysing a free clip does not hand it to the archer on screen", () => {
  const prev = { id: "c.mp4", athleteId: "", athlete: "", free: true, faults: [], notes: "", verdict: null, shot: null };
  const m = mergeReview(prev, { id: "c.mp4", athleteId: "a1", athlete: "Test Archer", faults: [], notes: "", verdict: null, shot: null });
  assert.deepEqual([m.athleteId, m.athlete, m.free], ["", "", true]);
});

test("a review says which phases are still the app's guesses", () => {
  const r = reviewFromLabels({ clip: "c", phases: [{ key: "anchor", start_s: 1, source: "auto" }, { key: "release", start_s: 3, source: "coach" }] }, { sessions: [], athletes: [] });
  assert.deepEqual(r.guessed, ["anchor"]);
});

test("the average hold leaves guessed marks out", () => {
  const r = (holdS, guessed) => ({ athleteId: "a", faults: [], phasesMarked: 2, holdS, guessed });
  assert.equal(reviewFacts([r(2, []), r(9, ["anchor"])], "a").avgHold, 2);
});

test("what the coach clears in the analysis is cleared in the record too", () => {
  const prev = { id: "c", athleteId: "a", verdict: "fault", faults: ["Short draw"], notes: "late", shot: { session_id: "S1" } };
  const m = mergeReview(prev, { id: "c", athleteId: "b", verdict: null, faults: [], notes: "", shot: null });
  assert.deepEqual([m.athleteId, m.verdict, m.faults, m.notes, m.shot], ["a", null, [], "", null]);
});

test("what another device added while the clip was open is taken in, not overwritten", () => {
  const blank = { verdict: null, faults: [], notes: "", shot: null }, there = { verdict: "fault", faults: ["Short draw"], notes: "late", shot: null };
  assert.deepEqual(catchUp({ ...blank }, there, blank), there);
  const one = { ...blank, verdict: "fault", faults: ["Hook"] };
  assert.deepEqual(catchUp({ ...one, faults: [] }, { ...one, faults: ["Hook", "Elbow"] }, one).faults, ["Elbow"], "removing one leaves the other device's");
  assert.deepEqual(catchUp({ ...one, faults: ["Hook", "Head"] }, { ...one, faults: ["Elbow"] }, one).faults, ["Elbow", "Head"]);
  assert.equal(catchUp({ ...blank, notes: "mine" }, there, blank).notes, "late\nmine");
  const old = { ...blank, notes: "Drop shoulder" };
  assert.equal(catchUp({ ...old, notes: "Drop shoulder more" }, { ...old, notes: "Drop shoulder\nGood tempo" }, old).notes, "Drop shoulder more\nGood tempo");
  assert.equal(catchUp({ ...old, notes: "Drop shoulder\nLow elbow" }, { ...old, notes: "Drop shoulder, arm high" }, old).notes, "Drop shoulder, arm high\nLow elbow");
  const record = { ...old, notes: "Drop shoulder\nGood tempo" }, merged = catchUp({ ...old, notes: "Drop shoulder more" }, record, old);
  assert.deepEqual(catchUp(merged, record, record), merged, "taken in once, even when that save failed");
  assert.deepEqual(catchUp({ ...blank }, there, there), blank, "cleared here stays cleared");
});

test("a clip of several arrows keeps the first one's times, whichever is on screen", () => {
  const ph = (t) => [{ key: "anchor", start_s: t - 2, source: "coach" }, { key: "release", start_s: t, source: "coach" }], arrows = [ph(5), ph(20.5)];
  const r = reviewFromLabels({ clip: "c", arrows, arrow_i: 1, phases: arrows[1], points: {} }, { sessions: [], athletes: [] });
  assert.deepEqual(r.phases, { anchor: 3, release: 5 });
});

test("a hold ending at a release the app is unsure of is not a time", () => {
  const clip = (release) => reviewFromLabels({ clip: "c", phases: [{ key: "anchor", start_s: 1, source: "coach" }, { key: "release", start_s: 3, ...release }] }, { sessions: [], athletes: [] }).holdS;
  assert.deepEqual([clip({ source: "auto", confidence: 0.4 }), clip({ source: "auto", confidence: 0.9 }), clip({ source: "coach", confidence: 1 })], [null, 2, 2]);
});
