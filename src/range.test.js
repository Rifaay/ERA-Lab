// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { scoreOf, scoreKeys, newSession, record, undoLast, summary, finish, scorecard, closeSession, rememberedSetup, rings, spotsOf, faceRadiusCm, loupeAt } from "./range.js";

const setup = { type: "Technical", distance: "70", face: "122", perEnd: "3", wind: "Calm", temp: "", sleep: "7.5", goal: "hold expansion" };
const start = 1_800_000_000_000;
const fresh = () => newSession({ athlete: { id: "a1", name: "Test Archer" }, setup, now: start });
// each arrow five seconds after the one before
const shoot = (s, hits) => { let view = s.ends.length - 1, t = start; for (const h of hits) ({ view } = record(s, view, null, h, (t += 5000))); return view; };

test("scores at the ring edges: a line belongs to the higher zone", () => {
  const at = (face, r, shaft) => scoreOf(face, r, 0, shaft);
  // no shaft width set: the centre decides, and a centre exactly on a line scores the higher zone
  assert.deepEqual([0, 0.05, 0.0501, 0.1, 0.1001, 0.2, 0.9, 1, 1.0001].map((r) => at("122", r)), ["X", "X", "10", "10", "9", "9", "2", "1", "M"]);
  assert.deepEqual([0.1, 0.2, 0.2001, 1, 1.001].map((r) => at("40s", r)), ["X", "10", "9", "6", "M"]);
  assert.deepEqual(scoreKeys("40s"), ["X", "10", "9", "8", "7", "6", "M"]);
});

test("a shaft touching a line takes the higher zone", () => {
  // 122 cm face: a 5.5 mm shaft reaches 0.0045 of the radius in from its centre
  assert.deepEqual([0.054, 0.056, 0.104, 0.106, 1.004, 1.006].map((r) => scoreOf("122", r, 0, 5.5)), ["X", "10", "10", "9", "1", "M"]);
  // 40 cm 3-spot face: 0.0275
  assert.deepEqual([0.12, 0.13, 1.02, 1.03].map((r) => scoreOf("40s", r, 0, 5.5)), ["X", "10", "6", "M"]);
  assert.equal(scoreOf("122", 0.1004, 0, 5.5), "10", "just past the line, shaft still touching it");
  assert.equal(scoreOf("122", 0.1004, 0, 0), "9", "no width set: past the line");
});

test("a new session carries the athlete, the setup and one empty end", () => {
  const s = fresh();
  assert.equal(s.athlete_id, "a1");
  assert.equal(s.session_id.endsWith("_TestArcher"), true);
  assert.deepEqual([s.context.distance_m, s.context.arrows_per_end, s.context.temp_c, s.mental_pre.sleep_h], [70, 3, null, 7.5]);
  assert.deepEqual(s.ends.map((e) => e.arrows.length), [0]);
});

test("the arrow after a full end starts the next end", () => {
  const s = fresh();
  const view = shoot(s, [{ x: 0, y: 0, score: "X" }, { score: "9" }, { score: "M" }, { x: 0.3, y: 0, score: "8" }]);
  assert.equal(view, 1);
  assert.deepEqual(s.ends.map((e) => e.arrows.map((a) => a.score)), [["X", "9", "M"], ["8"]]);
  assert.ok(s.ends[0].arrows.every((a) => a.plot_ms > start));
});

test("a second arrow within 400 ms is refused", () => {
  const s = fresh();
  record(s, 0, null, { score: "9" }, start + 1000);
  assert.deepEqual(record(s, 0, null, { score: "9" }, start + 1100), { view: 0, refused: "double" });
  assert.equal(s.ends[0].arrows.length, 1);
});

test("a picked arrow is changed, not added, and a typed score drops its old position", () => {
  const s = fresh();
  shoot(s, [{ x: 0.2, y: 0.1, score: "8" }]);
  record(s, 0, 0, { score: "M" }, start + 6000);
  assert.deepEqual(s.ends[0].arrows.map((a) => [a.score, a.x]), [["M", null]]);
});

test("a full earlier end refuses new arrows", () => {
  const s = fresh();
  shoot(s, [{ score: "9" }, { score: "9" }, { score: "9" }, { score: "9" }]);
  assert.deepEqual(record(s, 0, null, { score: "9" }, start + 60000), { view: 0, refused: "full" });
});

test("undo removes the last arrow and an end it leaves empty", () => {
  const s = fresh();
  shoot(s, [{ score: "9" }, { score: "9" }, { score: "9" }, { score: "9" }]);
  assert.equal(undoLast(s), 0);
  assert.deepEqual(s.ends.map((e) => e.arrows.length), [3]);
  undoLast(s); undoLast(s); undoLast(s);
  assert.equal(undoLast(s), null);
  assert.equal(s.ends.length, 1);
});

