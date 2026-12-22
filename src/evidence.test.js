// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { evidencePack, strengthOf } from "./evidence.js";
import { planWeekStart } from "./stats.js";

const today = "2026-11-12"; // plan week 46, so the pack looks at weeks 38 to 45
const A = { id: "athlete-123", name: "Ali Hassan" };
let n = 0;
// One plotted session on the first day of plan week w: `count` arrows, each scoring `value`.
const ses = (w, count, value, post = null) => {
  const ends = [];
  for (let i = 0; i < count; i++) {
    if (i % 6 === 0) ends.push({ end: ends.length + 1, arrows: [] });
    const e = ends.at(-1); e.arrows.push({ arrow: e.arrows.length + 1, score: String(value) });
  }
  return { id: `s${++n}`, athleteId: A.id, date: planWeekStart(2026, w), arrows: String(count), range: { session_id: `r${n}`, ends, post } };
};
const plan = (arrows = 500) => ({ year: 2026, weeks: Object.fromEntries([38, 39, 40, 41, 42, 43, 44, 45].map((w) => [w, "gpp"])), targets: Object.fromEntries([38, 39, 40, 41, 42, 43, 44, 45].map((w) => [w, { arrows }])) });
const season = (rows) => rows.map(([w, count, value]) => ses(w, count, value)); // [week, arrows, score]

test("the pack carries nothing that identifies the archer or a date", () => {
  const sessions = season([[44, 60, 8], [45, 60, 8]]);
  const goals = [{ id: "g1", athleteId: A.id, name: "Ali's goal" }];
  const checkIns = [{ goalId: "g1", date: "2026-11-05", status: "struggling", needsWork: "Ali Hassan is tired", action: "call his mother" }];
  const text = JSON.stringify(evidencePack(A, { sessions, plan: plan(), goals, checkIns, assessments: [{ athleteId: A.id, date: "2026-11-01", scores: { stance: 2, anchor: 4 } }] }, today));
  assert.ok(!/Ali|Hassan|athlete-123|mother/.test(text), "no name, id or free text");
  assert.ok(!/\d{4}-\d{2}-\d{2}/.test(text), "no calendar dates");
  assert.match(text, /"struggling":1/);
});

test("weeks are counted back from today, completed weeks only, with shot against planned", () => {
  const p = evidencePack(A, { sessions: season([[45, 250, 8], [44, 500, 8]]), plan: plan() }, today);
  assert.equal(p.weeks.length, 8);
  assert.deepEqual(p.weeks.at(-1), { ago: 1, phase: "gpp", planned: 500, shot: 250, adherence: 0.5, arrows: 250, score: 8, pulse: null });
  assert.equal(p.weeks.at(-2).adherence, 1);
});

test("two weeks well under plan is reported, one is not", () => {
  const under = evidencePack(A, { sessions: season([[43, 500, 8], [44, 150, 8], [45, 200, 8]]), plan: plan() }, today);
  assert.deepEqual(under.insights.find((i) => i.kind === "underPlan"), { kind: "underPlan", from: 2, to: 1, weeks: 2, strength: "anecdote" });
  const one = evidencePack(A, { sessions: season([[43, 500, 8], [44, 500, 8], [45, 200, 8]]), plan: plan() }, today);
  assert.equal(one.insights.find((i) => i.kind === "underPlan"), undefined);
});

test("a volume spike followed by a lower score is a case, and says how many", () => {
  const rows = [[39, 300, 8.5], [40, 300, 8.5], [41, 300, 8.5], [42, 500, 8.5], [43, 300, 7.5], [44, 300, 7.5]];
  const s = evidencePack(A, { sessions: season(rows), plan: plan(400) }, today).insights.find((i) => i.kind === "afterSpike");
  assert.equal(s.cases, 1); assert.equal(s.fell, 1); assert.equal(s.strength, "anecdote");
});

test("volume and score moving together is reported only with six weeks, and called weak at that size", () => {
  const rows = [[38, 100, 6], [39, 200, 6.5], [40, 300, 7], [41, 400, 7.5], [42, 500, 8], [43, 600, 8.5]];
  const some = evidencePack(A, { sessions: season(rows), plan: plan() }, today).insights.find((i) => i.kind === "volumeVsScore");
  assert.equal(some.n, 6); assert.equal(some.strength, "weak"); assert.ok(some.r > 0.9);
  assert.equal(evidencePack(A, { sessions: season(rows.slice(0, 5)), plan: plan() }, today).insights.find((i) => i.kind === "volumeVsScore"), undefined);
});

test("little data is called thin, and a week with few arrows has no score", () => {
  assert.equal(evidencePack(A, {}, today).confidence.level, "thin");
  const p = evidencePack(A, { sessions: season([[44, 6, 9], [45, 60, 8]]), plan: plan() }, today);
  assert.equal(p.weeks.at(-2).score, null);
  assert.equal(p.confidence.level, "thin");
  const full = evidencePack(A, { sessions: season([38, 39, 40, 41, 42, 43, 44, 45].map((w) => [w, 100, 8])), plan: plan() }, today);
  assert.equal(full.confidence.level, "ok");
});

test("another archer's sessions and check-ins never enter the pack", () => {
  const other = { ...ses(45, 60, 9), athleteId: "someone-else" };
  const p = evidencePack(A, { sessions: [other], plan: plan(), goals: [{ id: "g9", athleteId: "someone-else" }], checkIns: [{ goalId: "g9", date: "2026-11-05", status: "on_track" }] }, today);
  assert.equal(p.weeks.at(-1).shot, 0);
  assert.equal(p.checkIns.on_track, 0);
});

test("strength grows with the number of observations", () => {
  assert.deepEqual([strengthOf(2), strengthOf(6), strengthOf(12)], ["anecdote", "weak", "moderate"]);
});
