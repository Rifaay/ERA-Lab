// The planner's season chart, season calendar and week view.
import { fill } from "../fill.js";
import { useLayoutEffect, useRef, useState } from "react";
import Sheet, { closeSheet } from "../Sheet";
import { PHASES, COLORS, short, weekStart, weekDays, weekEnd, dayFilled } from "../plan";
import { isoDay, planWeek } from "../stats";
import Icon from "../icons";
import useWide from "../useWide";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Input, Textarea } from "../components/parts";
import { DayEditor } from "./SeasonCalendar";
import { WeekEditor } from "./PlanPanels";

// The season as a chart: a bar per week, coloured by phase and as tall as the week's planned arrows, the competitions
// marked above it and this week outlined. A bar opens its week. On a phone the bars are finger-wide and the season scrolls
// sideways, the chosen week in the middle; a tap picks a week and the row under the chart names and opens it.
export function SeasonChart({ plan, year, lang, pl, comps, nowWeek, onOpen }) {
  const max = Math.max(1, ...Object.values(plan.targets || {}).map((t) => +t?.arrows || 0));
  const wide = useWide(900), [at, setAt] = useState(nowWeek || 1);
  const nameOf = (w) => { const k = plan.weeks?.[w], n = +plan.targets?.[w]?.arrows || 0; return `${pl.wk}${w} · ${k ? pl.phases[k] : pl.flow.notPlanned}${n ? ` · ${fill(pl.flow.arrowsN, { n })}` : ""}`; };
  const strip = useRef(null);
  useLayoutEffect(() => { // sideways only: scrollIntoView would move the page too
    const bar = strip.current.querySelector("[data-at]");
    if (wide || !bar) return;
    const s = strip.current.getBoundingClientRect(), b = bar.getBoundingClientRect();
    strip.current.scrollBy({ left: b.left + b.width / 2 - s.left - s.width / 2 });
  }, [at, wide]);
  const months = Array.from({ length: 12 }, (_, m) => new Date(year, m, 1).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { month: wide && lang === "ar" ? "narrow" : "short" }));
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div ref={strip} className={wide ? "" : "overflow-x-auto overscroll-x-contain pb-2"}><div className={`flex flex-col gap-1 px-0.5 ${wide ? "" : "w-[1560px]"}`}>
      <div className="relative h-5" aria-hidden="true">
        {comps.map((c) => <b key={c.id} className="absolute grid size-5 -translate-x-1/2 rtl:translate-x-1/2 place-items-center rounded-full bg-foreground text-[11px] text-background" style={{ insetInlineStart: `${((c.week - 0.5) / 52) * 100}%` }}>{c.priority}</b>)}
      </div>
      <div className={`flex h-32 items-end ${wide ? "gap-px" : "gap-0.5"}`}>
        {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => {
          const k = plan.weeks?.[w], n = +plan.targets?.[w]?.arrows || 0;
          return (
            <Button key={w} data-at={w === at || undefined} variant="ghost" className={`h-full min-w-0 flex-1 items-end rounded-sm p-0 ${(wide ? w === nowWeek : w === at) ? "outline-2 outline-foreground outline-solid" : ""}`} onPress={() => (wide ? onOpen(w) : setAt(w))}
              aria-label={nameOf(w)}>
              <i className="block w-full rounded-t-sm bg-muted" style={{ height: `${k ? Math.max(8, (n / max) * 100) : 4}%`, background: k ? COLORS[k] : undefined }} />
            </Button>
          );
        })}
      </div>
      <div className="grid grid-cols-12 whitespace-nowrap text-center text-[11px] tracking-tighter text-muted-foreground" aria-hidden="true">{months.map((m, i) => <span key={i}>{m}</span>)}</div>
      </div></div>
      {!wide && <div className="mt-2 flex gap-2">
        <Button variant="outline" className="size-11" isDisabled={at === 1} aria-label={pl.flow.prevWeek} onPress={() => setAt(at - 1)}><Icon name="prev" size={18} /></Button>
        <Button variant="outline" className="h-11 min-w-0 flex-1 px-2" onPress={() => onOpen(at)}><span className="text-sm leading-tight whitespace-normal">{nameOf(at)}</span></Button>
        <Button variant="outline" className="size-11" isDisabled={at === 52} aria-label={pl.flow.nextWeek} onPress={() => setAt(at + 1)}><Icon name="next" size={18} /></Button>
      </div>}
    </div>
  );
}

