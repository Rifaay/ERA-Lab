import { useEffect, useState } from "react";
import { getAthletes, getAttendance, saveArrival, deleteArrival } from "../storage";
import { addArrival, arrivalsOn, dayOf, onDay, timeOf, pendingArrivals, decideArrival } from "../attendance";
import { configured, signedIn } from "../sync";
import { fill } from "../fill.js";
import { Button } from "@/components/ui/button";
import { Box, Field, Input } from "../components/parts";

// Archers' check-ins waiting for the coach. Asks again while the app is open, and when it comes back into view.
export function CheckIns({ tr, lang, onChange }) {
  const t = tr.att;
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () => pendingArrivals().then((r) => setRows(r || [])).catch(() => {}); // offline: keep what is shown
  useEffect(() => {
    if (!configured || !signedIn()) return;
    const look = () => document.visibilityState === "visible" && load();
    load();
    const timer = setInterval(look, 20000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, []);
  const names = Object.fromEntries(getAthletes().map((a) => [a.id, a.name]));
  const shown = rows.filter((r) => names[r.athlete_id]); // an archer added on another device appears after the next sync
  if (!shown.length) return null;
  const decide = async (row, approve) => {
    setBusy(true); setErr("");
    try { await decideArrival(row, approve); setRows((r) => r.filter((x) => x !== row)); } catch { setErr(t.failed); }
    onChange?.(); setBusy(false);
  };
  const when = (at) => new Date(at).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return (
    <Box title={t.waiting}>
      {shown.map((r) => (
        <div key={`${r.archer_id}/${r.id}`} className="flex flex-col gap-2">
          <p className="mb-0">{fill(t.says, { name: names[r.athlete_id], when: when(r.at) })}</p>
          <div className="flex gap-2">
            <Button className="h-11 px-5" isDisabled={busy} onPress={() => decide(r, true)}>{t.approve}</Button>
            <Button variant="outline" className="h-11 px-5 text-destructive" isDisabled={busy} onPress={() => decide(r, false)}>{t.reject}</Button>
          </div>
        </div>
      ))}
      {err && <p className="mb-0 font-semibold text-destructive" role="alert">{err}</p>}
    </Box>
  );
}

// One day: every archer, and when they arrived. A tap marks them at the chosen date and the time it is now.
export default function Attendance({ tr, lang }) {
  const t = tr.att;
  const [day, setDay] = useState(() => dayOf(Date.now()));
  const [dup, setDup] = useState(""); // the archer whose second mark was refused
  const [, setTick] = useState(0);
  const again = () => setTick((n) => n + 1);
  const athletes = getAthletes(), here = arrivalsOn(getAttendance(), day);
  const mark = (athleteId) => { setDup(addArrival({ athleteId, at: onDay(day, timeOf(Date.now())) }) ? "" : athleteId); again(); };
  return (
    <div className="screen">
      <div className="mx-auto flex w-full !max-w-3xl flex-col gap-4">
        <h2 className="mb-0">{t.title}</h2>
        <CheckIns tr={tr} lang={lang} onChange={again} />
        <Field label={t.date}><Input type="date" max={dayOf(Date.now())} value={day} onChange={(e) => { if (e.target.value) { setDay(e.target.value); setDup(""); } }} /></Field>
        {!athletes.length && <p className="text-muted-foreground">{t.empty}</p>}
        <ul className="list-none">
          {athletes.map((a) => {
            const mine = here.filter((x) => x.athleteId === a.id);
            return (
              <li key={a.id} className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0">
                <div className="flex items-center justify-between gap-3">
                  <b className="min-w-0">{a.name}</b>
                  <Button variant={mine.length ? "ghost" : "outline"} className="h-11 shrink-0 px-4" aria-label={`${mine.length ? t.again : t.mark}: ${a.name}`} onPress={() => mark(a.id)}>{mine.length ? t.again : t.mark}</Button>
                </div>
                {mine.map((x) => (
                  <div key={x.id} className="flex items-center gap-2">
                    <div className="w-36">
                      <Input type="time" aria-label={`${t.time}: ${a.name}`} value={timeOf(x.at)} onChange={(e) => { if (e.target.value) { saveArrival({ ...x, at: onDay(day, e.target.value) }); setDup(""); again(); } }} />
                    </div>
                    <span className="grow text-xs text-muted-foreground">{x.by === "archer" ? t.byArcher : ""}</span>
                    <Button variant="ghost" className="h-11 px-3 text-destructive" aria-label={`${t.remove}: ${a.name} ${timeOf(x.at)}`} onPress={() => { deleteArrival(x.id); setDup(""); again(); }}>{t.remove}</Button>
                  </div>
                ))}
                {dup === a.id && <p className="mb-0 text-xs font-semibold text-destructive" role="alert">{t.dup}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
