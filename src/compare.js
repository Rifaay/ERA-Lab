// Compare shots: the logic behind lining two clips up at their release. No screen in it, so it can be tested.
// A "side" is { rel, dur }: the release time and the length of one clip, in seconds.
import { shape } from "./review/learn.js";
import { slowOf } from "./review/labels.js";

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

// Hold and draw time of two clips, and how far apart they are (b minus a). A value either clip lacks stays null.
export function timingRow(a, b) {
  const x = shape(phasesOf(a), slowOf(a.labels)), y = shape(phasesOf(b), slowOf(b.labels));
  const diff = (k) => (x[k] != null && y[k] != null ? +(y[k] - x[k]).toFixed(3) : null);
  return { a: x, b: y, diff: { hold: diff("hold"), draw: diff("draw") } };
}
