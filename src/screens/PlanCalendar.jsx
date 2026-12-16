// The planner's season chart, season calendar and week view.
import { fill } from "../fill.js";
import { Fragment, useState } from "react";
import Sheet, { closeSheet } from "../Sheet";
import { PHASES, COLORS, short, weekStart, weekDays, weekEnd, dayFilled } from "../plan";
import { isoDay, planWeek } from "../stats";
import Icon from "../icons";
import { DayEditor } from "./SeasonCalendar";
import { WeekEditor } from "./PlanPanels";

// The season as a chart: a bar per week, coloured by phase and as tall as the week's planned arrows, the competitions
// marked above it and this week outlined. A bar opens its week.
export function SeasonChart({ plan, year, lang, pl, comps, nowWeek, onOpen }) {
  const max = Math.max(1, ...Object.values(plan.targets || {}).map((t) => +t?.arrows || 0));
  const months = Array.from({ length: 12 }, (_, m) => new Date(year, m, 1).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { month: "short" }));
  return (
    <div className="pz-chart" dir="ltr">
      <div className="pz-flags" aria-hidden="true">
        {comps.map((c) => <b key={c.id} className={`p${c.priority}`} style={{ left: `${((c.week - 0.5) / 52) * 100}%` }}>{c.priority}</b>)}
      </div>
      <div className="pz-bars">
        {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => {
          const k = plan.weeks?.[w], n = +plan.targets?.[w]?.arrows || 0;
          return (
            <button key={w} type="button" className={w === nowWeek ? "now" : ""} onClick={() => onOpen(w)}
              aria-label={`${pl.wk}${w} · ${k ? pl.phases[k] : pl.flow.notPlanned}${n ? ` · ${fill(pl.flow.arrowsN, { n })}` : ""}`}>
              <i style={{ height: `${k ? Math.max(8, (n / max) * 100) : 4}%`, background: k ? COLORS[k] : undefined }} />
            </button>
          );
        })}
      </div>
      <div className="pz-months" aria-hidden="true">{months.map((m, i) => <span key={i}>{m}</span>)}</div>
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
    if (w === 1 || monthOf(w) !== monthOf(w - 1)) rows.push(<h3 key={"m" + w} className="cy-month">{new Date(year, monthOf(w), 1).toLocaleDateString(loc, { month: "long", year: "numeric" })}</h3>);
    if (b.from === w && b.k) rows.push(
      <div key={"b" + w} className="cy-block" style={{ borderColor: COLORS[b.k] }}>
        <span className="cy-block-head"><i style={{ background: COLORS[b.k] }} /><b>{pl.phases[b.k]}</b><small>{fill(c.blockLen, { n: b.to - b.from + 1, from: date(weekStart(year, b.from)), to: date(weekEnd(year, b.to)) })}</small></span>
        <input className="cy-goal" value={plan.meso?.[b.from] || ""} placeholder={c.mesoPh} aria-label={c.mesoGoal} onChange={(e) => setMeso(b.from, e.target.value)} />
      </div>
    );
    const k = weeks[w], t = +plan.targets?.[w]?.arrows || 0, cs = comps.filter((x) => x.week === w), isOpen = open === w && !paint;
    rows.push(
      <div key={"w" + w} className={"cy-week" + (isOpen ? " open" : "") + (anchor === w ? " anchor" : "")}>
        <button type="button" className="cy-week-row" aria-expanded={isOpen} onClick={() => tap(w)}>
          <i className="cy-band" style={{ background: k ? COLORS[k] : undefined }} />
          <span className="cy-wk">{pl.wk}{w}</span>
          <span className="cy-dates">{date(weekStart(year, w))} – {date(weekEnd(year, w))}</span>
          {cs.map((x) => <span key={x.id} className={`wk-comp p${x.priority}`}>{x.priority}</span>)}
          {ramadan.includes(w) && <Icon name="moon" size={14} />}
          <span className="cy-target">{t ? fill(pl.flow.arrowsN, { n: t }) : ""}</span>
        </button>
        {isOpen && <div className="cy-open">
          <div className="cy-days">
            {weekDays(year, w).map((iso) => { const d = plan.days?.[iso]; return (
              <button key={iso} type="button" className={`cy-day ${dayFilled(d) ? "f" : ""} ${iso === today ? "t" : ""}`} onClick={() => setDay(iso)}>
                <small>{date(iso, { weekday: "short" })}</small><b>{+iso.slice(8)}</b><em>{dayFilled(d) ? (d.focus || (d.arrows ? d.arrows : "•")) : ""}</em>
              </button>); })}
          </div>
          <WeekEditor w={w} {...{ plan, year, lang, pl, shot, comps, ramadan, goals, exercises, edited }} onChange={(change) => onTouch(w, change)} onAuto={() => onAuto(w)} onRamadan={(on) => onRamadan(w, on)} onClose={() => setOpen(null)} />
        </div>}
      </div>
    );
  }
  return (
    <div className="cy">
      <section className="cy-macro">
        <h3>{c.macro}</h3>
        <textarea rows={2} value={plan.macro || ""} placeholder={c.macroPh} aria-label={c.macro} onChange={(e) => onPlan({ ...plan, macro: e.target.value })} />
        <span className="plan-strip" aria-hidden="true">{Array.from({ length: 52 }, (_, i) => <i key={i} style={{ background: weeks[i + 1] ? COLORS[weeks[i + 1]] : undefined }} />)}</span>
        <small className="muted">{(() => { const n = blocks.filter((b) => b.k).length; return n === 1 ? c.blockOne : fill(c.blocksN, { n }); })()}</small>
      </section>
      <div className={`cy-paint ${paint ? "on" : ""}`}>
        {paint ? <>
          <p>{anchor == null ? c.paintFirst : c.paintLast}</p>
          <div className="cy-palette" role="radiogroup" aria-label={c.paint}>
            {PHASES.map((k) => <button key={k} type="button" role="radio" aria-checked={paint === k} className={paint === k ? "on" : ""} style={{ "--ph": COLORS[k] }} onClick={() => { setPaint(k); setAnchor(null); }}>{pl.phases[k]}</button>)}
            <button type="button" role="radio" aria-checked={paint === "none"} className={paint === "none" ? "on" : ""} onClick={() => { setPaint("none"); setAnchor(null); }}>{c.erase}</button>
          </div>
          <button className="btn-primary small" onClick={() => { setPaint(null); setAnchor(null); }}>{c.done}</button>
        </> : <button className="btn-ghost small" onClick={() => setPaint(PHASES[0])}>{c.paint}</button>}
      </div>
      <div className="cy-list">{rows}</div>
      {day && <Sheet dock label={day} closeLabel={pl.flow.closeDay} lang={lang} onClosed={() => setDay(null)}>
        <DayEditor key={day} iso={day} plan={plan} lang={lang} pl={pl} exercises={exercises} comps={comps.filter((x) => x.date === day)}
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
    <div className="pz-weekview">
      <div className="pz-weekhead">
        <button className="icon-btn" onClick={() => onWeek(w - 1)} disabled={w <= 1} aria-label={f.prevWeek}><Icon name="prev" size={18} /></button>
        <div className="grow">
          <h3>{fill(f.weekTitle, { w, from: short(lang, days[0]), to: short(lang, days.at(-1)) })}</h3>
          <p className="muted">{k ? pl.phases[k] : f.notPlanned} · {target ? fill(f.planned, { p: sum, t: target }) : fill(f.plannedOnly, { p: sum })}</p>
          {target > 0 && <div className="pz-weekbar" role="img" aria-label={fill(f.planned, { p: sum, t: target })}><i style={{ width: `${Math.min(100, (sum / target) * 100)}%` }} /></div>}
        </div>
        <button className="icon-btn" onClick={() => onWeek(w + 1)} disabled={w >= 52} aria-label={f.nextWeek}><Icon name="next" size={18} /></button>
      </div>
      {comps.filter((c) => c.week === w).map((c) => <p key={c.id}><span className={`wk-comp p${c.priority}`} style={{ position: "static", display: "inline-grid" }}>{c.priority}</span> {c.name}</p>)}
      <div className="pz-days">
        {days.map((iso) => {
          const d = plan.days?.[iso];
          return (
            <Fragment key={iso}>
              <button type="button" className={`pz-day ${dayFilled(d) ? "" : "rest"} ${iso === todayIso ? "today" : ""}`} aria-expanded={open === iso} onClick={() => setOpen(iso)}>
                <b className="pz-day-date"><small>{label(iso).split(" ")[0]}</small>{+iso.slice(8)}</b>
                <span className="grow">
                  {dayFilled(d) ? <>
                    <span>{[d.focus, +d.arrows ? fill(f.arrowsN, { n: d.arrows }) : ""].filter(Boolean).join(" · ")}</span>
                    <small className="muted">{(d.exercises || []).map((id) => exName.get(id)).filter(Boolean).join(", ") || d.note || ""}</small>
                  </> : <span className="muted">{f.nothing}</span>}
                </span>
              </button>
              {open === iso && <Sheet dock label={label(iso)} closeLabel={pl.flow.closeDay} lang={lang} onClosed={() => setOpen(null)}>
                <DayEditor iso={iso} plan={plan} lang={lang} pl={pl} exercises={exercises} comps={comps.filter((c) => c.date === iso)}
                  onChange={(patch) => onDay(iso, patch)} onWeek={() => { closeSheet(); setTargets(true); }} onClose={closeSheet} />
              </Sheet>}
            </Fragment>
          );
        })}
      </div>
      <div className="btn-row">
        <button className="btn-ghost small" onClick={repeat} disabled={w <= 1}>{f.repeat}</button>
        <button className="btn-ghost small" onClick={() => setTargets(!targets)} aria-expanded={targets}>{targets ? f.hideTargets : f.targets}</button>
        <button className="btn-primary small" onClick={onSend}>{f.sendWeek}</button>
      </div>
      {msg && <p className="success-msg" role="status">{msg}</p>}
      {targets && <WeekEditor w={w} {...{ plan, year, lang, pl, shot, comps, ramadan, goals, exercises, edited }} onChange={onTargets} onAuto={onAuto} onRamadan={onRamadan} onClose={() => setTargets(false)} />}
    </div>
  );
}
