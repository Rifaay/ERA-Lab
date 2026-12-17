import { TYPES } from "../range.js";
import { fill } from "../fill.js";
import { useState } from "react";
import { getSessions, deleteSession, testsOf } from "../storage";
import { dropUpload, sharedPlans } from "../archer";
import { readiness } from "../readiness";
import { readyText } from "../readinessText";
import { isoDay } from "../stats";
import { summary, shotIn } from "../range";
import SwipeRow from "../SwipeRow";
import Stats from "./Stats";
import { OverviewScreen } from "../SessionOverview";
import { PastTest } from "../TuningViews";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Figure } from "../components/parts";

const DAYS = { week: 7, month: 30 };

// The archer's app → Results: how this week, month or everything went, and the last sessions (swipe one away to
// delete it here and on the coach's board). The full charts are one tap further.
export default function ArcherResults({ tr, lang, selectedId }) {
  const x = tr.results, loc = lang === "ar" ? "ar-EG" : "en-GB";
  const [span, setSpan] = useState("month");
  const [now] = useState(() => Date.now()); // fixed while the screen is open
  const [charts, setCharts] = useState(false);
  const [, setTick] = useState(0);
  const [viewing, setViewing] = useState(null); // the session whose overview is open
  const all = getSessions().filter((s) => s.athleteId === selectedId && s.range).sort((a, b) => b.range.start_ms - a.range.start_ms);
  const d = DAYS[span];
  const pick = (from, to) => all.filter((s) => s.range.start_ms >= from && s.range.start_ms < to);
  const cur = d ? pick(now - d * 864e5, now + 1) : all, prev = d ? pick(now - 2 * d * 864e5, now - d * 864e5) : [];
  // the average is training only (matches have their own); arrows shot count both
  const sum = (list) => ({ ...summary({ ends: list.filter((s) => !s.range.match).flatMap((s) => s.range.ends) }), arrows: summary({ ends: list.flatMap((s) => s.range.ends) }).arrows });
  const a = sum(cur), b = sum(prev), diff = a.avg != null && b.avg != null ? a.avg - b.avg : null;
  const remove = async (s, ask = x.confirmDel) => {
    if (!window.confirm(ask)) return false;
    deleteSession(s.id); dropUpload(shotIn(s).session_id).catch(() => {}); // off the coach's board too; offline, it drops off later
    setTick((n) => n + 1);
  };
  const today = isoDay(new Date()), rd = readiness({ id: selectedId }, { sessions: getSessions(), plan: sharedPlans().find((p) => p.year === +today.slice(0, 4))?.data }, today), rt = readyText(rd, tr.readiness);
  const day = (ms) => new Date(ms).toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "short" });
  const tests = testsOf(selectedId);

  if (viewing) return <OverviewScreen s={viewing} tr={tr} lang={lang} onClosed={() => setViewing(null)} />;
  if (charts) return <>
    <div className="backbar"><Button variant="ghost" className="h-11 px-2" onPress={() => setCharts(false)}>{x.title}</Button></div>
    <Stats tr={tr} lang={lang} selectedId={selectedId} onGo={() => {}} />
  </>;
  return (
    <div className="screen">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h2 className="mb-0">{x.title}</h2>
      <div className="flex flex-col gap-1 rounded-xl bg-black p-5 text-white">
        <Figure className="text-5xl leading-none text-[#ffff00]" data-latin>{rd.score ?? "–"}</Figure>
        <span className="font-semibold">{tr.readiness.title} · {rt.head}</span>
        {rt.comp && <span className="text-sm text-white/80">{rt.comp}</span>}
        <span className="text-sm text-white/80">{rd.score == null ? tr.readiness.noneHint : rt.tip || tr.readiness.note}</span>
      </div>
      <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[span]} onSelectionChange={(k) => setSpan([...k][0])} aria-label={x.title} spacing={1} className="w-full rounded-xl bg-muted p-1.5">
        {["week", "month", "all"].map((k) => <ToggleGroupItem key={k} id={k} className="h-11 flex-1 font-semibold data-selected:!bg-black data-selected:!text-white">{x[k]}</ToggleGroupItem>)}
      </ToggleGroup>
      <Box>
        <Figure className="text-5xl leading-none" data-latin>{a.avg == null ? "–" : a.avg.toFixed(2)}</Figure>
        <span>{x.perArrow}{diff != null && <> · <span className={diff < 0 ? "font-semibold text-destructive" : "font-semibold text-green-700"}>{diff >= 0 ? "↑" : "↓"} {Math.abs(diff).toFixed(2)}</span> {x[`vs_${span}`]}</>}</span>
        <span className="text-sm text-muted-foreground">{fill(x.arrows, { n: a.arrows })} · {fill(x.sessions, { n: cur.length })}</span>
      </Box>
      <h3 className="mb-0 text-muted-foreground">{x.last}</h3>
      {!all.length && <p className="text-muted-foreground">{x.none}</p>}
      <div className="flex flex-col gap-3">
        {all.slice(0, 20).map((s) => {
          const r = s.range, m = summary(r);
          return (
            <SwipeRow key={s.id} label={x.del} onDelete={() => remove(s)}>
              <Button variant="outline" className="h-auto min-h-16 w-full justify-between gap-3 whitespace-normal rounded-xl bg-background p-4 text-start" onPress={() => setViewing(r)}>
                <span className="flex min-w-0 flex-col"><b>{day(r.start_ms)} · {r.context.distance_m} m</b>
                  <small className="font-normal text-muted-foreground">{r.coach_notes ? `${x.coach}: “${r.coach_notes}”` : `${tr.session.types[TYPES.indexOf(r.type)] || r.type || ""} · ${fill(x.arrows, { n: m.arrows })}`}</small></span>
                <Figure className="text-2xl" data-latin>{m.total}</Figure>
              </Button>
            </SwipeRow>
          );
        })}
      </div>
      {tests.length > 0 && <div className="flex flex-col gap-3">
        <h3 className="mb-0 text-muted-foreground">{tr.tuning.past}</h3>
        {tests.slice(0, 10).map((s) => (
          <SwipeRow key={s.id} label={x.del} onDelete={() => remove(s, tr.tuning.del)}>
            <PastTest tr={tr} s={s} title={`${day(s.test.start_ms)} · ${s.test.context.distance_m} m`} />
          </SwipeRow>
        ))}
        <p className="text-xs text-muted-foreground">{x.swipe}</p>
      </div>}
      {all.length > 0 && <><p className="text-xs text-muted-foreground">{x.swipe}</p><Button variant="outline" className="h-12 text-base" onPress={() => setCharts(true)}>{x.charts}</Button></>}
      </div>
    </div>
  );
}
