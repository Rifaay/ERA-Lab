import { useEffect, useRef, useState } from "react";
import "../review/labeller.css";
import "./compare.css";
import Icon from "../icons";
import { fill } from "../fill.js";
import { getClip } from "../clipStore";
import { getAthletes, getReviews } from "../storage";
import { FAULTS } from "../clips";
import { getUi } from "../ui";
import { figure } from "../review/FormPanel";
import { sideOf, span, positions, timingRow, marksAt, overlayFit, isGuess, formRows } from "../compare.js";

const SPEEDS = [0.125, 0.25, 0.5, 1];
const sign = (x) => (x > 0 ? "+" : "");

// Two clips side by side, lined up at their marked release and moved together by one scrubber and one set of controls.
// The pair is kept in ui (cmpA, cmpB) so a reload reopens it. Video stays on this device; nothing here is saved.
// Speed: playing only moves the playhead and the two videos; nothing in React changes frame by frame.
export default function Compare({ tr, lang, onBack }) {
  const c = tr.cmp, cl = tr.clips;
  const [ids] = useState(() => [getUi().cmpA || "", getUi().cmpB || ""]);
  const [pair, setPair] = useState(null); // null while opening, "missing" or "nomark" when it can't open, else { clips, sides, urls }
  const [loaded, setLoaded] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.25);
  const va = useRef(null), vb = useRef(null), range = useRef(null), read = useRef(null);
  const s = useRef(0), loop = useRef(0), last = useRef(0), on = useRef(false), rateRef = useRef(0.25);
  const P = pair && typeof pair === "object" ? pair.sides : null;
  const [over, setOver] = useState(false); // B laid over A
  const [mix, setMix] = useState(0.5);
  const nudge = useRef([0, 0]), drag = useRef(null);

  useEffect(() => {
    let alive = true, urls = [];
    Promise.all(ids.map((id) => (id ? getClip(id) : null))).then(([a, b]) => {
      if (!alive) return;
      if (!a || !b) { setPair("missing"); return; }
      const sides = [sideOf(a), sideOf(b)];
      if (!sides[0] || !sides[1]) { setPair("nomark"); return; }
      urls = [URL.createObjectURL(a.blob), URL.createObjectURL(b.blob)];
      setPair({ clips: [a, b], sides, urls });
    }).catch(() => alive && setPair("missing"));
    return () => { alive = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [ids]);
  useEffect(() => () => { on.current = false; cancelAnimationFrame(loop.current); }, []);

  const vids = () => [va.current, vb.current];
  const show = (x) => { if (range.current) range.current.value = x; if (read.current) read.current.textContent = fill(c.s, { n: `\u2066${sign(x)}${x.toFixed(2)}\u2069` }); };
  // Shared time x, kept inside what the clips reach, and each clip put where it belongs.
  const set = (x) => {
    const [lo, hi] = span(P[0], P[1]), t = Math.min(hi, Math.max(lo, x)), at = positions(t, P[0], P[1]);
    s.current = t; vids().forEach((v, i) => { v.currentTime = at[i]; }); show(t);
  };
  const stop = () => {
    on.current = false; cancelAnimationFrame(loop.current);
    vids().forEach((v) => v?.pause()); setPlaying(false);
  };
  // One step of playing: the shared time follows the first clip still playing (a clock carries it when both have run
  // out); a clip that has run out or not yet begun holds its edge frame, the other is pulled back if it drifts.
  const frame = (now) => {
    const [, hi] = span(P[0], P[1]), vs = vids(), lead = vs.findIndex((v) => !v.paused && !v.ended);
    let t = lead >= 0 ? (vs[lead].currentTime - P[lead].rel) / P[lead].slow : s.current + (last.current ? ((now - last.current) / 1000) * rateRef.current : 0);
    last.current = now;
    if (t >= hi) { set(hi); stop(); return; }
    s.current = t; show(t);
    vs.forEach((v, i) => {
      const exp = P[i].rel + t * P[i].slow;
      if (exp >= 0 && exp < P[i].dur) {
        if (v.paused) { v.currentTime = exp; v.play().catch(() => {}); }
        else if (Math.abs(v.currentTime - exp) > Math.max(0.05 * P[i].slow, 2 / P[i].fps)) v.currentTime = exp;
      } else {
        if (!v.paused) v.pause();
        const held = Math.min(P[i].dur, Math.max(0, exp));
        if (Math.abs(v.currentTime - held) > 0.001) v.currentTime = held;
      }
    });
    if (on.current) loop.current = requestAnimationFrame(frame);
  };
  const play = () => {
    const [lo, hi] = span(P[0], P[1]);
    if (s.current >= hi - 0.001) set(lo);
    vids().forEach((v, i) => { v.playbackRate = rateRef.current * P[i].slow; });
    last.current = 0; on.current = true; setPlaying(true);
    loop.current = requestAnimationFrame(frame);
  };
  const speed = (r) => { rateRef.current = r; setRate(r); vids().forEach((v, i) => { if (v && P) v.playbackRate = r * P[i].slow; }); };
  const step = (d) => { stop(); set(s.current + d / (P[0].fps * P[0].slow)); };

  useEffect(() => { if (loaded >= 2 && P) set(0); }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Puts B over A: by head and bow shoulder at the release where both clips have them, plus what the finger moved it.
  const lay = () => {
    const [a, b] = vids();
    if (!b) return;
    if (!over || loaded < 2 || !P) { b.style.transform = ""; return; }
    const fit = overlayFit(marksAt(pair.clips[0]), marksAt(pair.clips[1]), [b.offsetWidth, b.offsetHeight], a.videoWidth / a.videoHeight, b.videoWidth / b.videoHeight);
    b.style.transform = `translate(${fit.x + nudge.current[0]}px, ${fit.y + nudge.current[1]}px) scale(${fit.s})`;
  };
  useEffect(() => {
    lay();
    addEventListener("resize", lay);
    return () => removeEventListener("resize", lay);
  });
  const grab = (e) => { if (!over) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = [e.clientX - nudge.current[0], e.clientY - nudge.current[1]]; };
  const move = (e) => { if (!drag.current) return; nudge.current = [e.clientX - drag.current[0], e.clientY - drag.current[1]]; lay(); };
  const drop = () => { drag.current = null; };

  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const caption = (clip) => {
    const rv = getReviews().find((r) => r.id === clip.id), sh = rv?.shot;
    const who = clip.free ? c.free : getAthletes().find((a) => a.id === clip.athleteId)?.name || "";
    const where = sh ? (sh.whole ? fill(cl.wholeEnd, sh) : fill(cl.endArrow, { end: sh.end, n: sh.arrow })) + (sh.score != null ? ` · ${sh.score}` : "") : c.unlinked;
    const tags = rv?.verdict === "good" ? cl.good : (rv?.faults || []).map((f) => tr.quick.faults[FAULTS.indexOf(f)] || f).join(", ");
    return { who, where, tags, when: new Date(clip.recordedAt).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) };
  };
  const secs = (x) => (x == null ? c.none : fill(c.s, { n: x.toFixed(2) }));
  const diff = (x) => (x == null ? c.none : fill(c.s, { n: `\u2066${sign(x)}${x.toFixed(2)}\u2069` }));

  const head = <header className="lb-hd"><button className="lb-back" onClick={onBack}><Icon name="prev" size={20} />{c.back}</button><span className="lb-title">{c.screen}</span></header>;
  if (typeof pair === "string") return <div className="lb">{head}<p className="lb-err" role="alert">{pair === "missing" ? c.missing : c.noMark}</p></div>;
  if (!pair) return <div className="lb">{head}<p className="lb-err" role="status">{c.loading}</p></div>;

  const [lo, hi] = span(P[0], P[1]), caps = pair.clips.map(caption), row = timingRow(pair.clips[0], pair.clips[1]);
  const form = formRows(pair.clips[0], pair.clips[1], Object.fromEntries(getReviews().map((r) => [r.id, r])));
  return (
    <div className="lb cmp">
      {head}
      <div className="cmp-body">
        <div className={`cmp-panes${over ? " over" : ""}`} style={{ "--mix": mix }} onPointerDown={grab} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
          {[0, 1].map((i) => (
            <figure className="cmp-pane" key={i}>
              <video ref={i ? vb : va} src={pair.urls[i]} muted playsInline preload="auto" onLoadedMetadata={() => setLoaded((n) => n + 1)} />
              <figcaption>
                <span className="cmp-tag">{i ? "B" : "A"}</span><b>{caps[i].who}</b> · {caps[i].where}
                <small>{caps[i].when}{caps[i].tags && ` · ${caps[i].tags}`}</small>
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="cmp-foot">
          <div className="cmp-scrub" dir="ltr">
            <input ref={range} type="range" min={lo} max={hi} step="0.001" defaultValue={0} aria-label={c.timeline}
              onChange={(e) => { stop(); set(+e.target.value); }} />
            <span className="cmp-read"><bdi dir="ltr" ref={read}>{fill(c.s, { n: "0.00" })}</bdi> {c.release}</span>
          </div>
          <div className="cmp-over">
            <button className={`lb-b${over ? " y" : ""}`} aria-pressed={over} onClick={() => { nudge.current = [0, 0]; setOver(!over); }}>{c.overlay}</button>
            {over && <input type="range" min="0" max="1" step="0.05" value={mix} aria-label={c.mix} onChange={(e) => setMix(+e.target.value)} dir="ltr" />}
          </div>
          {over && <p className="cmp-help">{marksAt(pair.clips[0]) && marksAt(pair.clips[1]) ? c.linedUp : c.dragUp}</p>}
          <div className="lb-row" dir="ltr">
            <button className="lb-b ico" onClick={() => step(-1)} aria-label={c.stepBack}><Icon name="prev" size={20} /></button>
            <button className="lb-b y wide" onClick={playing ? stop : play}>{playing ? c.pause : c.play}</button>
            <button className="lb-b ico" onClick={() => step(1)} aria-label={c.stepFwd}><Icon name="next" size={20} /></button>
            <span className="lb-seg" role="group" aria-label={c.speed}>{SPEEDS.map((r) => <button key={r} className={rate === r ? "on" : ""} aria-pressed={rate === r} onClick={() => speed(r)}>{r === 1 ? "1×" : `1/${1 / r}`}</button>)}</span>
          </div>
          <table className="cmp-timing">
            <caption>{c.timing}</caption>
            <thead><tr><th scope="col" /><th scope="col">A</th><th scope="col">B</th><th scope="col">{c.diff}</th></tr></thead>
            <tbody>
              {["hold", "draw"].map((k) => <tr key={k}><th scope="row">{c[k]}</th>{["a", "b"].map((s, i) => <td key={s}><bdi dir="ltr">{secs(row[s][k])}</bdi>{row[s][k] != null && isGuess(pair.clips[i], k === "hold" ? ["anchor", "release"] : ["draw", "anchor"]) && <small> {tr.lab.guessTag}</small>}</td>)}<td><bdi>{diff(row.diff[k])}</bdi></td></tr>)}
            </tbody>
          </table>
          {form.length > 0 && <>
            <table className="cmp-timing">
              <caption>{tr.form.reportTitle}</caption>
              <thead><tr><th scope="col" /><th scope="col">A</th><th scope="col">B</th><th scope="col">{c.diff}</th></tr></thead>
              <tbody>
                {form.map((r) => <tr key={r.key} className={r.clear ? "clear" : ""}><th scope="row">{tr.form.names[r.key]}</th>{[r.a, r.b].map((v, i) => <td key={i}><bdi dir="ltr">{figure(r.key, v, tr.form)}</bdi></td>)}<td><bdi dir="ltr">{r.clear ? `${sign(r.diff)}${figure(r.key, r.diff, tr.form).replace("+", "")}` : "≈"}</bdi></td></tr>)}
              </tbody>
            </table>
            <p className="cmp-note">{c.formNote} {tr.form.note}</p>
          </>}
          {pair.clips[0].athleteId !== pair.clips[1].athleteId && <p className="cmp-note">{c.mixed}</p>}
          {new Set(pair.clips.map((k) => k.labels?.camera_angle).filter(Boolean)).size > 1 && <p className="cmp-note">{c.views}</p>}
        </div>
      </div>
    </div>
  );
}
