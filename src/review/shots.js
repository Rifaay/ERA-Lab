// Finds the arrows in a clip from the archer's body instead of from how much the picture changes, so a hand-held camera
// that moves doesn't hide a shot. First a few frames a second are looked at for a full draw (drawnRuns), then every
// frame around each full draw is read for the moment the string leaves (releaseIn).
// Poses are the tracker's 33 points as fractions of the picture; f: frames per second; ar: picture width / height.
import { fullDraw } from "./labels.js";
import { unswap } from "./pose.js";

const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const SHOULDER = 11, ELBOW = 13, WRIST = 15, NOSE = 0;

// Which frames to look at first: about five a second, three in a clip over half a minute, where the looking takes longest
// (three found every arrow in the clips this was tried on, but left less room for a look that misses).
export const sampleFrames = (n, f) => { const step = Math.max(1, Math.round(f / (n > 30 * f ? 3 : 5))); return Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step); };

// Stretches of full draw, [first, last] frames. at: the frames looked at; poses: what was seen on each. One or two missed
// looks don't end a stretch, and anything shorter than 0.8 s is a hand passing the face.
export function drawnRuns(at, poses, f, ar) {
  const runs = [];
  let cur = null;
  at.forEach((k, i) => {
    if (!fullDraw(poses[i], ar)) return;
    if (cur && k - cur[1] <= 0.7 * f) cur[1] = k; else runs.push((cur = [k, k]));
  });
  return runs.filter(([a, b]) => b - a >= 0.8 * f);
}

// The frames worth reading in full: each stretch with room for the raise before it and the follow-through after it.
export const windowsOf = (runs, f, n) => {
  const out = [];
  for (const [a, b] of runs) {
    const w = [Math.max(0, Math.round(a - 3.5 * f)), Math.min(n, Math.round(b + 1.5 * f))], last = out.at(-1);
    if (last && w[0] <= last[1]) last[1] = w[1]; else out.push(w);
  }
  return out;
};

// The frames to read of those windows. The raise and draw need about 15 a second. At full draw every frame, or every second
// one in a clip of 45 a second and more, and every frame round the end of it, where the string leaves.
export const framesOf = (windows, runs, f) => windows.flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i)).filter((k) => {
  const run = runs.find(([, z]) => k < z + 0.9 * f);
  if (run && k < run[0] - 0.3 * f) return k % Math.max(1, Math.round(f / 15)) === 0;
  return f < 45 || k % 2 === 0 || (run && k > run[1] - 0.6 * f);
});

// A single frame left out is halfway between its neighbours.
export const fillHalf = (poses) => poses.map((p, i) => {
  const a = poses[i - 1], b = poses[i + 1];
  return p || !a || !b ? p : a.map((q, j) => ({ x: (q.x + b[j].x) / 2, y: (q.y + b[j].y) / 2, visibility: Math.min(q.visibility, b[j].visibility) }));
});

// Every arrow found in the clip: the frame the string left, and whether the hand was seen letting go.
export const arrowsAt = (poses, runs, f, ar) => {
  const out = [];
  for (const r of runs) {
    const rel = releaseIn(poses, r, f, ar);
    if (rel != null && !(rel - out.at(-1)?.release < f)) out.push({ release: rel, sure: sawLetGo(poses, r, rel, f, ar) });
  }
  return out;
};

// Whether the drawing hand was really seen letting go at rel: seen through the hold, then further from the bow hand and
// not falling. A hand hidden behind the archer, coming down after the shot, or twitching at full draw jumps like a release.
// shortcut: set on 16 real arrows read by three trackers, where the wrong releases all came from one clip filmed from
// behind: seen 0.01 against 0.32 or more, open 1.04 against 1.07, fall 0.34 against 0.09. Check again on the next such clip.
const SEEN = 0.2, OPEN = 1.05, FALL = 0.2; // the tracker's sureness; of the hands' distance at full draw
function sawLetGo(poses, [from], rel, f, ar) {
  const q = unswap(poses.slice(from, Math.round(rel + 0.4 * f))), d = (p, i, j) => Math.hypot((p[i].x - p[j].x) * ar, p[i].y - p[j].y);
  const part = (a, b) => q.slice(Math.max(0, Math.round(rel - from + a * f)), Math.round(rel - from + b * f)).filter(Boolean);
  const held = part(-Infinity, 0), last = part(-0.6, -0.1), after = part(0.1, 0.4);
  if (!last.length || !after.length) return false;
  const h = WRIST + (held.reduce((t, p) => t + d(p, WRIST, NOSE) - d(p, WRIST + 1, NOSE), 0) > 0 ? 1 : 0); // the hand by the face
  const mid = (ps, fn) => median(ps.map(fn)), apart = (p) => d(p, WRIST, WRIST + 1), low = (p) => p[h].y - p[NOSE].y, full = mid(last, apart);
  return mid(held, (p) => p[h].visibility) >= SEEN && mid(after, apart) >= OPEN * full && mid(after, low) - mid(last, low) <= FALL * full;
}

