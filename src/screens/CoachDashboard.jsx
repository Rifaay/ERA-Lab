import { useEffect, useMemo, useState } from "react";
import { getAthletes, getSessions, getAssessments, getGoals, getPlans } from "../storage";
import { isoDay, addDays } from "../stats";
import { dayFilled, shotByDay } from "../plan";
import { roster } from "../insights";
import { readinessBoard, band } from "../readiness";
import { readyText } from "../readinessText";
import Icon from "../icons";
import EndStrip from "../EndStrip";
import { isLinked, pendingClaims, decideClaim, refreshInvites } from "../archer";
import { signedIn, configured } from "../sync";
import { Requests } from "../PeopleViews";

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const one = (n) => n.toFixed(1), two = (n) => n.toFixed(2);

// Today: the coach's dashboard of every archer. Who is shooting now, the team's arrows, each archer's readiness on one
// shared scale (those who need the coach first, with why), and what is planned today.
// Someone used an archer's invite link and is waiting. The coach says whether it is really that archer.
function Claims({ tr, onChange }) {
  const c = tr.claims;
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = () => pendingClaims().then((r) => setRows(r || [])).catch(() => setRows([]));
  useEffect(() => { if (configured && signedIn()) load(); }, []);
  if (!rows.length) return null;
  const decide = async (code, ok) => { setBusy(true); try { await decideClaim(code, ok); await refreshInvites(); await load(); onChange?.(); } catch { /* the list reloads below */ } setBusy(false); };
  return (
    <div className="card claims">
      <div className="card-title">{c.title}</div>
      {rows.map((r) => (
        <div key={r.code}>
          <p>{c.who.replaceAll("{name}", r.name).replace("{email}", r.email)}</p>
          <div className="btn-row">
            <button className="btn-primary small" disabled={busy} onClick={() => decide(r.code, true)}>{c.yes}</button>
            <button className="btn-ghost small danger" disabled={busy} onClick={() => decide(r.code, false)}>{c.no}</button>
          </div>
        </div>
      ))}
      <p className="muted">{c.note}</p>
    </div>
  );
}

