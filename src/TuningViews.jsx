// The bare-shaft test's screen pieces: switching it on at setup, choosing which shaft is being plotted, and the verdict.
import { getSessions } from "./storage";
import { bareShaft, FIXES, MIN_EACH } from "./tuning";

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

export function TuningVerdict({ tr, s }) {
  const t = tr.tuning, v = bareShaft(s);
  if (!v.ready) return <p className="tn-need" role="status">{fill(t.need, { f: Math.min(v.counts.fletched, MIN_EACH), b: Math.min(v.counts.bare, MIN_EACH) })}</p>;
  const cm = (n) => Math.abs(n).toFixed(1);
  return (
    <div className="tn-verdict" role="status">
      <p className="muted">{fill(t.gap, { x: cm(v.right), side: v.right < 0 ? t.toLeft : t.toRight, y: cm(v.up), level: v.up < 0 ? t.below : t.above })}</p>
      {v.tuned && <p><b>{t.tuned}</b></p>}
      {v.nock && <p><b>{v.nock === "low" ? t.nockLow : t.nockHigh}</b></p>}
      {v.equipment && <p className="error-msg">{fill(t.equipment, { n: Math.round(v.limit) })}</p>}
      {v.spine && <>
        {v.nock && <p className="muted">{t.first}</p>}
        <p><b>{t[v.spine]}</b></p>
        <ol>{FIXES.map((k) => <li key={k}>{t.fixes[v.spine][k]}</li>)}</ol>
      </>}
      {v.scattered && <p className="muted">{t.scattered}</p>}
      {v.farDistance && <p className="muted">{t.far}</p>}
      {!v.tuned && <p className="muted">{t.unseen}</p>}
      <p className="muted tn-source">{t.source}</p>
    </div>
  );
}

export function TuningSetup({ tr, setup, set, athleteId }) {
  const t = tr.tuning;
  const last = getSessions().filter((x) => x.athleteId === athleteId && x.test).sort((a, b) => b.test.start_ms - a.test.start_ms)[0];
  const turn = () => { const on = !setup.tuning; set("tuning", on); if (on && +setup.distance > 30) { set("distance", "18"); set("face", "40"); } }; // the test is shot close up
  return (
    <div className="card form">
      <label className="pz-check"><input type="checkbox" checked={Boolean(setup.tuning)} onChange={turn} />{t.turnOn}</label>
      {setup.tuning && <>
        <div className="seg" role="radiogroup" aria-label={t.hand}>
          {["right", "left"].map((h) => <button key={h} type="button" role="radio" aria-checked={setup.hand === h} className={setup.hand === h ? "active" : ""} onClick={() => set("hand", h)}>{t[h]}</button>)}
        </div>
        <div className="form-row">
          {["plunger", "point", "nock"].map((k) => <label key={k}>{t[k]}<input value={setup[k] || ""} onChange={(e) => set(k, e.target.value)} /></label>)}
        </div>
        <div><b>{t.howTitle}</b><ol className="tn-how">{t.how.map((x) => <li key={x}>{x}</li>)}</ol><p className="muted tn-source">{t.source}</p></div>
      </>}
      {last && <details><summary>{fill(t.last, { date: last.date })}</summary><TuningVerdict tr={tr} s={last.test} /></details>}
    </div>
  );
}

// With an arrow picked, the two buttons relabel it; otherwise they set what the next arrows are.
export function ShaftPicker({ tr, s, picked, onPick }) {
  const t = tr.tuning, now = picked ? picked.kind || "fletched" : s.shaft || "fletched", counts = bareShaft(s).counts;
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
