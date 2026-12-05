// The bare-shaft test's screen pieces: switching it on at setup, choosing which shaft is being plotted, the verdict of
// a round, what was changed after it, and what earlier changes did.
import { useMemo, useState } from "react";
import { testsOf } from "./storage";
import { bareShaft, latest, historyOf, responses, fixesFor, dirFor, CHANGES, MIN_EACH } from "./tuning";

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const cm = (n) => Math.abs(n).toFixed(1);
const said = (t, c) => [`${t.fix[c.fix]}: ${t.dir[c.dir]}`, c.amount != null && `${c.amount}${CHANGES[c.fix].unit ? ` ${t.units[CHANGES[c.fix].unit]}` : ""}`, c.note].filter(Boolean).join(" · ");

function Advice({ t, v }) {
  if (!v.ready) return <p className="tn-need" role="status">{fill(t.need, { f: Math.min(v.counts.fletched, MIN_EACH), b: Math.min(v.counts.bare, MIN_EACH) })}</p>;
  const fixes = v.spine ? fixesFor(v.size, v.bow) : [];
  return (
    <div className="tn-verdict" role="status">
      <p className="muted">{fill(t.gap, { x: cm(v.right), side: v.right < 0 ? t.toLeft : t.toRight, y: cm(v.up), level: v.up < 0 ? t.below : t.above })}</p>
      {v.tuned && <p><b>{t.tuned}</b></p>}
      {v.nock && <p><b>{v.nock === "low" ? t.nockLow : t.nockHigh}</b></p>}
      {v.size !== "small" && <p className="error-msg">{fill(v.size === "equipment" ? t.equipment : t.warn, { n: Math.round(v.size === "equipment" ? v.limit : v.warn) })}</p>}
      {v.spine && <>
        {v.nock && <p className="muted">{t.first}</p>}
        <p><b>{t[v.spine]}</b></p>
        <ol>{fixes.map((k) => <li key={k}>{t.fix[k]}: {t.dir[dirFor(v.spine, k)]}{t.limits[k] && <small className="muted"> · {t.limits[k]}</small>}</li>)}</ol>
      </>}
      {v.bow === "barebow" && !v.tuned && <p className="muted">{t.barebowNote}</p>}
      {v.scattered && <p className="muted">{t.scattered}</p>}
      {v.farDistance && <p className="muted">{t.far}</p>}
      {!v.tuned && <details><summary>{t.alsoTitle}</summary><ul className="tn-how">{t.also.map((x) => <li key={x}>{x}</li>)}</ul></details>}
      <p className="muted tn-source">{t.source}</p>
    </div>
  );
}

// The rounds so far with what was changed and what it did, then what the same fixes have done for this archer before.
function History({ t, s }) {
  const rounds = historyOf(s);
  const past = useMemo(() => testsOf(s.athlete_id), [s.athlete_id]); // not read again for every arrow or keystroke
  const learned = responses([s, ...past.map((x) => x.test).filter((x) => x.session_id !== s.session_id)]);
  if (rounds.length < 2 && !learned.length) return null;
  return (
    <div className="tn-history">
      {rounds.length > 1 && <><b>{t.history}</b>
        <ol>{rounds.map((r) => (
          <li key={r.n}>
            <span>{fill(t.round, { n: r.n })} · {fill(t.gapShort, { n: r.v.gap.toFixed(1) })}{r.result && <> · <b className={r.result}>{t[r.result]}</b></>}</span>
            {r.result && <small className="muted">{r.before.length ? r.before.map((c) => said(t, c)).join("; ") : t.unchanged}</small>}
          </li>
        ))}</ol>
      </>}
      {learned.length > 0 && <><b>{t.learned}</b>
        <ul>{learned.map((x) => <li key={x.fix + x.dir}>{fill(t.learnedLine, {
          change: `${t.fix[x.fix]} ${t.dir[x.dir]}`, n: cm(x.perUnit), unit: t.units[CHANGES[x.fix].unit] || "1", count: x.count,
          way: x.axis === "height" ? (x.perUnit > 0 ? t.up : t.down) : (x.perUnit > 0 ? t.toStiff : t.toWeak),
        })}</li>)}</ul>
      </>}
    </div>
  );
}

export function TuningVerdict({ tr, s }) {
  return <><Advice t={tr.tuning} v={latest(s)} /><History t={tr.tuning} s={s} /></>;
}

export function PastTest({ tr, s, title }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={(e) => setOpen(e.currentTarget.open)}><summary>{title}</summary>{open && <TuningVerdict tr={tr} s={s.test} />}</details>;
}

