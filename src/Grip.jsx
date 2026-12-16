import { useRef } from "react";

// The handle at the top of a bottom sheet: the sheet follows the finger, then closes (past a third, or a quick flick) or settles back.
export default function Grip({ onClose }) {
  const g = useRef(null);
  const down = (e) => {
    const sheet = e.currentTarget.parentElement;
    g.current = { y: e.clientY, t: e.timeStamp, dy: 0, sheet };
    sheet.style.transition = "none";
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer knows */ }
  };
  const move = (e) => {
    const d = g.current;
    if (!d) return;
    d.dy = Math.max(0, e.clientY - d.y);
    d.sheet.style.transform = `translateY(${d.dy}px)`;
  };
  const up = (e) => {
    const d = g.current;
    g.current = null;
    if (!d) return;
    const shut = e.type === "pointerup" && (d.dy > d.sheet.offsetHeight / 3 || (d.dy > 30 && d.dy / (e.timeStamp - d.t) > 0.5));
    d.sheet.style.transition = "transform 200ms var(--ease-out)";
    d.sheet.style.transform = shut ? "translateY(100%)" : "";
    if (shut) setTimeout(onClose, 200);
  };
  return <span className="grip" aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;
}
