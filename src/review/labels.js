// The Labeller's model, with no screen in it: phases, body points, drawings, motion and the touch gestures.
// Positions are in 0–1 of the picture (x right, y down), so they survive any screen size or zoom.

export const PHASES = [
  { key: "stance", c: "#5c6bc0" }, { key: "hook", c: "#7e57c2" }, { key: "raise", c: "#26a69a" }, { key: "draw", c: "#7cb342" },
  { key: "anchor", c: "#fbc02d" }, { key: "hold", c: "#fb8c00" }, { key: "release", c: "#e53935" }, { key: "follow", c: "#8d6e63" },
];
export const POINTS = [
  { k: "head", c: "#efe9dc" }, { k: "bow_shoulder", c: "#7a6aa8" }, { k: "bow_elbow", c: "#9b8fd0" }, { k: "bow_wrist", c: "#c9a227" },
  { k: "draw_shoulder", c: "#3f8fb0" }, { k: "draw_elbow", c: "#2bb3a3" }, { k: "draw_wrist", c: "#7fb85b" }, { k: "draw_hand", c: "#f2c40c" },
  { k: "bow_hip", c: "#8a7fb5" }, { k: "draw_hip", c: "#4aa0c0" }, { k: "bow_knee", c: "#a99fd8" }, { k: "draw_knee", c: "#5fc4b5" },
  { k: "bow_ankle", c: "#c4bce8" }, { k: "draw_ankle", c: "#8fd6cb" },
];
export const BONES = [["bow_shoulder", "bow_elbow"], ["bow_elbow", "bow_wrist"], ["bow_shoulder", "draw_shoulder"], ["draw_shoulder", "draw_elbow"],
  ["draw_elbow", "draw_wrist"], ["draw_wrist", "draw_hand"], ["bow_shoulder", "bow_hip"], ["draw_shoulder", "draw_hip"], ["bow_hip", "draw_hip"],
  ["bow_hip", "bow_knee"], ["bow_knee", "bow_ankle"], ["draw_hip", "draw_knee"], ["draw_knee", "draw_ankle"]];

export const blank = (clip, fps = 30, duration = null) => ({
  schema: "racm.labels.v1", clip, athlete: "", date: "", camera_angle: "", capture_fps: null, playback_fps: fps, duration_s: duration,
  phases: PHASES.map((p) => ({ key: p.key, name: p.key, start_s: null, start_frame: null, source: null, confidence: null })),
  release_s: null, verdict: null, faults: [], notes: "", labelled_by: "", labelled_at: null, hints: { motion_analysed: false, suggested: false },
  points: {}, drawings: [],
});

// A body point on frame f: the mark itself, else a straight line between the nearest marks up to `gap` frames apart
// (kind "i", drawn faded), else nothing. Keep gap short (a quarter second): a line across a fast release leaves the arm.
export function ptAt(points, k, f, gap = 8) {
  const m = points?.[k];
  if (!m) return null;
  if (m[f]) return m[f];
  let a = null, b = null;
  for (const s in m) { const i = +s; if (i < f && (a == null || i > a)) a = i; if (i > f && (b == null || i < b)) b = i; }
  if (a != null && b != null && b - a <= gap) { const u = (f - a) / (b - a), A = m[a], B = m[b]; return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, "i"]; }
  return null;
}

// The path of one point through the clip, as stretches of [x, y]; a longer hole starts a new stretch.
export function pathOf(points, k, last, gap = 8) {
  const out = [];
  let run = null;
  for (let f = 0; f <= last; f++) {
    const q = ptAt(points, k, f, gap);
    if (!q) { run = null; continue; }
    if (!run) out.push((run = []));
    run.push([q[0], q[1]]);
  }
  return out;
}

export const phaseAt = (phases, t) => {
  let k = -1;
  phases.forEach((p, i) => { if (p.start_s != null && p.start_s <= t + 1e-6 && (k < 0 || p.start_s >= phases[k].start_s)) k = i; });
  return k;
};
// Phases keep their order: each starts at least one frame after the one before it.
export const enforceOrder = (phases, fps) => {
  let last = -1;
  for (const p of phases) {
    if (p.start_frame == null) continue;
    if (p.start_frame <= last) { p.start_frame = last + 1; p.start_s = +(p.start_frame / fps).toFixed(4); }
    last = p.start_frame;
  }
  return phases;
};

// Writes suggested phase starts (frames) over the machine's earlier ones; the coach's own marks stay.
export const applySuggested = (phases, sugg, conf, fps) => {
  for (const p of phases) {
    if (p.source && p.source !== "auto") continue;
    const i = sugg[p.key];
    Object.assign(p, i == null ? { start_s: null, start_frame: null, source: null, confidence: null } : { start_frame: i, start_s: +(i / fps).toFixed(4), source: "auto", confidence: conf[p.key] });
  }
  return enforceOrder(phases, fps);
};

