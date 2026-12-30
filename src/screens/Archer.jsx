import { fill } from "../fill.js";
import { gearLine } from "../gear";
import { waName } from "../ui";
import { getAthletes, getSessions, getAssessments, getGoals, planFor, getReviews, calcWACategory } from "../storage";
import { athleteFacts, arrowAvg, daysSince } from "../insights";
import { readiness } from "../readiness";
import { readyText } from "../readinessText";
import { reviewFacts } from "../review";
import { arrowsOf } from "../review/habits";
import Icon from "../icons";
import { isoDay as isoDayOf } from "../stats";
import { daysIn } from "../attendance";
import { getAttendance } from "../storage";
import { ArcherLink } from "./Live";
import { useState } from "react";
import { OverviewScreen } from "../SessionOverview";
import { Button } from "@/components/ui/button";
import { Box, Figure, RowButton } from "../components/parts";
import { TrendChart } from "../components/charts";


// One fact about where the archer stands; tapping it opens that part.
function Stand({ to, label, fact, sub, warn, fig, onGo }) {
  return (
    <li className="border-b border-border py-1 last:border-b-0">
      <RowButton onPress={() => onGo(to)}>
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{fact}</span>
          <span className="text-xs font-normal text-muted-foreground">{label}</span>
          {sub && <span className={`text-xs ${warn ? "font-semibold text-destructive" : "font-normal text-muted-foreground"}`}>{sub}</span>}
        </span>
        <span className="flex items-center gap-3">{fig !== "" && fig != null && <Figure className="text-2xl">{fig}</Figure>}<Icon name="next" size={18} /></span>
      </RowButton>
    </li>
  );
}

