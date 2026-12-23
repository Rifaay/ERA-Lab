// The coach's corrections laid over the tracker's points. A plain function, tested in Node (markers.test.js).

const AGREE = 0.02; // of the picture: the tracker is back on the corrected path

// points: { key: { frame: [x, y, kind] } } as shown, of which only the coach's marks (kind "m") are read; tracked: the
// same shape, the tracker's own output, never changed. Returns the points to show. A correction is carried forward as an
// offset from the tracker's path; between two marks it blends from one offset to the next; after the last one it lasts
// until the tracker jumps onto the corrected path by itself, then fades out over a fifth of a second.
export function steer(points, tracked, fps) {
  const out = {};
  for (const k of new Set([...Object.keys(points), ...Object.keys(tracked || {})])) {
    const raw = tracked?.[k] || {}, marks = Object.entries(points[k] || {}).filter(([, q]) => q[2] === "m").map(([f, q]) => [+f, q]);
    const m = (out[k] = { ...raw });
    if (marks.length) {
      const frames = Object.keys(raw).map(Number).sort((a, b) => a - b);
      marks.sort((a, b) => a[0] - b[0]);
      // how far each mark is from where the tracker had the point, on that frame or one right beside it
      const off = marks.map(([f, q]) => {
        const g = frames.reduce((n, i) => (n == null || Math.abs(i - f) < Math.abs(n - f) ? i : n), null);
        return g != null && Math.abs(g - f) <= fps / 4 ? [q[0] - raw[g][0], q[1] - raw[g][1]] : null;
      });
      let i = -1, prev = null, fading = null;
      for (const f of frames) {
        while (i + 1 < marks.length && marks[i + 1][0] <= f) { i++; prev = null; fading = null; }
        if (i < 0 || !off[i]) continue;
        const next = off[i + 1], u = next ? (f - marks[i][0]) / (marks[i + 1][0] - marks[i][0]) : 0;
        let dx = off[i][0] + (next ? (next[0] - off[i][0]) * u : 0), dy = off[i][1] + (next ? (next[1] - off[i][1]) * u : 0);
        if (!next) {
          if (fading == null && prev && Math.hypot(dx, dy) > 2 * AGREE && Math.hypot(raw[f][0] - prev[0] - dx, raw[f][1] - prev[1] - dy) < AGREE) fading = f;
          if (fading != null) { const w = Math.max(0, 1 - (f - fading + 1) / (0.2 * fps)); dx *= w; dy *= w; }
        }
        prev = raw[f];
        m[f] = [+(raw[f][0] + dx).toFixed(5), +(raw[f][1] + dy).toFixed(5), raw[f][2]];
      }
    }
    for (const [f, q] of marks) m[f] = q;
  }
  return out;
}

// The coach's own marks alone, for a view where the tracker's points can't be trusted (a close-up).
export const marksOnly = (points) => Object.fromEntries(Object.entries(points).map(([k, m]) => [k, Object.fromEntries(Object.entries(m).filter(([, q]) => q[2] === "m"))]));

// The tracked path behind points saved before the two were kept apart. A mark sitting in such a path counts as part of
// it, so its offset is nothing and no saved point moves on opening. A point that was only ever placed by hand has none.
export const trackedIn = (points) => Object.fromEntries(Object.entries(points).map(([k, m]) => [k, Object.values(m).some((q) => q[2] !== "m")
  ? Object.fromEntries(Object.entries(m).map(([f, q]) => [f, q[2] === "m" ? [q[0], q[1], "f"] : q])) : {}]));
