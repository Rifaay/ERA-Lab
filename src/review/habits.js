// One archer's measured arrows side by side: what they usually do, how much it varies, what moved since last time.
// Pure, so it is tested in Node (habits.test.js). Arrows read by different trackers are never put together: the same
// arrow reads up to 5 degrees apart between them, more than most archers vary.
import { MEASURES } from "./form.js";

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const round = (v) => +v.toFixed(2);
export const ENOUGH = 5; // arrows before "usual" or "varies" means anything

// The archer's measured arrows, oldest first.
export const arrowsOf = (reviews, athleteId) => reviews
  .filter((r) => athleteId && r.athleteId === athleteId && r.forms?.length)
  .flatMap((r) => r.forms.map((m, k) => ({ ...m, id: r.id, k, of: r.forms.length, date: r.date || "", engine: r.engine || "", verdict: r.verdict, shot: r.forms.length === 1 ? r.shot : null })))
  .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id) || a.k - b.k);

// The trackers these arrows were read with, the one with the most arrows first.
export const enginesIn = (arrows) => {
  const n = {};
  for (const a of arrows) n[a.engine] = (n[a.engine] || 0) + 1;
  return Object.keys(n).sort((a, b) => n[b] - n[a]);
};

// The middle value and how far a typical arrow lies from it. The middle, not the average: one bad reading moves neither.
export function usual(arrows, key) {
  const xs = arrows.map((a) => a[key]).filter((v) => v != null);
  if (!xs.length) return null;
  const mid = median(xs);
  return { n: xs.length, mid: round(mid), spread: xs.length >= ENOUGH ? round(1.4826 * median(xs.map((x) => Math.abs(x - mid)))) : null };
}

// One value against the coach's own range, else against this archer's usual: { at: "low" | "in" | "high", lo, hi, by },
// or null when there is nothing fair to hold it against. others: the archer's other arrows, same tracker.
export function check(key, v, others, range) {
  if (v == null) return null;
  const place = (lo, hi, by) => ({ at: v < lo ? "low" : v > hi ? "high" : "in", lo: round(lo), hi: round(hi), by });
  if (range) return place(range[0], range[1], "coach");
  const good = others.filter((a) => a.verdict === "good"), from = (usual(good, key)?.n || 0) >= ENOUGH ? good : others, u = usual(from, key);
  if (u?.spread == null) return null;
  const m = MEASURES.find((x) => x.key === key), room = Math.max(m.noise, 2.5 * u.spread);
  return place(m.lower ? 0 : u.mid - room, u.mid + room, from === good ? "good" : "usual");
}

// Each measure over all these arrows, and how the last day compares with the days before it.
export function summary(arrows) {
  const last = arrows.at(-1)?.date, now = arrows.filter((a) => a.date === last), before = arrows.filter((a) => a.date !== last);
  return MEASURES.map((m) => {
    const all = usual(arrows, m.key);
    if (!all) return null;
    const a = usual(now, m.key), b = usual(before, m.key);
    const moved = a?.n >= 3 && b?.n >= 3 && Math.abs(a.mid - b.mid) > m.noise ? round(a.mid - b.mid) : null;
    // varying less than the camera can tell is as steady as it gets, so it has no trend
    const steadier = a?.spread != null && b?.spread != null && Math.abs(a.spread - b.spread) > m.noise / 2 ? round(a.spread - b.spread) : null;
    return { key: m.key, ...all, now: a, before: b, moved, steadier, loose: all.spread != null && all.spread > m.noise ? round(all.spread / m.noise) : null };
  }).filter(Boolean);
}

// Where good shots and faults part ways, biggest difference first. Only clips of one arrow: a verdict is the clip's.
export function goodAgainstFault(arrows) {
  const of = (v) => arrows.filter((a) => a.verdict === v && a.of === 1), good = of("good"), bad = of("fault");
  return MEASURES.map((m) => {
    const g = usual(good, m.key), f = usual(bad, m.key);
    return g?.n >= ENOUGH && f?.n >= ENOUGH && Math.abs(g.mid - f.mid) > m.noise ? { key: m.key, good: g.mid, fault: f.mid, by: Math.abs(g.mid - f.mid) / m.noise } : null;
  }).filter(Boolean).sort((a, b) => b.by - a.by);
}