// The season calendar: months, their weeks, the weeks' days, with the three cycles on one page.
// Macrocycle: the season's goal and its phases (painted onto weeks: pick a phase, tap a block's first and last week).
// Mesocycle: each run of weeks with one phase is a block, with its dates and the goal the coach writes for it.
// Microcycle: a week opens to its days and its requirements (arrow target, mix, physical and mental sessions).
// A day opens as a sheet.
export function CycleCalendar({ plan, year, lang, pl, comps, exercises, shot, ramadan, goals, edited, today, onPlan, onTouch, onDay, onAuto, onRamadan }) {
  const c = pl.cyc, loc = lang === "ar" ? "ar-EG" : "en-GB";
  const [paint, setPaint] = useState(null); // a phase key, "none" to clear, or null when not painting
  const [anchor, setAnchor] = useState(null); // the first week tapped of a block being painted
  const [open, setOpen] = useState(() => planWeek(today) <= 52 && +today.slice(0, 4) === year ? planWeek(today) : null);
  const [day, setDay] = useState(null);
  const nextTo = (iso, n) => { const [y, m, d] = iso.split("-").map(Number), to = new Date(y, m - 1, d + n); return to.getFullYear() === year ? isoDay(to) : null; };
  const weeks = plan.weeks || {};
  const date = (iso, o = { day: "numeric", month: "short" }) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(loc, o); };
  // blocks: runs of weeks with the same phase
  const blocks = [];
  for (let w = 1; w <= 52; w++) { const k = weeks[w] || null; const last = blocks.at(-1); if (last && last.k === k) last.to = w; else blocks.push({ k, from: w, to: w }); }
  const blockAt = Object.fromEntries(blocks.flatMap((b) => Array.from({ length: b.to - b.from + 1 }, (_, i) => [b.from + i, b])));
  const tap = (w) => {
    if (!paint) { setOpen(open === w ? null : w); return; }
    const from = anchor ?? w, lo = Math.min(from, w), hi = Math.max(from, w), next = { ...weeks };
    for (let x = lo; x <= hi; x++) { if (paint === "none") delete next[x]; else next[x] = paint; }
    onPlan({ ...plan, weeks: next, edited: [...new Set([...(plan.edited || []).map(Number), ...Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)])] });
    setAnchor(anchor == null ? w : null);
  };
  const setMeso = (from, goal) => onPlan({ ...plan, meso: { ...plan.meso, [from]: goal } });
  const monthOf = (w) => +weekStart(year, w).slice(5, 7) - 1;
  const rows = [];
  for (let w = 1; w <= 52; w++) {
    const b = blockAt[w];
    if (w === 1 || monthOf(w) !== monthOf(w - 1)) rows.push(<h3 key={"m" + w} className="mt-3 mb-0 text-lg">{new Date(year, monthOf(w), 1).toLocaleDateString(loc, { month: "long", year: "numeric" })}</h3>);
    if (b.from === w && b.k) rows.push(
      <div key={"b" + w} className="flex flex-col gap-3 rounded-lg border-s-4 bg-muted p-3" style={{ borderColor: COLORS[b.k] }}>
        <span className="flex flex-wrap items-baseline gap-3"><b>{pl.phases[b.k]}</b><small className="text-muted-foreground">{fill(c.blockLen, { n: b.to - b.from + 1, from: date(weekStart(year, b.from)), to: date(weekEnd(year, b.to)) })}</small></span>
        <Input value={plan.meso?.[b.from] || ""} placeholder={c.mesoPh} aria-label={c.mesoGoal} onChange={(e) => setMeso(b.from, e.target.value)} />
      </div>
    );
    const k = weeks[w], t = +plan.targets?.[w]?.arrows || 0, cs = comps.filter((x) => x.week === w), isOpen = open === w && !paint;
    rows.push(
      <div key={"w" + w} className={`rounded-lg ${isOpen ? "border border-border p-2" : ""} ${anchor === w ? "outline-2 outline-foreground" : ""}`}>
        <Button variant="ghost" className="h-auto min-h-11 w-full justify-start gap-3 whitespace-normal px-1 py-1 text-start" aria-expanded={isOpen} onPress={() => tap(w)}>
          <i className="h-8 w-1.5 shrink-0 rounded-full bg-border" style={k ? { background: COLORS[k] } : undefined} />
          <b className="w-12 shrink-0">{pl.wk}{w}</b>
          <span className="min-w-0 flex-1 text-muted-foreground">{date(weekStart(year, w))} – {date(weekEnd(year, w))}</span>
          {cs.map((x) => <b key={x.id} className="grid size-6 place-items-center rounded-full bg-foreground text-xs text-background">{x.priority}</b>)}
          {ramadan.includes(w) && <Icon name="moon" size={14} />}
          <span className="text-xs text-muted-foreground">{t ? fill(pl.flow.arrowsN, { n: t }) : ""}</span>
        </Button>
        {isOpen && <div className="mt-2 flex flex-col gap-3">
          <div className="grid grid-cols-7 gap-1">
            {weekDays(year, w).map((iso) => { const d = plan.days?.[iso]; return (
              <Button key={iso} variant={dayFilled(d) ? "secondary" : "outline"} className={`h-auto min-h-12 flex-col gap-0 px-0 py-1 text-xs ${iso === today ? "border-2 !border-foreground" : ""}`} onPress={() => setDay(iso)}>
                <small>{date(iso, { weekday: "short" })}</small><b className="text-base">{+iso.slice(8)}</b><em className="max-w-full truncate not-italic">{dayFilled(d) ? (d.focus || (d.arrows ? d.arrows : "•")) : ""}</em>
              </Button>); })}
          </div>
          <WeekEditor w={w} {...{ plan, year, lang, pl, shot, comps, ramadan, goals, exercises, edited }} onChange={(change) => onTouch(w, change)} onAuto={() => onAuto(w)} onRamadan={(on) => onRamadan(w, on)} onClose={() => setOpen(null)} />
        </div>}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <Box title={c.macro}>
        <Textarea rows={2} value={plan.macro || ""} placeholder={c.macroPh} aria-label={c.macro} onChange={(e) => onPlan({ ...plan, macro: e.target.value })} />
        <span className="flex h-3 gap-px" dir="ltr" aria-hidden="true">{Array.from({ length: 52 }, (_, i) => <i key={i} className="flex-1 rounded-[1px] bg-muted" style={weeks[i + 1] ? { background: COLORS[weeks[i + 1]] } : undefined} />)}</span>
        <small className="text-muted-foreground">{(() => { const n = blocks.filter((b) => b.k).length; return n === 1 ? c.blockOne : fill(c.blocksN, { n }); })()}</small>
      </Box>
      <Box>
        {paint ? <>
          <p>{anchor == null ? c.paintFirst : c.paintLast}</p>
          <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[paint]} onSelectionChange={(k) => { setPaint([...k][0]); setAnchor(null); }} aria-label={c.paint} variant="outline" className="flex-wrap">
            {PHASES.map((k) => <ToggleGroupItem key={k} id={k} className="h-11 px-4 font-semibold data-selected:!ring-2 data-selected:!ring-foreground" style={{ background: COLORS[k] + "22", color: COLORS[k], borderColor: COLORS[k] }}>{pl.phases[k]}</ToggleGroupItem>)}
            <ToggleGroupItem id="none" className="h-11 px-4 font-semibold data-selected:!ring-2 data-selected:!ring-foreground">{c.erase}</ToggleGroupItem>
          </ToggleGroup>
          <Button className="h-11 self-start px-6" onPress={() => { setPaint(null); setAnchor(null); }}>{c.done}</Button>
        </> : <Button variant="outline" className="h-11 self-start px-4" onPress={() => setPaint(PHASES[0])}>{c.paint}</Button>}
      </Box>
      <div className="flex flex-col gap-3">{rows}</div>
      {day && <Sheet dock label={day} closeLabel={pl.flow.closeDay} lang={lang} onClosed={() => setDay(null)}>
        <DayEditor key={day} iso={day} plan={plan} lang={lang} pl={pl} exercises={exercises} comps={comps.filter((x) => x.date === day)} prev={nextTo(day, -1)} next={nextTo(day, 1)} onDay={setDay}
          onChange={(patch) => onDay(day, patch)} onWeek={closeSheet} onClose={closeSheet} />
      </Sheet>}
    </div>
  );
}

