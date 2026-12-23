// Phases & notes on a phone: a bottom sheet that rests closed, at half height or full, and follows the finger between
// them. Above 1000 px it is a side column and none of this shows.
import { useEffect, useRef, useState } from "react";
import { closeSheet, useBackLayer } from "../Sheet";
import { snapTo } from "./sheetSnap";

export function useNotesSheet() {
  const [at, setAt] = useState("closed");
  const [el, ref] = useState(null); // the panel, once the clip is loaded
  const now = useRef(at);
  useEffect(() => { now.current = at; }, [at]);
  useBackLayer(at === "closed" ? null : "notes", () => setAt("closed"));

  useEffect(() => {
    if (!el) return;
    let g = null;
    const start = (e) => {
      // a touch on a text box, a list or a player is for that, not for the sheet
      if (now.current === "closed" || e.touches.length > 1 || e.target.closest("input, textarea, select, audio, .lb-chart, .lb-strip") || matchMedia("(min-width: 1000px)").matches) { g = null; return; }
      const y = e.touches[0].clientY;
      g = { y, t: e.timeStamp, h: el.offsetHeight, grip: !!e.target.closest(".lb-grip"), drag: null, dy: 0 };
    };
    const move = (e) => {
      if (!g) return;
      const dy = e.touches[0].clientY - g.y;
      if (g.drag == null) {
        if (Math.abs(dy) < 8) return;
        // otherwise the notes scroll as usual: down only moves the sheet from the top, up only while it is half open
        g.drag = g.grip || (dy > 0 ? el.scrollTop <= 0 : now.current === "half");
      }
      if (!g.drag) return;
      e.preventDefault(); g.dy = dy;
      el.style.transition = "none"; el.style.height = `${Math.max(0, g.h - dy)}px`;
    };
    const end = (e) => {
      const d = g; g = null;
      if (!d?.drag) return;
      el.style.transition = ""; el.style.height = "";
      const full = el.parentElement.offsetHeight;
      const next = e.type === "touchcancel" ? now.current : snapTo(d.h - d.dy, d.dy / Math.max(1, e.timeStamp - d.t), full);
      if (next === "closed") closeSheet(); else setAt(next);
    };
    const typing = (e) => { if (e.target.matches("textarea, input[type=text]") && now.current === "half") setAt("full"); };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
    el.addEventListener("focusin", typing);
    return () => {
      el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end);
      el.removeEventListener("focusin", typing);
    };
  }, [el]);

  return { at, ref, open: () => (at === "closed" ? setAt("half") : closeSheet()), grow: () => setAt(at === "half" ? "full" : "half") };
}
