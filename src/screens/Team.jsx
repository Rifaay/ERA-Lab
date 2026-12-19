import { fill } from "../fill.js";
import { useMemo, useState } from "react";
import { getAthletes, getSessions, getAssessments, getGoals, getPlans, planFor } from "../storage";
import { isoDay, addDays, planWeek } from "../stats";
import { shotByDay } from "../plan";
import { roster } from "../insights";
import { readinessBoard, band } from "../readiness";
import { readyText } from "../readinessText";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TeamChart } from "../components/charts";
import { Box, Figure } from "../components/parts";
import { isLinked } from "../archer";

const one = (n) => n.toFixed(1), two = (n) => n.toFixed(2);

// One archer: the name opens their page; `end` is the figure or the action, `children` sit underneath.
function ArcherRow({ name, sub, warn, onOpen, end, children }) {
  return (
    <li className="flex flex-col gap-1.5 border-b border-border py-2 last:border-b-0">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 flex-col items-start gap-0 whitespace-normal px-0 text-start" onPress={onOpen}>
          <span className="font-semibold">{name}</span>
          {sub && <span className={`text-xs ${warn ? "font-semibold text-destructive" : "font-normal text-muted-foreground"}`}>{sub}</span>}
        </Button>
        {end}
      </div>
      {children}
    </li>
  );
}

// Today → Team: one list of archers read three ways (who needs the coach, readiness, arrows against the plan), and
// the team's arrows week by week.
export default function Team({ tr, lang, tick, onOpen, onGo }) {
  const h = tr.home, t = tr.today;
  const [tab, setTab] = useState("need");
  const { need, board, rows, weeks } = useMemo(() => {
    const athletes = getAthletes(), sessions = getSessions(), assessments = getAssessments();
    const today = isoDay(new Date()), split = roster(athletes, { sessions, assessments, goals: getGoals() });
    const days = Object.fromEntries(athletes.map((a) => [a.id, shotByDay(sessions, a.id)]));
    const span = (byDay, end, n) => { let t = 0; for (let i = 0; i < n; i++) t += byDay[addDays(end, -i)] || 0; return t; };
    // What the plan asked of these seven days: the planned days' arrows, or else this week's target.
    const asked = (id) => {
      const plan = planFor(id, +today.slice(0, 4));
      let n = 0;
      for (let i = 0; i < 7; i++) n += +plan?.days?.[addDays(today, -i)]?.arrows || 0;
      return n || +plan?.targets?.[planWeek(today)]?.arrows || 0;
    };
    return {
      ...split, board: readinessBoard(athletes, { sessions, assessments, plans: getPlans() }, today),
      rows: [...split.need, ...split.onTrack].map((f) => ({ ...f, week: span(days[f.athlete.id], today, 7), asked: asked(f.athlete.id) })),
      weeks: Array.from({ length: 8 }, (_, i) => { const end = addDays(today, -7 * (7 - i)); return { end, n: Object.values(days).reduce((t, d) => t + span(d, end, 7), 0) }; }),
    };
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const shortDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale, { day: "numeric", month: "short" }); };
  const score = (f) => board[f.athlete.id].score ?? 101; // lowest first; no score yet goes last
  const lastShot = (f) => (f.lastDays == null ? t.never : f.lastDays <= 0 ? t.today : f.lastDays === 1 ? t.yesterday : fill(t.ago, { n: f.lastDays }));
  const tabs = { need: [t.sortNeed, t.subNeed], ready: [t.sortReady, t.subReady], shot: [t.sortShot, t.subShot] };

  // Each reason names what to do about it, and where.
  const why = (r) => ({
    none:   [h.whyNone, "range"],
    idle:   [fill(h.whyIdle, { days: r.days }), "planner"],
    rubric: [fill(h.whyRubric, { from: one(r.from ?? 0), to: one(r.to ?? 0) }), "rubric"],
    goal:   [fill(h.whyGoal, { name: r.name }), "goals"],
    score:  [fill(h.whyScore, { from: two(r.from ?? 0), to: two(r.to ?? 0) }), "session"],
  })[r.kind];

  const needRow = (f) => {
    const [text, to] = why(f.reasons[0]);
    const watch = to === "range" && isLinked(f.athlete.id); // an archer with their own app plots there; the coach watches
    return (
      <ArcherRow key={f.athlete.id} name={f.athlete.name} warn onOpen={() => onOpen(f.athlete.id)}
        sub={f.reasons.length > 1 ? `${text} · ${fill(h.more, { n: f.reasons.length - 1 })}` : text}
        end={<Button variant="outline" className="h-11 px-3" onPress={() => onGo(f.athlete.id, watch ? "live" : to)}>{watch ? tr.live.watch : h.act[to]}</Button>} />
    );
  };
  const readyRow = (f) => {
    const q = board[f.athlete.id];
    return (
      <ArcherRow key={f.athlete.id} name={f.athlete.name} onOpen={() => onOpen(f.athlete.id)}
        sub={q.score == null ? tr.readiness.none : [tr.readiness.bands[band(q.score)], readyText(q, tr.readiness).weak].filter(Boolean).join(" · ")}
        end={<Figure data-latin className="text-2xl">{q.score ?? "–"}</Figure>}>
        {q.score != null && <Progress aria-label={`${t.ready}: ${f.athlete.name}`} value={q.score} />}
      </ArcherRow>
    );
  };
  const shotRow = (f) => (
    <ArcherRow key={f.athlete.id} name={f.athlete.name} sub={lastShot(f)} onOpen={() => onOpen(f.athlete.id)}
      end={<span className="whitespace-nowrap"><Figure data-latin className="text-2xl">{f.week}</Figure>{f.asked > 0 && <span className="text-xs text-muted-foreground"> {fill(t.of, { n: f.asked })}</span>}</span>}>
      {f.asked > 0 && <Progress aria-label={`${t.sortShot}: ${f.athlete.name}`} value={Math.min(100, (100 * f.week) / f.asked)} />}
    </ArcherRow>
  );
  const list = tab === "need" ? need.map(needRow) : tab === "ready" ? [...rows].sort((x, y) => score(x) - score(y)).map(readyRow) : [...rows].sort((x, y) => y.week - x.week).map(shotRow);

  return (
    <div className="screen">
      <div className="grid !max-w-[1280px] gap-6 min-[900px]:grid-cols-2 min-[900px]:items-start">
        <Box title={t.team}>
          <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[tab]} onSelectionChange={(keys) => setTab([...keys][0])} aria-label={t.sort} spacing={1} className="w-full rounded-xl bg-muted p-1.5">
            {Object.entries(tabs).map(([k, [label]]) => <ToggleGroupItem key={k} id={k} className="h-11 flex-1 px-2 font-semibold data-selected:!bg-black data-selected:!text-white">{label}</ToggleGroupItem>)}
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">{tabs[tab][1]}</p>
          {list.length ? <ul className="list-none">{list}</ul> : <p>{h.needNone}</p>}
        </Box>
        <Box title={t.weeks}>
          <TeamChart title={t.kShot} data={weeks.map((w) => ({ week: shortDate(w.end), n: w.n }))} describe={(d) => fill(t.weekBar, { date: d.week, n: d.n })} />
        </Box>
      </div>
    </div>
  );
}
