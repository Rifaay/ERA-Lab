// The numbers behind a shot's summary and charts. No screen in it, so it can be tested.
import { measured, ptAt } from "./labels.js";
import { angleOf } from "./draw.js";

// Draw, hold and draw-to-release in real seconds; null where a mark is missing, only guessed or out of order.
export function timings(phases, slow = 1) {
  const at = Object.fromEntries(measured(phases).map((p) => [p.key, p.start_s]));
  const span = (a, b) => (a != null && b != null && b > a ? (b - a) / slow : null);
  return { draw: span(at.draw, at.anchor), hold: span(at.anchor, at.release), total: span(at.draw, at.release) };
}

// Per frame from..to: the bow arm's elbow angle (180 is straight) and the draw forearm's tilt from level, the elbow
// above the hand counting up. The forearm lies along the arrow, so the camera sees its true length side on.
// In degrees. A median of five takes out single bad points; a frame without its points stays a gap.
export function jointSeries(points, fps, ar, from, to) {
  const gap = Math.max(2, Math.round(fps / 4)), bow = [], elbow = [];
  for (let f = from; f <= to; f++) {
    const [s, e, w, dw, de] = ["bow_shoulder", "bow_elbow", "bow_wrist", "draw_wrist", "draw_elbow"].map((k) => ptAt(points, k, f, gap));
    bow.push(s && e && w ? angleOf(s, e, w, ar) : null);
    elbow.push(dw && de ? (Math.atan2(dw[1] - de[1], Math.abs(de[0] - dw[0]) * ar) * 180) / Math.PI : null);
  }
  const calm = (xs) => xs.map((x, i) => {
    if (x == null) return null;
    const near = xs.slice(Math.max(0, i - 2), i + 3).filter((v) => v != null).sort((a, b) => a - b);
    return near[near.length >> 1];
  });
  return { bow: calm(bow), elbow: calm(elbow) };
}