test("finish gives the Sessions screen an entry with the totals and the full session", () => {
  const s = fresh();
  shoot(s, [{ x: 0, y: 0, score: "X" }, { x: 0.2, y: 0, score: "8" }, { score: "M" }, { score: "7" }]);
  s.post.rating = 7; s.coach_notes = "good rhythm";
  assert.deepEqual([summary(s).total, summary(s).tens, summary(s).misses], [25, 1, 1]);
  const entry = finish(s, "id1", start + 30 * 60000);
  assert.deepEqual(
    [entry.athleteId, entry.type, entry.duration, entry.arrows, entry.score, entry.outOf, entry.distance, entry.quality, entry.notes],
    ["a1", "Technical", "30", "4", "25", "40", "70", "4", "good rhythm"]);
  assert.equal(entry.range.ends.length, 2);
  assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
});

test("scorecard: end and running totals, score counts, halves and group size in cm", () => {
  const s = fresh(); // 3 arrows per end on a 122 cm face (61 cm radius)
  shoot(s, [{ x: 0, y: 0.1, score: "9", feel: 4 }, { x: 0, y: -0.1, score: "9", feel: 2 }, { score: "M" }, { score: "X" }, { score: "10" }]);
  const c = scorecard(s);
  assert.deepEqual(c.ends.map((e) => [e.sum, e.run]), [[18, 18], [20, 38]]);
  assert.deepEqual([c.best, c.worst], [20, 18]);
  assert.deepEqual(Object.fromEntries(c.dist).X + Object.fromEntries(c.dist)["9"] + Object.fromEntries(c.dist).M, 4);
  assert.deepEqual([c.firstHalf, c.secondHalf], [6, 10]); // 9, 9, M | X, 10
  assert.ok(Math.abs(c.spreadCm - 6.1) < 1e-9, "both plotted arrows sit 0.1 radius from their centre");
  assert.equal(c.feel, 3);
});

test("80 cm reduced face scores 5 to 10; a 3-spot has three spots; typing a score drops the plotted spot", () => {
  assert.equal(rings("80r"), 6);
  assert.equal(scoreOf("80r", 0.95, 0), "5");
  assert.equal(scoreOf("80r", 1.01, 0), "M");
  assert.deepEqual(scoreKeys("80r"), ["X", "10", "9", "8", "7", "6", "5", "M"]);
  assert.equal(faceRadiusCm("80r"), 24);
  assert.equal(faceRadiusCm("80"), 40);
  assert.equal(spotsOf("40s"), 3);
  assert.equal(spotsOf("122"), 1);
  const s = newSession({ athlete: { id: "a", name: "A" }, setup: { distance: "18", face: "40s", perEnd: "3", type: "Technical" }, now: 0 });
  record(s, 0, null, { x: 0, y: 0, score: "X", spot: 2 }, 1000);
  assert.equal(s.ends[0].arrows[0].spot, 2);
  record(s, 0, 0, { score: "9" }, 2000);
  assert.equal("spot" in s.ends[0].arrows[0], false);
});

test("loupe: above the finger and following it smoothly; beside it only when there is no room above", () => {
  const w = 360, top = 150, size = Math.min(w * 0.42, 170);
  const a = loupeAt(180, 300, w, top), b = loupeAt(184, 300, w, top);
  assert.ok(a.ly + a.size < 300, "above the fingertip");
  assert.equal(b.lx - a.lx, 4, "moves with the finger, no jump");
  const c = loupeAt(178, 300, w, top), d = loupeAt(182, 300, w, top);
  assert.ok(Math.abs(d.lx - c.lx) <= 4, "crossing the middle doesn't flip sides");
  assert.ok(loupeAt(5, 300, w, top).lx >= 0 && loupeAt(355, 300, w, top).lx <= w - size, "stays on the target");
  const e = loupeAt(100, 0, w, 20); // finger at the very top of the screen
  const fx = 100, inX = fx >= e.lx && fx <= e.lx + e.size, inY = 0 >= e.ly && 0 <= e.ly + e.size;
  assert.ok(!(inX && inY), "never under the finger");
});

test("touches on the target: one plots, two together zoom, a late or off-face one does nothing", async () => {
  const { touchRole } = await import("./range.js");
  assert.equal(touchRole({ others: 0, onFace: true }), "plot");
  assert.equal(touchRole({ others: 1, onFace: true, aimingMs: 80 }), "pinch");
  assert.equal(touchRole({ others: 1, onFace: true, aimingMs: 900 }), "ignore", "a thumb resting while aiming");
  assert.equal(touchRole({ others: 1, onFace: false, aimingMs: 80 }), "ignore", "a finger holding the phone beside the face");
  assert.equal(touchRole({ others: 2, onFace: true, aimingMs: 80 }), "ignore");
});

