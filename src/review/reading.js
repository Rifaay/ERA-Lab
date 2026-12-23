// Reading a clip's frames for the Labeller: how much moves, and following points the coach placed. No screen in it;
// ctl.stopped, set by the caller, ends a run early.
import { motionScore, finishMotion } from "./labels";
import { blendCorrection, template, search, canFollow } from "./markers";
import { frames as readFrames } from "./frames";

const seekTo = (v, t) => new Promise((r) => { v.addEventListener("seeked", r, { once: true }); v.currentTime = t; });

// Plays the clip through once, fast and muted. Returns { fps, values }, or null when stopped.
export async function readMotion(v, f, ctl) {
  const W = 96, H = Math.max(1, Math.round((96 * v.videoHeight) / v.videoWidth)), cx = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  const n = Math.round(v.duration * f) + 1, raw = new Float32Array(n).fill(NaN);
  let prev = null;
  v.pause(); await seekTo(v, 0);
  v.playbackRate = 2;
  await new Promise((done) => {
    const cb = (now, m) => {
      if (ctl.stopped) return done();
      cx.drawImage(v, 0, 0, W, H);
      const d = cx.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      if (prev) raw[Math.min(n - 1, Math.round(m.mediaTime * f))] = motionScore(prev, g, W, H);
      prev = g;
      if (v.ended || m.mediaTime >= v.duration - 1 / f) done(); else v.requestVideoFrameCallback(cb);
    };
    v.requestVideoFrameCallback(cb); v.addEventListener("ended", done, { once: true });
    v.play().catch(() => { ctl.stopped = true; done(); });
  });
  v.pause();
  return ctl.stopped ? null : finishMotion(raw, f);
}

// Follows the points named in keys from frame f0 to the end, writing them into points.
export async function followMarks({ vid: v, blob, fps, points: pts, keys, f0, ctl, onProgress }) {
  const W = Math.min(960, v.videoWidth), H = Math.round((W * v.videoHeight) / v.videoWidth), cx = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  const gray = (b) => { cx.drawImage(b, 0, 0, W, H); b.close(); const d = cx.getImageData(0, 0, W, H).data, g = new Float32Array(W * H); for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; return g; };
  const R = Math.max(8, Math.round(W / 64)), SR = Math.max(12, Math.round(W / 40)), st = {}, end = Math.round(v.duration * fps);
  let first = true; // the first frame read may be one off from f0 on a phone clip; the points start from it
  for await (const { f, bmp } of readFrames(v, fps, f0, end, ctl, blob)) {
    const g = gray(bmp);
    if (first) { first = false; for (const k of keys) { const q = pts[k][f0], px = q[0] * W, py = q[1] * H, tp = template(g, W, H, px, py, R); st[k] = { x: px, y: py, vx: 0, vy: 0, t: tp, t0: tp, miss: 0 }; } continue; }
    for (const k of keys) {
      const s = st[k]; if (!s) continue;
      const px = s.x + s.vx, py = s.y + s.vy;
      // The picture first placed is checked every frame: a renewed one drifts a pixel at a time, the first never does
      let a = search(g, W, H, s.t, px, py, R, SR); const b = search(g, W, H, s.t0, px, py, R, SR); if (b.score >= a.score - 0.05) a = b;
      const mk = pts[k][f];
      if (mk && mk[2] === "m") { pts[k][f] = [+(a.x / W).toFixed(5), +(a.y / H).toFixed(5), "t"]; blendCorrection(pts[k], f, mk[0], mk[1]); s.x = mk[0] * W; s.y = mk[1] * H; s.vx = s.vy = 0; s.t = s.t0 = template(g, W, H, s.x, s.y, R); s.miss = 0; continue; }
      if (a.score < 0.5) { if (++s.miss > 5) { delete st[k]; continue; } s.x = px; s.y = py; if (canFollow(pts[k][f])) pts[k][f] = [+(px / W).toFixed(5), +(py / H).toFixed(5), "i"]; continue; }
      s.miss = 0; s.vx = (a.x - s.x) * 0.7 + s.vx * 0.3; s.vy = (a.y - s.y) * 0.7 + s.vy * 0.3; s.x = a.x; s.y = a.y;
      if (a.score > 0.85) s.t = template(g, W, H, a.x, a.y, R);
      if (canFollow(pts[k][f])) pts[k][f] = [+(a.x / W).toFixed(5), +(a.y / H).toFixed(5), "f"];
    }
    if ((f - f0) % 10 === 0) onProgress(f - f0, end - f0);
    if (!Object.keys(st).length) ctl.stopped = true;
  }
}
