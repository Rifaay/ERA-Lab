// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readiness, nextComp, loadPillar, mindPillar, rubricPillar, MIN_COVERAGE } from "./readiness.js";
import { addDays } from "./stats.js";

const today = "2026-11-12";
const A = { id: "a" };
const day = (n) => addDays(today, -n);
const logged = (n, arrows) => ({ id: `s${n}`, athleteId: "a", date: day(n), arrows: String(arrows) });
// 28 days at 100 arrows a day: a steady base
const steady = Array.from({ length: 28 }, (_, i) => logged(i, 100));

test("no data gives no score, and the rubric alone is not enough", () => {
  const r = readiness(A, {}, today);
  assert.equal(r.score, null);
  assert.equal(r.coverage, 0);
  const g = readiness(A, { assessments: [{ athleteId: "a", date: day(3), scores: { x: 5, y: 5 } }] }, today);
  assert.equal(g.score, null);
  assert.ok(g.coverage < MIN_COVERAGE);
});

test("a steady week against a steady month is fully ready on load", () => {
  const byDay = Object.fromEntries(steady.map((s) => [s.date, 100]));
  const l = loadPillar(byDay, null, today, null);
  assert.equal(l.value, 1);
  assert.equal(l.ratio, 1);
});

test("a spike in the last week scores low, and so does a collapse", () => {
  const base = Object.fromEntries(steady.map((s) => [s.date, 100]));
  const spike = { ...base, [day(0)]: 600, [day(1)]: 600 };
  assert.ok(loadPillar(spike, null, today, null).value < 0.2);
  const quiet = Object.fromEntries(steady.filter((s) => s.date < day(7)).map((s) => [s.date, 100]));
  assert.ok(loadPillar(quiet, null, today, null).value < 0.2);
});

test("close to a competition a lighter week is right, and the same week far out is not", () => {
  const byDay = Object.fromEntries(steady.filter((s) => s.date < day(3)).map((s) => [s.date, 100])); // last 3 days off
  const near = { days: 5 }, far = { days: 60 };
  assert.ok(loadPillar(byDay, null, today, near).value > loadPillar(byDay, null, today, far).value);
});

test("a week far below the plan target pulls load down", () => {
  const byDay = Object.fromEntries(steady.map((s) => [s.date, 100]));
  const plan = { targets: { 46: { arrows: 1500 } } }; // 12 Nov 2026 is plan week 46
  const l = loadPillar(byDay, plan, today, null);
  assert.equal(l.target, 1500);
  assert.ok(l.value < 1);
});

test("the next competition is the soonest one not yet past", () => {
  const plan = { comps: [{ name: "Old", date: "2026-10-01" }, { name: "Late", date: "2027-01-20", priority: "B" }, { name: "Nationals", date: "2026-12-05", priority: "A" }] };
  const n = nextComp(plan, today);
  assert.equal(n.name, "Nationals");
  assert.equal(n.days, 23);
  assert.equal(nextComp({ comps: [] }, today), null);
});

const rangeSession = (n, post, mental) => ({ id: `r${n}`, athleteId: "a", date: day(n), arrows: "0", range: { post, mental_pre: mental, ends: [], context: {} } });

test("a steady mind scores above an erratic one with the same average", () => {
  const steadyMind = [1, 3, 5].map((n) => rangeSession(n, { execution: 3, freedom: 3, reset: 3, body: 3 }, {}));
  const erratic = [1, 3, 5].map((n, i) => rangeSession(n, i % 2 ? { execution: 5, freedom: 5, reset: 5, body: 5 } : { execution: 1, freedom: 1, reset: 1, body: 1 }, {}));
  assert.ok(mindPillar(steadyMind, "a", today).value > mindPillar(erratic, "a", today).value);
  assert.equal(mindPillar([], "a", today), null);
});

test("a rubric more than 120 days old no longer counts", () => {
  const old = { athleteId: "a", date: day(130), scores: { x: 5 } };
  assert.equal(rubricPillar([old], "a", today), null);
  assert.equal(rubricPillar([{ ...old, date: day(10) }], "a", today).value, 1);
});

test("missing pillars are left out and the rest re-weighted, not counted as zero", () => {
  const sessions = [...steady, ...[1, 3].map((n) => rangeSession(n, { execution: 5, freedom: 5, reset: 5, body: 5 }, {}))];
  const r = readiness(A, { sessions }, today);
  assert.equal(r.pillars.tech, null);
  assert.equal(r.score, 100); // load and mind both full, tech missing
  assert.equal(r.coverage, 0.5);
  assert.equal(r.weakest, "load"); // tied at 1: the first one wins
});

// A plotted session: 12 arrows in two ends, spread `s` target radii around the middle.
import { scoreOf } from "./range.js";
import { techPillar } from "./readiness.js";
const P = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7]];
const plotted = (n, s) => ({
  id: `p${n}`, athleteId: "a", date: day(n),
  range: { session_id: `p${n}`, context: { face: "122", distance_m: 70 }, ends: [0, 1].map((e) => ({ end: e + 1, arrows: P.map(([x, y], i) => ({ arrow: i + 1, x: x * s, y: y * s, score: scoreOf("122", x * s, y * s) })) })) },
});

test("groups tighter than the archer's own earlier ones score high, looser ones low", () => {
  const earlier = [40, 45, 50].map((n) => plotted(n, 0.2));
  assert.ok(techPillar([...earlier, plotted(2, 0.1)], "a", today).group > 0.9);
  assert.ok(techPillar([...earlier, plotted(2, 0.4)], "a", today).group < 0.1);
  assert.equal(techPillar([plotted(2, 0.2)], "a", today), null); // nothing earlier to compare with, too few arrows for a cold-bow reading
});

import { band, readinessBoard } from "./readiness.js";
test("bands and the board", () => {
  assert.deepEqual([90, 70, 55, 20].map(band), ["peak", "good", "building", "low"]);
  const plan = { year: 2026, archers: ["a"], comps: [{ name: "Nationals", date: "2026-12-05", priority: "A" }] };
  const b = readinessBoard([A, { id: "z" }], { sessions: steady, assessments: [], plans: [plan] }, today);
  assert.equal(b.a.next.name, "Nationals"); // a follows the plan, z does not
  assert.equal(b.z.next, null);
});

test("load is not judged in the first two weeks, and a short steady history reads as steady", () => {
  const first = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [day(i), 100]));
  assert.equal(loadPillar(first(7), null, today, null), null);
  assert.equal(loadPillar(first(14), null, today, null).ratio, 1);
});