export function WeekDays({ w, plan, year, lang, pl, comps, exercises, shot, ramadan, goals, edited, onWeek, onDay, onDays, onSend, onTargets, onAuto, onRamadan }) {
  const f = pl.flow;
  const [open, setOpen] = useState(null);
  const [targets, setTargets] = useState(false);
  const [msg, setMsg] = useState("");
  const days = weekDays(year, w), k = plan.weeks?.[w], todayIso = isoDay(new Date());
  const sum = days.reduce((n, iso) => n + (+plan.days?.[iso]?.arrows || 0), 0), target = +plan.targets?.[w]?.arrows || 0;
  const exName = new Map(exercises.map((x) => [x.id, x.name]));
  const label = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { weekday: "short", day: "numeric" }); };
  const repeat = () => { // last week's days, in the same order, into this week's empty days
    const prev = weekDays(year, w - 1), next = { ...plan.days };
    let n = 0;
    days.forEach((iso, i) => { const src = plan.days?.[prev[i]]; if (dayFilled(src) && !dayFilled(next[iso])) { next[iso] = { ...src }; n++; } });
    onDays(next); setMsg(fill(f.repeated, { n }));
  };
  return (
    <div className="flex flex-col gap-6">
      <Box>
        <div className="flex items-center gap-3">
          <Button variant="outline" className="size-11" onPress={() => onWeek(w - 1)} isDisabled={w <= 1} aria-label={f.prevWeek}><Icon name="prev" size={18} /></Button>
          <div className="min-w-0 flex-1 text-center">
            <h3 className="mb-0 text-lg">{fill(f.weekTitle, { w, from: short(lang, days[0]), to: short(lang, days.at(-1)) })}</h3>
            <p className="text-sm text-muted-foreground">{k ? pl.phases[k] : f.notPlanned} · {target ? fill(f.planned, { p: sum, t: target }) : fill(f.plannedOnly, { p: sum })}</p>
          </div>
          <Button variant="outline" className="size-11" onPress={() => onWeek(w + 1)} isDisabled={w >= 52} aria-label={f.nextWeek}><Icon name="next" size={18} /></Button>
        </div>
        {target > 0 && <Progress value={Math.min(100, (sum / target) * 100)} aria-label={fill(f.planned, { p: sum, t: target })} />}
        {comps.filter((c) => c.week === w).map((c) => <p key={c.id}><b className="me-1 rounded-full bg-foreground px-2 text-background">{c.priority}</b>{c.name}</p>)}
        <div>
          {days.map((iso) => {
            const d = plan.days?.[iso];
            return (
              <Button key={iso} variant="ghost" className={`h-auto min-h-12 w-full justify-start gap-3 whitespace-normal border-b border-border px-1 py-2 text-start ${iso === todayIso ? "bg-accent" : ""}`} aria-expanded={open === iso} onPress={() => setOpen(iso)}>
                <b className="flex w-10 shrink-0 flex-col items-center text-lg"><small className="text-xs font-normal text-muted-foreground">{label(iso).split(" ")[0]}</small>{+iso.slice(8)}</b>
                <span className="flex min-w-0 flex-1 flex-col">
                  {dayFilled(d) ? <>
                    <span className="font-semibold">{[d.focus, +d.arrows ? fill(f.arrowsN, { n: d.arrows }) : ""].filter(Boolean).join(" · ")}</span>
                    <small className="text-muted-foreground">{(d.exercises || []).map((id) => exName.get(id)).filter(Boolean).join(", ") || d.note || ""}</small>
                  </> : <span className="text-muted-foreground">{f.nothing}</span>}
                </span>
              </Button>
            );
          })}
        </div>
        {open && <Sheet dock label={label(open)} closeLabel={pl.flow.closeDay} lang={lang} onClosed={() => setOpen(null)}>
          <DayEditor key={open} iso={open} plan={plan} lang={lang} pl={pl} exercises={exercises} comps={comps.filter((c) => c.date === open)}
            prev={days[days.indexOf(open) - 1]} next={days[days.indexOf(open) + 1]} onDay={setOpen}
            onChange={(patch) => onDay(open, patch)} onWeek={() => { closeSheet(); setTargets(true); }} onClose={closeSheet} />
        </Sheet>}
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" className="h-11 px-4" onPress={repeat} isDisabled={w <= 1}>{f.repeat}</Button>
          <Button variant="outline" className="h-11 px-4" onPress={() => setTargets(!targets)} aria-expanded={targets}>{targets ? f.hideTargets : f.targets}</Button>
          <Button className="h-11 px-4" onPress={onSend}>{f.sendWeek}</Button>
        </div>
        {msg && <p className="font-semibold text-primary" role="status">{msg}</p>}
      </Box>
      {targets && <WeekEditor w={w} {...{ plan, year, lang, pl, shot, comps, ramadan, goals, exercises, edited }} onChange={onTargets} onAuto={onAuto} onRamadan={onRamadan} onClose={() => setTargets(false)} />}
    </div>
  );
}