// Whether a stretch of full draw began as a draw: just before it the drawing hand, raised, was with the bow hand for a
// moment, and then the hands came well apart. A wave, a stretch or an arm swing doesn't start this way.
// shortcut: the tracker sees a body, not a bow. Both hands raised slowly together, one to the chin and the other pointing,
// still pass as a draw, and so does a whole shot acted out. Telling those apart needs the bow to be seen.
// On real clips the hands stayed together 0.47 s or more before a shot and 0.2 s or less in arm swings; at full draw they
// were at least 0.94 of an arm apart, and 0.69 in a warm-up with both arms out in front. since: the end of the stretch before.
const RAISED = 0.6, TOGETHER = 0.85, STAY = 0.35, APART = 0.8; // of the arm, of the hands' full distance, seconds, of the arm
export function drewUp(poses, [from, to], f, ar, since = 0) {
  const d = (p, i, j) => Math.hypot((p[i].x - p[j].x) * ar, p[i].y - p[j].y);
  const held = poses.slice(from, (releaseIn(poses, [from, to], f, ar) ?? to) + 1).filter(Boolean); // a hand that has let go stands wider than it was held
  if (!held.length) return false;
  const arm = median(held.map((p) => Math.max(...[0, 1].map((s) => d(p, SHOULDER + s, ELBOW + s) + d(p, ELBOW + s, WRIST + s))))), full = median(held.map((p) => d(p, WRIST, WRIST + 1)));
  if (!(full >= APART * arm)) return false;
  let first = null, last = null;
  for (let k = Math.max(since, Math.round(from - 3.5 * f)); k < Math.min(poses.length, from + 0.5 * f); k++) {
    const p = poses[k];
    if (!p) continue;
    const s = d(p, WRIST, NOSE) < d(p, WRIST + 1, NOSE) ? 0 : 1; // the drawing hand is the one nearer the face
    if (p[WRIST + s].y - p[SHOULDER + s].y < RAISED * arm && d(p, WRIST, WRIST + 1) < TOGETHER * full) {
      first ??= k; last = k;
      if (k - first >= STAY * f) return true;
    } else if (last != null && k - last > 0.15 * f) first = last = null;
  }
  return false;
}

// What the body proves about the full draws seen. shots: arrows let go after a real draw. drew: the stretches that began
// as a draw. cut: something was let go from a full draw already there when the clip began, so the draw can't be checked;
// the coach's word that the clip starts at full draw (fromFull) stands in for it.
export function readShots(poses, runs, f, ar, fromFull = false) {
  const early = (r) => r === runs[0] && r[0] < 1.5 * f;
  const drew = runs.filter((r, i) => (fromFull && early(r)) || drewUp(poses, r, f, ar, runs[i - 1]?.[1])), shots = arrowsAt(poses, drew, f, ar);
  return { shots, drew, cut: runs.length > 0 && early(runs[0]) && !drew.includes(runs[0]) && releaseIn(poses, runs[0], f, ar) != null };
}

// Whether the arms could be seen on enough of the looks to say anything about them: both hands inside the picture.
export const armsSeen = (looked) => looked.filter((p) => p && [WRIST, WRIST + 1].every((i) => p[i].x > 0 && p[i].x < 1 && p[i].y > 0 && p[i].y < 1)).length >= 0.3 * looked.length;

// Filmed from above, the bow arm lies straight and points up the picture for the whole shot, and the drawing hand is hidden
// under the head: so the body says where each arrow is, and how much the picture moves says when it left.
const overhead = (p, ar) => !!p && [0, 1].some((s) => {
  const S = p[SHOULDER + s], E = p[ELBOW + s], W = p[WRIST + s], d = (a, b) => Math.hypot((a.x - b.x) * ar, a.y - b.y), arm = d(S, E) + d(E, W);
  return arm > 0 && d(S, W) > 0.95 * arm && S.y - W.y > 0.9 * arm;
});
// Stretches with the bow arm up, [first, last] frames. The arm is lost for a second or two in between.
export function overheadRuns(at, poses, f, ar) {
  const runs = [];
  at.forEach((k, i) => { if (overhead(poses[i], ar)) { const cur = runs.at(-1); if (cur && k - cur[1] <= 2.5 * f) cur[1] = k; else runs.push([k, k]); } });
  return runs.filter(([a, b]) => b - a >= 1.5 * f);
}
// The release in each of them: the sharpest burst of movement straight after a still half second. values: movement, frame
// by frame, 0-1. A camera that follows the arrow or shakes gives none: a wrong mark is worse than no mark.
export const overheadShots = (values, runs, f) => {
  const out = [], mean = (a, b) => { let t = 0; for (let k = a; k < b; k++) t += values[k]; return t / (b - a); }, still = Math.round(0.5 * f), burst = Math.round(0.2 * f);
  for (const [a, b] of runs) {
    let best = null;
    for (let k = Math.max(still, Math.round(a + f)); k < Math.min(values.length - burst, b + f); k++) {
      const was = mean(k - still, k), now = mean(k, k + burst);
      if (was <= 0.045 && now - was >= 0.05 && now >= 4 * was && !(now - was <= best?.by)) best = { k, by: now - was };
    }
    if (best) out.push({ release: best.k });
  }
  return out;
};

