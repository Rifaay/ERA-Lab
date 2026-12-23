// How much the bow hand, draw elbow and head moved around the release, from the body points of one clip. Each is a
// share of the bow arm's length, so it does not depend on how large the archer is in the picture. One camera sees two
// dimensions: compare clips only when the camera stood in the same place.
import { ptAt } from "./labels.js";

export const MOVES = [
  { key: "steady", point: "bow_wrist", from: -0.5, to: 0 },  // bow hand, last half second of aiming
  { key: "bowArm", point: "bow_wrist", from: 0, to: 0.3 },   // bow hand, after the release
  { key: "elbow", point: "draw_elbow", from: 0, to: 0.3 },   // draw elbow, after the release
  { key: "head", point: "head", from: -0.5, to: 0.3 },
];

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// The farthest apart any two of the positions get.
const reach = (ps) => ps.reduce((best, a) => ps.reduce((t, b) => Math.max(t, Math.hypot(a[0] - b[0], a[1] - b[1])), best), 0);

// points: the labels' points; releaseS: the marked release; ar: picture width / height.
// Returns { steady, bowArm, elbow, head }, each in percent of the bow arm or null when the points are not there,
// or null when nothing can be measured.
export function releaseMoves(points, releaseS, fps, ar, view, slow = 1) {
  // The bow arm is the scale: seen any way but side on it is foreshortened, and every share comes out too big
  if (releaseS == null || !fps || !ar || (view && view !== "side")) return null;
  const rel = Math.round(releaseS * fps), gap = Math.max(2, Math.round(fps / 4)), life = fps * slow; // frames per second of real time
  const at = (k, f) => { const q = ptAt(points, k, f, gap); return q && [q[0] * ar, q[1]]; };
  const arm = [];
  for (let f = rel - Math.round(life / 2); f <= rel; f++) {
    const s = at("bow_shoulder", f), e = at("bow_elbow", f), w = at("bow_wrist", f);
    if (s && e && w) arm.push(Math.hypot(e[0] - s[0], e[1] - s[1]) + Math.hypot(w[0] - e[0], w[1] - e[1]));
  }
  if (!arm.length || !median(arm)) return null;
  const scale = median(arm), out = {};
  for (const m of MOVES) {
    const a = rel + Math.round(m.from * life), b = rel + Math.round(m.to * life), seen = [];
    for (let f = a; f <= b; f++) { const q = at(m.point, f); if (q) seen.push(q); }
    out[m.key] = seen.length >= 0.7 * (b - a + 1) ? +((reach(seen) / scale) * 100).toFixed(1) : null;
  }
  return Object.values(out).some((v) => v != null) ? out : null;
}

// The archer's usual value of each movement on shots marked good (three or more), else null.
export function usualMoves(reviews, athleteId, clipId) {
  const good = reviews.filter((r) => r.athleteId === athleteId && r.id !== clipId && r.verdict === "good" && r.moves);
  return Object.fromEntries(MOVES.map(({ key }) => {
    const xs = good.map((r) => r.moves[key]).filter((v) => v != null);
    return [key, xs.length >= 3 ? +median(xs).toFixed(1) : null];
  }));
}
