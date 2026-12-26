import { CAUSES } from "../stats.js";
import { fill } from "../fill.js";
import { MatchStats } from "../MatchViews";
import FaceRings from "../FaceRings";
import { useMemo, useState } from "react";
import { getAthletes, getSessions, getReviews, getPlans } from "../storage";
import { byArrow, arrowsOf, periodOf, shiftPeriod, periodStats, findings, groupOf, isoDay } from "../stats";
import Icon from "../icons";
import ArcherSelect from "../ArcherSelect";
import { useApp } from "../context";
import { findingText } from "../findingText";
import "./stats.css";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Chip } from "../components/parts";

// One archer's statistics for a week, a month, a training block from their plan, or everything.
// Everything is measured against the archer's own arrows; the signature is their group drawn on the face.

const f2 = (v) => (v == null ? "–" : v.toFixed(2));
const f1 = (v) => (v == null ? "–" : v.toFixed(1));
const KINDS = ["week", "month", "block", "all"];

// A group ring placed and sized through style, so a change of period or session moves it smoothly (motion.css).
// x, y, r in the face drawing's units (100 = the face's edge); children are drawn around its centre.
function Ring({ x, y, r, className, children }) {
  return (
    <g className={`st-move ${className || ""}`} style={{ transform: `translate(${x}px, ${y}px)` }}>
      <circle className="st-r" style={{ r: `${r}px` }} />
      {children}
    </g>
  );
}

function Glyph({ now, before }) {
  // The archer's group as a ring on a plain face: this period solid, the period before dashed.
  const c = (g) => g && <Ring x={g.cx * 100} y={-g.cy * 100} r={Math.max(2, g.radius * 100)} />; // the inner half of the face: rings 10 to 6
  return (
    <svg className="st-glyph" viewBox="-52 -52 104 104" dir="ltr" aria-hidden="true">
      {[50, 40, 30, 20, 10].map((r) => <circle key={r} r={r} className="ring" />)}
      <line x1="-3" x2="3" className="ring" /><line y1="-3" y2="3" className="ring" />
      <g className="before">{c(before)}</g>
      <g className="now">{c(now)}</g>
      {now && <g className="st-move" style={{ transform: `translate(${now.cx * 100}px, ${-now.cy * 100}px)` }}><circle r="1.8" className="dot" /></g>}
    </svg>
  );
}

