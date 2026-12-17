// How one session went: the figures the overview adds to the scorecard, and the pattern drawn while it is shot.
import { scorecard, faceOf, scoreValue, faceRadiusCm } from "./range.js";
import { groupOf, periodStats, findings, isoDay } from "./stats.js";

const mean = (xs) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : null);
const isNine = (a) => a.score === "X" || scoreValue(a.score) >= 9;
// What the debrief may call the main problem: things the coach can work on, not records or volume.
const PROBLEMS = ["leak", "aim", "shape", "fatigue", "position", "routine"];

// Which of the coach's drill lines answers a finding (none for faults and group size: they have no single drill).
export const drillKey = (f) => {
  if (!f) return null;
  if (f.kind === "shape") return f.wide ? "wide" : "tall";
  const k = f.kind === "leak" ? f.cause : f.kind;
  return ["aim", "fatigue", "position", "routine", "misses", "fliers"].includes(k) ? k : null;
};

export function overview(s) {
  const c = scorecard(s), R = c.radiusCm, per = s.context.arrows_per_end;
  const all = c.ends.flatMap((e) => e.arrows).filter((a) => a.score != null);
  let run = 0, bestRun = 0;
  for (const a of all) { run = isNine(a) ? run + 1 : 0; bestRun = Math.max(bestRun, run); }
  const full = c.ends.filter((e) => e.arrows.length >= per).map((e) => e.sum);
  const g = c.mixed ? null : groupOf(all);
  const date = isoDay(new Date(s.start_ms));
  const entry = { id: "this", athleteId: "this", date, arrows: String(c.arrows), score: String(c.total), range: { ...s, match: undefined } };
  // No start time means no date to place the session in: periodStats would loop on "NaN-NaN-NaN" forever.
  const found = all.length && Number.isFinite(s.start_ms) ? findings(periodStats({ kind: "all", from: date, to: date }, { sessions: [entry], athleteId: "this" })) : [];
  return {
    ...c, date, bestRun,
    hitRate: all.length ? (all.length - c.misses) / all.length : null,
    nineUp: all.length ? all.filter(isNine).length / all.length : null,
    endSpread: full.length > 1 ? Math.max(...full) - Math.min(...full) : null,
    groupCm: g && g.n > 1 ? g.radius * R : null,
    offCm: g ? Math.hypot(g.cx, g.cy) * R : null,
    byEnd: c.ends.map((e) => { const q = groupOf(e.arrows); return { end: e.end, sum: e.sum, groupCm: q && q.n >= 3 ? q.radius * faceRadiusCm(faceOf(s, e)) : null }; }),
    byPosition: [...new Set(all.map((a) => a.arrow))].sort((a, b) => a - b).map((n) => ({ n, avg: mean(all.filter((a) => a.arrow === n).map((a) => scoreValue(a.score))) })),
    problem: found.find((f) => PROBLEMS.includes(f.kind)) || null,
  };
}

// Every plotted arrow of a session so far, and its group: centre, mean size, spread each way, fliers.
// A bare shaft test keeps its two kinds of shaft apart.
export function dispersion(s) {
  const arrows = s.ends.filter((e) => !e.warmup).flatMap((e) => e.arrows.map((a) => ({ ...a, end: e.end }))).filter((a) => a.x != null && a.score !== "M");
  const kinds = s.tuning ? ["fletched", "bare"] : [null];
  const groups = kinds.map((kind) => {
    const mine = arrows.filter((a) => !kind || (a.kind || "fletched") === kind);
    const g = mine.length > 1 ? groupOf(mine) : null;
    const R = faceRadiusCm(s.context.face);
    return g && { ...g, kind, sizeCm: g.radius * R, cxCm: g.cx * R, cyCm: g.cy * R };
  }).filter(Boolean);
  return { arrows, groups };
}

// Where to cut a tall picture into pages: at the last block start that fits, or mid-block when a block fills a page.
export function pageCuts(tops, total, page) {
  const cuts = [0];
  while (total - cuts.at(-1) > page) {
    const from = cuts.at(-1), fits = tops.filter((t) => t > from && t <= from + page);
    cuts.push(fits.length ? Math.max(...fits) : from + page);
  }
  return [...cuts, total];
}
