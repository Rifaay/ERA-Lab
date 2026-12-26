import { fill } from "../fill.js";
import { initials } from "../ui";
import { useState } from "react";
import { getPlans, getAthletes, newPlan, deletePlan, LEVELS } from "../storage";
import { COLORS, compsIn } from "../plan";
import { isoDay, planWeek } from "../stats";
import SwipeRow from "../SwipeRow";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Field, Input } from "../components/parts";


// Plan tab: every plan the coach has made, each with its season at a glance, who follows it and what comes next.
// A plan is made once (name, level, season) and then given to archers from inside it.
export default function Plans({ tr, onOpen }) {
  const p = tr.plans, pl = tr.planner;
  const today = isoDay(new Date()), year = +today.slice(0, 4), week = planWeek(today);
  const [making, setMaking] = useState(false);
  const [form, setForm] = useState({ name: "", level: "performance", year: year + (today.slice(5, 7) === "12") }); // in December the plan is for next season
  const [, setTick] = useState(0);
  const athletes = getAthletes(), byId = Object.fromEntries(athletes.map((a) => [a.id, a]));
  const plans = getPlans().sort((a, b) => b.year - a.year || a.name.localeCompare(b.name));
  const planned = new Set(plans.filter((x) => x.year === year).flatMap((x) => x.archers));
  const without = athletes.filter((a) => !planned.has(a.id));
  const sample = p.sample;

  const create = () => {
    if (!form.name.trim()) return;
    onOpen(newPlan(form).id);
  };
  const remove = (x) => {
    if (!window.confirm(fill(p.confirmDelete, { name: x.name }))) return false;
    deletePlan(x.id); setTick((n) => n + 1);
  };

  if (making) return (
    <div className="screen"><div className="flex flex-col gap-6 !max-w-[1280px]">
      <Button variant="ghost" className="h-11 self-start px-2" onPress={() => setMaking(false)}><Icon name="prev" size={16} />{p.title}</Button>
      <Box title={p.newTitle}>
        <Field label={p.name}><Input value={form.name} placeholder={fill(p.namePh, { year: form.year })} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
        <fieldset className="flex flex-col gap-3 border-0 p-0">
          <legend className="mb-1 text-sm font-semibold">{p.forWho}</legend>
          {Object.keys(LEVELS).map((k) => (
            <label key={k} className="flex min-h-11 cursor-pointer flex-col rounded-lg border border-border p-3 text-foreground has-checked:border-foreground has-checked:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
              <input type="radio" name="level" className="sr-only" checked={form.level === k} onChange={() => setForm({ ...form, level: k })} />
              <b>{p.levels[k]}</b><small className="text-muted-foreground">{p.levelSub[k]}</small>
            </label>
          ))}
          <p className="text-xs text-muted-foreground">{p.levelNote}</p>
        </fieldset>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold">{p.season}</span>
          <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[String(form.year)]} onSelectionChange={(k) => setForm({ ...form, year: +[...k][0] })} aria-label={p.season} spacing={1} className="w-full rounded-xl bg-muted p-1.5">
            {[year, year + 1].map((y) => <ToggleGroupItem key={y} id={String(y)} className="h-11 flex-1 font-semibold data-selected:!bg-foreground data-selected:!text-background">{y}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <Button className="h-11 w-full text-base" onPress={create} isDisabled={!form.name.trim()}>{p.create}</Button>
        <p className="text-xs text-muted-foreground">{p.afterCreate}</p>
      </Box>
    </div></div>
  );

  return (
    <div className="screen"><div className="flex flex-col gap-6 !max-w-[1280px]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="mb-0">{p.title}</h2>
        <Button className="h-11 px-4" onPress={() => setMaking(true)}><Icon name="plus" size={18} />{p.new}</Button>
      </div>
      {!plans.length && <Box><p>{p.none}</p></Box>}
      {!plans.length && sample && (
        <Box title={sample.title}>
          <p className="text-xs text-muted-foreground"><b>{sample.label}</b> · {sample.notSaved}</p>
          <p className="text-sm">{sample.duration} · {sample.volume}</p>
          <div className="flex justify-between text-sm"><b>{sample.progress}</b><span>{sample.progressWeeks}</span></div>
          <Progress value={(6 / 16) * 100} aria-label={`${sample.progress}: ${sample.progressWeeks}`} />
          <div><h4 className="mb-1">{sample.objectiveTitle}</h4><p>{sample.objective}</p></div>
          <div><h4 className="mb-1">{sample.weekTitle}</h4>
            <ul className="list-none">{sample.sessions.map((s) => (
              <li key={s.day} className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-b-0">
                <span className="flex min-w-0 flex-col"><b>{s.day} · {s.focus}</b><small className="text-muted-foreground">{s.drill}</small></span><span>{s.target}</span>
              </li>))}</ul></div>
        </Box>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((x) => {
          const k = x.year === year ? x.weeks?.[week] : null;
          const next = compsIn(x.comps, x.year).filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
          const inWeeks = next ? Math.max(0, Math.round((new Date(next.date) - new Date(today)) / 6048e5)) : null;
          return (
            <SwipeRow key={x.id} label={p.delete} onDelete={() => remove(x)}>
              <Button variant="outline" onPress={() => onOpen(x.id)} className={`h-auto w-full flex-col items-stretch gap-3 whitespace-normal rounded-xl p-4 text-start ${x.archers.length ? "" : "border-dashed"}`}>
                <span className="flex items-start justify-between gap-3">
                  <span className="flex min-w-0 flex-col"><b className="text-lg">{x.name}</b><small className="text-muted-foreground">{k ? `${pl.phases[k]} · ${pl.wk}${week}` : x.year !== year ? String(x.year) : `${pl.flow.notPlanned} · ${pl.wk}${week}`}</small></span>
                  <span className="flex" aria-label={fill(p.archersN, { n: x.archers.length })}>
                    {x.archers.slice(0, 3).map((id) => <i key={id} className="-ms-1.5 grid size-8 place-items-center rounded-full border-2 border-background bg-muted text-xs font-bold not-italic first:ms-0">{initials(byId[id]?.name || "?")}</i>)}
                    {x.archers.length > 3 && <i className="-ms-1.5 grid size-8 place-items-center rounded-full border-2 border-background bg-muted text-xs font-bold not-italic">+{x.archers.length - 3}</i>}
                  </span>
                </span>
                <span className="flex h-3 gap-px" aria-hidden="true">
                  {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => <i key={w} className={`flex-1 rounded-[1px] bg-muted ${x.year === year && w === week ? "outline-2 outline-foreground" : ""}`} style={x.weeks?.[w] ? { background: COLORS[x.weeks[w]] } : undefined} />)}
                </span>
                <small className="text-muted-foreground">{!x.archers.length ? p.draft : next ? fill(p.next, { prio: next.priority, name: next.name, n: inWeeks }) : compsIn(x.comps, x.year).length ? p.compsDone : p.noComps}</small>
              </Button>
            </SwipeRow>
          );
        })}
      </div>
      {plans.length > 0 && without.length > 0 && (
        <Box title={fill(without.length === 1 ? p.withoutOne : p.withoutN, { n: without.length })}>
          <small className="text-muted-foreground">{without.map((a) => a.name).join(", ")}</small>
        </Box>
      )}
      {plans.length > 0 && <p className="text-xs text-muted-foreground">{p.swipe}</p>}
    </div></div>
  );
}
