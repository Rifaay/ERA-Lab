import test from "node:test";
import assert from "node:assert/strict";
import { arrowsOf, enginesIn, usual, check, summary, goodAgainstFault } from "./habits.js";

const review = (id, date, vals, more = {}) => ({ id, athleteId: "a", date, engine: "rtm", verdict: null, forms: vals.map((hold) => ({ at: 1, hold })), ...more });
const row = (hold, date = "2026-01-01", more = {}) => ({ hold, date, id: String(hold), k: 0, of: 1, ...more });

test("arrows come oldest first, of one archer, and trackers are told apart", () => {
  const all = arrowsOf([review("b", "2026-02-01", [2, 3]), review("a", "2026-01-01", [1], { engine: "mediapipe" }), review("c", "2026-01-05", [9], { athleteId: "z" }), { id: "d", athleteId: "a" }], "a");
  assert.deepEqual(all.map((x) => [x.id, x.k, x.hold]), [["a", 0, 1], ["b", 0, 2], ["b", 1, 3]]);
  assert.deepEqual(enginesIn(all), ["rtm", "mediapipe"]);
  assert.deepEqual(arrowsOf([review("free", "2026-01-01", [1], { athleteId: "" })], ""), []);
});

test("one wild arrow moves neither the usual value nor the spread; few arrows have no spread", () => {
  const u = usual([2, 2.1, 1.9, 2, 2.05, 30].map((v) => row(v)), "hold");
  assert.ok(Math.abs(u.mid - 2.03) < 0.02 && u.spread < 0.2, JSON.stringify(u));
  assert.equal(usual([row(2), row(3)], "hold").spread, null);
  assert.equal(usual([row(null)], "hold"), null);
});

test("a camera moved between days is not the archer changing from arrow to arrow", () => {
  const u = usual([...[160, 161, 160].map((v) => row(v)), ...[172, 173, 172].map((v) => row(v, "2026-02-01"))], "hold");
  assert.ok(u.spread < 1.5 && u.wide > 6, JSON.stringify(u));
  assert.equal(usual([1, 2, 3, 4, 5, 6].map((v) => row(v, `2026-01-0${v}`)), "hold").spread, null, "one arrow a day says nothing of a day");
});

test("an arrow is held against the coach's range first, then good shots, then all; never against too few", () => {
  const others = [2, 2.1, 1.9, 2, 2.05].map((v) => row(v));
  assert.equal(check("hold", 5, others.slice(0, 3)), null);
  assert.deepEqual([check("hold", 5, others).at, check("hold", 2.3, others).at, check("hold", 1, others).at], ["high", "in", "low"]);
  assert.deepEqual([check("hold", 2.3, others, [3, 4]).at, check("hold", 2.3, others, [3, 4]).by], ["low", "coach"]);
  const good = [4, 4.1, 3.9, 4, 4.05].map((v) => row(v, undefined, { verdict: "good" }));
  assert.deepEqual([check("hold", 4, [...others, ...good]).by, check("hold", 2, [...others, ...good]).at], ["good", "low"]);
  assert.equal(check("steady", 0.1, [5, 5, 5, 5, 5].map((steady) => ({ steady }))).at, "in", "moving less than usual is no fault");
});

test("the last day is compared with the days before, and small differences are not news", () => {
  const before = [2, 2.1, 1.9, 2, 2.05].map((v) => row(v)), day = (vs) => vs.map((v) => row(v, "2026-02-01"));
  const s = (vs) => summary([...before, ...day(vs)]).find((m) => m.key === "hold");
  assert.equal(s([2.2, 2.2, 2.3]).moved, null);
  assert.equal(s([3.2, 3.2, 3.3]).moved, 1.2);
  assert.ok(s([1, 2, 3, 4, 5]).steadier > 1);
  assert.deepEqual(summary([]), []);
});

test("good shots and faults are compared only with enough of both, one arrow to a clip", () => {
  const five = (v, verdict, of = 1) => Array.from({ length: 5 }, () => row(v, undefined, { verdict, of }));
  assert.deepEqual(goodAgainstFault([...five(2, "good"), ...five(4, "fault")]).map((x) => [x.key, x.good, x.fault]), [["hold", 2, 4]]);
  assert.deepEqual(goodAgainstFault([...five(2, "good"), ...five(4, "fault", 3)]), []);
  assert.deepEqual(goodAgainstFault([...five(2, "good"), ...five(2.1, "fault")]), []);
});

test("an arrow that couldn't be measured keeps its place, so the clip's score never lands on its neighbour", () => {
  const [a] = arrowsOf([{ id: "c", athleteId: "a", shot: { end: 1 }, verdict: "good", forms: [{ bow: 170, k: 1, of: 2 }] }], "a");
  assert.deepEqual([a.k, a.of, a.shot], [1, 2, null]);
  const [old] = arrowsOf([{ id: "c", athleteId: "a", shot: { end: 1 }, forms: [{ bow: 170 }] }], "a");
  assert.deepEqual([old.k, old.of, old.shot], [0, 1, { end: 1 }]);
});
