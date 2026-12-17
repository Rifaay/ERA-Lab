import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// A small "?" in a section's corner. Tapping it shows what the section is and why it is there.
// The note is drawn on the page itself, kept inside the window, so no box or edge of the screen can cut it off.
export default function Help({ text }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null), pop = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (!btn.current?.contains(e.target) && !pop.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === "Escape" && setOpen(false);
    const close = () => setOpen(false); // the note is fixed to the window, so a scroll or resize would leave it behind
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    window.addEventListener("resize", close); window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); window.removeEventListener("resize", close); window.removeEventListener("scroll", close, true); };
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    const b = btn.current.getBoundingClientRect(), w = Math.min(300, innerWidth - 16), h = pop.current.offsetHeight, m = 8;
    const left = Math.min(Math.max(m, b.left + b.width / 2 - w / 2), innerWidth - w - m);
    const below = b.bottom + 6, top = below + h > innerHeight - m && b.top - 6 - h >= m ? b.top - 6 - h : Math.max(m, Math.min(below, innerHeight - h - m));
    setPos({ left, top, width: w, dir: getComputedStyle(btn.current).direction });
  }, [open, text]);
  return (
    <span className="help">
      <button type="button" className="help-btn" ref={btn} aria-expanded={open} aria-label={text.title} onClick={() => { setPos(null); setOpen(!open); }}>?</button>
      {open && createPortal(
        <span className="help-pop" ref={pop} role="note" dir={pos?.dir}
          style={{ position: "fixed", insetInlineEnd: "auto", zIndex: 1000, top: pos?.top ?? 0, left: pos?.left ?? 0, width: pos?.width, visibility: pos ? "visible" : "hidden" }}><b>{text.title}</b>{text.body}</span>,
        document.body)}
    </span>
  );
}
