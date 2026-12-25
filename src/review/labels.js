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
  const m = points?.[k], ok = (q) => q && q[2] !== "i"; // "i" saved by earlier versions were low-confidence guesses
  if (!m) return null;
  if (ok(m[f])) return m[f];
  let a = null, b = null;
  for (const s in m) { const i = +s; if (!ok(m[s])) continue; if (i < f && (a == null || i > a)) a = i; if (i > f && (b == null || i < b)) b = i; }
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

// How many times slower than life a clip plays (a phone's slow motion): 1 for an ordinary clip.
export const slowOf = (labels) => Math.max(1, Math.round((labels?.capture_fps || 0) / (labels?.playback_fps || 30)));

export const phaseAt = (phases, t) => {
  let k = -1;
  phases.forEach((p, i) => { if (p.start_s != null && p.start_s <= t + 1e-6 && (k < 0 || p.start_s >= phases[k].start_s)) k = i; });
  return k;
};
// How far a phase's place can be believed: the coach's own over one read off the tracked body, over a guess.
const trust = (p) => (p.source !== "auto" ? 2 : fromTracked(p) ? 1 : 0);
// Phases keep their order: each starts at least one frame after the one before it. An earlier phase that is believed
// less gives way, and goes back to unmarked; between equals the later one moves on.
export const enforceOrder = (phases, fps) => {
  phases.forEach((p, i) => {
    if (p.start_frame == null) return;
    for (const q of phases.slice(0, i)) if (q.start_frame >= p.start_frame && trust(q) < trust(p)) Object.assign(q, { start_s: null, start_frame: null, source: null, confidence: null, body: false });
    const last = Math.max(-1, ...phases.slice(0, i).map((q) => q.start_frame ?? -1));
    if (p.start_frame <= last) { p.start_frame = last + 1; p.start_s = +(p.start_frame / fps).toFixed(4); }
  });
  return phases;
};

// Writes suggested phase starts (frames) over the machine's earlier ones; the coach's own marks stay.
export const applySuggested = (phases, sugg, conf, fps) => {
  for (const p of phases) {
    if (p.source && p.source !== "auto") continue;
    const i = sugg[p.key];
    Object.assign(p, i == null ? { start_s: null, start_frame: null, source: null, confidence: null, body: false } : { start_frame: i, start_s: +(i / fps).toFixed(4), source: "auto", confidence: conf[p.key], body: false });
  }
  return enforceOrder(phases, fps);
};

// Motion alone can put the raise, draw or anchor seconds out, so no time is measured from them until the tracked body
// or the coach has placed them. The release is heard and seen well enough.
// Clips saved before the body flag are told by fromBody's confidence, which motion never gives.
export const fromTracked = (p) => p.body ?? p.confidence === 0.6;
export const measured = (phases) => (phases || []).filter((p) => !(p.source === "auto" && !fromTracked(p) && ["raise", "draw", "anchor"].includes(p.key)));

// Draw and anchor read off the tracked body, side on: the draw starts where the two hands begin to come apart, the
// anchor where the draw hand settles by the head. Motion alone only guesses these. Only the app's own marks move.
// ar: picture width / height; rate: frames in a second of real time.
const NEAR = 0.06; // of the distance between the hands at full draw
export function fromBody(phases, points, ar, fps, rate = fps) {
  const get = (key) => phases.find((p) => p.key === key), rel = get("release")?.start_frame;
  if (rel == null) return false;
  const gap = Math.max(2, Math.round(fps / 4)); // the same hole the charts and movement numbers fill
  const pair = (a, b, f) => { const p = ptAt(points, a, f, gap), q = ptAt(points, b, f, gap); return p && q ? [(p[0] - q[0]) * ar, p[1] - q[1]] : null; };
  const sep = (f) => { const d = pair("draw_wrist", "bow_wrist", f); return d && Math.hypot(d[0], d[1]); }, hand = (f) => pair("draw_wrist", "head", f);
  // what a number usually is over the last half second of the hold
  const usual = (fn) => { const xs = []; for (let f = rel - Math.round(rate / 2); f < rel; f++) { const v = fn(f); if (v != null) xs.push(v); } return xs.length >= rate / 4 ? xs.sort((a, b) => a - b)[xs.length >> 1] : null; };
  const full = usual(sep), home = [0, 1].map((i) => usual((f) => hand(f)?.[i]));
  if (!full || home[0] == null) return false;
  // back from f while it holds, one frame at a time; a point lost for over 0.6 s ends the stretch (the hand crosses the face)
  const back = (f, holds) => {
    let last = f;
    for (let k = f - 1, lost = 0; k >= 0 && lost <= 0.6 * rate; k--) { const ok = holds(k); if (ok == null) lost++; else if (ok) { last = k; lost = 0; } else break; }
    return last;
  };
  // the hand where it stays by the head until the release, and the hands all but fully apart: on its way there it only passes
  const anchor = back(rel, (f) => { const h = hand(f), d = sep(f); return h && d != null ? Math.hypot(h[0] - home[0], h[1] - home[1]) <= NEAR * full && d >= 0.9 * full : null; });
  if (anchor >= rel) return false;
  let low = Infinity;
  for (let f = Math.max(0, anchor - 4 * rate); f < anchor; f++) low = Math.min(low, sep(Math.round(f)) ?? Infinity);
  if (!(full - low > 0.3 * full)) return false; // the hands never came apart here: not a draw
  const draw = back(anchor, (f) => { const d = sep(f); return d == null ? null : d > low + 0.25 * (full - low); });
  if (draw >= anchor) return false;
  const set = (p, f) => { if (p && (!p.source || p.source === "auto")) Object.assign(p, { start_frame: f, start_s: +(f / fps).toFixed(4), source: "auto", confidence: 0.6, body: true }); };
  set(get("draw"), draw); set(get("anchor"), anchor);
  const hold = get("hold");
  if (hold && (hold.start_frame == null || (hold.source === "auto" && hold.start_frame <= get("anchor").start_frame))) set(hold, anchor + Math.max(1, Math.min(Math.round(0.3 * rate), Math.round((rel - anchor) / 3))));
  enforceOrder(phases, fps);
  return true;
}