// One archer's coaching cycle on one screen: plan, range, assessment, goals, report. Each row opens its stage.
export default function Archer({ tr, lang, selectedId, onGo, onLink, onCall }) {
  const a = tr.archer, h = tr.home;
  const athlete = getAthletes().find((x) => x.id === selectedId);
  const [viewing, setViewing] = useState(null); // the range session whose overview is open
  if (!athlete) return (
    <div className="screen"><div className="no-athlete"><div className="no-athlete-icon"><Icon name="archer" size={56} /></div><div className="no-athlete-text">{tr.session.noAthlete}</div></div></div>
  );

  const now = new Date();
  const f = athleteFacts(athlete, { sessions: getSessions(), assessments: getAssessments(), goals: getGoals() }, now);
  const rv = reviewFacts(getReviews(), athlete.id);
  const measured = arrowsOf(getReviews(), athlete.id);
  const when = (days) => (days === 0 ? h.today : days === 1 ? h.yesterday : fill(h.daysAgo, { days }));
  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  
  // The planner numbers weeks 1 to 52 from 1 January.
  const week = Math.min(52, Math.floor((now - new Date(now.getFullYear(), 0, 1)) / (7 * 86400000)) + 1);
  const plan = planFor(athlete.id, now.getFullYear()); // the plan this archer follows this season, if any
  const phase = plan?.weeks?.[week];
  const todayIso = isoDayOf(now), nextEvent = (plan?.comps || []).filter((c) => c.date >= todayIso).sort((x, y) => x.date.localeCompare(y.date))[0];

  const rd = readiness(athlete, { sessions: getSessions(), assessments: getAssessments(), plan }, todayIso), rt = readyText(rd, tr.readiness);
  const stageNum = Number(athlete.stage || 0);
  const wa = waName(calcWACategory(athlete), tr.profile.wa);
  const meta = [`${fill(a.stage, { n: stageNum + 1 })} ${tr.profile.stages[stageNum]?.split("— ")[1] || ""}`.trim(),
    wa || (athlete.discipline === "barebow" ? tr.profile.barebow : tr.profile.recurve)].filter(Boolean).join(" · ");

  const lastRange = getSessions().filter((x) => x.athleteId === athlete.id && x.range).sort((x, y) => y.range.start_ms - x.range.start_ms)[0]?.range;
  if (viewing) return <OverviewScreen s={viewing} tr={tr} lang={lang} onClosed={() => setViewing(null)} />;

  // Averages only compare at the same distance (see insights.js), so the line follows the latest session's distance.
  const scored = getSessions().filter((x) => x.athleteId === athlete.id && arrowAvg(x) != null && !x.range?.match).sort((x, y) => x.date.localeCompare(y.date));
  const distance = String(scored.at(-1)?.distance || "");
  const trend = scored.filter((x) => String(x.distance || "") === distance).slice(-10).map((x) => {
    const [y, m, d] = x.date.split("-").map(Number);
    return { day: new Date(y, m - 1, d).toLocaleDateString(locale, { day: "numeric", month: "short" }), avg: +arrowAvg(x).toFixed(2) };
  });

  const month = now.toLocaleDateString(locale, { month: "short" });
  const tiles = [
    { to: "session", icon: "list", dark: true, fig: f.avg != null ? f.avg.toFixed(2) : "—", label: tr.shell.hub.session, sub: f.last ? fill(a.sessions30, { n: f.sessions30 }) : a.noSession, warn: f.reasons.some((r) => r.kind === "idle") },
    { to: "rubric", icon: "assess", fig: f.rubric != null ? f.rubric.toFixed(1) : "—", label: tr.shell.hub.rubric, sub: f.rubricDate ? fill(a.assessed, { when: when(daysSince(f.rubricDate, now)).toLowerCase() }) : a.noRubric, warn: f.rubricTrend === "down" },
    { to: "goals", icon: "flag", fig: f.openGoals.length || "—", label: tr.shell.hub.goals, sub: f.overdue.length ? fill(a.overdue, { name: f.overdue[0].name }) : f.openGoals.length ? fill(a.goalsOpen, { n: f.openGoals.length }) : a.noGoals, warn: f.overdue.length > 0 },
    { to: "report", icon: "file", fig: month, label: a.report, sub: a.reportFact },
  ];

  return (
    <div className="screen">
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><h2 className="mb-0 text-3xl">{athlete.name}</h2><p className="text-xs">{meta}</p></div>
          <Button variant="outline" className="h-11 px-3" onPress={() => onGo("profile")}><Icon name="edit" size={18} />{a.edit}</Button>
        </div>

        {lastRange && <Button className="h-11 w-full text-base font-bold" onPress={() => setViewing(lastRange)}><Icon name="target" size={20} />{tr.range.ov.openLast}</Button>}

        {onCall && <Button variant="outline" className="h-11 w-full text-base font-bold" onPress={onCall}><Icon name="clip" size={20} />{tr.call.start}</Button>}

        <div className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-4">
          {tiles.map((x) => (
            <Button key={x.to} variant="ghost" onPress={() => onGo(x.to)}
              className={`h-auto min-w-0 flex-col items-start justify-between gap-1 whitespace-normal rounded-lg p-3 text-start ${x.dark ? "bg-black text-white hover:bg-black hover:text-white" : "bg-muted"}`}>
              <span className={`text-xs font-normal ${x.dark ? "" : "text-muted-foreground"}`}>{x.label}</span>
              <Figure className={`text-3xl ${x.dark ? "text-[#ff0]" : ""}`}>{x.fig}</Figure>
              <span className={`text-xs ${x.warn ? `font-semibold ${x.dark ? "text-[#ff0]" : "text-destructive"}` : `font-normal ${x.dark ? "" : "text-muted-foreground"}`}`}>{x.sub}</span>
            </Button>
          ))}
        </div>

        <div className="grid gap-6 min-[1200px]:grid-cols-2 min-[1200px]:items-start">
          <Box title={a.stand}>
            <ul className="list-none">
              <Stand onGo={onGo} to="planner" label={a.plan}
                fact={plan ? `${plan.name}${phase ? ` · ${tr.planner.phases[phase] || phase}` : ""}` : a.noPlan}
                sub={nextEvent ? fill(a.nextComp, { name: nextEvent.name, date: nextEvent.date }) : null} />
              <Stand onGo={onGo} to="stats" label={tr.readiness.label} fact={rt.head} sub={rt.weak || null}
                warn={rd.score != null && rd.score < 50} fig={rd.score} />
              <Stand onGo={onGo} to="attendance" label={tr.att.month} fact={fill(tr.att.days, { n: daysIn(getAttendance(), athlete.id, todayIso.slice(0, 7)) })} />
              <Stand onGo={onGo} to="equipment" label={tr.equip.title} fact={gearLine(athlete.gear?.at(-1), { lb: tr.equip.lb, in: tr.equip.in, mm: tr.equip.mm }) || tr.equip.none} />
              <Stand onGo={onGo} to="clips" label={a.review}
                fact={!rv.count ? a.noReview : rv.count === 1 ? a.reviewOne : fill(a.reviewMany, { n: rv.count })}
                sub={rv.waiting ? fill(a.clipsWaiting, { n: rv.waiting }) : null}
                warn={rv.faulty > 0 && rv.faulty === rv.count} />
              {measured.length > 0 && <Stand onGo={onGo} to="form" label={tr.form.screen} fact={fill(tr.form.count, { n: measured.length, days: new Set(measured.map((x) => x.date)).size })} />}
            </ul>
            <Button variant="outline" className="h-11 w-full" onPress={() => onGo("range")}><Icon name="target" size={20} />{a.start}</Button>
          </Box>

          <div className="flex min-w-0 flex-col gap-6">
            {trend.length > 1 && (
              <Box title={distance ? `${a.trend} (${distance} ${tr.common.m})` : a.trend}>
                <TrendChart title={a.trend} data={trend} describe={(d) => `${d.day}: ${d.avg}`} />
              </Box>
            )}
            <ArcherLink tr={tr} athlete={athlete} onChange={onLink} />
          </div>
        </div>
      </div>
    </div>
  );
}
