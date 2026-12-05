// Bare-shaft test: fletched and unfletched arrows shot with the same aim, and what the gap between the two groups says
// about the setup. A test is shot in rounds (one end each): a verdict per round, what the archer changed after it, and
// whether the next round came out closer.
// Sources: Easton, "Arrow Tuning and Maintenance Guide" (bare shaft planing test: directions, first fixes, 15 cm);
// World Archery, Coaching Manual Level 2, equipment tuning (over 8 cm: larger adjustments first; strands; clearance);
// R. Stonebraker, "Tuning for Barebow" (barebow: within 6 in can be acceptable; a little stiff is better than weak).
// Easton says "the same or very near"; the sizes of "near" below are ERA Lab's own.
// Pure functions on a plain session, so the screens stay thin and this file is testable.
import { faceRadiusCm } from "./range.js";

export const MIN_EACH = 3;
export const NEAR_CM = 3;    // at 18 m: a gap this small is no gap
export const WARN_CM = 8;    // at 18 m, left or right, recurve: past this, large adjustments before the plunger
export const EQUIP_CM = 15;  // at 18 m, left or right: past this the equipment needs changing

// What can be changed between rounds, which way, and how it is measured. `axis`: what the next round is judged on.
// For the fixes of the arrow's stiffness, the first direction is the one for a stiff arrow, the last for a weak one.
export const CHANGES = {
  nock: { dirs: ["up", "down"], unit: "mm", axis: "height" },
  plunger: { dirs: ["softer", "stiffer"], unit: "turn", axis: "side" },
  centre: { dirs: ["in", "out"], unit: "turn", axis: "side" },
  weight: { dirs: ["more", "less"], unit: "lb", axis: "side" },
  point: { dirs: ["heavier", "lighter"], unit: "gr", axis: "side" },
  strands: { dirs: ["fewer", "more"], unit: "strand", axis: "side" },
  serving: { dirs: ["lighter", "heavier"], unit: "", axis: "side" }, // centre serving or nocking point
  shaft: { dirs: ["weaker", "stiffer"], unit: "", axis: "side" },
  cut: { dirs: ["shorter"], unit: "mm", axis: "side" },
  tiller: { dirs: ["more", "less"], unit: "mm", axis: "height" },
  brace: { dirs: ["more", "less"], unit: "twist", axis: "side" },
  indexing: { dirs: ["turned"], unit: "", axis: null },
  clearance: { dirs: ["fixed"], unit: "", axis: null },
  form: { dirs: ["changed"], unit: "", axis: null },
};

// The fixes for the arrow's stiffness, in the order to try them.
export const fixesFor = (size, bow) => (size === "equipment" ? ["clearance", "shaft", "weight", "point"]
  : size === "large" ? ["weight", "point", "strands", "plunger"]
  : bow === "barebow" ? ["plunger", "point", "weight"] : ["plunger", "weight", "point"]);
export const dirFor = (spine, fix) => CHANGES[fix].dirs.at(spine === "stiff" ? 0 : -1);

const groupOf = (arrows, R) => {
  const x = arrows.reduce((t, a) => t + a.x, 0) / arrows.length, y = arrows.reduce((t, a) => t + a.y, 0) / arrows.length;
  return { n: arrows.length, x: x * R, y: y * R, spread: (arrows.reduce((t, a) => t + Math.hypot(a.x - x, a.y - y), 0) / arrows.length) * R };
};