export default function CoachDashboard({ tr, lang, tick, live = [], onOpen, onGo, onPlan, onNew, onLive, onAll, onClaimsChange }) {
  const h = tr.home, t = tr.today;
  const [sort, setSort] = useState("need");
  const { need, total, board, rows, weeks } = useMemo(() => {
    const athletes = getAthletes(), sessions = getSessions(), assessments = getAssessments();
    const today = isoDay(new Date()), split = roster(athletes, { sessions, assessments, goals: getGoals() });
    const days = Object.fromEntries(athletes.map((a) => [a.id, shotByDay(sessions, a.id)]));
    const span = (byDay, end, n) => { let t = 0; for (let i = 0; i < n; i++) t += byDay[addDays(end, -i)] || 0; return t; };
    return {
      ...split, total: athletes.length, board: readinessBoard(athletes, { sessions, assessments, plans: getPlans() }, today),
      rows: [...split.need, ...split.onTrack].map((f) => ({ ...f, week: span(days[f.athlete.id], today, 7) })),
      weeks: Array.from({ length: 8 }, (_, i) => { const end = addDays(today, -7 * (7 - i)); return { end, n: Object.values(days).reduce((t, d) => t + span(d, end, 7), 0) }; }),
    };
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const planned = useMemo(() => {
    const iso = isoDay(new Date()), year = +iso.slice(0, 4);
    // Each plan of this season that has archers: today's session, or a rest day; and its competitions in the next 30 days.
    const names = Object.fromEntries(getAthletes().map((a) => [a.id, a.name]));
    return getPlans().filter((p) => p.year === year && p.archers.length).map((p) => ({ p, d: p.days?.[iso], who: p.archers.map((id) => names[id]).filter(Boolean),
      comps: (p.comps || []).filter((c) => c.date >= iso && (new Date(c.date) - new Date(iso)) / 864e5 <= 30) }));
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const today = new Date().toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const shortDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale, { day: "numeric", month: "short" }); };

  if (!total) return (
    <div className="screen">
      <div className="empty">
        <Icon name="archer" size={56} />
        <h2>{h.emptyTitle}</h2>
        <p>{h.emptyText}</p>
        <button className="btn-primary" onClick={onNew}><Icon name="plus" size={18} />{h.emptyAction}</button>
      </div>
    </div>
  );

  const scores = rows.map((f) => board[f.athlete.id].score).filter((x) => x != null);
  const top = Math.max(1, ...weeks.map((w) => w.n));
  const by = { ready: (f) => board[f.athlete.id].score ?? -1, shot: (f) => f.week };
  const ordered = sort === "need" ? rows : [...rows].sort((x, y) => by[sort](y) - by[sort](x));

  // Each reason names what to do about it, and where.
  const why = (r) => ({
    none:   [h.whyNone, "range"],
    idle:   [fill(h.whyIdle, { days: r.days }), "planner"],
    rubric: [fill(h.whyRubric, { from: one(r.from ?? 0), to: one(r.to ?? 0) }), "rubric"],
    goal:   [fill(h.whyGoal, { name: r.name }), "goals"],
    score:  [fill(h.whyScore, { from: two(r.from ?? 0), to: two(r.to ?? 0) }), "session"],
  })[r.kind];


  return (
    <div className="screen flush">
      <div className="hero today-hero">
        <h2>{need.length === 0 ? h.needNone : need.length === 1 ? h.needOne : fill(h.needMany, { n: need.length })}</h2>
        <p>{today} · {total === 1 ? h.rosterOne : fill(h.rosterMany, { n: total })}</p>
      </div>

      <div className="list today">
        <div className="today-top">
        <Claims tr={tr} onChange={onClaimsChange} />
        {configured && signedIn() && <Requests tr={tr} mode="coach" onChange={onClaimsChange} />}
        {live.length > 0 && (
          <button className="today-live" onClick={onLive}>
            <span className="live-dot" />
            <span className="grow"><b>{fill(t.shooting, { names: live.map((x) => x.athlete.name).join(", ") })}</b><small>{t.shootingSub}</small></span>
            <Icon name="next" size={18} />
          </button>
        )}
        <div className="db-kpis">
          <div><small>{t.kShot}</small><b>{weeks.at(-1).n}</b></div>
          <div><small>{t.kActive}</small><b>{fill(t.kOf, { n: rows.filter((f) => f.week > 0).length, total })}</b></div>
          <div><small>{t.kReady}</small><b>{scores.length ? Math.round(scores.reduce((x, y) => x + y, 0) / scores.length) : "–"}</b></div>
        </div>
        </div>

        <div className="today-main">
        <h3>{t.team}</h3>
        <div className="seg db-sort" role="radiogroup" aria-label={t.sort}>
          {[["need", t.sortNeed], ["ready", t.sortReady], ["shot", t.sortShot]].map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={sort === k} className={sort === k ? "active" : ""} onClick={() => setSort(k)}>{label}</button>
          ))}
        </div>
        {ordered.map((f) => {
          const [text, to] = f.reasons.length ? why(f.reasons[0]) : [];
          // the reason in red may already say when they last shot; not twice
          const said = f.reasons[0]?.kind === "none" || f.reasons[0]?.kind === "idle";
          const q = board[f.athlete.id], last = said ? "" : f.lastDays == null ? t.never : f.lastDays <= 0 ? t.today : f.lastDays === 1 ? t.yesterday : fill(t.ago, { n: f.lastDays });
          return (
            <div key={f.athlete.id} className="row db-row">
              <button className="row-main" onClick={() => onOpen(f.athlete.id)}>
                <span className="row-name">{f.athlete.name}</span>
                {text && <span className="row-why">{text}{f.reasons.length > 1 && ` · ${fill(h.more, { n: f.reasons.length - 1 })}`}</span>}
              </button>
              {f.avg != null ? <span className={`row-fig ${f.trend === "down" ? "down" : ""}`} aria-label={`${t.avg} ${f.avg.toFixed(2)}`}>{f.avg.toFixed(2)}{f.trend && <Icon name={f.trend === "up" ? "up" : f.trend === "down" ? "fall" : "flat"} size={20} label={h[f.trend]} />}</span> : <span />}
              <span className="db-meter">
                <small>{t.ready}</small>
                <i aria-hidden="true">{q.score != null && <em className={band(q.score)} style={{ width: `${q.score}%` }} />}</i>
                <b>{q.score ?? "–"}</b>
              </span>
              <span className="db-foot">
                <span>{[q.score == null ? `${t.ready}: ${t.noReady}` : readyText(q, tr.readiness).comp, fill(t.week, { n: f.week }), last].filter(Boolean).join(" · ")}</span>
                {text && (to === "range" && isLinked(f.athlete.id) // an archer with their own app plots there; the coach watches
                  ? <button className="btn-ghost small" onClick={() => onGo(f.athlete.id, "live")}>{tr.live.watch}</button>
                  : <button className="btn-ghost small" onClick={() => onGo(f.athlete.id, to)}>{h.act[to]}</button>)}
              </span>
              {text && f.lastEnd && <span className="row-strip"><EndStrip scores={f.lastEnd} />{fill(h.lastEnd, { date: shortDate(f.lastEndDate) })}</span>}
            </div>
          );
        })}

        <figure className="db-weeks">
          <figcaption>{t.weeks}</figcaption>
          <div dir="ltr">
            {weeks.map((w) => (
              <span key={w.end} role="img" aria-label={fill(t.weekBar, { date: shortDate(w.end), n: w.n })}>
                <em>{w.n || ""}</em><i style={{ height: `${(w.n / top) * 56}px` }} /><small>{shortDate(w.end)}</small>
              </span>
            ))}
          </div>
        </figure>
        </div>

        <div className="today-side">
        <h3>{t.planned}</h3>
        {planned.map(({ p, d, who }) => (
          <button key={p.id} className="today-plan" onClick={() => onPlan(p.id)}>
            <span className="today-plan-top"><b>{p.name}</b><span className="today-ppl" aria-label={who.join(", ")}>{who.slice(0, 4).map((n) => <i key={n}>{n.split(/\s+/).map((w) => [...w][0]).slice(0, 2).join("").toUpperCase()}</i>)}</span></span>
            <span className={dayFilled(d) ? "" : "muted"}>{dayFilled(d) ? [d.focus, +d.arrows ? fill(t.arrows, { n: d.arrows }) : ""].filter(Boolean).join(" · ") || d.note : t.rest}</span>
          </button>
        ))}
        {planned.some((x) => x.comps.length) && <>
          <h3>{t.compsSoon}</h3>
          {planned.flatMap(({ p, comps }) => comps.map((c) => (
            <button key={p.id + c.date + c.name} className="row" onClick={() => onPlan(p.id)}>
              <span><span className="row-name" style={{ display: "block" }}>{c.priority} · {c.name}</span><span className="row-line">{c.date} · {p.name}</span></span>
              <Icon name="next" size={18} />
            </button>
          )))}
        </>}
        {!planned.length && <p className="muted">{t.nothingPlanned}</p>}
        <button className="btn-ghost" style={{ marginTop: 16 }} onClick={onAll}>{t.allArchers} · {total}</button>
        </div>
      </div>
    </div>
  );
}