// A new tracking run replaces the last one's points entirely (mixing two runs flickers); the coach's own marks stay.
// parts: the stretches [[from, to), ...] this run read, when it was not the whole clip; points outside them stay too.
export const mergeTracked = (points, out, parts) => {
  const read = (f) => !parts || parts.some(([a, b]) => f >= a && f < b);
  for (const k in points) for (const f in points[k]) if (points[k][f][2] !== "m" && read(+f)) delete points[k][f];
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

// Where the camera stood, guessed from the body on frames from..to-1 (just before the release): "side" (the draw seen in
// profile), "line" (along the shooting line), "close" (upper body filling the picture), or null when unclear. The coach
// confirms it. ar: picture width / height. The bow arm shrinks when seen end-on; the torso (or neck) stays.
// shortcut: "line" has been tested on made-up points only, no such clip to hand; tune it with the first real one.
export const VIEWS = ["side", "line", "close", "other"]; // other: overhead or odd angles, never guessed; nothing is measured there
export function viewOf(points, ar, from, to) {
  const arm = [], torso = [], neck = [], wide = [];
  const d = (a, b) => Math.hypot((a[0] - b[0]) * ar, a[1] - b[1]);
  const med = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1] : null);
  for (let f = from; f < to; f++) {
    const [h, s, e, w, o, hip, hip2] = ["head", "bow_shoulder", "bow_elbow", "bow_wrist", "draw_shoulder", "bow_hip", "draw_hip"].map((k) => points[k]?.[f]);
    if (s && e && w) arm.push(d(s, e) + d(e, w));
    const low = [hip, hip2].find((q) => q && q[2] !== "i"); // a hip the tracker is unsure of is often a guess off the picture
    if (s && low) torso.push(d(s, low));
    if (s && o) { wide.push(d(s, o)); if (h) neck.push(Math.abs((s[1] + o[1]) / 2 - h[1])); }
  }
  if (med(wide) / Math.min(1, ar) > 0.45) return "close"; // of the shorter side, so a portrait clip reads too
  const scale = med(torso) || 2.6 * (med(neck) || 0);
  if (!arm.length || !scale) return null;
  const r = med(arm) / scale;
  return r > 0.75 ? "side" : r < 0.5 ? "line" : null;
}

// Follow points: which path of the AI's belongs to each point the coach has on frame f0. The AI names the bow and draw
// sides for itself and can disagree with the coach: the sides are swapped only when all the marks together clearly say
// so, since at set-up the two hands touch. Returns { paths, missed }: the AI's own path from f0 on for each point, and
// the keys it couldn't see near the mark. draw_hand moves with the wrist where the AI gives no hand. The coach's offset
// from the path is added by steer (markers.js), the one place that adds offsets.
export function followBody(points, pose, keys, f0) {
  const missed = [], paths = {};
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
    const p = track(swapped ? twin(k) : k);
    if (!(far(k, p) < 0.12)) missed.push(k);
    else paths[k] = Object.fromEntries(Object.entries(p).filter(([f]) => +f >= f0));
  }
  return { paths, missed };
}

// A clip that begins at full draw (a close-up, or filming started late) has no raise or draw to find. Its one sign is a
// single change that stands far out from everything before it: the release. change: how different the picture is just
// before and just after each frame. Nobody holds full draw past 25 s: a change after that is the camera being put down.
// shortcut: judged from the picture alone, so a very still full shot could read as held; "Clip starts at" overrides it.
function heldRelease(values, change, f) {
  const k = Math.round(f / 3), mid = change.slice(k, -k);
  if (mid.length < f) return null;
  const top = Math.max(...mid), at = mid.indexOf(top) + k, med = [...mid].sort((a, b) => a - b)[mid.length >> 1];
  if (at < 2 * f || at > 25 * f || Math.max(...change.slice(0, at - f)) >= 0.55 * top || med >= 0.2 * top) return null;
  const from = Math.max(0, at - 2 * k), near = values.slice(from, at + k), half = Math.max(...near) / 2;
  return from + near.findIndex((x) => x >= half); // where the burst of movement starts, not where it is fastest
}