function ShotMap({ st, prev, s, onPick, picked, compare }) {
  const [sel, setSel] = useState("all");
  const key = st.groups[0]?.key;
  const [group, setGroup] = useState(key);
  const g = st.groups.find((x) => x.key === group) || st.groups[0];
  if (!g) return null;
  const face = g.face;
  const pick = (as) => as.filter((a) => `${a.distance}|${a.face}` === g.key && a.x != null);
  const shown = pick(st.arrows).filter((a) => sel === "all" || a.sid === sel);
  const old = compare && prev ? pick(prev.arrows) : [];
  const reviewed = new Map(st.reviews.map((r) => [`${r.shot.session_id}/${r.shot.end}/${r.shot.arrow}`, r]));
  const outline = groupOf(shown), oldOutline = old.length ? groupOf(old) : null;
  const sessionIds = [...new Set(pick(st.arrows).map((a) => a.sid))];
  const pickedArrow = picked && shown.find((a) => a === picked);

  return (
    <>
      {st.groups.length > 1 && (
        <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[g.key]} onSelectionChange={(k) => { setGroup([...k][0]); setSel("all"); onPick(null); }} aria-label={s.byDistance} variant="outline" className="flex-wrap">{st.groups.map((x) => <ToggleGroupItem key={x.key} id={x.key} className="h-11 rounded-full px-4 data-selected:!bg-foreground data-selected:!text-background">{x.distance} m · {s.faces[x.face]}</ToggleGroupItem>)}</ToggleGroup>
      )}
      <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[sel]} onSelectionChange={(k) => setSel([...k][0])} aria-label={s.sessionsLabel} variant="outline" className="flex-wrap">
        <ToggleGroupItem id="all" className="h-11 rounded-full px-4 data-selected:!bg-foreground data-selected:!text-background">{s.allSessions}</ToggleGroupItem>
        {sessionIds.map((id, i) => <ToggleGroupItem key={id} id={id} className="h-11 rounded-full px-4 data-selected:!bg-foreground data-selected:!text-background">S{i + 1}</ToggleGroupItem>)}
      </ToggleGroup>
      <div className="st-map" dir="ltr">
        <svg viewBox="-110 -110 220 220" role="img" aria-label={fill(s.mapLabel, { n: shown.length })}>
          <FaceRings face={face} />
          {old.map((a, i) => <circle key={`o${i}`} cx={a.x * 100} cy={-a.y * 100} r="2.2" className="st-old" />)}
          {oldOutline && <Ring x={oldOutline.cx * 100} y={-oldOutline.cy * 100} r={oldOutline.radius * 100} className="st-before" />}
          {shown.map((a, i) => {
            const rv = reviewed.get(`${a.rsid}/${a.end}/${a.n}`);
            return (
              <g key={i} className={`st-arrow ${a === picked ? "on" : ""}`} onClick={() => onPick(a === picked ? null : a)} role="button" tabIndex={0}
                aria-label={`${s.end} ${a.end}, ${a.n}: ${a.score}`} onKeyDown={(e) => e.key === "Enter" && onPick(a)}>
                {rv && <circle cx={a.x * 100} cy={-a.y * 100} r="5.6" className="st-clip" />}
                <circle cx={a.x * 100} cy={-a.y * 100} r="2.5" />
              </g>
            );
          })}
          {outline && ["edge", "line"].map((k) => (
            <g key={k} className={`st-outline ${k}`} pointerEvents="none">
              <Ring x={outline.cx * 100} y={-outline.cy * 100} r={outline.radius * 100}><line x1="-6" x2="6" /><line y1="-6" y2="6" /></Ring>
            </g>
          ))}
        </svg>
      </div>
      <p className="st-cap" aria-live="polite">
        {pickedArrow ? (() => {
          const rv = reviewed.get(`${pickedArrow.rsid}/${pickedArrow.end}/${pickedArrow.n}`);
          return <><b>{pickedArrow.date} · {s.end} {pickedArrow.end} · {s.arrow} {pickedArrow.n}: {pickedArrow.score}</b>{rv ? ` · ${s.onClip}: ${rv.faults.join(", ") || s.noFault}` : ""}</>;
        })() : <>{fill(s.mapHint, { n: shown.length })}{st.reviews.length > 0 && ` ${s.clipHint}`}</>}
      </p>
    </>
  );
}

