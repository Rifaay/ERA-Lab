import { fill } from "../fill.js";
import { useEffect, useMemo, useState } from "react";
import { useBackLayer } from "../Sheet";
import { getPlanById, savePlan, assignArchers, getSessions, getGoals, getExercises, deletePlan, uid } from "../storage";
import { PHASES, COLORS, rulesOf, autoPlan, compsIn, short, weekStart, weekDays, ramadanWeeks, shotByDay, shotByWeek, warnings, dayFilled } from "../plan";
import { isoDay, planWeek, addDays } from "../stats";
import Help from "../Help";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Input, Select, RowButton } from "../components/parts";
import { SeasonChart, CycleCalendar, WeekDays } from "./PlanCalendar";
import { WeekEditor, LoadView, RulesView } from "./PlanPanels";
import { SendView } from "./PlanSend";
import PlanAI from "./PlanAI";
import { undoDraft } from "../planAi";


// An older plan: its tournaments (listed by week number) become B competitions on that week's first day, and the
// weeks the coach coloured count as edited, so building the season never paints over them.
const upgrade = (plan, year) => (plan.comps ? plan : {
  ...plan,
  comps: (plan.tournaments || []).map((t) => ({ id: t.id, name: t.name, date: weekStart(year, t.week), priority: "B" })),
  edited: plan.edited || Object.keys(plan.weeks || {}).map(Number),
});


