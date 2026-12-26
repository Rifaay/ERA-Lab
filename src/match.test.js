// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { newMatch, finishSet, shootOff, points, status, poolOf, suggestLevel } from "./match.js";
import { newSession, record, undoLast, scoreOf, scoreKeys, FACES, rings, spotsOf, faceRadiusCm } from "./range.js";

const setup = { distance: "70", face: "122", perEnd: "3", type: "Competition" };
const session = (match) => ({ ...newSession({ athlete: { id: "a", name: "A" }, setup, now: 0 }), match });
const person = (format = "set") => session(newMatch({ format, opponent: "person" }));
let t = 0;
const shoot = (s, scores, view = s.ends.length - 1) => scores.map((score) => record(s, view, null, { score }, (t += 5000)));

test("set system: 2 for a won set, 1 each for a tie, first to 6; finished sets are locked", () => {
  const s = person();
  shoot(s, ["10", "10", "10"]);
  assert.equal(shoot(s, ["9"])[0].refused, "full", "no fourth arrow, and no new end by itself");
  assert.equal(finishSet(s, 28), "play");
  assert.equal(record(s, 0, 0, { score: "X" }, (t += 5000)).refused, "locked");
  assert.equal(undoLast(s), null, "nothing to undo into a revealed set");
  shoot(s, ["9", "9", "9"]); finishSet(s, 27);
  assert.deepEqual(points(s), { me: 3, them: 1 });
  shoot(s, ["10", "10", "9"]); finishSet(s, 20);
  shoot(s, ["10", "10", "9"]);
  assert.equal(finishSet(s, 20), "won");
  assert.deepEqual([s.match.result, points(s).me, s.ends.length], ["won", 7, 4]);
  assert.equal(shoot(s, ["10"])[0].refused, "locked");
});

test("5 all goes to a shoot-off: score, then closest to the centre; both missing shoot again", () => {
  const s = person();
  for (let i = 0; i < 5; i++) { shoot(s, ["9", "9", "9"]); finishSet(s, 27); }
  assert.deepEqual([status(s), points(s), s.ends.at(-1).so], ["so", { me: 5, them: 5 }, true]);
  shoot(s, ["M"]);
  assert.equal(shootOff(s, { theirs: "M" }), "again");
  assert.equal(status(s), "so");
  shoot(s, ["10"]);
  assert.equal(shoot(s, ["10"])[0].refused, "full", "one arrow");
  assert.equal(shootOff(s, { theirs: "10" }), "ask");
  assert.equal(shootOff(s, { theirs: "10", closer: "them" }), "lost");
});

test("compound: five ends, the higher total wins", () => {
  const s = person("total");
  for (let i = 0; i < 5; i++) { shoot(s, ["10", "10", "9"]); finishSet(s, i ? 29 : 28); }
  assert.deepEqual([status(s), points(s)], ["won", { me: 145, them: 144 }]);
});

test("the computer's arrows are drawn at the start, from the archer's own group", () => {
  const arrows = Array.from({ length: 120 }, (_, i) => ({ face: "122", distance: 70, date: `2026-01-${String(1 + (i % 28)).padStart(2, "0")}`, x: 0.05, y: 0, score: "10" }));
  const pool = poolOf(arrows, "122", 70);
  assert.equal(pool.length, 90);
  assert.equal(poolOf(arrows, "122", 18).length, 0);
  const m = newMatch({ opponent: "cpu", level: "tough", pool, face: "122" });
  assert.deepEqual([m.planned.length, m.planned[0].arrows.length, m.soPlanned.length, m.level], [5, 3, 3, "tough"]);
  assert.ok(m.planned.every((e) => e.total >= 27), "a tight group stays tight");
  const few = newMatch({ opponent: "cpu", pool: pool.slice(0, 29), preset: "club", face: "122" });
  assert.deepEqual([few.preset, few.level], ["club", undefined]);
  const s = session(m);
  shoot(s, ["X", "X", "X"]);
  finishSet(s);
  assert.deepEqual(s.match.opp[0], m.planned[0]);
});

test("the setting steps up after four wins in the last five at it", () => {
  const run = (levels) => levels.map(([level, result], i) => ({ athleteId: "a", range: { start_ms: i, match: { level, result } } }));
  const w = ["even", "won"], l = ["even", "lost"];
  assert.deepEqual(suggestLevel([], "a"), { level: "even", stepped: false });
  assert.deepEqual(suggestLevel(run([w, w, l, w, w]), "a"), { level: "tough", stepped: true });
  assert.deepEqual(suggestLevel(run([w, w, l, w, l]), "a"), { level: "even", stepped: false });
  assert.deepEqual(suggestLevel(run([w, w, w, w, w, ["tough", "lost"]]), "a"), { level: "tough", stepped: false });
});

test("faces: sizes, spots and the compound indoor inner ten", () => {
  assert.deepEqual(FACES.map((f) => [f, faceRadiusCm(f), rings(f), spotsOf(f)]), [["122", 61, 10, 1], ["80", 40, 10, 1], ["80r", 24, 6, 1], ["60", 30, 10, 1], ["40", 20, 10, 1], ["40s", 10, 5, 3], ["40t", 10, 5, 3]]);
  assert.deepEqual([0, 0.08, 0.15].map((r) => scoreOf("40", r, 0, 0, true)), ["10", "9", "9"]);
  assert.deepEqual([0, 0.08, 0.15].map((r) => scoreOf("40", r, 0)), ["X", "10", "9"]);
  assert.equal(scoreKeys("40", true)[0], "10");
});

test("match figures: record, set share, first and deciding sets, kept apart from training", async () => {
  const { matchStats } = await import("./match.js");
  const { periodStats } = await import("./stats.js");
  const end = (...scores) => ({ arrows: scores.map((score) => ({ score })) });
  const entry = (id, opponent, ends, opp, result, extra = {}) => ({ id, athleteId: "a", date: "2026-12-01", arrows: String(ends.length * 3), score: String(ends.flatMap((e) => e.arrows).reduce((n, a) => n + +a.score, 0)), range: { start_ms: 1, ends, match: { format: "set", opponent, done: ends.length, opp: opp.map((total) => ({ total })), result, ...extra } } });
  const training = { id: "t", athleteId: "a", date: "2026-12-01", arrows: "3", score: "30", range: { session_id: "t", context: { distance_m: 70, face: "122" }, ends: [end("10", "10", "10")] } };
  const m = entry("m", "person", [end("8", "8", "8"), end("9", "9", "9"), end("9", "9", "9")], [20, 20, 20], "won");
  const out = matchStats([training, m]);
  assert.deepEqual([out.training, out.real.won, out.real.lost, out.real.setShare, out.real.first, out.real.later, out.real.deciding, out.practice], [10, 1, 0, 1, 8, 9, 9, null]);
  const st = periodStats({ kind: "all", from: "2026-01-01", to: "2026-12-31" }, { sessions: [training, m], athleteId: "a" });
  assert.deepEqual([st.avg, st.count.sessions, st.count.arrows, st.arrows.length], [10, 2, 12, 3], "the average is training; the volume is both");
});

test("another archer as the opponent is kept by id, never by name", () => {
  const m = newMatch({ opponent: "person", name: "typed before", opponentId: "a2" });
  assert.deepEqual([m.opponent, m.name, m.opponent_id], ["person", "", "a2"]);
  assert.equal("opponent_id" in newMatch({ opponent: "person", name: "Sam" }), false);
});
