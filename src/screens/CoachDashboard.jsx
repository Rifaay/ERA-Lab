import { fill } from "../fill.js";
import { useEffect, useMemo, useState } from "react";
import { getAthletes, getSessions, getAssessments, getPlans, getAttendance } from "../storage";
import { isoDay, addDays } from "../stats";
import { dayFilled, shotByDay } from "../plan";
import { readinessBoard } from "../readiness";
import { dispersion } from "../overview";
import TargetFace from "../TargetFace";
import FaceRings from "../FaceRings";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { Box, Figure, Tile, MiniColumns } from "../components/parts";
import { pendingClaims, decideClaim, refreshInvites } from "../archer";
import { signedIn, configured } from "../sync";
import { Requests } from "../PeopleViews";
import { CheckIns } from "./Attendance";
import { arrivalsOn } from "../attendance";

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

// Today: the coach's first screen. Who is shooting now and who is waiting to be let in, then one tile each for today's
// session, the team's readiness and arrows, every archer's latest arrow pattern, and the next competition.
export default function CoachDashboard({ tr, lang, tick, live = [], onOpen, onPlan, onPlans, onNew, onLive, onTeam, onAttendance, onClaimsChange }) {
  const h = tr.home, t = tr.today, d = tr.dash;
  const [, setArrivals] = useState(0); // a check-in was answered: count again
  const { total, ready, week, shot, patterns, plans, comp, days7 } = useMemo(() => {
    const athletes = getAthletes(), sessions = getSessions();
    const today = isoDay(new Date()), year = +today.slice(0, 4);
    const all = getPlans(), names = Object.fromEntries(athletes.map((a) => [a.id, a.name]));
    const board = readinessBoard(athletes, { sessions, assessments: getAssessments(), plans: all }, today);
    const byArcher = athletes.map((a) => shotByDay(sessions, a.id));
    const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    const week = last7.map((iso) => ({ iso, n: byArcher.reduce((s, x) => s + (x[iso] || 0), 0) }));
    // Each plan of this season that has archers; the one with something on today comes first.
    const plans = all.filter((p) => p.year === year && p.archers.some((id) => names[id]))
      .sort((a, b) => dayFilled(b.days?.[today]) - dayFilled(a.days?.[today]));
    return {
      total: athletes.length, week, plans,
      shot: byArcher.filter((x) => last7.some((iso) => x[iso])).length,
      ready: athletes.map((a) => ({ name: a.name, n: board[a.id].score })).filter((x) => x.n != null).sort((a, b) => b.n - a.n),
      patterns: athletes.map((a) => {
        const s = sessions.filter((x) => x.athleteId === a.id && x.range).sort((x, y) => y.range.start_ms - x.range.start_ms)[0];
        return s && { id: a.id, name: a.name, face: s.range.context.face, at: s.range.start_ms, ...dispersion(s.range) };
      }).filter(Boolean).sort((a, b) => b.at - a.at),
      comp: plans.flatMap((p) => (p.comps || []).map((c) => ({ ...c, plan: p.id }))).filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0],
      days7: Array.from({ length: 7 }, (_, i) => addDays(today, i)),
    };
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const date = new Date().toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const weekday = (iso) => { const [y, m, n] = iso.split("-").map(Number); return new Date(y, m - 1, n).toLocaleDateString(locale, { weekday: "narrow" }); };
  const dayBars = (list, count) => list.map((iso) => ({ key: iso, iso, n: count(iso), label: weekday(iso), now: iso === isoDay(new Date()) }));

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

  const plan = plans[0], day = plan?.days?.[days7[0]];
  const planned = dayFilled(day) ? [day.focus, +day.arrows ? fill(t.arrows, { n: day.arrows }) : ""].filter(Boolean).join(" · ") || day.note : plan ? t.rest : d.none;
  const names = new Set(getAthletes().map((a) => a.id));
  const here = new Set(arrivalsOn(getAttendance(), days7[0]).map((x) => x.athleteId).filter((id) => names.has(id))).size;
  const average = ready.length ? Math.round(ready.reduce((s, x) => s + x.n, 0) / ready.length) : "–";
  const left = comp && Math.round((Date.parse(comp.date) - Date.parse(days7[0])) / 864e5);
  const words = (x) => `${weekday(x.iso)} ${x.n}`;

  return (
    <div className="screen">
      <div className="mx-auto flex w-full !max-w-3xl flex-col gap-4">
        <h2 className="mb-0">{date}</h2>

        <Claims tr={tr} onChange={onClaimsChange} />
        <CheckIns tr={tr} lang={lang} onChange={() => setArrivals((n) => n + 1)} />
        {configured && signedIn() && <Requests tr={tr} mode="coach" onChange={onClaimsChange} />}
        {live.length > 0 && (
          <button className="today-live mt-0" onClick={onLive}>
            <span className="live-dot" />
            <span className="grow"><b>{fill(t.shooting, { names: live.map((x) => x.athlete.name).join(", ") })}</b><small>{t.shootingSub}</small></span>
            <Icon name="next" size={18} />
          </button>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Tile wide label={d.session} onPress={() => (plans.length === 1 ? onPlan(plan.id) : onPlans())}
            sub={plan ? `${d.next7} · ${plan.name}${plans.length > 1 ? ` · ${fill(d.more, { n: plans.length - 1 })}` : ""}` : null}>
            <Figure className="text-2xl">{planned}</Figure>
            {plan && <MiniColumns data={dayBars(days7, (iso) => +plan.days?.[iso]?.arrows || 0)} describe={words} />}
          </Tile>
          <Tile wide label={tr.att.title} value={here} onPress={onAttendance} sub={here ? fill(tr.att.today, { n: here, total }) : tr.att.none} />
          <Tile label={d.readiness} value={average} onPress={onTeam} sub={ready.length ? null : tr.readiness.none}>
            <MiniColumns max={100} data={ready.slice(0, 12).map((x, i) => ({ key: i, n: x.n, name: x.name }))} describe={(x) => `${x.name} ${x.n}`} />
          </Tile>
          <Tile label={d.arrows7} value={week.reduce((s, x) => s + x.n, 0)} sub={fill(d.shot, { n: shot, total })} onPress={onTeam}>
            <MiniColumns data={dayBars(week.map((x) => x.iso), (iso) => week.find((x) => x.iso === iso).n)} describe={words} />
          </Tile>
        </div>

        {patterns.length > 0 && (
          <Box title={d.patterns}>
            <div className="viz flex gap-2 overflow-x-auto pb-1">
              {patterns.map((p) => (
                <Button key={p.id} variant="ghost" className="tile h-auto w-28 shrink-0 flex-col gap-1 whitespace-normal p-1" onPress={() => onOpen(p.id)}>
                  <TargetFace face={p.face} arrows={p.arrows} groups={p.groups} fit className="size-24" label={`${p.name}: ${p.arrows.length ? fill(t.arrows, { n: p.arrows.length }) : d.scoresOnly}`} />
                  <span className="text-xs font-semibold">{p.name}</span>
                  {!p.arrows.length && <span className="text-xs font-normal text-muted-foreground">{d.scores}</span>}
                </Button>
              ))}
            </div>
          </Box>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Tile wide className="relative overflow-hidden" label={d.comp} value={comp ? (left || null) : null} onPress={() => (comp ? onPlan(comp.plan) : onPlans())}
            sub={comp ? fill(left === 0 ? d.compToday : left === 1 ? d.day : d.days, { name: `${comp.priority} · ${comp.name}` }) : d.noComp}>
            <svg className="viz-rings" viewBox="-100 -100 200 200" aria-hidden="true"><FaceRings face="122" /></svg>
          </Tile>
        </div>
      </div>
    </div>
  );
}