// The competitions: priority, name, date, and a blank row to add one. Changing any of them rebuilds the season.
function CompsBox({ pl, comps, comp, setComp, setCompField, removeComp, addComp, intro }) {
  const prio = (v, on) => <Select value={v} onChange={(e) => on(e.target.value)} aria-label={pl.priority}>{["A", "B", "C"].map((p) => <option key={p} value={p}>{pl.prio[p]}</option>)}</Select>;
  const row = "grid grid-cols-[1fr_auto] gap-3 sm:grid-cols-[150px_1fr_170px_44px]";
  return (
    <Box title={<span className="flex items-center justify-between gap-3">{pl.comps}<Help text={pl.help.comps} /></span>}>
      {intro}
      {comps.map((c) => (
        <div key={c.id} className={row}>
          {prio(c.priority, (v) => setCompField(c.id, "priority", v))}
          <Button variant="outline" className="size-11 sm:order-last" onPress={() => removeComp(c.id)} aria-label={pl.remove}><Icon name="x" size={16} /></Button>
          <Input value={c.name} onChange={(e) => setCompField(c.id, "name", e.target.value)} aria-label={pl.compName} />
          <Input type="date" value={c.date} onChange={(e) => setCompField(c.id, "date", e.target.value)} aria-label={pl.compDate} />
        </div>
      ))}
      <div className={row}>
        {prio(comp.priority, (v) => setComp({ ...comp, priority: v }))}
        <Button className="h-11 px-4 sm:order-last sm:w-auto" onPress={addComp} isDisabled={!comp.name.trim() || !comp.date}>{pl.add}</Button>
        <Input aria-label={pl.compName} value={comp.name} placeholder={pl.compName} onChange={(e) => setComp({ ...comp, name: e.target.value })} />
        <Input type="date" value={comp.date} onChange={(e) => setComp({ ...comp, date: e.target.value })} aria-label={pl.compDate} />
      </div>
    </Box>
  );
}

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
  const [ai, setAi] = useState(false); // the Plan With AI sheet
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

  if (!plan) return <div className="screen"><div className="flex flex-col gap-6"><p className="text-muted-foreground">{pl.flow.gone}</p><Button variant="outline" className="h-11 self-start px-4" onPress={onBack}>{pl.flow.allPlans}</Button></div></div>;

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

  const ramadanLine = <p className="flex items-center gap-3 text-sm text-muted-foreground"><Icon name="moon" size={16} /> {ramadan.length ? fill(pl.flow.ramadan, { from: short(lang, weekStart(year, Math.min(...ramadan))), to: short(lang, addDays(weekStart(year, Math.max(...ramadan)), 6)) }) : pl.flow.ramadanNone}</p>;
  const compsProps = { pl, comps, comp, setComp, setCompField, removeComp, addComp };
  const phaseStyle = (k) => ({ background: COLORS[k] + "22", color: COLORS[k], borderColor: COLORS[k] });

  return (
    <div className="screen"><div className="flex flex-col gap-6 !max-w-[1280px]">
      <Button variant="ghost" className="h-11 self-start px-2" onPress={view === "season" ? onBack : () => history.back()}><Icon name="prev" size={16} />{view === "season" ? pl.flow.allPlans : pl.backToSeason}</Button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {name == null ? <h2 className="mb-0">{plan.name}</h2> : (
          <form className="flex min-w-0 flex-1 gap-3" onSubmit={rename}>
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={pl.flow.nameLabel} autoFocus />
            <Button type="submit" className="h-11 px-4" isDisabled={!name.trim()}>{pl.flow.saveName}</Button>
          </form>
        )}
        <Button variant="outline" className="h-11 px-4" onPress={() => setView("send")}>
          {plan.archers.length ? fill(plan.archers.length === 1 ? pl.flow.oneArcher : pl.flow.nArchers, { n: plan.archers.length }) : pl.flow.noArchers} · {year}
        </Button>
      </div>

      {view === "season" && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" className="h-11 px-4" onPress={() => setAi(true)}>{pl.ai.button}</Button>
          {plan.aiUndo && <Button variant="ghost" className="h-11 px-4" onPress={() => window.confirm(pl.ai.undoConfirm) && setPlan(undoDraft(plan))}>{pl.ai.undo}</Button>}
        </div>
      )}
      {ai && <PlanAI {...{ plan, year, lang, pl }} onApply={setPlan} onClosed={() => setAi(false)} />}

      {view === "season" && !built && <>
        <CompsBox {...compsProps} intro={<p className="text-sm text-muted-foreground">{pl.compsIntro}</p>} />
        {ramadanLine}
        <Box title={<span className="flex items-center justify-between gap-3">{pl.cyc.title}<Help text={{ title: tr.common.help, body: pl.cyc.buildNote }} /></span>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button className="h-12" onPress={() => setView("cal")}>{pl.cyc.planCal}</Button>
            <Button variant="outline" className="h-12" onPress={() => { build(); setView("cal"); }}>{pl.cyc.fillAuto}</Button>
          </div>
          <Button variant="outline" className="h-11" onPress={() => setView("send")}>{pl.flow.archersSend}</Button>
        </Box>
      </>}

      {view === "season" && built && <>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Box>
            <SeasonChart {...{ plan, year, lang, pl, comps, nowWeek }} onOpen={openWeek} />
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label={pl.legend}>
              {[...new Set(Object.values(plan.weeks || {}))].map((k) => <span key={k} className="inline-flex items-center gap-1.5"><i className="size-3 rounded-sm" style={{ background: COLORS[k] }} />{pl.phases[k]}</span>)}
            </div>
          </Box>
          <div className="flex min-w-0 flex-col gap-6">
            {nowWeek >= 1 && nowWeek <= 52 && (() => {
              const k = plan.weeks?.[nowWeek], t = +plan.targets?.[nowWeek]?.arrows || 0, s0 = weekStart(year, nowWeek);
              const days = weekDays(year, nowWeek), sum = days.reduce((n, iso) => n + (+plan.days?.[iso]?.arrows || 0), 0);
              return (
                <Button variant="outline" className="h-auto w-full flex-col items-start gap-1 whitespace-normal rounded-xl p-4 text-start" onPress={() => openWeek(nowWeek)}>
                  <small className="text-muted-foreground">{fill(pl.flow.thisWeek, { from: short(lang, s0), to: short(lang, days.at(-1)) })}</small>
                  <b className="text-lg">{k ? pl.phases[k] : pl.flow.notPlanned} · {pl.wk}{nowWeek}</b>
                  <span>{t ? fill(pl.flow.planned, { p: sum, t }) : fill(pl.flow.plannedOnly, { p: sum })} · {(() => { const n = days.filter((iso) => dayFilled(plan.days?.[iso])).length; return n === 1 ? pl.flow.trainingDay : fill(pl.flow.trainingDays, { n }); })()}</span>
                  <em className="font-semibold not-italic text-primary">{pl.flow.openWeek}</em>
                </Button>
              );
            })()}
            <Box title={pl.flow.comingUp}>
              {coming.length ? coming.map((x) => (
                <RowButton key={x.key} onPress={() => openWeek(x.week)}>
                  <span className="flex min-w-0 flex-col"><b>{x.title}</b><span className="text-xs text-muted-foreground">{x.sub}</span></span>
                  <small className="text-muted-foreground">{short(lang, x.date)}</small>
                </RowButton>
              )) : <p className="text-muted-foreground">{pl.flow.nothingSoon}</p>}
            </Box>
          </div>
        </div>
        <Button className="h-12 w-full text-base" onPress={() => setView("send")}>{pl.flow.archersSend}</Button>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Button variant="outline" className="h-11" onPress={() => setView("comps")}>{pl.comps} ({comps.length})</Button>
          <Button variant="outline" className="h-11" onPress={() => setView("cal")}>{pl.cyc.title}</Button>
          <Button variant="outline" className="h-11" onPress={() => setView("load")}>{pl.tabs.load}{warns.length ? ` (${warns.length})` : ""}</Button>
          <Button variant="outline" className="h-11" onPress={() => setView("rules")}>{pl.flow.adjust}</Button>
        </div>
      </>}

      {view === "season" && (
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" className="h-11 px-4" onPress={() => setName(plan.name)}>{pl.flow.rename}</Button>
          <Button variant="destructive" className="h-11 px-4" onPress={remove}>{pl.flow.deletePlan}</Button>
        </div>
      )}

      {view === "comps" && <>
        <CompsBox {...compsProps} intro={<p className="text-sm text-muted-foreground">{pl.compsIntro}</p>} />
        {ramadanLine}
      </>}
      {view === "cal" && <CycleCalendar {...{ plan, year, lang, pl, comps, exercises, shot, ramadan, goals, edited, today }} onPlan={setPlan} onTouch={touch} onDay={setDay}
        onAuto={(w) => rebuildWith({ edited: [...edited].filter((x) => x !== w) })} onRamadan={setRamadan} />}

      {view === "week" && weekOpen && <WeekDays key={weekOpen} w={weekOpen} {...{ plan, year, lang, pl, comps, exercises, shot, ramadan, goals, edited }}
        onWeek={openWeek} onDay={setDay} onDays={(days) => setPlan({ ...plan, days })} onSend={() => setView("send")}
        onTargets={(change) => touch(weekOpen, change)} onAuto={() => rebuildWith({ edited: [...edited].filter((x) => x !== weekOpen) })} onRamadan={(on) => setRamadan(weekOpen, on)} />}

      {view === "rules" && <>
        <RulesView {...{ rules, pl }} set={setRule} onReset={() => window.confirm(pl.confirmRules) && rebuildWith({ rules: {} })} />
        <Box title={pl.flow.paint}>
          <ToggleGroup selectionMode="single" selectedKeys={armed ? [armed] : []} onSelectionChange={(k) => setArmed([...k][0] ?? null)} aria-label={pl.legend} className="flex-wrap">
            {PHASES.map((k) => <ToggleGroupItem key={k} id={k} variant="outline" className="h-11 px-4 font-semibold data-selected:!ring-2 data-selected:!ring-black" style={phaseStyle(k)}>{pl.phases[k]}</ToggleGroupItem>)}
            <ToggleGroupItem id="none" variant="outline" className="h-11 px-4 font-semibold data-selected:!ring-2 data-selected:!ring-black">{pl.erase}</ToggleGroupItem>
          </ToggleGroup>
          <div className="flex items-start justify-between gap-3"><p className="text-xs text-muted-foreground">{armed ? pl.paintHint : pl.tapHint}</p><Help text={pl.help.season} /></div>

          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8 lg:grid-cols-13">
            {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => {
              const k = plan.weeks?.[w], t = plan.targets?.[w], c = comps.find((x) => x.week === w);
              return (
                <Button key={w} variant="outline" className={`relative h-auto min-h-11 flex-col gap-0 px-1 py-1 text-xs ${sel === w ? "!ring-2 !ring-black" : ""} ${w === nowWeek ? "border-2 !border-black" : ""}`} onPress={() => paint(w)}
                  style={k ? { background: COLORS[k] + "33", borderColor: COLORS[k] } : undefined} aria-label={`${pl.wk}${w} ${k ? pl.phases[k] : ""}`}>
                  <b style={{ color: k ? COLORS[k] : undefined }}>{pl.wk}{w}</b>
                  {(t?.arrows || shot[w]) ? <span>{t?.arrows || "–"}{shot[w] ? <em className="text-muted-foreground not-italic">/{shot[w]}</em> : null}</span> : null}
                  {c && <span className="absolute -top-1.5 -end-1 grid size-4 place-items-center rounded-full bg-black text-[10px] font-bold text-white">{c.priority}</span>}
                  {ramadan.includes(w) && <span className="absolute start-0.5 top-0.5" title={pl.ramadan}><Icon name="moon" size={10} /></span>}
                  {edited.has(w) && <span className="absolute bottom-0 end-1" title={pl.editedWeek}>•</span>}
                </Button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{pl.gridKey}</p>

          {sel && <WeekEditor key={sel} w={sel} {...{ plan, year, lang, pl, shot, comps, ramadan, goals, exercises, edited }}
            onChange={(change) => touch(sel, change)} onAuto={() => rebuildWith({ edited: [...edited].filter((x) => x !== sel) })}
            onRamadan={(on) => setRamadan(sel, on)} onClose={() => setSel(null)} />}
        </Box>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" className="h-11 px-4" onPress={rebuild}>{pl.flow.rebuildAll}</Button>
          <Button variant="destructive" className="h-11 px-4" onPress={clear}>{pl.flow.reset}</Button>
        </div>
      </>}

      {view === "load" && <LoadView {...{ plan, year, pl, shot, byDay, warns, nowWeek }}
        onDismiss={(key) => setPlan({ ...plan, dismissed: [...(plan.dismissed || []), key] })}
        onRestore={() => setPlan({ ...plan, dismissed: [] })} onOpen={openWeek} />}

      {["cal", "comps", "rules", "load"].includes(view) && (
        <div className="flex flex-wrap gap-3">
          <Button className="h-12 flex-1 px-6" onPress={() => history.back()}>{pl.flow.done}</Button>
          <Button variant="outline" className="h-12 px-4" onPress={() => setView("send")}>{pl.flow.archersSend}</Button>
        </div>
      )}

      {view === "send" && <SendView {...{ plan, year, pl, lang, goals, exercises, shot, ramadan, nowWeek }} onSent={(at) => setPlan({ ...getPlanById(plan.id), sentAt: at })}
        onArchers={(list) => { assignArchers(plan.id, list); setPlanState(upgrade(getPlanById(plan.id), year)); }} />}
    </div></div>
  );
}
