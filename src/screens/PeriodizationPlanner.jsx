import { fill } from "../fill.js";
import { useEffect, useMemo, useState } from "react";
import { useBackLayer } from "../Sheet";
import { getPlanById, savePlan, assignArchers, getSessions, getGoals, getExercises, deletePlan, uid } from "../storage";
import { PHASES, COLORS, rulesOf, autoPlan, compsIn, short, weekStart, weekDays, ramadanWeeks, shotByDay, shotByWeek, warnings, dayFilled } from "../plan";
import { isoDay, planWeek, addDays } from "../stats";
import Help from "../Help";
import Icon from "../icons";
import { SeasonChart, CycleCalendar, WeekDays } from "./PlanCalendar";
import { WeekEditor, LoadView, RulesView } from "./PlanPanels";
import { SendView } from "./PlanSend";


// An older plan: its tournaments (listed by week number) become B competitions on that week's first day, and the
// weeks the coach coloured count as edited, so building the season never paints over them.
const upgrade = (plan, year) => (plan.comps ? plan : {
  ...plan,
  comps: (plan.tournaments || []).map((t) => ({ id: t.id, name: t.name, date: weekStart(year, t.week), priority: "B" })),
  edited: plan.edited || Object.keys(plan.weeks || {}).map(Number),
});