// Under the target while a test is shot: the round on screen, what was changed after it, and the way to the next one.
export function TuningRound({ tr, s, view, onChanges, onNext }) {
  const t = tr.tuning, end = s.ends[view], changes = end.changes || [];
  const blank = { fix: "nock", dir: CHANGES.nock.dirs[0], amount: "", note: "" };
  const [c, setC] = useState(blank);
  const unit = CHANGES[c.fix].unit;
  const add = () => { onChanges([...changes, { ...c, amount: c.amount === "" ? null : Math.max(0, +c.amount) || 0 }]); setC(blank); };
  return (
    <div className="card tn-round">
      <h3>{fill(t.round, { n: end.end })}</h3>
      <Advice t={t} v={bareShaft({ ...s, ends: [end] })} />
      {end.arrows.length > 0 && <div className="form">
        <b>{t.changeTitle}</b>
        {changes.map((x, i) => <p key={i} className="tn-change"><span>{said(t, x)}</span><button type="button" className="link-btn" onClick={() => onChanges(changes.filter((_, k) => k !== i))}>{t.remove}</button></p>)}
        {!changes.length && <p className="muted">{t.nothing}</p>}
        {changes.length > 1 && <p className="error-msg">{t.oneAtATime}</p>}
        <div className="form-row">
          <label>{t.changeFix}<select value={c.fix} onChange={(e) => setC({ ...c, fix: e.target.value, dir: CHANGES[e.target.value].dirs[0] })}>{Object.keys(CHANGES).map((k) => <option key={k} value={k}>{t.fix[k]}</option>)}</select></label>
          <label>{t.changeDir}<select value={c.dir} onChange={(e) => setC({ ...c, dir: e.target.value })}>{CHANGES[c.fix].dirs.map((k) => <option key={k} value={k}>{t.dir[k]}</option>)}</select></label>
          <label>{unit ? fill(t.amount, { unit: t.units[unit] }) : t.amountPlain}<input type="number" min="0" step="any" inputMode="decimal" value={c.amount} onChange={(e) => setC({ ...c, amount: e.target.value })} /></label>
        </div>
        <label>{t.note}<input value={c.note} maxLength={200} onChange={(e) => setC({ ...c, note: e.target.value })} /></label>
        {t.limits[c.fix] && <p className="muted">{t.limits[c.fix]}</p>}
        <div className="btn-row">
          <button type="button" className="btn-ghost small" onClick={add} disabled={changes.length >= 6}>{t.add}</button>
          {view === s.ends.length - 1 && <button type="button" className="btn-primary small" onClick={onNext}>{t.nextRound}</button>}
        </div>
      </div>}
      <History t={t} s={s} />
    </div>
  );
}

export function TuningSetup({ tr, setup, set, athlete }) {
  const t = tr.tuning;
  const last = useMemo(() => testsOf(athlete.id)[0], [athlete.id]);
  const turn = () => { // the test is shot close up on a small face; switching it off puts the usual ones back
    if (setup.tuning) {
      for (const [k, v] of Object.entries(setup.usual || {})) set(k, v);
      set("tuning", false);
      return;
    }
    set("usual", { distance: setup.distance, face: setup.face, perEnd: setup.perEnd });
    if (+setup.distance > 30) { set("distance", "18"); set("face", "40"); }
    if (+setup.perEnd < 6) set("perEnd", "6");
    if (athlete.discipline) set("style", athlete.discipline === "barebow" ? "barebow" : "recurve"); // the archer's own app has no profile: asked below
    set("tuning", true);
  };
  const choice = (key, values) => (
    <div className="seg" role="radiogroup" aria-label={t[key]}>
      {values.map((v) => <button key={v} type="button" role="radio" aria-checked={setup[key] === v} className={setup[key] === v ? "active" : ""} onClick={() => set(key, v)}>{t[v]}</button>)}
    </div>
  );
  return (
    <div className="card form">
      <label className="pz-check"><input type="checkbox" checked={Boolean(setup.tuning)} onChange={turn} />{t.turnOn}</label>
      {setup.tuning && <>
        {choice("hand", ["right", "left"])}
        {choice("style", ["recurve", "barebow"])}
        <div className="form-row">
          {["plunger", "point", "nock"].map((k) => <label key={k}>{t[k]}<input value={setup[k] || ""} onChange={(e) => set(k, e.target.value)} /></label>)}
        </div>
        <div><b>{t.howTitle}</b><ol className="tn-how">{t.how.map((x) => <li key={x}>{x}</li>)}</ol></div>
        <details><summary>{t.beforeTitle}</summary><ul className="tn-how">{[...t.before, ...(setup.style === "barebow" ? [t.beforeBare] : [])].map((x) => <li key={x}>{x}</li>)}</ul><p className="muted tn-source">{t.beforeSource}</p></details>
      </>}
      {last && <PastTest key={last.id} tr={tr} s={last} title={fill(t.last, { date: last.date })} />}
    </div>
  );
}

// With an arrow picked, the two buttons relabel it; otherwise they set what the next arrows are.
export function ShaftPicker({ tr, s, end, picked, onPick }) {
  const t = tr.tuning, now = picked ? picked.kind || "fletched" : s.shaft || "fletched", counts = bareShaft({ ...s, ends: [end] }).counts;
  return (
    <div className="tn-pick">
      <p className="muted">{picked ? fill(t.picked, { n: picked.arrow }) : t.shaft}</p>
      <div role="radiogroup" aria-label={t.shaft}>
        {["fletched", "bare"].map((k) => (
          <button key={k} type="button" role="radio" aria-checked={now === k} className={`${now === k ? "on" : ""} ${k}`} onClick={() => onPick(k)}>
            <i aria-hidden="true" />{t[k]} <b>{counts[k]}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