test("two sessions started in the same minute get different ids", () => {
  const make = () => newSession({ athlete: { id: "a", name: "Test Archer" }, setup: { distance: "18", face: "40", perEnd: "3", type: "Technical" }, now: 1000 });
  const a = make(), b = make();
  assert.notEqual(a.session_id, b.session_id);
  assert.ok(a.session_id.endsWith("_TestArcher"));
  assert.ok(newSession({ athlete: { id: "a", name: "x".repeat(300) }, setup: {}, now: 1000 }).session_id.length <= 120);
});

test("warm-up ends count as arrows shot, never as score; each distance and face keeps to itself", async () => {
  const { setPlace, setWarmup, addBale, places, volumeOf } = await import("./range.js");
  const s = fresh();
  setWarmup(s.ends[0], "bale"); addBale(s.ends[0], 6); addBale(s.ends[0], -1);
  s.ends.push({ end: 2, focus: null, routine: null, notes: "", arrows: [] });
  let view = shoot(s, [{ x: 0, y: 0, score: "X" }, { x: 0.1, y: 0, score: "10" }]); // 3 to an end
  view = setPlace(s, view, { distance_m: 18, face: "40" });
  assert.equal(view, 2, "an end already shot keeps its distance: the change opens a new one");
  record(s, view, null, { x: 0.5, y: 0, score: "6" }, start + 60000);
  assert.equal(setPlace(s, 0, { face: "80" }), 0, "a past end is left alone");
  assert.equal(s.ends[0].face, undefined);
  const sum = summary(s);
  assert.deepEqual([sum.arrows, sum.total, sum.warm], [3, 26, 5]);
  assert.deepEqual(places(s).map((p) => [p.context.distance_m, p.context.face, p.ends.length]), [[70, "122", 1], [18, "40", 1]]);
  const { placeAt } = await import("./range.js");
  assert.equal(placeAt(s).context.distance_m, 18, "the newest end's place");
  assert.equal(placeAt(s, s.ends[1]).context.distance_m, 70);
  const entry = finish(s, "x1", start + 120000);
  assert.deepEqual([entry.arrows, entry.warmup, entry.score, volumeOf(entry)], ["3", "5", "26", 8]);
  setWarmup(s.ends[1], "face");
  assert.deepEqual([summary(s).arrows, summary(s).warm], [1, 7]);
  setWarmup(s.ends[1], null);
  assert.equal(summary(s).arrows, 3, "unmarking brings the arrows back");
});

test("a numbered set: each arrow takes the next number not yet shot in the end", () => {
  const s = fresh();
  s.equipment.arrow_count = 3;
  shoot(s, [{ score: "9" }, { score: "9" }]);
  s.ends[0].arrows[1].no = 3;
  record(s, 0, null, { score: "9" }, start + 60000);
  assert.deepEqual(s.ends[0].arrows.map((a) => a.no), [1, 3, 2]);
});

test("a compound bow in the equipment log marks the session, so only the inner ten scores 10 indoors", async () => {
  const { innerTenFor } = await import("./range.js");
  const make = (bowType) => newSession({ athlete: { id: "a", name: "A" }, setup: { ...setup, bowType }, now: 0 });
  assert.deepEqual([make("compound").discipline, make("").discipline], ["compound", undefined]);
  assert.deepEqual([innerTenFor(make("compound"), "40"), innerTenFor(make("compound"), "122"), innerTenFor(make(""), "40")], [true, false, false]);
});

test("closing a session drops the waiting clip and chosen shaft, and leaves the open one alone", () => {
  const live = { ...newSession({ athlete: { id: "a", name: "A" }, setup: {} }), pendingClip: "c1", shaft: "bare" };
  record(live, 0, null, { score: "10" });
  const entry = closeSession(live, "e1");
  assert.equal(entry.range.pendingClip, undefined);
  assert.equal(entry.range.shaft, undefined);
  assert.equal(live.pendingClip, "c1");
  assert.equal(live.end_ms, null);
});

test("a match or tuning test does not replace the usual setup", () => {
  const usual = { distance: "70", face: "122", perEnd: "6", type: "Technical" }, now = { distance: "18", face: "40", perEnd: "3", type: "Competition" };
  assert.equal(rememberedSetup(now, usual, {}, true).perEnd, "6");
  assert.equal(rememberedSetup(now, usual, {}, true).distance, "18");
  assert.equal(rememberedSetup({ ...now, tuning: true }, usual, {}, false).distance, "70");
  assert.equal(rememberedSetup(now, usual, {}, false).perEnd, "3");
});
