import { fill } from "../fill.js";
import { useMemo, useState } from "react";
import { getAthletes, getSessions, getAssessments, getGoals } from "../storage";
import { roster } from "../insights";
import Icon from "../icons";
import { ToggleButton } from "react-aria-components";
import { Button } from "@/components/ui/button";
import { Box, Figure, RowButton } from "../components/parts";

// Archers tab: everyone the coach trains, those who need the coach first. Tapping one opens their page.
export default function Roster({ tr, tick, live = [], onOpen, onNew, activeId = "" }) {
  const r = tr.roster, h = tr.home;
  const [q, setQ] = useState("");
  const [needOnly, setNeedOnly] = useState(false);
  const { rows, needN } = useMemo(() => {
    const { need, onTrack } = roster(getAthletes(), { sessions: getSessions(), assessments: getAssessments(), goals: getGoals() });
    return { rows: [...need, ...onTrack], needN: need.length };
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const shooting = new Set(live.map((x) => x.athlete.id));
  const shown = rows.filter((f) => f.athlete.name.toLowerCase().includes(q.trim().toLowerCase())
    && (!needOnly || f.reasons.length));
  const reason = (x) => ({ none: h.whyNone, idle: fill(h.whyIdle, { days: x.days }), rubric: fill(h.whyRubric, { from: (x.from ?? 0).toFixed(1), to: (x.to ?? 0).toFixed(1) }),
    goal: fill(h.whyGoal, { name: x.name }), score: fill(h.whyScore, { from: (x.from ?? 0).toFixed(2), to: (x.to ?? 0).toFixed(2) }) })[x.kind];

  return (
    <div className="screen">
      <Box>
        <div className="flex gap-3">
          <div className="picker-search">
            <Icon name="search" size={18} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={r.search} aria-label={r.search} />
          </div>
          <ToggleButton data-slot="button" isSelected={needOnly} onChange={setNeedOnly} aria-label={fill(r.need, { n: needN })}
            className="relative grid size-11 flex-none place-items-center rounded-lg border border-border data-selected:bg-foreground data-selected:text-background">
            <Icon name="bell" size={20} />
            {needN > 0 && <b aria-hidden="true" className="absolute -end-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-xs text-white">{needN}</b>}
          </ToggleButton>
        </div>

        {shown.length ? (
          <ul className="list-none">
            {shown.map((f) => {
              const on = f.athlete.id === activeId;
              return (
                <li key={f.athlete.id} className="border-b border-border py-1 last:border-b-0">
                  <RowButton className={on ? "bg-accent !px-2" : ""} aria-current={on ? "true" : undefined} onPress={() => onOpen(f.athlete.id)}>
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">{f.athlete.name}</span>
                      {f.reasons.length > 0 && <span className="text-xs font-semibold text-destructive">{reason(f.reasons[0])}</span>}
                      {shooting.has(f.athlete.id) && <span className="text-xs font-semibold text-destructive">{r.live}</span>}
                    </span>
                    {f.avg != null && <Figure className={`flex items-center gap-1 text-xl ${f.trend === "down" ? "text-destructive" : ""}`}>{f.avg.toFixed(2)}{f.trend === "down" && <Icon name="fall" size={16} label={h.down} />}</Figure>}
                  </RowButton>
                </li>
              );
            })}
          </ul>
        ) : <p>{rows.length ? r.none : r.empty}</p>}

        <Button variant="outline" className="h-11 w-full" onPress={onNew}><Icon name="plus" size={18} />{r.add}</Button>
      </Box>
    </div>
  );
}
