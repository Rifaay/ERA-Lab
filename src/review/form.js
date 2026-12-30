// What one arrow looked like, in numbers: the body at full draw, how it held and how it let go. Pure, so it is tested in
// Node (form.test.js). Only a clip filmed side on is measured. Angles are read against the archer's own body or the line
// between the two hands, not the picture's edge, so a tilted phone changes little; the trunk's lean is the exception.
import { measured, ptAt, slowOf } from "./labels.js";
import { releaseMoves } from "./moves.js";
import { angleOf } from "./draw.js";
import { timings } from "./series.js";

// noise: the smallest difference worth speaking of, from how far two trackers disagree on the same real arrows.
// lower: less of it is steadier. group: where it is shown.
export const MEASURES = [
  { key: "bow", unit: "°", group: "draw", noise: 4 },        // bow elbow, 180 is straight
  { key: "line", unit: "°", group: "draw", noise: 4 },       // draw forearm against the line through both hands, elbow above is +
  { key: "shoulders", unit: "°", group: "draw", noise: 4 },  // shoulder line against the same line, bow shoulder high is +
  { key: "lean", unit: "°", group: "draw", noise: 3 },       // trunk from upright, away from the target is +
  { key: "length", unit: "%", group: "draw", noise: 5 },     // hand to hand, in bow-arm lengths
  { key: "hold", unit: "s", group: "time", noise: 0.4 },
  { key: "draw", unit: "s", group: "time", noise: 0.4 },
  { key: "creep", unit: "%", group: "release", noise: 1.5 }, // hands coming together (-) or apart (+) over the last 0.6 s
  { key: "steady", unit: "%", group: "release", noise: 1.5, lower: true },
  { key: "bowArm", unit: "%", group: "release", noise: 3, lower: true },
  { key: "elbow", unit: "%", group: "release", noise: 6 },
  { key: "head", unit: "%", group: "release", noise: 2, lower: true },
];

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const DEG = 180 / Math.PI;
// signed angle from direction u to direction v, up in the picture counted positive whichever way the archer faces
const rise = (u, v) => Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * DEG * -Math.sign(u[0] || 1);

// Every arrow of a clip that can be measured, each knowing which one it is (k) and out of how many (of): one that can't be
// measured must not hand its number, or the clip's score, to its neighbour.
export const formsOf = (labels, ar) => {
  const arrows = labels.arrows || [labels.phases || []];
  return arrows.map((phases, k) => { const m = formOf({ phases, points: labels.points, fps: labels.playback_fps, ar, slow: slowOf(labels), view: labels.camera_angle }); return m && { ...m, k, of: arrows.length }; }).filter(Boolean);
};

// phases: one arrow's; points, fps, ar (width / height), slow and view: the clip's. null when nothing can be measured.
export function formOf({ phases, points, fps, ar, slow = 1, view }) {
  const rel = measured(phases).find((p) => p.key === "release")?.start_s;
  if (rel == null || view !== "side" || !ar) return null;
  const life = fps * slow, r = Math.round(rel * fps), gap = Math.max(2, Math.round(fps / 4));
  const at = (k, f) => { const q = ptAt(points, k, f, gap); return q && [q[0] * ar, q[1]]; };
  // the middle value over a stretch before the release, or null when fewer than half its frames can be read
  const over = (from, to, fn) => {
    const xs = [], a = r + Math.round(from * life), b = r + Math.round(to * life);
    for (let f = a; f <= b; f++) { const v = fn((k) => at(k, f)); if (v != null) xs.push(v); }
    return xs.length >= (b - a + 1) / 2 ? median(xs) : null;
  };
  const all = (get, keys, fn) => { const ps = keys.map(get); return ps.every(Boolean) ? fn(...ps) : null; };
  const to = (a, b) => [b[0] - a[0], b[1] - a[1]], len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const aim = (fn) => over(-0.6, -0.1, fn);
  const arm = aim((g) => all(g, ["bow_shoulder", "bow_elbow", "bow_wrist"], (s, e, w) => len(s, e) + len(e, w)));
  const apart = (g) => all(g, ["bow_wrist", "draw_wrist"], len);
  const early = over(-0.75, -0.5, apart), late = over(-0.15, -0.03, apart), full = aim(apart);
  const out = {
    bow: aim((g) => all(g, ["bow_shoulder", "bow_elbow", "bow_wrist"], (s, e, w) => angleOf(s, e, w, 1))),
    line: aim((g) => all(g, ["bow_wrist", "draw_wrist", "draw_elbow"], (b, d, e) => rise(to(b, d), to(d, e)))),
    shoulders: aim((g) => all(g, ["draw_wrist", "bow_wrist", "draw_shoulder", "bow_shoulder"], (d, b, ds, bs) => rise(to(d, b), to(ds, bs)))),
    lean: aim((g) => all(g, ["bow_wrist", "draw_wrist", "bow_shoulder", "draw_shoulder", "bow_hip", "draw_hip"], (b, d, s, t, h, i) =>
      Math.atan2(Math.sign(d[0] - b[0]) * (s[0] + t[0] - h[0] - i[0]), h[1] + i[1] - s[1] - t[1]) * DEG)),
    length: arm && full != null ? (full / arm) * 100 : null,
    creep: arm && early != null && late != null ? ((late - early) / arm) * 100 : null,
    ...releaseMoves(points, rel, fps, ar, view, slow),
  };
  // No drawn bow looks like this: the tracker took one arm for the other, or the clip isn't side on. Then none of it holds.
  if ((out.bow != null && out.bow < 110) || Math.abs(out.line) > 60 || Math.abs(out.shoulders) > 60) return null;
  const t = timings(measured(phases), slow);
  out.draw = t.draw; out.hold = t.hold;
  for (const k in out) out[k] = out[k] == null ? null : +out[k].toFixed(k === "draw" || k === "hold" ? 2 : 1);
  return Object.values(out).some((v) => v != null) ? { at: rel, ...out } : null;
}
