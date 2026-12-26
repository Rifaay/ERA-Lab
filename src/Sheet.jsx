// A panel that rises from the bottom (from the side on a computer), above everything on the page.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Grip from "./Grip";
import useWide from "./useWide";

// The phone's Back gesture closes what is on top (a sheet, then an inner view), not the whole screen.
// eslint-disable-next-line react-refresh/only-export-components
export function useBackLayer(layer, onClosed) {
  const closed = useRef(onClosed);
  useEffect(() => { closed.current = onClosed; });
  useEffect(() => {
    if (!layer) return;
    if (history.state?.layer !== layer) history.pushState({ ...history.state, layer }, "");
    const pop = (e) => { if (e.state?.layer !== layer) closed.current(); };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [layer]);
}

// Closing by a button goes through Back too, so the history entry the sheet added is used up.
// eslint-disable-next-line react-refresh/only-export-components
export const closeSheet = () => history.back();

// Closes the sheet and runs `then` once Back has happened: what `then` opens may add its own history step.
// eslint-disable-next-line react-refresh/only-export-components
export const afterSheet = (then) => {
  const once = () => { window.removeEventListener("popstate", once); then(); };
  window.addEventListener("popstate", once);
  closeSheet();
};

// dock: from 1200 px the panel stays beside the page (no scrim, the page stays usable) instead of covering it.
// Back still closes it first, so the app is never left by accident.
export default function Sheet({ label, closeLabel, lang, onClosed, dock: canDock, children }) {
  const wide = useWide(1200), dock = Boolean(canDock && wide); // on anything narrower it covers the page like every other sheet
  useBackLayer("sheet", onClosed);
  const typing = useRef(false), box = useRef(null);
  const [before] = useState(() => document.activeElement); // read before anything inside takes the focus
  useEffect(() => { // the keyboard and screen readers follow the panel in, and go back to where they were after it
    if (dock) return;
    if (!box.current.contains(document.activeElement)) box.current.focus();
    return () => before?.focus?.({ preventScroll: true });
  }, [dock, before]);
  useEffect(() => {
    if (!dock) return;
    document.body.dataset.dock = "1";
    return () => { delete document.body.dataset.dock; };
  }, [dock]);
  return createPortal(<div className={`pz-sheet-wrap${dock ? " dock" : ""}`} role="dialog" aria-modal={!dock || undefined} aria-label={label} onKeyDown={(e) => { if (e.key === "Escape") closeSheet(); }} dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
    {/* With the keyboard up, a tap outside only puts the keyboard away; the next one closes. */}
    <button type="button" className="pz-scrim" aria-label={closeLabel}
      onPointerDown={() => { typing.current = Boolean(document.activeElement?.matches("input, textarea, select")); }}
      onClick={() => { if (!typing.current) return closeSheet(); typing.current = false; document.activeElement?.blur(); }} />
    <div className="pz-sheet" ref={box} tabIndex="-1"><Grip onClose={closeSheet} />{children}</div>
  </div>, document.body);
}
