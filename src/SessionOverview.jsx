// How a range session went, on one screen. The same component, drawn off screen at A4 width, is the PDF.
import { MatchResult } from "./MatchViews";
import "./overview.css";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { overview, dispersion, drillKey } from "./overview";
import { places, warmupCount, scoreValue } from "./range";
import { findingText } from "./findingText";
import TargetFace from "./TargetFace";
import EndStrip from "./EndStrip";
import { TuningVerdict } from "./TuningViews";
import { sheetPdf } from "./scorecardFile";
import { localize } from "./digits";
import { useBackLayer, closeSheet } from "./Sheet";
import Icon from "./icons";

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const TYPES = ["Technical", "Physical", "Mental", "Competition", "Mixed"];
const WINDS = ["Calm", "Light", "Moderate", "Strong", "Gusty"];
const f1 = (v) => (v == null ? "–" : v.toFixed(1));
const f2 = (v) => (v == null ? "–" : v.toFixed(2));
const pct = (v) => (v == null ? "–" : `${Math.round(v * 100)}%`);

// Upright bars with their value on top. Plain boxes, not a drawing, so the PDF maker reads them as the screen does.
function Bars({ title, items }) {
  const max = Math.max(1e-9, ...items.map((x) => x.v || 0));
  return (
    <figure className={`so-chart ${items.length > 10 ? "wide" : ""}`}>
      <figcaption>{title}</figcaption>
      <div className="so-bars" dir="ltr">
        {items.map((x) => <div key={x.k}><span>{x.text}</span><i style={{ height: `${((x.v || 0) / max) * 80}px` }} /><small>{x.k}</small></div>)}
      </div>
    </figure>
  );
}

export default function SessionOverview({ s, tr, lang, print = false }) {
  const r = tr.range, o = r.ov, sc = r.sc, c = overview(s), per = s.context.arrows_per_end;
  const [end, setEnd] = useState(null); // the end the shot map shows; null: all
  const loc = lang === "ar" ? "ar-EG" : "en-GB";
  const time = (ms) => (ms ? new Date(ms).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" }) : "–");
  const cm = (v) => (v == null ? "–" : `${v.toFixed(1)} ${tr.common.cm}`);
  const maps = places(end == null ? s : { ...s, ends: s.ends.filter((e) => e.end === end) }).map((p) => ({ ...p.context, ...dispersion(p) })).filter((m) => m.arrows.length);
  const at = (c0) => `${c0.distance_m} ${tr.common.m} · ${r.faces[c0.face]}`;
  const shotAt = places(s).map((p) => at(p.context));
  const warm = warmupCount(s);
  const best = c.byEnd.find((e) => e.sum === c.best);
  const halfAt = Math.ceil(c.ends.length / 2);
  const ctx = s.context, mp = s.mental_pre || {};
  const conditions = [...(shotAt.length ? shotAt : [at(ctx)]), warm > 0 && `${r.warmShot}: ${warm}`, ctx.place, ctx.wind && `${r.wind}: ${r.winds[WINDS.indexOf(ctx.wind)] ?? ctx.wind}`].filter(Boolean).join(" · ");
  const checkIn = ["readiness", "confidence", "focus", "energy"].filter((k) => mp[k] != null).map((k) => `${r[k]} ${mp[k]}/10`);

  return (
    <div className={`so ${print ? "print" : ""}`} dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <header className="so-head">
        <div><small>{o.title}</small><b>{s.athlete}</b></div>
        <span>{new Date(s.start_ms).toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "long", year: "numeric" })} · {tr.session.types[TYPES.indexOf(s.type)] ?? s.type}</span>
      </header>

      {s.match && <MatchResult tr={tr} s={s} />}

      {s.tuning ? <div className="so-block"><TuningVerdict tr={tr} s={s} /></div> : (
        <div className="so-tiles">
          <div className="big"><b dir="ltr">{c.total}<span> / {c.outOf}</span></b><small>{sc.total}</small></div>
          <div><b>{f2(c.avg)}</b><small>{o.avg}</small></div>
          <div><b>{c.best ?? "–"}</b><small>{o.bestEnd}</small></div>
          <div><b>{c.tens}</b><small>{o.tens}</small></div>
          <div><b>{c.dist.find(([k]) => k === "X")?.[1] ?? 0}</b><small>X</small></div>
        </div>
      )}

      <dl className="so-times">
        <div><dt>{o.start}</dt><dd>{time(s.start_ms)}</dd></div>
        <div><dt>{o.took}</dt><dd>{s.end_ms ? `${Math.max(1, Math.round((s.end_ms - s.start_ms) / 60000))} ${tr.common.min}` : "–"}</dd></div>
        <div><dt>{o.ended}</dt><dd>{time(s.end_ms)}</dd></div>
      </dl>

      <details className="so-more" open={print || undefined}>
        <summary>{o.details}</summary>
        <dl className="so-times">
          <div><dt>{o.ends}</dt><dd>{c.ends.length}</dd></div>
          <div><dt>{o.arrows}</dt><dd>{c.arrows}</dd></div>
          <div><dt>{o.perEnd}</dt><dd>{per}</dd></div>
          {!s.tuning && <div><dt>{o.avgEnd}</dt><dd>{c.ends.length ? f1(c.total / c.ends.length) : "–"}</dd></div>}
        </dl>
      </details>

      <div className="so-two">
        <section>
          <h3>{o.map}</h3>
          {!print && c.ends.length > 1 && (
            <div className="so-pick">
              {[null, ...c.ends.map((e) => e.end)].map((n) => <button key={n ?? 0} type="button" className={`chip ${end === n ? "active" : ""}`} aria-pressed={end === n} onClick={() => setEnd(n)}>{n ?? o.all}</button>)}
            </div>
          )}
          {maps.length ? maps.map((m) => (
            <div key={`${m.distance_m}|${m.face}`}>
              {shotAt.length > 1 && <p className="muted">{at(m)}</p>}
              <TargetFace face={m.face} arrows={m.arrows} groups={m.groups} fit size={print ? 330 : undefined} label={`${o.map} ${at(m)}`} />
            </div>
          )) : <p className="muted">{sc.noPlot}</p>}
        </section>
        <section>
          <h3>{o.ends}</h3>
          {c.ends.map((e, i) => (
            <div key={e.end}>
              <div className="so-end"><span>{e.end}</span><EndStrip scores={e.arrows.map((a) => a.score)} /><b dir="ltr">{s.tuning ? "" : e.sum}</b></div>
              {!s.tuning && c.ends.length > 1 && (i === halfAt - 1 || i === c.ends.length - 1) && (
                <p className="so-half">{i === halfAt - 1 ? o.firstHalf : o.secondHalf}: <b dir="ltr">{c.ends.slice(i === halfAt - 1 ? 0 : halfAt, i + 1).reduce((t, x) => t + x.sum, 0)}</b></p>
              )}
            </div>
          ))}
        </section>
      </div>

      {!s.tuning && <>
        <section className="so-block">
          <h3>{o.debrief}</h3>
          <dl className="so-debrief">
            <dt>{o.strongest}</dt>
            <dd>{best ? fill(o.best, { n: best.end, sum: best.sum, max: best.sum > per * 10 ? best.sum : per * 10 }) : "–"} {c.bestRun > 1 && fill(o.run, { n: c.bestRun })}</dd>
            <dt>{o.problem}</dt>
            <dd>{c.problem ? findingText(c.problem, tr.stats, (d) => d) : c.arrows < 18 ? o.few : o.clear}{drillKey(c.problem) && <><br /><b>{o.drill}:</b> {o.drills[drillKey(c.problem)]}</>}</dd>
          </dl>
        </section>
        <section>
          <h3>{o.figures}</h3>
          <div className="so-figs">
            {[[o.avg, f2(c.avg)], [o.hit, pct(c.hitRate)], [o.nine, pct(c.nineUp)], [o.bestRun, c.bestRun], [o.spread, c.endSpread ?? "–"], [o.misses, c.misses], [o.group, cm(c.groupCm)], [o.off, cm(c.offCm)]]
              .map(([k, v]) => <div key={k}><b>{v}</b><small>{k}</small></div>)}
          </div>
        </section>
        <div className="so-charts">
          <Bars title={o.byEnd} items={c.byEnd.map((e) => ({ k: e.end, v: e.sum, text: e.sum }))} />
          <Bars title={o.byPos} items={c.byPosition.map((p) => ({ k: p.n, v: p.avg, text: f1(p.avg) }))} />
        </div>
        <div className="so-charts">
          {c.byEnd.some((e) => e.groupCm != null) && <Bars title={o.byGroup} items={c.byEnd.map((e) => ({ k: e.end, v: e.groupCm, text: e.groupCm == null ? "–" : e.groupCm.toFixed(e.groupCm < 10 ? 1 : 0) }))} />}
          <Bars title={o.dist} items={c.dist.filter(([k, n]) => n || scoreValue(k) >= 6).map(([k, n]) => ({ k, v: n, text: n }))} />
        </div>
      </>}

      <section className="so-block">
        <h3>{o.notes}</h3>
        {s.coach_notes && <p><b>{r.coachNotes}:</b> {s.coach_notes}</p>}
        {mp.goal && <p><b>{r.goal}:</b> {mp.goal}</p>}
        {checkIn.length > 0 && <p>{checkIn.join(" · ")}</p>}
        <p className="muted">{conditions}</p>
      </section>
    </div>
  );
}

