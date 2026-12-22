import { useEffect, useState } from "react";
import { checkIn, sendCheckIns, waitingForCoach, lastCheckIn, unsent, refused, SAME_ARRIVAL, timeOf } from "./attendance";
import { fill } from "./fill.js";
import { Button } from "@/components/ui/button";

// The archer's "I'm here". The tap is saved on the phone at once; it goes when there is signal.
export default function CheckInButton({ tr }) {
  const t = tr.att;
  const [waiting, setWaiting] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const draw = () => setTick((n) => n + 1);
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      try { await sendCheckIns(); setWaiting(await waitingForCoach()); } catch (e) { console.warn("Check-in not sent", e); }
      draw();
    };
    look();
    const timer = setInterval(look, 20000);
    window.addEventListener("online", look);
    window.addEventListener("racm-arrivals", draw);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); window.removeEventListener("online", look); window.removeEventListener("racm-arrivals", draw); document.removeEventListener("visibilitychange", look); };
  }, []);
  const last = lastCheckIn(), recent = Date.now() - last < SAME_ARRIVAL;
  const tap = async () => {
    if (!checkIn()) return;
    navigator.vibrate?.(10);
    try { await sendCheckIns(); setWaiting(await waitingForCoach()); } catch (e) { console.warn("Check-in not sent", e); }
    setTick((n) => n + 1);
  };
  const done = recent ? fill(t.done, { time: timeOf(last) }) : "";
  const note = unsent() ? t.queued : [done, waiting ? t.sent : ""].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-1">
      {!recent && <Button variant="outline" className="h-12 w-full text-base font-bold" onPress={tap}>{t.here}</Button>}
      {note && <p className="mb-0 text-center font-semibold text-primary" role="status">{note}</p>}
      {refused() && <p className="mb-0 text-center font-semibold text-destructive" role="alert">{t.refused}</p>}
    </div>
  );
}
