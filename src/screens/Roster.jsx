import { useMemo, useState } from "react";
import { getAthletes, getSessions, getAssessments, getGoals, getPlans } from "../storage";
import { roster } from "../insights";
import { readinessBoard } from "../readiness";
import { readyText } from "../readinessText";
import { isoDay } from "../stats";
import { isAdult } from "../sync";
import Icon from "../icons";

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

// Archers tab: everyone the coach trains, those who need the coach first. Tapping one opens their page.
export default function Roster({ tr, lang, tick, live = [], onOpen, onNew, activeId = "" }) {
  const r = tr.roster, h = tr.home;
  const [q, setQ] = useState("");
  const [needOnly, setNeedOnly] = useState(false);
  const { rows, needN, board } = useMemo(() => {
    const athletes = getAthletes(), sessions = getSessions(), assessments = getAssessments();
    const { need, onTrack } = roster(athletes, { sessions, assessments, goals: getGoals() });
    const all = [...need, ...onTrack];
    return { board: readinessBoard(athletes, { sessions, assessments, plans: getPlans() }, isoDay(new Date())), rows: all, needN: need.length };
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const shooting = new Set(live.map((x) => x.athlete.id));
  const shown = rows.filter((f) => f.athlete.name.toLowerCase().includes(q.trim().toLowerCase())
    && (!needOnly || f.reasons.length));
  const line = (f) => {
    if (shooting.has(f.athlete.id)) return r.live;
    if (f.reasons.length) return null;
    if (!isAdult(f.athlete.dob)) return r.minor;
    const day = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }); };
    return f.last ? [f.last.date && day(f.last.date), f.last.score && `${f.last.score}${f.last.outOf ? ` / ${f.last.outOf}` : ""}`].filter(Boolean).join(" · ") : h.whyNone;
  };
  const ready = (id) => { const q = board[id]; return q.score == null ? null : [`${tr.readiness.label} ${q.score}`, readyText(q, tr.readiness).comp].filter(Boolean).join(" · "); };
  const reason = (x) => ({ none: h.whyNone, idle: fill(h.whyIdle, { days: x.days }), rubric: fill(h.whyRubric, { from: (x.from ?? 0).toFixed(1), to: (x.to ?? 0).toFixed(1) }),
    goal: fill(h.whyGoal, { name: x.name }), score: fill(h.whyScore, { from: (x.from ?? 0).toFixed(2), to: (x.to ?? 0).toFixed(2) }) })[x.kind];

  return (
    <div className="screen">
      <div className="roster-bar">
        <div className="picker-search roster-search">
          <Icon name="search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={r.search} aria-label={r.search} />
        </div>
        <button type="button" className={`ibtn need-filter ${needOnly ? "on" : ""}`} aria-pressed={needOnly} aria-label={fill(r.need, { n: needN })} onClick={() => setNeedOnly(!needOnly)}>
          <Icon name="bell" size={20} />{needN > 0 && <b className="badge" aria-hidden="true">{needN}</b>}
        </button>
      </div>
      <div className="list roster-list">
        {shown.map((f) => (
          <button key={f.athlete.id} className={`row ${f.athlete.id === activeId ? "current" : ""}`} aria-current={f.athlete.id === activeId ? "true" : undefined} onClick={() => onOpen(f.athlete.id)}>
            <span>
              <span className="row-name" style={{ display: "block" }}>{f.athlete.name} <span className="stage-tag">S{Number(f.athlete.stage || 0) + 1}</span>{f.reasons.length > 0 && <span className="need-dot" aria-hidden="true" />}</span>
              {f.reasons.length ? <span className="row-why">{reason(f.reasons[0])}</span> : <span className={`row-line ${shooting.has(f.athlete.id) ? "live-line" : ""}`}>{line(f)}</span>}
              {ready(f.athlete.id) && <span className="row-line" style={{ display: "block" }}>{ready(f.athlete.id)}</span>}
            </span>
            {f.avg != null && <span className={`row-fig ${f.trend === "down" ? "down" : ""}`}>{f.avg.toFixed(2)}{f.trend && <Icon name={f.trend === "up" ? "up" : f.trend === "down" ? "fall" : "flat"} size={20} label={h[f.trend]} />}</span>}
          </button>
        ))}
        {!shown.length && <p className="muted">{r.none}</p>}
      </div>
      <button className="btn-ghost" onClick={onNew}><Icon name="plus" size={18} />{r.add}</button>
    </div>
  );
}
