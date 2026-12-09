import { gearLine } from "../gear";
import { getAthletes, getSessions, getAssessments, getGoals, planFor, getReviews, calcWACategory } from "../storage";
import { athleteFacts, daysSince } from "../insights";
import { readiness } from "../readiness";
import { readyText } from "../readinessText";
import { reviewFacts } from "../review";
import Icon from "../icons";
import { isoDay as isoDayOf } from "../stats";
import { ArcherLink } from "./Live";
import { useState } from "react";
import { OverviewScreen } from "../SessionOverview";

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

function Row({ to, label, fact, sub, warn, fig, children, onGo }) {
  return (
  <button className="cycle-row" onClick={() => onGo(to)}>
    <span className="cycle-label">{label}</span>
    <span>
      <span className="cycle-fact" style={{ display: "block" }}>{fact}</span>
      {children}
      {sub && <span className={`cycle-sub ${warn ? "warn" : ""}`} style={{ display: "block" }}>{sub}</span>}
    </span>
    <span className="cycle-fig">{fig}</span>
    <Icon name="next" size={18} />
  </button>
  );
}

// One archer's coaching cycle on one screen: plan, range, assessment, goals, report. Each row opens its stage.
export default function Archer({ tr, lang, selectedId, onGo, onLink }) {
  const a = tr.archer, h = tr.home;
  const athlete = getAthletes().find((x) => x.id === selectedId);
  const [viewing, setViewing] = useState(null); // the range session whose overview is open
  if (!athlete) return (
    <div className="screen"><div className="no-athlete"><div className="no-athlete-icon"><Icon name="archer" size={56} /></div><div className="no-athlete-text">{tr.session.noAthlete}</div></div></div>
  );

  const now = new Date();
  const f = athleteFacts(athlete, { sessions: getSessions(), assessments: getAssessments(), goals: getGoals() }, now);
  const rv = reviewFacts(getReviews(), athlete.id);
  const when = (days) => (days === 0 ? h.today : days === 1 ? h.yesterday : fill(h.daysAgo, { days }));
  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  
  // The planner numbers weeks 1 to 52 from 1 January.
  const week = Math.min(52, Math.floor((now - new Date(now.getFullYear(), 0, 1)) / (7 * 86400000)) + 1);
  const plan = planFor(athlete.id, now.getFullYear()); // the plan this archer follows this season, if any
  const phase = plan?.weeks?.[week];
  const todayIso = isoDayOf(now), nextEvent = (plan?.comps || []).filter((c) => c.date >= todayIso).sort((x, y) => x.date.localeCompare(y.date))[0];

  const rd = readiness(athlete, { sessions: getSessions(), assessments: getAssessments(), plan }, todayIso), rt = readyText(rd, tr.readiness);
  const stageNum = Number(athlete.stage || 0);
  const wa = calcWACategory(athlete.discipline, athlete.gender, athlete.ageBand);
  const meta = [`${fill(a.stage, { n: stageNum + 1 })} ${tr.profile.stages[stageNum]?.split("— ")[1] || ""}`.trim(),
    athlete.discipline === "barebow" ? tr.profile.barebow : tr.profile.recurve, wa].filter(Boolean).join(" · ");

  const lastRange = getSessions().filter((x) => x.athleteId === athlete.id && x.range).sort((x, y) => y.range.start_ms - x.range.start_ms)[0]?.range;
  if (viewing) return <OverviewScreen s={viewing} tr={tr} lang={lang} onClosed={() => setViewing(null)} />;

  const month = now.toLocaleDateString(locale, { month: "short" });
  const tiles = [
    { to: "session", icon: "list", dark: true, fig: f.avg != null ? f.avg.toFixed(2) : "—", label: tr.shell.hub.session, sub: f.last ? fill(a.sessions30, { n: f.sessions30 }) : a.noSession, warn: f.reasons.some((r) => r.kind === "idle") },
    { to: "rubric", icon: "assess", fig: f.rubric != null ? f.rubric.toFixed(1) : "—", label: tr.shell.hub.rubric, sub: f.rubricDate ? fill(a.assessed, { when: when(daysSince(f.rubricDate, now)).toLowerCase() }) : a.noRubric, warn: f.rubricTrend === "down" },
    { to: "goals", icon: "flag", fig: f.openGoals.length || "—", label: tr.shell.hub.goals, sub: f.overdue.length ? fill(a.overdue, { name: f.overdue[0].name }) : f.openGoals.length ? fill(a.goalsOpen, { n: f.openGoals.length }) : a.noGoals, warn: f.overdue.length > 0 },
    { to: "report", icon: "file", fig: month, label: a.report, sub: a.reportFact },
  ];

  return (
    <div className="screen">
      <div className="archer-head">
        <div><h2>{athlete.name}</h2><p>{meta}</p></div>
        <button type="button" className="ibtn" onClick={() => onGo("profile")} aria-label={a.profile}><Icon name="edit" size={20} /></button>
      </div>

      {lastRange && <button type="button" className="btn-primary wide-btn" onClick={() => setViewing(lastRange)}><Icon name="target" size={22} />{tr.range.ov.openLast}</button>}
      <div className="ar-tiles">
        {tiles.map((x) => (
          <button key={x.to} type="button" className={`ar-tile ${x.dark ? "dark" : ""} ${x.warn ? "warn" : ""}`} onClick={() => onGo(x.to)}>
            <Icon name={x.icon} size={20} />
            <b>{x.fig}</b>
            <span>{x.label}</span>
            <small>{x.sub}</small>
          </button>
        ))}
      </div>
      <div>
        <Row onGo={onGo} to="planner" label={a.plan}
          fact={plan ? `${plan.name}${phase ? ` · ${tr.planner.phases[phase] || phase}` : ""}` : a.noPlan}
          sub={nextEvent ? fill(a.nextComp, { name: nextEvent.name, date: nextEvent.date }) : null} />
        <Row onGo={onGo} to="stats" label={tr.readiness.label} fact={rt.head} sub={rt.weak || null}
          warn={rd.score != null && rd.score < 50} fig={rd.score ?? ""} />
        <Row onGo={onGo} to="equipment" label={tr.equip.title} fact={gearLine(athlete.gear?.at(-1), { lb: tr.equip.lb, in: tr.equip.in, mm: tr.equip.mm }) || tr.equip.none} />
        <Row onGo={onGo} to="clips" label={a.review}
          fact={!rv.count ? a.noReview : rv.count === 1 ? a.reviewOne : fill(a.reviewMany, { n: rv.count })}
          sub={rv.waiting ? fill(a.clipsWaiting, { n: rv.waiting }) : null}
          warn={rv.faulty > 0 && rv.faulty === rv.count}
          fig={rv.count || ""} />
      </div>

      <button className="btn-ghost wide-btn" onClick={() => onGo("range")}><Icon name="target" size={22} />{a.start}</button>
      <ArcherLink tr={tr} athlete={athlete} onChange={onLink} />
    </div>
  );
}