// Whether every full draw was plainly brought down: within a second of its end both hands are seen, well inside where they
// stood. Hands that can't be seen prove nothing.
export const cameDown = (poses, runs, f, ar) => runs.length > 0 && runs.every(([from, to]) => {
  const apart = (p, sure) => (p && p[WRIST].visibility >= sure && p[WRIST + 1].visibility >= sure ? Math.hypot((p[WRIST].x - p[WRIST + 1].x) * ar, p[WRIST].y - p[WRIST + 1].y) : null);
  const held = poses.slice(from, to).map((p) => apart(p, 0.2)).filter((d) => d != null), after = poses.slice(to, Math.round(to + f)).map((p) => apart(p, 0.4)).filter((d) => d != null);
  return held.length >= 0.5 * f && after.filter((d) => d < 0.65 * median(held)).length >= 0.15 * f;
});

// The frame the string leaves in one stretch, or null when nothing was let go (a let-down, or the coach talking at full
// draw). After a calm hold the drawing elbow and hand jump together; the camera's own movement cancels out, because each
// is measured from the archer's shoulder and head. poses: one per frame of the clip, null where not read.
export function releaseIn(poses, [from, to], f, ar) {
  const a = Math.max(0, from), b = Math.min(poses.length - 1, Math.round(to + 0.6 * f));
  const seen = unswap(poses.slice(a, b + 1)), any = seen.filter(Boolean);
  if (any.length < 0.8 * f) return null;
  const d = (p, i, j) => Math.hypot((p[i].x - p[j].x) * ar, p[i].y - p[j].y);
  const s = any.reduce((t, p) => t + d(p, WRIST, NOSE) - d(p, WRIST + 1, NOSE), 0) > 0 ? 1 : 0; // the drawing side: its wrist stays by the face
  const bow = 1 - s, arm = median(any.map((p) => d(p, SHOULDER + bow, ELBOW + bow) + d(p, ELBOW + bow, WRIST + bow)));
  const apart = seen.map((p) => (p ? d(p, WRIST, WRIST + 1) : null)), full = median(apart.filter((x) => x != null));
  // elbow from its shoulder, hand from the head: four numbers a frame, in arm lengths
  const at = seen.map((p) => p && [(p[ELBOW + s].x - p[SHOULDER + s].x) * ar, p[ELBOW + s].y - p[SHOULDER + s].y, (p[WRIST + s].x - p[NOSE].x) * ar, p[WRIST + s].y - p[NOSE].y].map((x) => x / arm));
  const gone = (x, y) => (x && y ? Math.hypot(x[0] - y[0], x[1] - y[1]) + Math.hypot(x[2] - y[2], x[3] - y[3]) : 0);
  const w = Math.max(1, Math.round(0.07 * f)), jump = at.map((_, i) => gone(at[i - w], at[i + w]));
  const calm = Math.round(0.5 * f), found = [];
  for (let i = calm + w; i < jump.length; i++) {
    if (jump[i] < JUMP || jump[i] < Math.max(...jump.slice(i + 1, i + 1 + w))) continue; // the top of a jump
    const before = jump.slice(i - 2 * w - calm, i - 2 * w); // the hold just before it
    if (before.length < calm / 2 || median(before) > 0.5 * JUMP || Math.max(...before) > 0.9 * jump[i]) continue;
    const was = apart[i - 2 * w], now = apart[i + w];
    if (!(was >= 0.8 * full)) continue; // the hands still coming apart: the start of the draw
    if (!(now >= 0.98 * was)) continue; // the hand flies back when it lets go; coming down, the hands close in
    // back to where the jump began, the first tenth of the way from the hold to the far side
    const rest = [0, 1, 2, 3].map((k) => median(at.slice(i - 4 * w, i - 2 * w).filter(Boolean).map((v) => v[k])));
    const way = gone(rest, at[i + w]);
    let r = i + w;
    while (r > i - 3 * w && gone(rest, at[r - 1]) > 0.1 * way) r--;
    found.push([a + r, jump[i]]);
  }
  // a joint leaving the picture jumps a little: the first strong one
  const top = Math.max(...found.map((x) => x[1]));
  return found.find((x) => x[1] >= 0.7 * top)?.[0] ?? null;
}
const JUMP = 0.18; // of the bow arm's length in 0.14 s; the largest wobble at full draw on real clips was 0.10
