// Tournament readiness: four pillars scored 0 to 1 from what is already logged, blended into one 0 to 100 number.
// Pure functions over the stored records, like insights.js. A pillar with no data is left out and the others are
// re-weighted; `coverage` says how much of the weight the score stands on, and below MIN_COVERAGE there is no score.
// shortcut: fixed default weights and curves, not fitted to the archer; calibrate from competition results once
// an archer has several (the planned "tournament delta").
import { arrowsOf, groupOf, daysBetween, addDays, planWeek } from "./stats.js";
import { shotByDay, rulesOf } from "./plan.js";

export const WEIGHTS = { load: 0.25, tech: 0.35, mind: 0.25, rubric: 0.15 };
export const MIN_COVERAGE = 0.4; // the rubric alone (0.15) never makes a score
export const TAPER_DAYS = 14;    // this close to a competition the load should be falling

const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const sd = (xs) => { const m = mean(xs); return xs.length > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) : 0; };
const clamp = (x) => Math.max(0, Math.min(1, x));
// 0 below a, rising to 1 at b, flat to c, falling to 0 at d.
const trap = (x, a, b, c, d) => (x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c));
const within = (date, today, days) => { const n = daysBetween(date, today); return n >= 0 && n < days; };

// The next competition on or after today: { name, date, priority, days }.
export const nextComp = (plan, today) => {
  const c = (plan?.comps || []).filter((x) => x.date && x.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  return c ? { name: c.name, date: c.date, priority: c.priority, days: daysBetween(today, c.date) } : null;
};

// L: last 7 days' arrows against the weekly average of the last 28 (acute:chronic), and against this week's plan target.
// Near a competition the ratio should sit lower (taper). The plan's own "too high" ratio is where the score reaches 0.
export function loadPillar(byDay, plan, today, comp) {
  const sum = (n) => { let t = 0; for (let i = 0; i < n; i++) t += byDay[addDays(today, -i)] || 0; return t; };
  // The comparison needs history: nothing under two weeks, and a shorter history than four weeks counts only its own days.
  const first = Object.keys(byDay).filter((d) => d <= today && byDay[d]).sort()[0];
  const span = first ? Math.min(28, daysBetween(first, today) + 1) : 0;
  if (span < 14) return null;
  const acute = sum(7), chronic = (sum(span) / span) * 7;
  if (!chronic) return null;
  const ratio = acute / chronic, high = rulesOf(plan).warn.acwrHigh;
  const taper = comp && comp.days <= TAPER_DAYS;
  const byRatio = taper ? trap(ratio, 0.3, 0.5, 1.0, high) : trap(ratio, 0.5, 0.8, 1.2, high);
  const target = plan?.targets?.[planWeek(today)]?.arrows;
  // the plan target is for a calendar week and today is part-way through it, so only judge it from the 7 days just gone
  const byPlan = target ? trap(acute / target, 0.3, 0.8, 1.15, 1.6) : null;
  return { value: byPlan == null ? byRatio : (byRatio + byPlan) / 2, ratio: +ratio.toFixed(2), acute, target: target || null, taper: !!taper };
}

// T: how tight the last 28 days' groups are against the archer's own earlier groups (in mrad, so distance and face do not
// matter), and how the first end compares with the rest (the cold bow). Needs plotted arrows; the cold bow needs only scores.
export function techPillar(sessions, athleteId, today) {
  const mine = sessions.filter((s) => s.athleteId === athleteId && s.range);
  const all = arrowsOf(mine), recent = all.filter((a) => within(a.date, today, 28));
  const bySession = (list) => {
    const m = new Map();
    for (const a of list) (m.get(a.sid) || m.set(a.sid, []).get(a.sid)).push(a);
    return [...m.values()].map((l) => { const g = l.length >= 6 && groupOf(l); return g ? g.radius * l[0].R * 10 / l[0].distance : null; }).filter((x) => x != null);
  };
  const now = bySession(recent), before = bySession(all.filter((a) => !within(a.date, today, 28)));
  const group = now.length && before.length >= 2 ? (() => { const r = mean(now) / mean(before); return clamp(1 - (r - 0.9) / 0.4); })() : null;
  // End 1 average against later ends, per arrow, over the last 28 days
  const e1 = recent.filter((a) => a.end === 1 && a.value != null).map((a) => a.value), rest = recent.filter((a) => a.end > 1).map((a) => a.value);
  const cold = e1.length >= 6 && rest.length >= 12 ? clamp(1 - (mean(rest) - mean(e1) - 0.2) / 0.8) : null;
  const parts = [group, cold].filter((x) => x != null);
  return parts.length ? { value: mean(parts), group, cold, arrows: recent.length } : null;
}

// M: the pulse after each session (1 to 5) and the pre-session check (1 to 10, sleep in hours) over 14 days.
// Averaged, then reduced by half the spread: an archer who swings between great and poor is less ready than a steady one.
export const PULSE = ["execution", "freedom", "reset", "body"]; // clicker/release execution, scoreboard freedom, shot reset, how the body felt (5 = fresh)
export function mindPillar(sessions, athleteId, today) {
  const recent = sessions.filter((s) => s.athleteId === athleteId && s.range && within(s.date, today, 14));
  const per = recent.map((s) => {
    const p = s.range.post || {}, m = s.range.mental_pre || {}, v = [];
    for (const k of PULSE) if (p[k] != null) v.push((p[k] - 1) / 4);
    for (const k of ["readiness", "confidence", "focus", "energy"]) if (m[k] != null) v.push((m[k] - 1) / 9);
    return mean(v);
  }).filter((x) => x != null);
  if (!per.length) return null;
  return { value: clamp(mean(per) - 0.5 * sd(per)), sessions: per.length };
}

// G: the coach's latest rubric (1 to 5 per element). Older than 120 days it no longer counts.
export function rubricPillar(assessments, athleteId, today) {
  const a = assessments.filter((x) => x.athleteId === athleteId && x.date <= today).sort((x, y) => y.date.localeCompare(x.date))[0];
  const vals = a && Object.values(a.scores || {}).filter(Boolean);
  const age = a ? daysBetween(a.date, today) : null;
  return vals?.length && age <= 120 ? { value: (mean(vals) - 1) / 4, date: a.date, age } : null;
}

// readiness(athlete, { sessions, assessments, plan }, today "YYYY-MM-DD")
// -> { score: 0 to 100 or null, coverage, pillars: { load, tech, mind, rubric }, weakest, next }
export function readiness(athlete, { sessions = [], assessments = [], plan = null }, today) {
  const next = nextComp(plan, today);
  const pillars = {
    load: loadPillar(shotByDay(sessions, athlete.id), plan, today, next),
    tech: techPillar(sessions, athlete.id, today),
    mind: mindPillar(sessions, athlete.id, today),
    rubric: rubricPillar(assessments, athlete.id, today),
  };
  const have = Object.keys(pillars).filter((k) => pillars[k]);
  const coverage = have.reduce((t, k) => t + WEIGHTS[k], 0);
  const score = coverage >= MIN_COVERAGE ? Math.round(100 * have.reduce((t, k) => t + WEIGHTS[k] * pillars[k].value, 0) / coverage) : null;
  const weakest = have.length > 1 ? have.reduce((lo, k) => (pillars[k].value < pillars[lo].value ? k : lo)) : null;
  return { score, coverage: +coverage.toFixed(2), pillars, weakest, next };
}

// The label that goes with a score.
export const band = (score) => (score >= 80 ? "peak" : score >= 65 ? "good" : score >= 50 ? "building" : "low");

// Everyone at once for the coach's lists: { [athleteId]: readiness }. Each archer is read against the plan they follow this season.
export const readinessBoard = (athletes, { sessions, assessments, plans = [] }, today) => {
  const year = +today.slice(0, 4);
  return Object.fromEntries(athletes.map((a) => [a.id, readiness(a, { sessions, assessments, plan: plans.find((p) => p.year === year && p.archers.includes(a.id)) || null }, today)]));
};