// One of the coach's plans: one season, followed by the archers the coach ticks. ERA Lab builds it from the
// competitions and the coach's rules; every week, rule, warning and part of the sent file stays the coach's to change.
// Changes save as they are made.
export default function PeriodizationPlanner({ lang, tr, planId, onBack }) {
  const pl = tr.planner;
  const today = isoDay(new Date()), thisYear = +today.slice(0, 4);
  const [plan, setPlanState] = useState(() => { const p = getPlanById(planId); return p && upgrade(p, p.year); });
  const year = plan?.year ?? thisYear;
  const [view, setView] = useState("season"); // season → week → send; rules and load open from the season
  const [armed, setArmed] = useState(null);
  const [sel, setSel] = useState(null); // the week open in the editor
  const [comp, setComp] = useState({ name: "", date: "", priority: "A" });
  const [weekOpen, setWeekOpen] = useState(null); // the plan week open in the week view
  const [name, setName] = useState(null); // the plan's name while it is being changed
  useBackLayer(view === "season" ? null : "view", () => setView("season"));
  useEffect(() => { // data arrived from another device: show it without leaving the view or closing a sheet
    const reread = () => { const p = getPlanById(planId); setPlanState(p && upgrade(p, p.year)); };
    window.addEventListener("racm-synced", reread);
    return () => window.removeEventListener("racm-synced", reread);
  }, [planId]);

  const autoRamadan = useMemo(() => ramadanWeeks(year), [year]);
  // What the plan's archers shot, as one archer's average, so the load warnings read for anyone on the plan.
  const ids = (plan?.archers || []).join(",");
  const byDay = useMemo(() => {
    const list = ids ? ids.split(",") : [], sessions = getSessions(), sum = {};
    for (const id of list) for (const [d, n] of Object.entries(shotByDay(sessions, id))) sum[d] = (sum[d] || 0) + n;
    for (const d in sum) sum[d] = Math.round(sum[d] / list.length);
    return sum;
  }, [ids]);
  const shot = useMemo(() => shotByWeek(byDay, year), [byDay, year]);

  if (!plan) return <div className="screen"><p className="muted">{pl.flow.gone}</p><button className="btn-ghost" onClick={onBack}>{pl.flow.allPlans}</button></div>;

  const setPlan = (next) => { setPlanState(next); savePlan(next); };
  const rules = rulesOf(plan);
  const ramadan = plan.ramadan || autoRamadan;
  const nowWeek = year === thisYear ? planWeek(today) : year < thisYear ? 53 : 0;
  const comps = compsIn(plan.comps, year).sort((a, b) => a.week - b.week);
  const warns = warnings(plan, year, byDay, nowWeek);
  const goals = getGoals().filter((g) => plan.archers.includes(g.athleteId));
  const exercises = getExercises().filter((x) => !x.athleteId || plan.archers.includes(x.athleteId)); // the coach's library and the plan's archers' own
  const edited = new Set((plan.edited || []).map(Number));
  const built = Object.keys(plan.weeks || {}).length > 0;
  const coming = (() => {
    const out = comps.filter((c) => c.date >= today).map((c) => ({ key: "c" + c.id, date: c.date, week: c.week, title: `${c.priority} · ${c.name}`, sub: pl.prio[c.priority] }));
    for (let w = Math.max(2, nowWeek + 1); w <= 52; w++) {
      const k = plan.weeks?.[w];
      if (k && k !== plan.weeks?.[w - 1]) out.push({ key: "p" + w, date: weekStart(year, w), week: w, title: fill(pl.flow.phaseStarts, { phase: pl.phases[k] }), sub: `${pl.wk}${w}` });
    }
    return out.sort((x, y) => x.date.localeCompare(y.date)).slice(0, 3);
  })();

  const touch = (w, change) => setPlan({ ...plan, ...change, edited: [...new Set([...edited, w])] });
  const rebuildWith = (change, ram = ramadan) => setPlan(autoPlan({ ...plan, ...change }, year, ram));
  const build = () => rebuildWith({});
  const rebuild = () => window.confirm(pl.confirmRebuild) && rebuildWith({ edited: [] });
  const clear = () => window.confirm(pl.confirmClear) && setPlan({ ...plan, weeks: {}, targets: {}, edited: [] });
  const paint = (w) => {
    if (!armed) { setSel(sel === w ? null : w); return; }
    const weeks = { ...plan.weeks };
    if (armed === "none") delete weeks[w]; else weeks[w] = armed;
    touch(w, { weeks });
  };
  // A plan is one season: a competition in another year belongs in another plan.
  const fileInYear = (c) => window.alert(fill(pl.flow.otherYear, { year, y: c.date.slice(0, 4) }));
  const addComp = () => {
    if (!comp.name.trim() || !comp.date) return;
    const c = { ...comp, name: comp.name.trim(), id: uid() };
    if (+c.date.slice(0, 4) === year) rebuildWith({ comps: [...(plan.comps || []), c] }); else fileInYear(c);
    setComp({ name: "", date: "", priority: "A" });
  };
  const setCompField = (id, k, v) => {
    const c = { ...plan.comps.find((x) => x.id === id), [k]: v };
    if (k === "date" && v && +v.slice(0, 4) !== year) return fileInYear(c); // moved to another year
    rebuildWith({ comps: plan.comps.map((x) => (x.id === id ? c : x)) });
  };
  const removeComp = (id) => rebuildWith({ comps: plan.comps.filter((c) => c.id !== id) });
  const setRule = (path, v) => {
    const r = structuredClone(plan.rules || {});
    let o = r; for (const k of path.slice(0, -1)) o = o[k] ||= {};
    o[path.at(-1)] = v === "" ? undefined : v;
    rebuildWith({ rules: r });
  };
  const rename = (e) => { e.preventDefault(); if (!name.trim()) return; setPlan({ ...plan, name: name.trim() }); setName(null); };
  const remove = () => { if (!window.confirm(fill(tr.plans.confirmDelete, { name: plan.name }))) return; deletePlan(plan.id); onBack(); };
  const openWeek = (w) => { setWeekOpen(Math.min(52, Math.max(1, w))); setView("week"); setSel(null); };
  const setDay = (iso, d) => { const days = { ...plan.days }; if (d) days[iso] = d; else delete days[iso]; setPlan({ ...plan, days }); };
  const setRamadan = (w, on) => { const list = on ? [...new Set([...ramadan, w])] : ramadan.filter((x) => x !== w); rebuildWith({ ramadan: list }, list); };

  return (
    <div className="screen pz">
      <button className="btn-ghost small pz-back" onClick={view === "season" ? onBack : () => history.back()}><Icon name="prev" size={16} />{view === "season" ? pl.flow.allPlans : pl.backToSeason}</button>
      <div className="pz-head">
        {name == null ? <h2>{plan.name}</h2> : (
          <form className="pz-rename" onSubmit={rename}>
            <input value={name} onChange={(e) => setName(e.target.value)} aria-label={pl.flow.nameLabel} autoFocus />
            <button className="btn-primary small" disabled={!name.trim()}>{pl.flow.saveName}</button>
          </form>
        )}
        <button type="button" className="pz-who" onClick={() => setView("send")}>
          {plan.archers.length ? fill(plan.archers.length === 1 ? pl.flow.oneArcher : pl.flow.nArchers, { n: plan.archers.length }) : pl.flow.noArchers} · {year}
        </button>
      </div>

      {view === "season" && !built && <>
        <div className="card">
          <div className="card-header"><div className="card-title">{pl.comps}</div><Help text={pl.help.comps} /></div>
          <p className="muted pz-comps-intro">{pl.compsIntro}</p>
          {comps.map((c) => (
            <div key={c.id} className="pz-comp">
              <select value={c.priority} onChange={(e) => setCompField(c.id, "priority", e.target.value)} aria-label={pl.priority}>
                {["A", "B", "C"].map((p) => <option key={p} value={p}>{pl.prio[p]}</option>)}
              </select>
              <input value={c.name} onChange={(e) => setCompField(c.id, "name", e.target.value)} aria-label={pl.compName} />
              <input type="date" value={c.date} onChange={(e) => setCompField(c.id, "date", e.target.value)} aria-label={pl.compDate} />
              <button className="del-btn" onClick={() => removeComp(c.id)} aria-label={pl.remove}><Icon name="x" size={16} /></button>
            </div>
          ))}
          <div className="pz-comp">
            <select value={comp.priority} onChange={(e) => setComp({ ...comp, priority: e.target.value })} aria-label={pl.priority}>
              {["A", "B", "C"].map((p) => <option key={p} value={p}>{pl.prio[p]}</option>)}
            </select>
            <input aria-label={pl.compName} value={comp.name} placeholder={pl.compName} onChange={(e) => setComp({ ...comp, name: e.target.value })} />
            <input type="date" value={comp.date} onChange={(e) => setComp({ ...comp, date: e.target.value })} aria-label={pl.compDate} />
            <button className="btn-primary small" onClick={addComp} disabled={!comp.name.trim() || !comp.date}>{pl.add}</button>
          </div>
        </div>

        <p className="muted pz-ramadan"><Icon name="moon" size={16} /> {ramadan.length ? fill(pl.flow.ramadan, { from: short(lang, weekStart(year, Math.min(...ramadan))), to: short(lang, addDays(weekStart(year, Math.max(...ramadan)), 6)) }) : pl.flow.ramadanNone}</p>
        <section className="pz-start-actions" aria-labelledby="pz-start-title">
          <div className="pz-start-head">
            <h3 id="pz-start-title">{pl.cyc.title}</h3>
            <Help text={{ title: tr.common.help, body: pl.cyc.buildNote }} />
          </div>
          <div className="pz-start-grid">
            <button className="btn-primary" onClick={() => setView("cal")}>{pl.cyc.planCal}</button>
            <button className="btn-ghost" onClick={() => { build(); setView("cal"); }}>{pl.cyc.fillAuto}</button>
          </div>
          <div className="pz-start-send">
            <button className="btn-ghost" onClick={() => setView("send")}>{pl.flow.archersSend}</button>
          </div>
        </section>
      </>}

      {view === "season" && built && <div className="pz-season">
        <SeasonChart {...{ plan, year, lang, pl, comps, nowWeek }} onOpen={openWeek} />
        {nowWeek >= 1 && nowWeek <= 52 && (() => {
          const k = plan.weeks?.[nowWeek], t = +plan.targets?.[nowWeek]?.arrows || 0, s0 = weekStart(year, nowWeek);
          const days = weekDays(year, nowWeek), sum = days.reduce((n, iso) => n + (+plan.days?.[iso]?.arrows || 0), 0);
          return (
            <button type="button" className="pz-thisweek" onClick={() => openWeek(nowWeek)}>
              <small>{fill(pl.flow.thisWeek, { from: short(lang, s0), to: short(lang, days.at(-1)) })}</small>
              <b>{k ? pl.phases[k] : pl.flow.notPlanned} · {pl.wk}{nowWeek}</b>
              <span>{t ? fill(pl.flow.planned, { p: sum, t }) : fill(pl.flow.plannedOnly, { p: sum })} · {(() => { const n = days.filter((iso) => dayFilled(plan.days?.[iso])).length; return n === 1 ? pl.flow.trainingDay : fill(pl.flow.trainingDays, { n }); })()}</span>
              <em>{pl.flow.openWeek}</em>
            </button>
          );
        })()}
        <section className="pz-coming">
          <h3>{pl.flow.comingUp}</h3>
          {coming.length ? coming.map((x) => (
            <button key={x.key} type="button" className="pz-next-row" onClick={() => openWeek(x.week)}>
              <small>{short(lang, x.date)}</small><span><b>{x.title}</b><em>{x.sub}</em></span>
            </button>
          )) : <p className="muted">{pl.flow.nothingSoon}</p>}
        </section>
        <div className="pz-legend" aria-label={pl.legend}>
          {[...new Set(Object.values(plan.weeks || {}))].map((k) => <span key={k}><i style={{ background: COLORS[k] }} />{pl.phases[k]}</span>)}
        </div>
        <button className="btn-primary wide-btn pz-send" onClick={() => setView("send")}>{pl.flow.archersSend}</button>
        <div className="pz-more">
          <button className="btn-ghost small" onClick={() => setView("comps")}>{pl.comps} ({comps.length})</button>
          <button className="btn-ghost small" onClick={() => setView("cal")}>{pl.cyc.title}</button>
          <button className="btn-ghost small" onClick={() => setView("load")}>{pl.tabs.load}{warns.length ? ` (${warns.length})` : ""}</button>
          <button className="btn-ghost small" onClick={() => setView("rules")}>{pl.flow.adjust}</button>
        </div>
      </div>}

      {view === "season" && (
        <div className="btn-row pz-own">
          <button className="btn-ghost small" onClick={() => setName(plan.name)}>{pl.flow.rename}</button>
          <button className="btn-ghost small danger" onClick={remove}>{pl.flow.deletePlan}</button>
        </div>
      )}

      {view === "comps" && <>
        <div className="card">
          <div className="card-header"><div className="card-title">{pl.comps}</div><Help text={pl.help.comps} /></div>
          <Help text={{ title: tr.common.help, body: pl.compsIntro }} />
          {comps.map((c) => (
            <div key={c.id} className="pz-comp">
              <select value={c.priority} onChange={(e) => setCompField(c.id, "priority", e.target.value)} aria-label={pl.priority}>
                {["A", "B", "C"].map((p) => <option key={p} value={p}>{pl.prio[p]}</option>)}
              </select>
              <input value={c.name} onChange={(e) => setCompField(c.id, "name", e.target.value)} aria-label={pl.compName} />
              <input type="date" value={c.date} onChange={(e) => setCompField(c.id, "date", e.target.value)} aria-label={pl.compDate} />
              <button className="del-btn" onClick={() => removeComp(c.id)} aria-label={pl.remove}><Icon name="x" size={16} /></button>
            </div>
          ))}
          <div className="pz-comp">
            <select value={comp.priority} onChange={(e) => setComp({ ...comp, priority: e.target.value })} aria-label={pl.priority}>
              {["A", "B", "C"].map((p) => <option key={p} value={p}>{pl.prio[p]}</option>)}
            </select>
            <input aria-label={pl.compName} value={comp.name} placeholder={pl.compName} onChange={(e) => setComp({ ...comp, name: e.target.value })} />
            <input type="date" value={comp.date} onChange={(e) => setComp({ ...comp, date: e.target.value })} aria-label={pl.compDate} />
            <button className="btn-primary small" onClick={addComp} disabled={!comp.name.trim() || !comp.date}>{pl.add}</button>
          </div>
        </div>

        <p className="muted pz-ramadan"><Icon name="moon" size={16} /> {ramadan.length ? fill(pl.flow.ramadan, { from: short(lang, weekStart(year, Math.min(...ramadan))), to: short(lang, addDays(weekStart(year, Math.max(...ramadan)), 6)) }) : pl.flow.ramadanNone}</p>
      </>}
      {view === "cal" && <CycleCalendar {...{ plan, year, lang, pl, comps, exercises, shot, ramadan, goals, edited, today }} onPlan={setPlan} onTouch={touch} onDay={setDay}
        onAuto={(w) => rebuildWith({ edited: [...edited].filter((x) => x !== w) })} onRamadan={setRamadan} />}

      {view === "week" && weekOpen && <WeekDays key={weekOpen} w={weekOpen} {...{ plan, year, lang, pl, comps, exercises, shot, ramadan, goals, edited }}
        onWeek={openWeek} onDay={setDay} onDays={(days) => setPlan({ ...plan, days })} onSend={() => setView("send")}
        onTargets={(change) => touch(weekOpen, change)} onAuto={() => rebuildWith({ edited: [...edited].filter((x) => x !== weekOpen) })} onRamadan={(on) => setRamadan(weekOpen, on)} />}

      {view === "rules" && <>
        <RulesView {...{ rules, pl }} set={setRule} onReset={() => window.confirm(pl.confirmRules) && rebuildWith({ rules: {} })} />
        <div className="card">
        <div className="card-title">{pl.flow.paint}</div>
        <div className="phase-palette" aria-label={pl.legend}>
          {PHASES.map((k) => (
            <button key={k} className={`phase-chip ${armed === k ? "armed" : ""}`} aria-pressed={armed === k}
              style={{ background: COLORS[k] + "22", color: COLORS[k], borderColor: COLORS[k] }} onClick={() => setArmed(armed === k ? null : k)}>{pl.phases[k]}</button>
          ))}
          <button className={`phase-chip ${armed === "none" ? "armed" : ""}`} aria-pressed={armed === "none"} onClick={() => setArmed(armed === "none" ? null : "none")}>{pl.erase}</button>
        </div>
        <div className="pz-hintrow"><p className="muted" style={{ fontSize: 12 }}>{armed ? pl.paintHint : pl.tapHint}</p><Help text={pl.help.season} /></div>

        <div className="week-grid pz-grid">
          {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => {
            const k = plan.weeks?.[w], t = plan.targets?.[w], c = comps.find((x) => x.week === w);
            return (
              <button key={w} type="button" className={`week-cell ${sel === w ? "sel" : ""} ${w === nowWeek ? "now" : ""}`} onClick={() => paint(w)}
                style={k ? { background: COLORS[k] + "33", borderColor: COLORS[k] } : undefined} aria-label={`${pl.wk}${w} ${k ? pl.phases[k] : ""}`}>
                <span className="wk-num" style={{ color: k ? COLORS[k] : undefined }}>{pl.wk}{w}</span>
                {(t?.arrows || shot[w]) ? <span className="wk-arrows">{t?.arrows || "–"}{shot[w] ? <em>/{shot[w]}</em> : null}</span> : null}
                {c && <span className={`wk-comp p${c.priority}`}>{c.priority}</span>}
                {ramadan.includes(w) && <span className="wk-dot" title={pl.ramadan}><Icon name="moon" size={10} /></span>}
                {edited.has(w) && <span className="wk-edit" title={pl.editedWeek}>•</span>}
              </button>
            );
          })}
        </div>
        <p className="muted pz-key">{pl.gridKey}</p>

        {sel && <WeekEditor key={sel} w={sel} {...{ plan, year, lang, pl, shot, comps, ramadan, goals, exercises, edited }}
          onChange={(change) => touch(sel, change)} onAuto={() => rebuildWith({ edited: [...edited].filter((x) => x !== sel) })}
          onRamadan={(on) => setRamadan(sel, on)} onClose={() => setSel(null)} />}
        </div>
        <div className="btn-row">
          <button className="btn-ghost small" onClick={rebuild}>{pl.flow.rebuildAll}</button>
          <button className="btn-ghost small danger" onClick={clear}>{pl.flow.reset}</button>
        </div>
      </>}

      {view === "load" && <LoadView {...{ plan, year, pl, shot, byDay, warns, nowWeek }}
        onDismiss={(key) => setPlan({ ...plan, dismissed: [...(plan.dismissed || []), key] })}
        onRestore={() => setPlan({ ...plan, dismissed: [] })} onOpen={openWeek} />}

      {["cal", "comps", "rules", "load"].includes(view) && (
        <div className="btn-row pz-done">
          <button className="btn-primary" onClick={() => history.back()}>{pl.flow.done}</button>
          <button className="btn-ghost" onClick={() => setView("send")}>{pl.flow.archersSend}</button>
        </div>
      )}

      {view === "send" && <SendView {...{ plan, year, pl, lang, goals, exercises, shot, ramadan, nowWeek }} onSent={(at) => setPlan({ ...getPlanById(plan.id), sentAt: at })}
        onArchers={(list) => { assignArchers(plan.id, list); setPlanState(upgrade(getPlanById(plan.id), year)); }} />}
    </div>
  );
}