// Phase starts from motion alone: the longest still stretch (0.4 s or more) is the hold, the release ends it, and the
// moving stretches before it are the draw and the raise. Returns { sugg, conf } in frames, or null with no clear hold.
export function suggestPhases(values, f, change, start = "stance") {
  const n = values.length;
  const held = change && start !== "draw" ? heldRelease(values, change, f) : null;
  if (held != null) return { held: true, sugg: { ...(start === "anchor" && { anchor: 0 }), hold: 0, release: held, follow: Math.min(n - 1, held + Math.max(2, Math.round(0.08 * f))) }, conf: { ...(start === "anchor" && { anchor: 0.3 }), hold: 0.3, release: 0.7, follow: 0.5 } };
  const { v, quiet, runs } = quietRuns(values);
  const hold = runs.filter((r) => r[1] - r[0] >= 0.4 * f && r[1] < n - 2).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
  if (!hold) return null;
  // The aim loosens a moment before the string goes: the release is where the movement climbs fastest just after the hold.
  let up = hold[1];
  for (let i = up; i < Math.min(n - 1, hold[1] + 0.4 * f); i++) if (values[i + 1] - values[i - 1] > values[up + 1] - values[up - 1]) up = i;
  return around(v.length, quiet, f, [hold[0], up]);
}

// Movement smoothed over five frames, and the stretches where almost nothing moves.
function quietRuns(values) {
  const n = values.length;
  const v = values.map((_, i) => { const w = values.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b); return w[w.length >> 1]; });
  const srt = [...v].sort((a, b) => a - b), lo = srt[Math.floor(n * 0.1)], hi = srt[Math.floor(n * 0.9)], thr = lo + 0.18 * (hi - lo);
  const quiet = (i) => v[i] < thr;
  const runs = []; let s = -1;
  for (let i = 0; i <= n; i++) { if (i < n && quiet(i)) { if (s < 0) s = i; } else if (s >= 0) { runs.push([s, i - 1]); s = -1; } }
  return { v, quiet, runs };
}

// The phases round one hold, looking back no further than frame `from` (where this shot's part of the clip starts).
function around(n, quiet, f, hold, from = 0) {
  const rel = Math.min(n - 1, hold[1] + 1), h0 = hold[0], sugg = { release: rel }, conf = { release: 0.8 };
  sugg.follow = Math.min(n - 1, rel + Math.max(2, Math.round(0.08 * f))); conf.follow = 0.55;
  if (h0 <= from + 2) { sugg.hold = from; conf.hold = 0.3; return { sugg, conf }; }
  sugg.anchor = h0; conf.anchor = 0.55;
  sugg.hold = Math.min(rel - 1, h0 + Math.max(2, Math.min(Math.round(0.3 * f), Math.round((rel - h0) / 3)))); conf.hold = 0.35;
  let i = h0 - 1; while (i > from && !quiet(i)) i--; sugg.draw = i + 1; conf.draw = 0.45;
  let j = i; while (j > from && quiet(j)) j--;
  if (j > from) {
    let k = j; while (k > from && !quiet(k)) k--; sugg.raise = k + 1; conf.raise = 0.4;
    if (k > from) { sugg.stance = from; conf.stance = 0.5; sugg.hook = Math.max(from, Math.round(from + (k - from) * 0.6)); conf.hook = 0.2; }
  }
  return { sugg, conf };
}

// ---- several arrows in one clip ----
// The tracker's 33 points (MediaPipe numbering) at full draw: one arm straight and level, the other hand at the face.
// Confidence is not asked: a silhouette against the sky reads near zero and still lands in the right place.
export function fullDraw(p, ar) {
  if (!p) return false;
  const d = (a, b) => Math.hypot((a.x - b.x) * ar, a.y - b.y);
  return [[0, 1], [1, 0]].some(([s, o]) => {
    const S = p[11 + s], E = p[13 + s], W = p[15 + s], arm = d(S, E) + d(E, W);
    return arm > 0 && d(S, W) > 0.85 * arm && Math.abs(W.y - S.y) < 0.7 * arm && d(p[15 + o], p[0]) < 0.75 * arm;
  });
}

// Gives the new shots the earlier run's phases wherever the release is within 3 s, so the coach's marks stay on their
// arrow. An arrow the coach marked that was not found again is kept. Returns lists of phases, in clip order.
export function arrowsFrom(old, shots, f) {
  const rel = (ph) => ph.find((p) => p.key === "release")?.start_s ?? ph.find((p) => p.start_s != null)?.start_s ?? null;
  const left = old.filter((ph) => rel(ph) != null);
  const made = shots.map((s) => {
    const t = s.sugg.release / f, i = left.findIndex((ph) => Math.abs(rel(ph) - t) < 3);
    const phases = i >= 0 ? left.splice(i, 1)[0] : blank("").phases;
    return applySuggested(phases, s.sugg, s.conf, f);
  });
  const marked = left.filter((ph) => ph.some((p) => p.source && p.source !== "auto"));
  return [...made, ...marked].sort((a, b) => rel(a) - rel(b));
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
