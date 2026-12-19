import { useEffect, useRef } from "react";
import { isNewDay, seenToday } from "./ui";

// Marks today as seen, and calls back when the app is brought back on a later day.
export default function useNewDay(onNewDay) {
  const call = useRef(onNewDay);
  useEffect(() => { call.current = onNewDay; });
  useEffect(() => {
    seenToday();
    const back = () => { if (document.visibilityState !== "visible" || !isNewDay()) return; seenToday(); call.current(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
}