export function bareShaft(s) {
  const plotted = s.ends.flatMap((e) => e.arrows).filter((a) => a.x != null);
  const of = (kind) => plotted.filter((a) => (a.kind || "fletched") === kind);
  const fletched = of("fletched"), bare = of("bare"), counts = { fletched: fletched.length, bare: bare.length };
  if (fletched.length < MIN_EACH || bare.length < MIN_EACH) return { ready: false, counts };
  const R = faceRadiusCm(s.context.face), d = s.context.distance_m, k = d / 18;
  const f = groupOf(fletched, R), b = groupOf(bare, R);
  const right = b.x - f.x, up = b.y - f.y; // cm on the face: bare against fletched
  const near = NEAR_CM * k, limit = EQUIP_CM * k, warn = WARN_CM * k, bow = s.tuning?.bow === "barebow" ? "barebow" : "recurve";
  // Easton: bare shafts above the fletched ones mean a low nocking point. A little low is normal on a tuned bow.
  const nock = up > near ? "low" : up < -2 * near ? "high" : null;
  // A bare shaft to the left (right-handed) is stiff; a little stiff is normal on a tuned bow, weak is less so.
  const stiffBy = s.tuning?.hand === "left" ? right : -right;
  const spine = stiffBy > 2 * near ? "stiff" : stiffBy < -near ? "weak" : null;
  return {
    ready: true, counts, right, up, gap: Math.hypot(right, up), fletched: f, bare: b, nock, spine,
    limit, warn, bow, stiffBy, k,
    size: Math.abs(right) > limit ? "equipment" : bow === "recurve" && Math.abs(right) > warn ? "large" : "small",
    tuned: !nock && !spine,
    scattered: Math.max(f.spread, b.spread) > limit / 2, // the groups are too loose for the gap to mean much
    farDistance: d < 10 || d > 30, // Easton shoots this test at 15 to 20 yards or metres
  };
}

// One round is one end. Rounds with arrows or a noted change, oldest first.
const roundsOf = (s) => s.ends.map((e) => ({ n: e.end, changes: e.changes || [], arrows: e.arrows.length, v: bareShaft({ ...s, ends: [e] }) })).filter((r) => r.arrows || r.changes.length);

// The verdict that counts now: the latest round with three of each. A test shot before rounds existed (arrows spread
// over ends, nothing noted) is read as one pool.
export const latest = (s) => {
  const rounds = roundsOf(s), ready = rounds.filter((r) => r.v.ready).at(-1);
  if (ready) return ready.v;
  if (!rounds.some((r) => r.changes.length)) { const all = bareShaft(s); if (all.ready) return all; }
  return rounds.at(-1)?.v || bareShaft(s);
};

// How loose the two rounds' groups are: a movement smaller than this says nothing.
const noiseCm = (a, b) => Math.max(1, (a.fletched.spread + a.bare.spread + b.fletched.spread + b.bare.spread) / 4);

// The rounds that gave a verdict, each with what was changed since the one before and what that did to the gap.
export const historyOf = (s) => {
  const out = [];
  let since = [];
  for (const r of roundsOf(s)) {
    if (r.v.ready) {
      const prev = out.at(-1);
      // one change is judged on the gap it works on (a nocking point on height, a spring on the side); otherwise the whole gap
      const axis = since.length === 1 ? CHANGES[since[0].fix]?.axis : null;
      const gapOf = (v) => (axis === "height" ? Math.abs(v.up) : axis === "side" ? Math.abs(v.right) : v.gap);
      const moved = prev ? gapOf(prev.v) - gapOf(r.v) : 0;
      out.push({ n: r.n, v: r.v, changes: r.changes, before: since, result: !prev ? null : Math.abs(moved) < noiseCm(prev.v, r.v) ? "same" : moved > 0 ? "closer" : "further" });
      since = r.changes;
    } else since = [...since, ...r.changes];
  }
  return out;
};

// What a fix has done for this archer: only from steps with exactly one change, with an amount, and a movement larger
// than the groups' looseness. Told after two. Heights are cm up; sides are cm towards stiff, so left- and right-handed
// read alike. Both are brought to 18 m. Counting, nothing more.
export const responses = (tests) => {
  const seen = new Map();
  for (const s of tests) {
    const h = historyOf(s);
    for (let i = 1; i < h.length; i++) {
      const [a, b] = [h[i - 1], h[i]], c = b.before.length === 1 ? b.before[0] : null, axis = c && CHANGES[c.fix]?.axis;
      if (!axis || !(c.amount > 0)) continue;
      const moved = axis === "height" ? b.v.up / b.v.k - a.v.up / a.v.k : b.v.stiffBy / b.v.k - a.v.stiffBy / a.v.k;
      if (Math.abs(moved) < noiseCm(a.v, b.v) / b.v.k) continue;
      const key = `${c.fix} ${c.dir}`;
      if (!seen.has(key)) seen.set(key, { fix: c.fix, dir: c.dir, axis, each: [] });
      seen.get(key).each.push(moved / c.amount);
    }
  }
  return [...seen.values()].filter((x) => x.each.length >= 2).map(({ each, ...x }) => ({ ...x, count: each.length, perUnit: each.reduce((t, n) => t + n, 0) / each.length }));
};
