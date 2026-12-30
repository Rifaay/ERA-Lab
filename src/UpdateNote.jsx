import { useEffect, useState } from "react";
import { uiLang } from "./reports.js";

const T = { en: "New version ready. Tap to update.", ar: "يوجد إصدار جديد. اضغط للتحديث." };
const plain = !location.hash && !location.search; // an emailed or invite link is still being read: never reload over it
const EARLY_MS = 10_000;

// The app opens from its saved copy, so a phone could stay on an old version for days. Asks the offline helper
// (public/sw.js) for a newer one on opening and on coming back. Just opened and untouched: it switches by itself.
// Otherwise it only offers, because a reload would lose what is being typed.
export default function UpdateNote() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sw = navigator.serviceWorker, mine = document.querySelector("script[type=module][src]")?.getAttribute("src");
    if (!sw || !mine?.startsWith("./assets/")) return undefined; // the dev server and the single-file copy
    let touched = false;
    const touch = () => { touched = true; };
    const ask = () => { if (document.visibilityState === "visible") sw.controller?.postMessage("check"); };
    const told = (e) => {
      const files = e.data?.files;
      if (!Array.isArray(files) || !files.length || files.includes(mine)) return;
      const again = sessionStorage.getItem("racm_updated") === mine; // it just reloaded and is still old: don't go round in circles
      if (again || touched || !plain || performance.now() > EARLY_MS) return setReady(true);
      sessionStorage.setItem("racm_updated", mine);
      location.reload();
    };
    addEventListener("pointerdown", touch); addEventListener("keydown", touch);
    sw.addEventListener("message", told); document.addEventListener("visibilitychange", ask);
    ask();
    return () => { removeEventListener("pointerdown", touch); removeEventListener("keydown", touch); sw.removeEventListener("message", told); document.removeEventListener("visibilitychange", ask); };
  }, []);
  if (!ready) return null;
  const lang = uiLang();
  return <button className="coach-note update-note" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} onClick={() => location.reload()}><small>ERA Lab</small>{T[lang]}</button>;
}
