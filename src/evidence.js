// The evidence pack: one archer's plan, what was shot, how it scored and what the archer and coach reported, as plain
// numbers a coach can read and, with the archer's agreement, an AI can review. Pure functions over the stored records.
// Built to carry nothing that identifies anyone: no name, id, birth date, competition name, calendar date or free text
// (check-in notes can hold names, so only the status is kept). Weeks are counted back from today ("ago").
// shortcut: reads only the plan's own year, so a window crossing 1 January is cut at week 1; fix when plans span years.
import { arrowsOf, planWeek, corr } from "./stats.js";
import { shotByDay, weekDays } from "./plan.js";
import { readiness, PULSE } from "./readiness.js";

export const WINDOW = 8;      // completed weeks looked at
const MIN_ARROWS = 12;        // fewer scored arrows than this and a week has no average
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const r2 = (x) => (x == null ? null : +x.toFixed(2));

// How much a number of observations can bear. "pattern, not proof": nothing here is called a cause.
export const strengthOf = (n) => (n >= 12 ? "moderate" : n >= 6 ? "weak" : "anecdote");

// Runs of consecutive weeks (oldest first) where `test` holds, at least `min` long: [{ from, to }] in weeks ago.
const runs = (weeks, test, min = 2) => {
  const out = []; let cur = [];
  for (const w of [...weeks, null]) {
    if (w && test(w)) cur.push(w);
    else { if (cur.length >= min) out.push({ from: cur[0].ago, to: cur.at(-1).ago, weeks: cur.length }); cur = []; }
  }
  return out;
};

export function evidencePack(athlete, { sessions = [], assessments = [], plan = null, goals = [], checkIns = [] }, today, window = WINDOW) {
  const year = plan?.year ?? +today.slice(0, 4), nowWeek = +today.slice(0, 4) === year ? planWeek(today) : 53;
  const mine = sessions.filter((s) => s.athleteId === athlete.id);
  const byDay = shotByDay(sessions, athlete.id), arrows = arrowsOf(mine);

  const weeks = [];
  for (let w = Math.max(1, nowWeek - window); w < Math.min(nowWeek, 53); w++) { // completed weeks only
    const days = new Set(weekDays(year, w)), shot = [...days].reduce((t, d) => t + (byDay[d] || 0), 0);
    const planned = +plan?.targets?.[w]?.arrows || null, as = arrows.filter((a) => days.has(a.date));
    const pulse = mean(mine.filter((s) => days.has(s.date)).flatMap((s) => PULSE.map((k) => s.range?.post?.[k]).filter((v) => v != null).map((v) => (v - 1) / 4)));
    weeks.push({
      ago: nowWeek - w, phase: plan?.weeks?.[w] || null, planned, shot, adherence: planned ? r2(shot / planned) : null,
      arrows: as.length, score: as.length >= MIN_ARROWS ? r2(mean(as.map((a) => a.value))) : null, pulse: r2(pulse),
    });
  }

  // Weeks before the first one with any arrows are not under-training, they are before the archer was followed here.
  const first = weeks.findIndex((w) => w.shot > 0), live = first < 0 ? [] : weeks.slice(first), insights = [];
  for (const r of runs(live, (w) => w.adherence != null && w.adherence < 0.7)) insights.push({ kind: "underPlan", ...r, strength: strengthOf(r.weeks) });
  for (const r of runs(live, (w) => w.adherence != null && w.adherence > 1.3)) insights.push({ kind: "overPlan", ...r, strength: strengthOf(r.weeks) });
  // a week well above the three before it, and the score of the week after
  const spikes = [];
  live.forEach((w, i) => {
    const before = live.slice(Math.max(0, i - 3), i).map((x) => x.shot).filter(Boolean), next = live[i + 1];
    if (before.length === 3 && w.shot > 1.3 * mean(before) && w.score != null && next?.score != null) spikes.push({ ago: w.ago, change: r2(next.score - w.score) });
  });
  if (spikes.length) insights.push({ kind: "afterSpike", cases: spikes.length, fell: spikes.filter((s) => s.change <= -0.3).length, strength: strengthOf(spikes.length * 3) });
  const both = live.filter((w) => w.score != null && w.shot > 0);
  const r = both.length >= 6 ? corr(both.map((w) => w.shot), both.map((w) => w.score)) : null;
  if (r != null && Math.abs(r) >= 0.5) insights.push({ kind: "volumeVsScore", r: r2(r), n: both.length, strength: strengthOf(both.length) });

  const rd = readiness(athlete, { sessions, assessments, plan }, today);
  const rub = assessments.filter((x) => x.athleteId === athlete.id && x.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];
  const els = rub ? Object.entries(rub.scores || {}).filter(([, v]) => v) : [];
  const gids = new Set(goals.filter((g) => g.athleteId === athlete.id).map((g) => g.id)), cut = new Date(today); cut.setDate(cut.getDate() - 7 * window);
  const status = { on_track: 0, progressing: 0, struggling: 0 };
  for (const c of checkIns) if (gids.has(c.goalId) && c.date >= cut.toISOString().slice(0, 10) && c.status in status) status[c.status]++;

  const withData = weeks.filter((w) => w.shot > 0).length;
  return {
    weeks, insights,
    readiness: { score: rd.score, coverage: rd.coverage, weakest: rd.weakest, pillars: Object.fromEntries(Object.entries(rd.pillars).map(([k, v]) => [k, v ? r2(v.value) : null])), nextComp: rd.next ? { days: rd.next.days, priority: rd.next.priority } : null },
    rubric: rub ? { mean: r2(mean(els.map(([, v]) => v))), lowest: els.filter(([, v]) => v <= 2).map(([k]) => k) } : null,
    checkIns: status,
    confidence: { weeksWithData: withData, arrows: arrows.length, level: withData < 4 ? "thin" : withData < 8 ? "some" : "ok" }, // thin: the AI review must not be run on it
  };
}
