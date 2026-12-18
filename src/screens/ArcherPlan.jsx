import { fill } from "../fill.js";
import { useEffect, useState } from "react";
import { sharedPlans, loadSharedPlans } from "../archer";
import { getSessions } from "../storage";
import { summary, shotIn } from "../range";
import { isoDay, planWeek } from "../stats";
import { dayFilled, COLORS } from "../plan";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Box, Badge } from "../components/parts";

const links = (s) => (s || "").split(/\s+/).filter((x) => /^https?:\/\/\S+$/i.test(x)); // only web links become clickable

// The archer's app → Plan: the season plan the coach sent. Today first, then the next planned days and competitions.
export default function ArcherPlan({ tr, lang, onStart }) {
  const p = tr.archerPlan, pl = tr.planner, loc = lang === "ar" ? "ar-EG" : "en-GB";
  const [rows, setRows] = useState(sharedPlans);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const pull = () => loadSharedPlans().then((r) => { setRows(r); setOffline(false); }).catch(() => setOffline(true));
    const seen = () => document.visibilityState === "visible" && pull();
    pull();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);

  const today = isoDay(new Date()), year = +today.slice(0, 4);
  const plan = rows.find((r) => r.year === year) || rows.find((r) => r.year > year) || null;
  if (!plan) return <div className="screen"><div className="flex flex-col gap-6"><h2 className="mb-0">{p.title}</h2>{offline && <p className="text-muted-foreground">{p.offline}</p>}<Box><p>{p.none}</p></Box></div></div>;

  const d = plan.data || {}, days = d.days || {};
  const ahead = Object.keys(days).filter((iso) => iso > today && dayFilled(days[iso])).sort().slice(0, 14);
  const comps = (d.comps || []).filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  const date = (iso, opt = { weekday: "long", day: "numeric", month: "long" }) => { const [y, m, n] = iso.split("-").map(Number); return new Date(y, m - 1, n).toLocaleDateString(loc, opt); };
  const phase = (iso) => { const w = planWeek(iso), k = d.weeks?.[w]; return { w, k, label: fill(p.week, { w, phase: k ? pl.phases[k] : "—" }) }; };

  const day = (iso, open) => {
    const x = days[iso] || {}, ph = phase(iso);
    return (
      <Box key={iso} className={ph.k ? "border-s-4" : ""} title={open ? p.today : date(iso)}>
        <p className="text-sm text-muted-foreground" style={ph.k ? { color: COLORS[ph.k] } : undefined}>{open ? `${date(iso)} · ` : ""}{ph.label}</p>
        {!dayFilled(x) ? <p>{p.nothingToday}</p> : <>
          {x.areas?.length > 0 && <div className="flex flex-wrap gap-2">{x.areas.map((a) => <Badge key={a} tone="dark">{pl.cal.areas[a] || a}</Badge>)}</div>}
          {(x.focus || x.arrows) && <p><b>{x.focus}</b>{x.focus && x.arrows ? " · " : ""}{x.arrows ? fill(p.arrows, { n: x.arrows }) : ""}</p>}
          {x.exercises?.length > 0 && <p>{pl.exercises}: {x.exercises.join(", ")}</p>}
          {x.materials && <p style={{ whiteSpace: "pre-wrap" }}>{x.materials}</p>}
          {links(x.materials).length > 0 && <ul className="list-none">{links(x.materials).map((u, i) => <li key={i}><a className="inline-flex min-h-11 items-center break-all text-primary underline" href={u} target="_blank" rel="noopener noreferrer" dir="ltr">{u}</a></li>)}</ul>}
          {x.note && <p className="text-muted-foreground" style={{ whiteSpace: "pre-wrap" }}>{x.note}</p>}
          {open && onStart && <Button className="h-11 w-full text-base font-bold" onPress={onStart}>{p.startToday}</Button>}
        </>}
      </Box>
    );
  };

  return (
    <div className="screen">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h2 className="mb-0">{plan.data?.name || `${p.title} ${plan.year}`}</h2>
      <p className="text-sm text-muted-foreground">{fill(p.sentOn, { date: new Date(plan.updated_at).toLocaleDateString(loc) })}{offline ? ` · ${p.offline}` : ""}</p>
      {plan.year === year && day(today, true)}
      {plan.year === year && d.targets?.[planWeek(today)]?.arrows > 0 && (() => {
        const w = planWeek(today), target = d.targets[w].arrows;
        const shot = getSessions().filter((s) => shotIn(s) && planWeek(isoDay(new Date(shotIn(s).start_ms))) === w && isoDay(new Date(shotIn(s).start_ms)).slice(0, 4) === today.slice(0, 4))
          .reduce((t, s) => t + summary(shotIn(s)).arrows, 0);
        return <Box><p><b>{fill(p.weekDone, { done: shot, n: target })}</b></p><Progress aria-label={fill(p.weekDone, { done: shot, n: target })} value={Math.min(100, (shot / target) * 100)} /></Box>;
      })()}
      {comps.length > 0 && <Box title={p.comps}>
        {comps.map((c, i) => <p key={i}><b className="me-2 rounded-full bg-black px-2 text-white">{c.priority}</b>{c.name} · {date(c.date, { day: "numeric", month: "long" })}</p>)}
      </Box>}
      {ahead.length > 0 && <h3 className="mb-0 text-muted-foreground">{p.next}</h3>}
      {ahead.map((iso) => day(iso, false))}
      </div>
    </div>
  );
}
