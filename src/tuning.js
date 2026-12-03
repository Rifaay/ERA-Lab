// Bare-shaft test: fletched and unfletched arrows shot with the same aim, and what the gap between the two groups says
// about the setup. Directions and fixes follow the Bare Shaft Planing Test in Easton's "Arrow Tuning and Maintenance
// Guide" (finger release, recurve): nocking point first (up and down), then the arrow's stiffness (left and right),
// mirrored for a left-handed archer. Easton says "the same or very near"; the sizes of "near" below are ERA Lab's own.
// Pure functions on a plain session, so the screens stay thin and this file is testable.
import { faceRadiusCm } from "./range.js";

export const MIN_EACH = 3;
export const NEAR_CM = 3;    // at 18 m: a gap this small is no gap
export const EQUIP_CM = 15;  // at 18 m, left or right: Easton's limit past which the equipment needs changing
// The fixes for the arrow's stiffness, in Easton's order. A stiff arrow: less plunger spring, more draw weight, heavier
// point. A weak one: the opposite.
export const FIXES = ["plunger", "weight", "point"];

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
  const near = NEAR_CM * k, limit = EQUIP_CM * k;
  // Easton: bare shafts above the fletched ones mean a low nocking point. A little low is normal on a tuned bow.
  const nock = up > near ? "low" : up < -2 * near ? "high" : null;
  // A bare shaft to the left (right-handed) is stiff; a little stiff is normal on a tuned bow, weak is less so.
  const stiffBy = s.tuning?.hand === "left" ? right : -right;
  const spine = stiffBy > 2 * near ? "stiff" : stiffBy < -near ? "weak" : null;
  return {
    ready: true, counts, right, up, gap: Math.hypot(right, up), fletched: f, bare: b, nock, spine,
    equipment: Math.abs(right) > limit, limit,
    tuned: !nock && !spine,
    scattered: Math.max(f.spread, b.spread) > limit / 2, // the groups are too loose for the gap to mean much
    farDistance: d < 10 || d > 30, // Easton shoots this test at 15 to 20 yards or metres
  };
}
