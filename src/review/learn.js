// What ERA Lab learns from the coach's own saved reviews, on this device: each archer's usual hold and draw, and
// which faults and notes go with which kind of shot. It compares; it never places a mark.
// No outside AI service: the coach's corrections are the training data, and the model is a handful of medians.

// Where a clip can start. A clip filmed from the anchor has no stance, hook, raise or draw to find.
export const STARTS = ["stance", "draw", "anchor", "hold"];

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const MIN = 3; // reviews needed before a learned value is used

// A review's phases without the app's own unconfirmed guesses, so it never learns from itself.
const known = (r) => Object.fromEntries(Object.entries(r.phases || {}).filter(([k]) => !r.guessed?.includes(k)));

// The shot's measurable shape: hold and draw length in seconds (null when not marked).
// slow: how many times slower than life the clip plays; the times given are real ones.
export const shape = (phases, slow = 1) => {
  const p = phases || {}, gap = (a, b) => (a != null && b != null && b > a ? (b - a) / slow : null); // out-of-order marks: not measured
  return { hold: gap(p.anchor, p.release), draw: gap(p.draw, p.anchor) };
};

// What the coach's past reviews of this archer say about a shot like this one:
// faults the coach tags on shots shaped like it, and notes from the most similar earlier shots.
export const notice = (reviews, athleteId, phases, clipId, slow = 1) => {
  const now = shape(phases, slow);
  const past = reviews.filter((r) => r.athleteId === athleteId && r.id !== clipId && r.phases);
  const feats = ["hold", "draw"].filter((k) => now[k] != null);
  if (!feats.length || past.length < MIN) return { faults: [], similar: [], n: past.length };
  const usual = {}, spread = {};
  for (const k of feats) {
    const xs = past.map((r) => shape(known(r), r.slow)[k]).filter((x) => x != null);
    if (xs.length < MIN) continue;
    usual[k] = median(xs);
    // a robust "typical difference", never below 0.2 s: a coach's marks differ by a few frames even on identical shots
    spread[k] = Math.max(0.2, median(xs.map((x) => Math.abs(x - usual[k]))));
  }
  const z = (s) => Object.fromEntries(Object.keys(usual).filter((k) => s[k] != null).map((k) => [k, (s[k] - usual[k]) / spread[k]]));
  const zNow = z(now);
  const dist = (zs) => { const ks = Object.keys(zNow).filter((k) => zs[k] != null); return ks.length ? Math.sqrt(ks.reduce((t, k) => t + (zs[k] - zNow[k]) ** 2, 0) / ks.length) : Infinity; };

  // A fault is hinted when the shots it was tagged on sit nearer this shot than the archer's other shots do.
  const tags = {};
  for (const r of past) for (const f of r.faults || []) (tags[f] ||= []).push(r);
  const faults = [];
  for (const [f, with_] of Object.entries(tags)) {
    if (with_.length < MIN) continue;
    const without = past.filter((r) => !(r.faults || []).includes(f));
    const near = median(with_.map((r) => dist(z(shape(known(r), r.slow)))));
    // shots with no confirmed marks have no distance; if that leaves nothing to compare with, hint nothing
    const rest = without.map((r) => dist(z(shape(known(r), r.slow)))).filter(Number.isFinite);
    const far = without.length ? median(rest) : Infinity; // NaN when rest is empty, so near < far fails
    if (near < 1.2 && near < far) faults.push({ fault: f, times: with_.length, of: past.length });
  }
  faults.sort((a, b) => b.times - a.times);

  const similar = past.filter((r) => r.notes?.trim())
    .map((r) => ({ id: r.id, date: r.date, notes: r.notes.trim(), d: dist(z(shape(known(r), r.slow))) }))
    .filter((x) => x.d < 1.5).sort((a, b) => a.d - b.d).slice(0, 2);

  return { faults: faults.slice(0, 3), similar, n: past.length, hold: now.hold, usualHold: usual.hold ?? null };
};

const START_KEY = "racm_clipstart";
export const getStart = (clip) => { try { return JSON.parse(localStorage.getItem(START_KEY))?.[clip] || "stance"; } catch { return "stance"; } };
export const setStart = (clip, k) => {
  try { const all = JSON.parse(localStorage.getItem(START_KEY)) || {}; all[clip] = k; localStorage.setItem(START_KEY, JSON.stringify(all)); } catch { /* storage full */ }
};