// A new tracking run replaces the last one's points entirely (mixing two runs flickers); the coach's own marks stay.
export const mergeTracked = (points, out) => {
  for (const k in points) for (const f in points[k]) if (points[k][f][2] !== "m") delete points[k][f];
  for (const k in out) { const m = (points[k] ||= {}); for (const f in out[k]) if (m[f]?.[2] !== "m") m[f] = out[k][f]; }
  return points;
};

// How much moved between two grey frames (W×H), allowing the camera to shake by up to 2 pixels either way.
export function motionScore(prev, g, W, H) {
  let best = Infinity; const B = 3;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    let s = 0;
    for (let y = B; y < H - B; y++) { const r = y * W, rp = (y + dy) * W; for (let x = B; x < W - B; x++) { const v = Math.abs(g[r + x] - prev[rp + x + dx]); if (v > 8) s += v; } }
    if (s < best) best = s;
  }
  return best / ((W - 2 * B) * (H - 2 * B));
}
// Frames the reading skipped are filled in a straight line, then a 3-frame average, scaled to 0–1.
export function finishMotion(raw, fps) {
  const n = raw.length, v = Float32Array.from(raw);
  let last = -1;
  for (let i = 0; i < n; i++) if (!Number.isNaN(v[i])) {
    if (last >= 0) for (let k = last + 1; k < i; k++) v[k] = v[last] + (v[i] - v[last]) * (k - last) / (i - last);
    else for (let k = 0; k < i; k++) v[k] = v[i];
    last = i;
  }
  for (let k = last + 1; k < n; k++) v[k] = last >= 0 ? v[last] : 0;
  const sm = Array.from(v, (x, i) => ((v[i - 1] ?? x) + x + (v[i + 1] ?? x)) / 3), mx = Math.max(...sm) || 1;
  return { fps, values: sm.map((x) => +(x / mx).toFixed(4)) };
}

// Follow points: the AI says how each body part moves after frame f0, and the coach's mark keeps its own offset from
// it, so a point can't wander off the body. The AI names the bow and draw sides for itself and can disagree with the
// coach: the sides are swapped only when all the marks together clearly say so, since at set-up the two hands touch.
// A later mark of the coach's sets the offset again from there. Returns the keys the AI couldn't see near the mark on
// f0, left as they are. draw_hand moves with the wrist where the AI gives no hand.
export function followBody(points, pose, keys, f0) {
  const missed = [], in01 = (v) => +Math.min(1, Math.max(0, v)).toFixed(5);
  const twin = (k) => k.replace(/^(bow|draw)_/, (_, s) => (s === "bow" ? "draw_" : "bow_"));
  const track = (k) => pose[k] || pose[k.replace("_hand", "_wrist")];
  const far = (k, p) => (p?.[f0] ? Math.hypot(p[f0][0] - points[k][f0][0], p[f0][1] - points[k][f0][1]) : Infinity);
  let same = 0, other = 0;
  for (const k of keys) {
    const a = far(k, track(k)), b = far(k, track(twin(k)));
    if (twin(k) !== k && a < Infinity && b < Infinity) { same += a; other += b; }
  }
  const swapped = other < same / 2;
  for (const k of keys) {
    const m = points[k], p = track(swapped ? twin(k) : k);
    if (!(far(k, p) < 0.12)) { missed.push(k); continue; }
    let dx = m[f0][0] - p[f0][0], dy = m[f0][1] - p[f0][1];
    const seen = Object.keys(p).map(Number).filter((f) => f > f0).sort((a, b) => a - b), end = seen.at(-1) ?? f0;
    for (const f in m) if (+f > f0 && +f <= end && m[f][2] !== "m") delete m[f]; // an earlier run's guesses
    for (const f of seen) {
      if (m[f]) { dx = m[f][0] - p[f][0]; dy = m[f][1] - p[f][1]; }
      else m[f] = [in01(p[f][0] + dx), in01(p[f][1] + dy), p[f][2] === "i" ? "i" : "f"];
    }
  }
  return missed;
}

// A clip that begins at full draw (a close-up, or filming started late) has no raise or draw to find. Its one sign is a
// single change that stands far out from everything before it: the release. change: how different the picture is just
// before and just after each frame.
// shortcut: judged from the picture alone, so a very still full shot could read as held; "Clip starts at" overrides it.
function heldRelease(values, change, f) {
  const k = Math.round(f / 3), mid = change.slice(k, -k);
  if (mid.length < f) return null;
  const top = Math.max(...mid), at = mid.indexOf(top) + k, med = [...mid].sort((a, b) => a - b)[mid.length >> 1];
  if (at < 2 * f || Math.max(...change.slice(0, at - f)) >= 0.55 * top || med >= 0.2 * top) return null;
  const from = Math.max(0, at - 2 * k), near = values.slice(from, at + k), half = Math.max(...near) / 2;
  return from + near.findIndex((x) => x >= half); // where the burst of movement starts, not where it is fastest
}

