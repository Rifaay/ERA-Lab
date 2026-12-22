import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { report, describe, flush, uiLang } from "./reports.js";
import { configured } from "./sync.js";
import { OPEN_EVENT } from "./reportEvent.js";

const HOLD = 800, SLACK = 24; // milliseconds two fingers must rest, and how far they may drift (a pinch moves more)
const OWN_TOUCH = ".rg-target, .lb-viewer, .lb-tl"; // the plotting target and the video labeller use two fingers themselves
const T = {
  en: { pick: "Tap the thing that is wrong", skip: "No exact spot", note: "What happened?", ph: "What you expected, and what you saw. No names, please.", send: "Send", cancel: "Cancel", sent: "Thank you, the report will be sent." },
  ar: { pick: "المس الشيء الذي به المشكلة", skip: "لا يوجد مكان محدد", note: "ماذا حدث؟", ph: "ما الذي توقعته وما الذي رأيته. من فضلك دون أسماء.", send: "إرسال", cancel: "إلغاء", sent: "شكراً، سيُرسل البلاغ." },
};

// "Report a problem" from anywhere: rest two fingers for a moment (or use the button in Settings), tap what is wrong,
// say what happened.
export default function ProblemReport() {
  const [step, setStep] = useState(""); // "" closed, "pick", "note", "sent"
  const [spot, setSpot] = useState(null);
  const [note, setNote] = useState("");
  const dialog = useRef(null);
  const lang = uiLang(), l = T[lang];

  useEffect(() => {
    if (!configured) return;
    let timer, start;
    const cancel = () => clearTimeout(timer);
    const down = (e) => {
      cancel();
      if (e.touches.length !== 2 || [...e.touches].some((x) => x.target.closest?.(OWN_TOUCH))) return;
      start = [...e.touches].map((x) => [x.clientX, x.clientY]);
      timer = setTimeout(() => { setSpot(null); setNote(""); setStep("pick"); }, HOLD);
    };
    const move = (e) => { if ([...e.touches].some((x, i) => start?.[i] && Math.hypot(x.clientX - start[i][0], x.clientY - start[i][1]) > SLACK)) cancel(); };
    const open = () => { setSpot(null); setNote(""); setStep("pick"); };
    const on = [["touchstart", down], ["touchmove", move], ["touchend", cancel], ["touchcancel", cancel]];
    on.forEach(([n, fn]) => document.addEventListener(n, fn, { passive: true }));
    window.addEventListener(OPEN_EVENT, open);
    window.addEventListener("online", () => flush());
    flush();
    return () => { cancel(); on.forEach(([n, fn]) => document.removeEventListener(n, fn)); window.removeEventListener(OPEN_EVENT, open); };
  }, []);

  useEffect(() => { // a modal dialog sits above any sheet already open, and gives focus and Escape for free
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, [step]);

  if (!step) return null;
  const pick = (e) => {
    const d = dialog.current;
    d.close(); // what is under a modal dialog can't be hit-tested
    const el = document.elementFromPoint(e.clientX, e.clientY);
    d.showModal();
    const r = el?.getBoundingClientRect();
    setSpot(el && { target: `${describe(el)} @${Math.round((e.clientX / innerWidth) * 100)}%,${Math.round((e.clientY / innerHeight) * 100)}% of ${innerWidth}x${innerHeight}`, box: r });
    setStep("note");
  };
  const send = () => { report({ kind: "feedback", message: note.trim(), target: spot?.target || "" }); setStep("sent"); setTimeout(() => setStep(""), 2500); };

  return createPortal(
    <dialog ref={dialog} dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} aria-label={l.note} onClose={() => { if (!dialog.current?.open) setStep(""); }}
      style={{ position: "fixed", inset: 0, margin: 0, padding: 0, border: 0, width: "100%", height: "100%", maxWidth: "none", maxHeight: "none", background: "transparent" }}>
      {step === "pick" && <div onClick={pick} style={{ position: "absolute", inset: 0, cursor: "crosshair" }} />}
      {spot?.box && <div aria-hidden="true" style={{ position: "absolute", left: spot.box.left, top: spot.box.top, width: spot.box.width, height: spot.box.height, outline: "3px solid var(--red-text)", pointerEvents: "none" }} />}
      <div style={{ position: "absolute", left: 12, right: 12, bottom: "calc(12px + env(safe-area-inset-bottom))", maxWidth: 480, margin: "0 auto", padding: 16, display: "flex", flexDirection: "column", gap: 10, background: "var(--white)", color: "var(--black)", border: "1.5px solid var(--blue)", borderRadius: "var(--r-md)" }}>
        {step === "pick" && <><b>{l.pick}</b><div className="btn-row">
          <button className="btn-ghost" onClick={() => setStep("note")}>{l.skip}</button>
          <button className="btn-ghost" onClick={() => setStep("")}>{l.cancel}</button>
        </div></>}
        {step === "note" && <><label htmlFor="problem-note"><b>{l.note}</b></label>
          <textarea id="problem-note" rows={3} maxLength={2000} autoFocus placeholder={l.ph} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="btn-row">
            <button className="btn-primary" disabled={!note.trim() && !spot} onClick={send}>{l.send}</button>
            <button className="btn-ghost" onClick={() => setStep("")}>{l.cancel}</button>
          </div></>}
        {step === "sent" && <p role="status">{l.sent}</p>}
      </div>
    </dialog>,
    document.body,
  );
}