export default function Stats({ tr, lang, selectedId, onGo }) {
  const s = tr.stats;
  const { setSelectedId } = useApp();
  const athlete = getAthletes().find((a) => a.id === selectedId);
  const sessions = useMemo(() => getSessions().filter((x) => x.athleteId === selectedId), [selectedId]);
  const reviews = useMemo(() => getReviews(), []);
  const plans = useMemo(() => getPlans().filter((p) => p.archers.includes(selectedId)), [selectedId]);
  const latest = sessions.map((x) => x.date).sort().at(-1) || isoDay(new Date());
  const first = sessions.map((x) => x.date).sort()[0];
  const ctx = { plans, first };

  const [kind, setKind] = useState("month");
  const [anchor, setAnchor] = useState(latest);
  const [picked, setPicked] = useState(null);
  const [compare, setCompare] = useState(false);

  const period = periodOf(kind, kind === "all" ? isoDay(new Date()) : anchor, ctx);
  const data = { sessions, reviews, athleteId: selectedId };
  const st = useMemo(() => period && periodStats(period, data), [period?.from, period?.to, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  const nocks = period ? byArrow(arrowsOf(sessions.filter((x) => x.athleteId === selectedId && x.date >= period.from && x.date <= period.to))) : [];
  const prevPeriod = period && shiftPeriod(period, -1, ctx);
  const prev = useMemo(() => prevPeriod && periodStats(prevPeriod, data), [prevPeriod?.from, prevPeriod?.to, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!athlete) return <div className="screen"><div className="flex flex-col gap-6"><h2 className="mb-0">{tr.nav.stats}</h2><ArcherSelect tr={tr} athletes={getAthletes()} selectedId={selectedId} onPick={setSelectedId} prompt={s.pick} /></div></div>;

  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const date = (iso, o) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale, o); };
  const span = (a, b) => `${date(a, { day: "numeric", month: "short" })} – ${date(b, { day: "numeric", month: "short", year: "numeric" })}`;
  const title = !period ? s.noBlock
    : kind === "month" ? date(period.from, { month: "long", year: "numeric" })
    : kind === "block" ? `${tr.planner.phases[period.phase] || period.phase}` : kind === "all" ? s.allTime : span(period.from, period.to);
  const sub = period && (kind === "block" || kind === "all") ? span(period.from, period.to) : null;
  const step = (dir) => { const q = period ? shiftPeriod(period, dir, ctx) : null; if (q) { setAnchor(q.from); setPicked(null); } };
  const nextOk = period && kind !== "all" && period.to < isoDay(new Date());
  const changeKind = (k) => { setKind(k); setPicked(null); if (k === "block" && !periodOf("block", anchor, ctx)) { const q = shiftPeriod({ kind: "block", from: anchor, to: anchor }, -1, ctx); if (q) setAnchor(q.from); } };

  const main = st?.groups[0];
  const mainPrev = prev?.groups.find((g) => g.key === main?.key);
  const delta = (a, b, digits = 2) => (a == null || b == null ? null : (a - b).toFixed(digits));
  const p = st?.points;
  const per72 = (v) => (st.count.scored ? (v / st.count.scored) * 72 : 0);
  const causes = p ? CAUSES.map((k) => ({ k, v: k === "faults" ? Object.values(p.faults).reduce((t, x) => t + x, 0) : p[k] })).filter((c) => c.v > 0.05) : [];
  const says = st ? findings(st, prev) : [];
  const say = (x) => findingText(x, s, (iso) => date(iso, { day: "numeric", month: "short" }));
  const glyphNow = main && st.arrows.length ? groupOf(st.arrows.filter((a) => `${a.distance}|${a.face}` === main.key)) : null;
  const glyphBefore = main && prev?.arrows.length ? groupOf(prev.arrows.filter((a) => `${a.distance}|${a.face}` === main.key)) : null;

  return (
    <div className="screen st dash">
      <div className="st-top span flex flex-col gap-4">
        <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[kind]} onSelectionChange={(k) => changeKind([...k][0])} aria-label={s.periodLabel} spacing={1} className="w-full rounded-xl bg-muted p-1.5 sm:w-96">
          {KINDS.map((k) => <ToggleGroupItem key={k} id={k} className="h-11 flex-1 font-semibold data-selected:!bg-foreground data-selected:!text-background">{s.kinds[k]}</ToggleGroupItem>)}
        </ToggleGroup>
        <div className="flex items-center gap-3">
          <Button variant="outline" className="size-11" onPress={() => step(-1)} isDisabled={kind === "all"} aria-label={s.prev}><Icon name="prev" /></Button>
          <div className="min-w-0 flex-1 text-center"><h2 className="mb-0">{title}</h2>{sub && <p className="text-sm text-muted-foreground">{sub}</p>}</div>
          <Button variant="outline" className="size-11" onPress={() => step(1)} isDisabled={!nextOk} aria-label={s.next}><Icon name="next" /></Button>
        </div>
      </div>

      {!period ? <p className="muted">{s.noBlockHint}</p> : !st.count.sessions ? <p className="muted st-empty">{fill(s.empty, { name: athlete.name })}</p> : (
        <>
          <section className="st-hero span">
            <div className="st-hero-main">
              <span className="st-who">{athlete.name}</span>
              <b className="st-big">{f2(st.avg)}</b>
              <span className="st-unit">{s.perArrow}{delta(st.avg, prev?.avg) != null && <em className={st.avg >= prev.avg ? "up" : "down"}>{st.avg >= prev.avg ? "+" : ""}{delta(st.avg, prev.avg)}</em>}</span>
              <div className="st-hero-row">
                <div><b>{st.count.arrows}</b><span>{s.arrows}</span></div>
                <div><b>{st.count.sessions}</b><span>{s.sessions}</span></div>
                <div><b>{main?.groupCm != null ? `${f1(main.groupCm)}` : "–"}</b><span>{fill(s.groupAt, { d: main?.distance ?? "" })}</span></div>
              </div>
              {prev?.count.sessions > 0 && <p className="st-vs">{fill(s.vsBefore, { a: prev.count.arrows, s: prev.count.sessions })}{mainPrev?.groupCm != null && main?.groupCm != null && ` · ${fill(s.groupWas, { cm: f1(mainPrev.groupCm) })}`}</p>}
            </div>
            <div className="st-hero-glyph"><Glyph now={glyphNow} before={glyphBefore} /><span>{s.glyph}</span></div>
          </section>

          {p && p.lost > 0 && (
            <Box title={s.pointsTitle} key={`pts${period.from}${period.to}`}>
              <p className="st-lead">{fill(s.pointsLead, { got: p.scored, max: p.max, lost: Math.round(p.lost) })}</p>
              <div className="st-stack" aria-hidden="true">
                <i className="got" style={{ flexGrow: p.scored }} />
                {causes.map((c) => <i key={c.k} className={c.k} style={{ flexGrow: c.v }} />)}
              </div>
              <ul className="st-causes">
                {causes.sort((a, b) => b.v - a.v).map((c) => (
                  <li key={c.k}>
                    <span className={`sw ${c.k}`} />
                    <span className="st-cause"><b>{s.causes[c.k]}</b><small>{c.k === "faults" ? Object.entries(p.faults).sort((a, b) => b[1] - a[1]).map(([n, v]) => `${n} ${Math.round(v)}`).join(" · ") : s.causeHints[c.k]}</small></span>
                    <span className="st-pts"><b>{Math.round(c.v)}</b><small>{fill(s.per72, { n: f1(per72(c.v)) })}</small></span>
                  </li>
                ))}
              </ul>
              <p className="st-note">{fill(s.pointsNote, { n: st.count.scored })}</p>
            </Box>
          )}

          {says.length > 0 && (
            <Box title={s.findTitle} key={`find${period.from}${period.to}`}>
              <ol className="st-find">{says.slice(0, 6).map((x, i) => <li key={i} className={x.kind}>{say(x)}</li>)}</ol>
            </Box>
          )}

          {st.count.plotted > 0 && (
            <Box title={<span className="flex items-center justify-between gap-3">{s.mapTitle}{prev?.count.plotted > 0 && <Chip isSelected={compare} onChange={setCompare}>{s.compare}</Chip>}</span>}>
              <ShotMap key={`map${period.from}${period.to}`} st={st} prev={prev} s={{ ...s, faces: tr.range.faces }} onPick={setPicked} picked={picked} compare={compare} />
              {compare && <p className="st-note">{s.compareNote}</p>}
            </Box>
          )}

          <MatchStats tr={tr} lang={lang} sessions={sessions.filter((x) => x.athleteId === selectedId && x.date >= period.from && x.date <= period.to)} />

          {nocks.length > 0 && (
            <Box title={s.arrowTitle}>
              <div className="st-scroll">
                <table className="st-table">
                  <thead><tr><th>{s.arrowNo}</th><th>{s.arrows}</th><th>{s.arrowFliers}</th><th>{s.arrowOff}</th></tr></thead>
                  <tbody>{nocks.map((x) => <tr key={x.no}><td>{x.no}{x.suspect && <span className="st-check">{s.arrowCheck}</span>}</td><td>{x.shots}</td><td>{x.fliers}</td><td>{f1(x.cm)}</td></tr>)}</tbody>
                </table>
              </div>
              <p className="st-note">{s.arrowHint}</p>
            </Box>
          )}

          <Box className="span" title={s.byDistance}>
            <div className="st-scroll">
              <table className="st-table">
                <thead><tr><th>{s.distance}</th><th>{s.arrows}</th><th>{s.avg}</th><th>{s.group}</th><th>{s.centre}</th><th>{s.best}</th></tr></thead>
                <tbody>{st.groups.map((g) => (
                  <tr key={g.key}>
                    <td><b>{g.distance} {tr.common.m}</b><small>{tr.range.faces[g.face]}</small></td><td>{g.arrows}</td><td>{f2(g.avg)}</td>
                    <td>{g.groupCm != null ? `${f1(g.groupCm)} ${tr.common.cm}` : "–"}</td>
                    <td>{g.offsetXcm != null ? `${Math.abs(g.offsetXcm).toFixed(1)} ${g.offsetXcm > 0 ? s.rightShort : s.leftShort} · ${Math.abs(g.offsetYcm).toFixed(1)} ${g.offsetYcm > 0 ? s.highShort : s.lowShort}` : "–"}</td>
                    <td>{g.best ? <>{f2(g.best.avg)}{g.isPb && <span className="st-pb">{s.pb}</span>}</> : "–"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {st.groups.some((g) => g.groupCm != null) && <p className="st-note">{s.groupNote}</p>}
          </Box>

          {st.byThird.some((x) => x != null) && (
            <Box title={s.throughTitle} key={`thr${period.from}${period.to}`}>
              <div className="st-bars">
                {st.byThird.map((v, i) => <Bar key={i} label={s.thirds[i]} v={v} max={10} />)}
              </div>
              {st.positions.length > 1 && <>
                <h4 className="st-h4">{s.positionTitle}</h4>
                <div className="st-bars">{st.positions.map((x) => <Bar key={x.n} label={fill(s.arrowN, { n: x.n })} v={x.avg} max={10} />)}</div>
              </>}
              {st.endSd != null && <p className="st-note">{fill(s.endSd, { n: f2(st.endSd) })}</p>}
            </Box>
          )}

          <Box title={s.habitsTitle}>
            <dl className="st-facts">
              {st.routine.yesN > 0 && st.routine.notN > 0 && <><dt>{s.routineFact}</dt><dd>{f2(st.routine.yes)} <small>/ {f2(st.routine.not)}</small></dd></>}
              {st.feel.goodN > 0 && st.feel.badN > 0 && <><dt>{s.feelFact}</dt><dd>{f2(st.feel.good)} <small>/ {f2(st.feel.bad)}</small></dd></>}
              {st.wind.map((w) => <Fragment2 key={w.value} dt={`${s.wind}: ${tr.range.winds[["Calm", "Light", "Moderate", "Strong", "Gusty"].indexOf(w.value)] ?? w.value}`} dd={`${f2(w.avg)} · ${w.count}`} />)}
              {st.light.map((w) => <Fragment2 key={w.value} dt={`${s.light}: ${tr.range.lights[["Sunny", "Cloudy", "Indoor", "Floodlights"].indexOf(w.value)] ?? w.value}`} dd={`${f2(w.avg)} · ${w.count}`} />)}
              {st.readinessLink != null && <><dt>{s.readinessFact}</dt><dd>{st.readinessLink.toFixed(2)}</dd></>}
              <dt>{s.xs}</dt><dd>{st.xs} · {st.tens}</dd>
              <dt>{s.misses}</dt><dd>{st.misses}</dd>
            </dl>
            <p className="st-note">{s.habitsNote}</p>
          </Box>

          <Box title={<span className="flex flex-wrap items-center justify-between gap-3">{s.faultsTitle}<Button variant="outline" className="h-11 px-4" onPress={() => onGo("clips")}>{s.openReview}</Button></span>}>
            {st.faults.length ? (
              <ul className="st-faults">{st.faults.map((x) => <li key={x.name}><b>{x.name}</b><span>{fill(s.faultCount, { n: x.count })}</span><span>{x.cost != null ? fill(x.cost >= 0 ? s.faultCost : s.faultGain, { n: f2(Math.abs(x.cost)) }) : ""}</span></li>)}</ul>
            ) : <p className="text-muted-foreground">{s.noFaults}</p>}
          </Box>

          {st.weeks.length > 1 && (
            <Box className="span" title={s.weeksTitle} key={`wk${period.from}${period.to}`}>
              <ul className="st-weeks">
                {(() => { const top = Math.max(1, ...st.weeks.map((w) => w.arrows)); return st.weeks.filter((w) => w.from <= isoDay(new Date())).map((w, i) => (
                  <li key={w.from} className={w.arrows ? "" : "off"}>
                    <span className="n">{i + 1}</span>
                    <span className="d"><b>{date(w.from, { day: "numeric", month: "short" })} – {date(w.to, { day: "numeric", month: "short" })}</b><i style={{ width: `${(w.arrows / top) * 100}%` }} /></span>
                    <span className="v">{w.arrows ? <>{w.arrows}<small>{f2(w.avg)}</small></> : s.noTraining}</span>
                  </li>
                )); })()}
              </ul>
            </Box>
          )}
        </>
      )}
    </div>
  );
}

function Bar({ label, v, max }) {
  return <div className="st-bar"><span>{label}</span><i><em style={{ width: `${v == null ? 0 : (v / max) * 100}%` }} /></i><b>{f2(v)}</b></div>;
}
function Fragment2({ dt, dd }) {
  return <><dt>{dt}</dt><dd>{dd}</dd></>;
}
