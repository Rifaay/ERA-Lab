// Compare shots: the logic behind lining two clips up at their release. No screen in it, so it can be tested.
// A "side" is { rel, dur }: the release time and the length of one clip, in seconds.
import { shape } from "./review/learn.js";
import { measured, fromTracked, slowOf, ptAt } from "./review/labels.js";
import { MEASURES } from "./review/form.js";

const REACH_BEFORE = 2, REACH_AFTER = 1; // how far the scrubber reaches either side of the release, in seconds
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

// The phases the Labeller saved on a clip, as { key: seconds }.
export const phasesOf = (clip) => Object.fromEntries((clip?.labels?.phases || []).filter((p) => num(p.start_s) != null).map((p) => [p.key, p.start_s]));

// Where a clip's release is, and how fast it plays; null when the clip has no marked release (never opened in Analyse).
export function releaseOf(clip) {
  const t = num(phasesOf(clip).release);
  return t == null ? null : { t, fps: num(clip.labels.playback_fps) || 30 };
}

// A clip as a side, or null with no release or no length.
export function sideOf(clip) {
  const r = releaseOf(clip), dur = num(clip?.durationS) ?? num(clip?.labels?.duration_s);
  return r && dur ? { rel: r.t, dur, fps: r.fps, slow: slowOf(clip.labels) } : null;
}

// The shared time, in seconds from the release, the scrubber covers: as far as the clips reach, never more than 2 s
// before and 1 s after. A clip that runs out holds its last frame, so the longer one decides how far it goes.
export const span = (a, b) => [
  Math.max(-REACH_BEFORE, -Math.max(a.rel / (a.slow || 1), b.rel / (b.slow || 1))),
  Math.min(REACH_AFTER, Math.max((a.dur - a.rel) / (a.slow || 1), (b.dur - b.rel) / (b.slow || 1))),
];

// Shared time s → where each clip is, held inside its own length.
export const positions = (s, a, b) => [clamp(a.rel + s * (a.slow || 1), 0, a.dur), clamp(b.rel + s * (b.slow || 1), 0, b.dur)];

const opposite = { good: "fault", fault: "good" };

// The clips the coach can pick to compare with `current`: one archer's, newest first, never the open clip and never a
// free clip (it may show a child). `ready` is false without a marked release. The first ready clip whose verdict is the
// opposite of the open clip's is the suggestion. reviews: { clipId: review }.
export function pickList({ clips, reviews, current, archerId }) {
  const want = opposite[reviews[current]?.verdict];
  const rows = clips
    .filter((c) => c.id !== current && !c.free && c.athleteId === archerId)
    .sort((x, y) => y.recordedAt - x.recordedAt)
    .map((c) => ({ id: c.id, recordedAt: c.recordedAt, ready: releaseOf(c) != null, verdict: reviews[c.id]?.verdict || null, faults: reviews[c.id]?.faults || [], shot: reviews[c.id]?.shot || null }));
  const hit = rows.find((r) => r.ready && want && r.verdict === want);
  return rows.map((r) => ({ ...r, suggested: r === hit })).sort((x, y) => Number(y.suggested) - Number(x.suggested));
}

// Head and bow shoulder at the release, as fractions of the picture; null without both.
export function marksAt(clip) {
  const r = releaseOf(clip);
  if (!r || ["close", "other"].includes(clip.labels.camera_angle)) return null; // close-up points aren't trusted, or shown
  const f = Math.round(r.t * r.fps), gap = Math.max(2, Math.round(r.fps / 4));
  const h = ptAt(clip.labels.points, "head", f, gap), s = ptAt(clip.labels.points, "bow_shoulder", f, gap);
  return h && s ? [[h[0], h[1]], [s[0], s[1]]] : null;
}

// Laying picture b over picture a: the scale and shift, in px of a shared box, that put b's head and bow shoulder on a's.
// box: [w, h]; ar: each picture's width / height, shown whole and centred. a, b: marksAt, or null to leave b as it is.
export function overlayFit(a, b, box, arA, arB) {
  if (!a || !b) return { s: 1, x: 0, y: 0, lined: false };
  const place = (ar) => { const w = Math.min(box[0], box[1] * ar), h = w / ar; return ([u, v]) => [(box[0] - w) / 2 + u * w, (box[1] - h) / 2 + v * h]; };
  const [a1, a2] = a.map(place(arA)), [b1, b2] = b.map(place(arB));
  const s = clamp(Math.hypot(a2[0] - a1[0], a2[1] - a1[1]) / (Math.hypot(b2[0] - b1[0], b2[1] - b1[1]) || 1), 0.25, 4);
  return { s, x: a1[0] - s * b1[0], y: a1[1] - s * b1[1], lined: true };
}

// Hold and draw time of two clips, and how far apart they are (b minus a). A value either clip lacks stays null.
export function timingRow(a, b) {
  const side = (c) => shape(phasesOf({ labels: { phases: measured(c.labels?.phases) } }), slowOf(c.labels));
  const x = side(a), y = side(b);
  const diff = (k) => (x[k] != null && y[k] != null ? +(y[k] - x[k]).toFixed(3) : null);
  return { a: x, b: y, diff: { hold: diff("hold"), draw: diff("draw") } };
}

// The form of the two arrows on screen, measure by measure: [{ key, a, b, diff, clear }], clear when the difference is more
// than a camera's error. Only for one archer read twice by the same tracker; otherwise empty. reviews: { clipId: review }.
export function formRows(a, b, reviews) {
  const ra = reviews[a.id], rb = reviews[b.id];
  if (!a.athleteId || a.athleteId !== b.athleteId || !ra || !rb || (ra.engine || "") !== (rb.engine || "")) return [];
  const of = (clip, r) => { const t = releaseOf(clip)?.t; return (r.forms || []).find((f) => Math.abs(f.at - t) < 0.05); };
  const x = of(a, ra), y = of(b, rb);
  return x && y ? MEASURES.filter((m) => m.group !== "time" && x[m.key] != null && y[m.key] != null)
    .map((m) => { const diff = +(y[m.key] - x[m.key]).toFixed(1); return { key: m.key, a: x[m.key], b: y[m.key], diff, clear: Math.abs(diff) > m.noise }; }) : [];
}

// Whether a time rests on a mark neither the coach placed nor the body showed.
export const isGuess = (clip, keys) => !!clip.labels?.phases?.some((p) => keys.includes(p.key) && p.source === "auto" && !fromTracked(p));