// Phase starts from motion alone: the longest still stretch (0.4 s or more) is the hold, the release ends it, and the
// moving stretches before it are the draw and the raise. Returns { sugg, conf } in frames, or null with no clear hold.
export function suggestPhases(values, f, change, start = "stance") {
  const n = values.length;
  const held = change && start !== "draw" ? heldRelease(values, change, f) : null;
  if (held != null) return { held: true, sugg: { ...(start === "anchor" && { anchor: 0 }), hold: 0, release: held, follow: Math.min(n - 1, held + Math.max(2, Math.round(0.08 * f))) }, conf: { ...(start === "anchor" && { anchor: 0.3 }), hold: 0.3, release: 0.7, follow: 0.5 } };
  const v = values.map((_, i) => { const w = values.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b); return w[w.length >> 1]; });
  const srt = [...v].sort((a, b) => a - b), lo = srt[Math.floor(n * 0.1)], hi = srt[Math.floor(n * 0.9)], thr = lo + 0.18 * (hi - lo);
  const quiet = (i) => v[i] < thr;
  const runs = []; let s = -1;
  for (let i = 0; i <= n; i++) { if (i < n && quiet(i)) { if (s < 0) s = i; } else if (s >= 0) { runs.push([s, i - 1]); s = -1; } }
  const hold = runs.filter((r) => r[1] - r[0] >= 0.4 * f && r[1] < n - 2).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
  if (!hold) return null;
  const rel = Math.min(n - 1, hold[1] + 1), h0 = hold[0], sugg = { release: rel }, conf = { release: 0.8 };
  sugg.follow = Math.min(n - 1, rel + Math.max(2, Math.round(0.08 * f))); conf.follow = 0.55;
  if (h0 <= 2) { sugg.hold = 0; conf.hold = 0.3; return { sugg, conf }; }
  sugg.anchor = h0; conf.anchor = 0.55;
  sugg.hold = Math.min(rel - 1, h0 + Math.max(2, Math.min(Math.round(0.3 * f), Math.round((rel - h0) / 3)))); conf.hold = 0.35;
  let i = h0 - 1; while (i > 0 && !quiet(i)) i--; sugg.draw = i + 1; conf.draw = 0.45;
  let j = i; while (j > 0 && quiet(j)) j--;
  if (j > 0) {
    let k = j; while (k > 0 && !quiet(k)) k--; sugg.raise = k + 1; conf.raise = 0.4;
    if (k > 0) { sugg.stance = 0; conf.stance = 0.5; sugg.hook = Math.max(0, Math.round(k * 0.6)); conf.hook = 0.2; }
  }
  return { sugg, conf };
}

// ---- touch ----
export const HOLD_MS = 320;      // press this long without moving to pick something up
export const SLOP = 10;          // px a finger may wander and still be a press or a tap
// A quick flick downward from the thing pressed: at least 60 px, mostly down, within 700 ms. Nothing else deletes.
export const isSwipeDown = ({ dx, dy, ms }) => dy >= 60 && dy > 2 * Math.abs(dx) && ms <= 700;

// The body point nearest (x, y) on screen within r px. P: { key: [x, y] } in screen px.
export const hitPoint = (P, x, y, r) => {
  let best = null, bd = r;
  for (const k in P) { const d = Math.hypot(P[k][0] - x, P[k][1] - y); if (d <= bd) { bd = d; best = k; } }
  return best;
};
// Distance from (x, y) to the segment a–b.
const toSegment = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, u = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - (ax + u * dx), y - (ay + u * dy));
};
// The drawing under (x, y), topmost first, within r px. Shapes are in 0–1; w, h turn them into screen px.
export const hitShape = (shapes, x, y, r, w, h) => {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i], P = s.p.map(([px, py]) => [px * w, py * h]);
    if (s.t === "circle" && P[1]) { if (Math.abs(Math.hypot(x - P[0][0], y - P[0][1]) - Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1])) <= r) return i; continue; }
    for (let j = 1; j < P.length; j++) if (toSegment(x, y, P[j - 1], P[j]) <= r) return i;
    if (P.length === 1 && Math.hypot(x - P[0][0], y - P[0][1]) <= r) return i;
  }
  return -1;
};
export const moveShape = (s, dx, dy) => ({ ...s, p: s.p.map(([x, y]) => [+(x + dx).toFixed(4), +(y + dy).toFixed(4)]) });