// The overview as a PDF: drawn off screen in this page (so the app's own style sheet applies, which the published
// app's security policy requires), photographed and shared or downloaded.
async function savePdf(s, tr, lang) {
  const host = document.body.appendChild(Object.assign(document.createElement("div"), { className: "so-host" }));
  host.setAttribute("aria-hidden", "true");
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<SessionOverview s={s} tr={tr} lang={lang} print />));
    localize(host, lang);
    await sheetPdf(host.firstElementChild, `Scorecard ${s.session_id}`);
  } finally { root.unmount(); host.remove(); }
}

// eslint-disable-next-line react-refresh/only-export-components
export const makePdf = async (s, tr, lang) => {
  try { await savePdf(s, tr, lang); } catch (e) { console.warn("PDF failed", e); window.alert(tr.range.pdfFailed); }
};

export function PdfButton({ s, tr, lang, className = "btn-primary" }) {
  const [busy, setBusy] = useState(false);
  const make = async () => { setBusy(true); await makePdf(s, tr, lang); setBusy(false); };
  return <button type="button" className={className} disabled={busy} onClick={make}><Icon name="download" size={18} />{busy ? tr.range.pdfMaking : tr.range.pdf}</button>;
}

// The overview opened over a list: Back (the button or the phone's own) returns to the list.
export function OverviewScreen({ s, tr, lang, onClosed }) {
  useBackLayer("overview", onClosed);
  return (
    <div className="screen" key="overview">
      <div className="so-tools">
        <button type="button" className="btn-ghost small" onClick={closeSheet}><Icon name="prev" size={16} />{tr.range.ov.back}</button>
        <PdfButton s={s} tr={tr} lang={lang} className="btn-primary small" />
      </div>
      <SessionOverview s={s} tr={tr} lang={lang} />
    </div>
  );
}
