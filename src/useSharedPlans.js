import { useEffect, useState } from "react";
import { sharedPlans, loadSharedPlans } from "./archer";

// The plans the coach sent: the copy on this phone at once, fetched again whenever the screen comes back into view.
export default function useSharedPlans() {
  const [rows, setRows] = useState(sharedPlans);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const pull = () => loadSharedPlans().then((r) => { setRows(r); setOffline(false); }).catch(() => setOffline(true));
    const seen = () => document.visibilityState === "visible" && pull();
    pull();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);
  return { rows, offline };
}
