// The archer's sheet: one picture with the shot's key frames, its numbers, the coach's note and a drill. Drawn on a
// canvas on this device, in the app's language, so it can be shared like any photo.
import { toArabic } from "../digits.js";

const W = 1080, PAD = 48, GAP = 16;

// The still pictures of a clip at these seconds, read from a hidden copy so the one on screen doesn't jump.
export async function grab(src, times, draw) {
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = src;
  try {
    await new Promise((res, rej) => { v.addEventListener("loadeddata", res, { once: true }); v.addEventListener("error", () => rej(new Error("clip")), { once: true }); });
    for (const t of times) {
      // a seek that never answers must not hang the rest
      await new Promise((res) => { const done = () => { clearTimeout(wait); v.removeEventListener("seeked", done); res(); }, wait = setTimeout(done, 5000); v.addEventListener("seeked", done); v.currentTime = Math.min(v.duration, Math.max(0, t)) + 0.001; });
      if (v.seeking) throw new Error("the clip did not reach the frame"); // better none than another moment under this one's name
      if (draw(v, t) === false) return;
    }
  } finally { v.removeAttribute("src"); v.load(); }
}

// The part of the picture round these points (0 to 1), inside the picture, and its shape (width / height, 3:4 to 4:3: as
// wide as the archer and the bow arm need). ar: the picture's own width / height.
export function cropRound(points, ar) {
  const xs = points.map((p) => p[0] * ar), ys = points.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const need = points.length ? ((x1 - x0) * 1.35) / Math.min(1, (y1 - y0) * 1.7) : ar;
  const shape = Math.max(0.75, Math.min(4 / 3, need)), all = Math.min(1, ar / shape); // the tallest box of that shape that fits, in picture heights
  const h = points.length ? Math.min(all, Math.max(((x1 - x0) * 1.35) / shape, (y1 - y0) * 1.7)) : all, w = h * shape;
  const keep = (mid, size, room) => Math.max(0, Math.min(room - size, mid - size / 2));
  return { x: (points.length ? keep((x0 + x1) / 2, w, ar) : (ar - w) / 2) / ar, y: points.length ? keep((y0 + y1) / 2, h, 1) : (1 - h) / 2, w: w / ar, h, shape };
}

const wrap = (g, text, width) => String(text).split("\n").flatMap((par) => {
  const lines = [""];
  for (const word of par.split(/\s+/)) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (g.measureText(next).width > width && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next;
  }
  return lines;
});

// frames: [{ canvas, label }], all one shape: side by side when tall, the first one large over the others when wide. rows: [{ name, value, tag, off }]; parts: [{ title, text }]. Resolves to a JPEG blob.
export async function shotSheet({ lang, title, name, line, frames, rows, parts, foot }) {
  await document.fonts?.ready;
  const rtl = lang === "ar", num = (s) => (rtl ? toArabic(String(s)) : String(s));
  const c = document.createElement("canvas"), g = c.getContext("2d");
  const font = (px, weight = 400) => { g.font = `${weight} ${px}px Inter, "Noto Sans Arabic", system-ui, sans-serif`; };
  const inner = W - 2 * PAD, shape = frames[0].canvas.width / frames[0].canvas.height, wide = shape > 1;
  // where each picture goes, from the reading side
  const small = (inner - GAP * (frames.length - (wide ? 2 : 1))) / (frames.length - (wide ? 1 : 0)), top = inner / shape + 56;
  const spots = frames.map((_, i) => (wide ? (i ? { x: (i - 1) * (small + GAP), y: top, w: small } : { x: 0, y: 0, w: inner }) : { x: i * (small + GAP), y: 0, w: small }));
  const framesH = (wide ? top : 0) + small / shape + 64;
  font(32); const texts = parts.filter((p) => p.text?.trim()).map((p) => ({ ...p, lines: wrap(g, num(p.text), inner) }));
  const rowH = 58, half = Math.ceil(rows.length / 2), rowsH = rows.length ? 40 + half * rowH : 0;
  c.width = W; c.height = Math.ceil(190 + framesH + rowsH + texts.reduce((t, p) => t + 84 + p.lines.length * 44, 0) + 96);
  g.direction = rtl ? "rtl" : "ltr"; g.textBaseline = "alphabetic";
  const start = rtl ? W - PAD : PAD, side = rtl ? -1 : 1;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#000"; g.fillRect(0, 0, W, 158);
  g.textAlign = "start"; g.fillStyle = "#fff"; font(52, 800); g.fillText(name, start, 76, inner - 220);
  font(28); g.fillStyle = "#ccc"; g.fillText(num(line), start, 122, inner - 220);
  g.textAlign = "end"; g.fillStyle = "#ff0"; font(34, 800); g.fillText("ERA LAB", start + side * inner, 70); font(24); g.fillStyle = "#ccc"; g.fillText(title, start + side * inner, 112);
  let y = 190;
  frames.forEach((f, i) => {
    const p = spots[i], x = rtl ? W - PAD - p.x - p.w : PAD + p.x, h = p.w / shape;
    g.drawImage(f.canvas, x, y + p.y, p.w, h);
    g.textAlign = "center"; g.fillStyle = "#000"; font(26, 700); g.fillText(num(f.label), x + p.w / 2, y + p.y + h + 36, p.w);
  });
  y += framesH;
  if (rows.length) {
    y += 20;
    const col = (inner - 40) / 2;
    rows.forEach((r, i) => {
      const x = start + side * (i >= half ? col + 40 : 0), yy = y + (i % half) * rowH;
      g.fillStyle = r.off ? "#fff3c4" : "#f4f4f5"; g.fillRect(rtl ? x - col : x, yy, col, rowH - 8);
      g.textAlign = "start"; g.fillStyle = "#000"; font(25, 600); g.fillText(num(r.name), x + side * 14, yy + 33, col - 210);
      // the figure and its tag are left to right in both languages
      g.textAlign = "end"; font(28, 800); const v = num(r.value); g.fillText(`\u2066${v}\u2069`, x + side * (col - 14), yy + 34);
      const vw = g.measureText(v).width; if (r.off) { font(20, 600); g.fillStyle = "#7a5200"; g.fillText(r.tag, x + side * (col - 26 - vw), yy + 33); }
    });
    y += half * rowH + 20;
  }
  g.textAlign = "start";
  for (const p of texts) {
    y += 44; g.fillStyle = "#0004ff"; font(28, 800); g.fillText(p.title, start, y); y += 40;
    g.fillStyle = "#000"; font(32); for (const ln of p.lines) { g.fillText(`\u2068${ln}\u2069`, start, y + 4, inner); y += 44; }
  }
  g.fillStyle = "#606060"; font(21); g.fillText(num(foot), start, c.height - 34, inner);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("sheet"))), "image/jpeg", 0.9));
}
