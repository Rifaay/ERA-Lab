import { fill } from "../fill.js";
import { useEffect, useMemo, useState } from "react";
import { getAthletes, getSessions, getAssessments, getGoals, getPlans, planFor } from "../storage";
import { isoDay, addDays, planWeek } from "../stats";
import { dayFilled, shotByDay } from "../plan";
import { roster } from "../insights";
import { readinessBoard, band } from "../readiness";
import { readyText } from "../readinessText";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import TeamChart from "../components/TeamChart";
import { isLinked, pendingClaims, decideClaim, refreshInvites } from "../archer";
import { signedIn, configured } from "../sync";
import { Requests } from "../PeopleViews";

const one = (n) => n.toFixed(1), two = (n) => n.toFixed(2);

const HEAD = "font-[family-name:var(--font-head)] font-extrabold num";
const BOX = "flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-background p-4";
const WIDE = "h-auto min-h-11 w-full justify-between gap-3 whitespace-normal px-0 text-start";

function Box({ title, children }) {
  return <section className={BOX}>{title && <h3 className="mb-0 text-lg">{title}</h3>}{children}</section>;
}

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

// Today: the coach's dashboard of every archer. Who is shooting now, the team's arrows, one list of archers read three
// ways (who needs the coach, readiness, arrows against the plan), and what is planned today.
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
  const [tab, setTab] = useState("need");
  const { need, total, board, rows, weeks } = useMemo(() => {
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
      ...split, total: athletes.length, board: readinessBoard(athletes, { sessions, assessments, plans: getPlans() }, today),
      rows: [...split.need, ...split.onTrack].map((f) => ({ ...f, week: span(days[f.athlete.id], today, 7), asked: asked(f.athlete.id) })),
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
        end={<bdi data-latin className={`${HEAD} text-2xl`}>{q.score ?? "–"}</bdi>}>
        {q.score != null && <Progress aria-label={`${t.ready}: ${f.athlete.name}`} value={q.score} />}
      </ArcherRow>
    );
  };
  const shotRow = (f) => (
    <ArcherRow key={f.athlete.id} name={f.athlete.name} sub={lastShot(f)} onOpen={() => onOpen(f.athlete.id)}
      end={<span className="whitespace-nowrap"><bdi data-latin className={`${HEAD} text-2xl`}>{f.week}</bdi>{f.asked > 0 && <span className="text-xs text-muted-foreground"> {fill(t.of, { n: f.asked })}</span>}</span>}>
      {f.asked > 0 && <Progress aria-label={`${t.sortShot}: ${f.athlete.name}`} value={Math.min(100, (100 * f.week) / f.asked)} />}
    </ArcherRow>
  );
  const list = tab === "need" ? need.map(needRow) : tab === "ready" ? [...rows].sort((x, y) => score(x) - score(y)).map(readyRow) : [...rows].sort((x, y) => y.week - x.week).map(shotRow);
  const open = planned.filter((x) => dayFilled(x.d));

  return (
    <div className="screen">
      <div className="flex !max-w-[1280px] flex-col gap-4">
        <div className="rounded-xl bg-black p-4 text-white">
          <h2 className="mb-0 text-3xl">{need.length === 0 ? h.needNone : need.length === 1 ? h.needOne : fill(h.needMany, { n: need.length })}</h2>
          <p className="max-w-none text-xs text-white/80">{today} · {total === 1 ? h.rosterOne : fill(h.rosterMany, { n: total })}</p>
        </div>

        <Claims tr={tr} onChange={onClaimsChange} />
        {configured && signedIn() && <Requests tr={tr} mode="coach" onChange={onClaimsChange} />}
        {live.length > 0 && (
          <button className="today-live mt-0" onClick={onLive}>
            <span className="live-dot" />
            <span className="grow"><b>{fill(t.shooting, { names: live.map((x) => x.athlete.name).join(", ") })}</b><small>{t.shootingSub}</small></span>
            <Icon name="next" size={18} />
          </button>
        )}

        <div className="grid grid-cols-3 gap-2">
          {[[t.kShot, weeks.at(-1).n], [t.kActive, fill(t.kOf, { n: rows.filter((f) => f.week > 0).length, total })],
            [t.kReady, scores.length ? Math.round(scores.reduce((x, y) => x + y, 0) / scores.length) : "–"]].map(([label, value]) => (
            <div key={label} className="flex min-w-0 flex-col justify-between gap-1 rounded-lg bg-muted p-3">
              <span className="text-xs text-muted-foreground">{label}</span>
              <bdi data-latin className={`${HEAD} text-3xl`}>{value}</bdi>
            </div>
          ))}
        </div>

        <div className="grid gap-4 min-[900px]:grid-cols-2 min-[900px]:items-start">
          <Box title={t.team}>
            <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[tab]} onSelectionChange={(keys) => setTab([...keys][0])} aria-label={t.sort} spacing={1} className="w-full rounded-xl bg-muted p-1">
              {Object.entries(tabs).map(([k, [label]]) => <ToggleGroupItem key={k} id={k} className="h-11 flex-1 px-2 font-semibold data-selected:!bg-black data-selected:!text-white">{label}</ToggleGroupItem>)}
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">{tabs[tab][1]}</p>
            {list.length ? <ul className="list-none">{list}</ul> : <p>{h.needNone}</p>}
          </Box>

          <div className="flex min-w-0 flex-col gap-4">
            <Box title={t.planned}>
              {planned.map(({ p, d, who }) => (
                <Button key={p.id} variant="ghost" className={WIDE} onPress={() => onPlan(p.id)}>
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold">{dayFilled(d) ? [d.focus, +d.arrows ? fill(t.arrows, { n: d.arrows }) : ""].filter(Boolean).join(" · ") || d.note : t.rest}</span>
                    <span className="text-xs font-normal text-muted-foreground">{p.name} · {who.slice(0, 2).join(lang === "ar" ? "، " : ", ")}{who.length > 2 && ` ${fill(h.more, { n: who.length - 2 })}`}</span>
                  </span>
                  <Icon name="next" size={18} />
                </Button>
              ))}
              {!planned.length && <p>{t.nothingPlanned}</p>}
              {open.length > 0 && <Button className="h-11 w-full font-bold" onPress={onLive}>{h.act.range}</Button>}
            </Box>

            {planned.some((x) => x.comps.length) && (
              <Box title={t.compsSoon}>
                {planned.flatMap(({ p, comps }) => comps.map((c) => (
                  <Button key={p.id + c.date + c.name} variant="ghost" className={WIDE} onPress={() => onPlan(p.id)}>
                    <span className="flex min-w-0 flex-col"><span className="font-semibold">{c.priority} · {c.name}</span><span className="text-xs font-normal text-muted-foreground">{shortDate(c.date)} · {p.name}</span></span>
                    <Icon name="next" size={18} />
                  </Button>
                )))}
              </Box>
            )}

            <Box title={t.weeks}>
              <TeamChart title={t.kShot} data={weeks.map((w) => ({ week: shortDate(w.end), n: w.n }))} describe={(d) => fill(t.weekBar, { date: d.week, n: d.n })} />
            </Box>
            <Button variant="outline" className="h-11 w-full" onPress={onAll}>{t.allArchers} · {total}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
