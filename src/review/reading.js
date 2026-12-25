// Reading a clip's frames for the Labeller: how much moves. No screen in it;
// ctl.stopped, set by the caller, ends a run early.
import { motionScore, finishMotion } from "./labels";
import { frames as readFrames } from "./frames";

// Reads every frame of the clip as a small grey picture. Returns { fps, values, change }, or null when stopped:
// values is how much moves from one frame to the next, change how different the picture is a third of a second either
// side of a frame (the light taken out), which stands up to shake and flicker.
export async function readMotion(v, f, ctl, blob) {
  const W = 96, H = Math.max(1, Math.round((96 * v.videoHeight) / v.videoWidth)), cx = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  const n = Math.round(v.duration * f) + 1, raw = new Float32Array(n).fill(NaN), diff = new Float32Array(n).fill(NaN);
  const k = Math.round(f / 3), ring = []; // the last 2k+1 frames, evened out
  let prev = null;
  v.pause();
  for await (const { f: i, bmp } of readFrames(v, f, 0, n - 1, ctl, blob)) {
    cx.drawImage(bmp, 0, 0, W, H); bmp.close();
    if (i % 30 === 0) ctl.onProgress?.(i / n);
    const d = cx.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
    for (let p = 0, j = 0; p < d.length; p += 4, j++) g[j] = d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11;
    if (prev) raw[i] = motionScore(prev, g, W, H);
    prev = g;
    ring.push({ i, g: evened(g) });
    if (ring.length > 2 * k + 1) ring.shift();
    if (ring.length > k) diff[ring[ring.length - 1 - k].i] = motionScore(ring[0].g, ring[ring.length - 1].g, W, H);
  }
  return ctl.stopped ? null : { ...finishMotion(raw, f), change: finishMotion(diff, f).values };
}
const evened = (g) => {
  const m = g.reduce((a, b) => a + b, 0) / g.length, sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length) || 1;
  return g.map((v) => ((v - m) / sd) * 27);
};
