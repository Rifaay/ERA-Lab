// The target face an arrow is plotted on: press, slide, lift, with a loupe and two-finger zoom.
import { useState, useRef, useEffect } from "react";
import FaceRings from "./FaceRings";
import { spotsOf, scoreOf, faceRadiusCm, spotAt, loupeAt, touchRole } from "./range";

// Press, slide, lift. A fingertip covers about three rings on a phone, so the loupe shows the spot under the finger at 3x.
// Only a touch that starts on the face plots: one that starts on the white around it scrolls the page as usual.
const ON_FACE = 1.04; // a little past the edge, for a finger on the outer line
const FACE_ZOOM = 4; // the most the face zooms in with two fingers
export function Target({ face, label, zoomOut, arrows, pick, shaftMm, innerTen, onHit }) {
  const ref = useRef(null);
  const [aim, setAim] = useState(null);
  const [zoomed, setView] = useState(null); // two-finger zoom: how far in, and the centre shown
  const fingers = useRef(new Map()), pinch = useRef(null), aiming = useRef(null); // aiming: {id, since} of the plotting finger
  const spots = spotsOf(face);
  const spot = (k) => spotAt(face, k), all = Array.from({ length: spots }, (_, k) => spot(k));
  const bx = Math.min(...all.map((p) => p[0])) - 110, by = Math.min(...all.map((p) => p[1])) - 110; // the whole face, in drawing units
  const W = Math.max(...all.map((p) => p[0])) + 110 - bx, H = Math.max(...all.map((p) => p[1])) + 110 - by;
  const home = { k: 1, x: bx + W / 2, y: by + H / 2 }, view = zoomed || home;
  // The cross opens on the arrow itself: with a shaft width set, the gap and the ring are the shaft's size on this face
  // (target radius = 100 units); without one, the cross is the size it always was, a little smaller.
  const shaftR = shaftMm > 0 ? (shaftMm / 20 / faceRadiusCm(face)) * 100 : 0;
  const g = shaftR ? Math.max(shaftR, 0.35 / view.k) : 1.1 / view.k;
  // A plotted arrow: a see-through marker to find it by (the lines show through), and a solid core the size of the
  // shaft. The core is what scores: it touches a line, the higher zone counts.
  const coreR = Math.max(shaftR, 0.8 / view.k);
  const Z = 15 / view.k; // the loupe always shows 3× what the screen shows, however far the face is zoomed
  const vb = (v) => { const w = W / v.k, h = H / v.k; return [v.x - w / 2, v.y - h / 2, w, h]; };
  const fit = (v) => { const k = Math.min(FACE_ZOOM, Math.max(1, v.k)), w = W / k / 2, h = H / k / 2;
    return { k, x: Math.min(bx + W - w, Math.max(bx + w, v.x)), y: Math.min(by + H - h, Math.max(by + h, v.y)) }; };

  // Screen point → the nearest spot and the position on it, in spot radii (y up).
  const local = (clientX, clientY) => {
    const svg = ref.current, pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const far = all.map(([x, y]) => Math.hypot(p.x - x, p.y - y)), k = far.indexOf(Math.min(...far));
    return { k, x: (p.x - spot(k)[0]) / 100, y: -(p.y - spot(k)[1]) / 100 };
  };
  const onFace = (clientX, clientY) => { const q = local(clientX, clientY); return Math.hypot(q.x, q.y) <= ON_FACE; };
  const at = (ev) => {
    const q = local(ev.clientX, ev.clientY), box = ref.current.getBoundingClientRect();
    const clamp = (v) => Math.max(-1.08, Math.min(1.08, v)); // a miss off the face stays visible on the edge
    return { k: q.k, x: clamp(q.x), y: clamp(q.y), ...loupeAt(ev.clientX - box.left, ev.clientY - box.top, box.width, box.top) };
  };

  // The page may scroll (touch-action: pan-y), so a touch that starts on the face cancels scrolling for that touch.
  useEffect(() => {
    const svg = ref.current;
    const stop = (e) => { const t = e.touches[0]; if (e.touches.length > 1 || (t && onFace(t.clientX, t.clientY))) e.preventDefault(); }; // two fingers: our zoom, not the page's
    svg.addEventListener("touchstart", stop, { passive: false });
    return () => svg.removeEventListener("touchstart", stop);
  });

  // Where a screen point falls in the drawing, as a share of the box (0–1) and in drawing units.
  const share = (cx, cy) => { const b = ref.current.getBoundingClientRect(); return [(cx - b.left) / b.width, (cy - b.top) / b.height]; };
  const down = (ev) => {
    const fs = fingers.current;
    // A first finger starts clean: iOS can drop a lift, and the leftover finger turned the next swipe into a zoom.
    if (ev.isPrimary) { fs.clear(); pinch.current = null; aiming.current = null; }
    const role = touchRole({ others: fs.size, onFace: onFace(ev.clientX, ev.clientY), aimingMs: aiming.current ? ev.timeStamp - aiming.current.since : 0 });
    if (role === "ignore") return;
    fs.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (role === "pinch") { // a second finger: zoom instead of plotting
      setAim(null); aiming.current = null;
      const [a, b] = [...fs.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [fx, fy] = share(...m), [x0, y0, w, h] = vb(view);
      pinch.current = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k, p: [x0 + fx * w, y0 + fy * h] };
      return;
    }
    aiming.current = { id: ev.pointerId, since: ev.timeStamp };
    ev.preventDefault(); try { ref.current.setPointerCapture(ev.pointerId); } catch { /* a pointer the browser no longer knows */ } setAim(at(ev));
  };
  const move = (ev) => {
    const fs = fingers.current;
    if (fs.has(ev.pointerId)) fs.set(ev.pointerId, [ev.clientX, ev.clientY]);
    const p = pinch.current;
    if (p && fs.size >= 2) { // keep the spot first pinched under the fingers' middle
      const [a, b] = [...fs.values()], [fx, fy] = share((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      const k = Math.min(FACE_ZOOM, Math.max(1, p.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / p.d)), w = W / k, h = H / k;
      setView(fit({ k, x: p.p[0] - fx * w + w / 2, y: p.p[1] - fy * h + h / 2 }));
      return;
    }
    if (aim && aiming.current?.id === ev.pointerId) setAim(at(ev));
  };
  const lift = (ev) => { fingers.current.delete(ev.pointerId); if (fingers.current.size < 2) pinch.current = null; };
  const up = (ev) => {
    lift(ev);
    if (!aim || aiming.current?.id !== ev.pointerId) return;
    const p = at(ev), x = +p.x.toFixed(4), y = +p.y.toFixed(4);
    aiming.current = null; setAim(null); onHit({ x, y, score: scoreOf(face, x, y, shaftMm, innerTen), ...(spots > 1 && { spot: p.k }) });
  };
  const cancel = (ev) => { lift(ev); if (aiming.current?.id === ev.pointerId) { aiming.current = null; setAim(null); } };

  const rest = (a) => spot(spots > 1 ? (a.spot ?? 1) : 0); // older 3-spot arrows have no spot: the middle one
  const cx = aim ? spot(aim.k)[0] + aim.x * 100 : 0, cy = aim ? spot(aim.k)[1] - aim.y * 100 : 0;
  const drawing = (
    <>
      {Array.from({ length: spots }, (_, k) => (
        <g key={k} transform={`translate(${spot(k)[0]} ${spot(k)[1]})`}>
          <FaceRings face={face} minLine={0.45 / view.k} />
        </g>
      ))}
      {arrows.map((a, i) => (a.x == null || (aim && i === pick) ? null : (
        <g key={i}>
          {i === pick && <circle cx={rest(a)[0] + a.x * 100} cy={rest(a)[1] - a.y * 100} r={5 / view.k} fill="none" stroke="#00e0c6" strokeWidth={1.2 / view.k} />}
          <circle cx={rest(a)[0] + a.x * 100} cy={rest(a)[1] - a.y * 100} r={Math.max(shaftR, 2.4 / view.k)} {...(a.kind === "bare" ? { fill: "#fff", fillOpacity: 0.35, stroke: "#e0007a", strokeWidth: 0.7 / view.k } : { fill: "#00e0c6", fillOpacity: 0.5, stroke: "#000", strokeWidth: 0.35 / view.k })} />
          <circle cx={rest(a)[0] + a.x * 100} cy={rest(a)[1] - a.y * 100} r={coreR} fill="#000" />
          <text x={rest(a)[0] + a.x * 100 + 5 / view.k} y={rest(a)[1] - a.y * 100 - 5 / view.k} fontSize={8 / Math.sqrt(view.k)} fill="#000" stroke="#fff" strokeWidth={1.4 / Math.sqrt(view.k)} paintOrder="stroke" fontFamily="monospace">{a.no ?? a.arrow}</text>
        </g>
      )))}
      {aim && <><circle cx={cx} cy={cy} r={1.8 / view.k} fill="none" stroke="#f2c40c" strokeWidth={1.1 / view.k} /><circle cx={cx} cy={cy} r={2.7 / view.k} fill="none" stroke="#000" strokeWidth={0.6 / view.k} /></>}
    </>
  );
  const cross = (w, c) => (
    <g stroke={c} strokeWidth={w}>
      <line x1={cx - Z} x2={cx - g} y1={cy} y2={cy} /><line x1={cx + g} x2={cx + Z} y1={cy} y2={cy} />
      <line x1={cx} x2={cx} y1={cy - Z} y2={cy - g} /><line x1={cx} x2={cx} y1={cy + g} y2={cy + Z} />
    </g>
  );

  return (
    <div className={`rg-target ${spots > 1 ? "spots" : ""}`} dir="ltr">
      <p className="rg-face">{label}</p>
      <svg ref={ref} viewBox={vb(view).join(" ")} role="img" aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>{drawing}</svg>
      {view.k > 1 && <button type="button" className="rg-zoom" onClick={() => setView(null)} aria-label={zoomOut}>{view.k.toFixed(1).replace(/\.0$/, "")}×</button>}
      {aim && (
        <svg className="rg-loupe" style={{ left: aim.lx, top: aim.ly, width: aim.size }} viewBox={`${cx - Z} ${cy - Z} ${2 * Z} ${2 * Z}`} aria-hidden="true">
          {drawing}{shaftR > 0 && <circle cx={cx} cy={cy} r={g} fill="none" stroke="#000" strokeWidth={0.25 / view.k} />}{cross(0.7 / view.k, "#000")}{cross(0.3 / view.k, "#fff")}
          <text x={cx} y={cy + Z - 3 / view.k} fontSize={5.5 / view.k} fontWeight="700" textAnchor="middle" fill="#f2c40c" stroke="#000" strokeWidth={0.5 / view.k} paintOrder="stroke" fontFamily="monospace">{scoreOf(face, aim.x, aim.y, shaftMm, innerTen)}</text>
        </svg>
      )}
    </div>
  );
}
