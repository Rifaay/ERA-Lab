import { useState } from "react";
import { gearOf, saveGear, legacyGear, SHAFTS, gearLine } from "./gear";

const BLANK = { bowType: "", bow: "", drawWeight: "", drawLength: "", arrows: "", shaftMm: "", arrowCount: "", notes: "" };
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

// The equipment log of one archer: the current setup, a way to change it (new setup or fix a mistake) and the history.
// Used on the archer's own page, in the archer's app and in the session setup, so it is changed where it is needed.
export default function EquipmentView({ tr, lang, athleteId, onSaved }) {
  const q = tr.equip, units = { lb: q.lb, in: q.in, mm: q.mm };
  const [, setTick] = useState(0);
  const list = gearOf(athleteId), cur = list.at(-1) || null, legacy = cur ? null : legacyGear(athleteId);
  const [mode, setMode] = useState(null); // null | "choose" | "new" | "fix"
  const [form, setForm] = useState(BLANK);
  const [other, setOther] = useState(false); // the shaft width is typed instead of picked
  const [msg, setMsg] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const day = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }); };
  const open = (m) => {
    const start = cur ? { ...BLANK, ...cur } : legacy || BLANK; // a new setup starts from the current one: only what changed is retyped
    setForm(start); setOther(Boolean(start.shaftMm) && !SHAFTS.includes(String(start.shaftMm))); setMode(m); setMsg("");
  };
  const save = (e) => {
    e.preventDefault();
    saveGear(athleteId, form, mode); setMode(null); setMsg(q.saved); setTick((n) => n + 1); onSaved?.();
  };
  const rows = cur && [
    [q.bowType, cur.bowType === "compound" ? q.compound : q.notCompound], [q.bow, cur.bow], [q.drawWeight, cur.drawWeight && `${cur.drawWeight} ${q.lb}`], [q.drawLength, cur.drawLength && `${cur.drawLength} ${q.in}`],
    [q.arrows, cur.arrows], [q.shaft, cur.shaftMm ? `${cur.shaftMm} ${q.mm}` : q.shaftNone], [q.arrowCount, cur.arrowCount], [q.notes, cur.notes], [q.since, cur.from && day(cur.from)],
  ].filter(([, v]) => v);

  if (mode === "choose") return (
    <div className="eq">
      <p>{q.how}</p>
      <button type="button" className="eq-opt" onClick={() => open("new")}><b>{q.newSetup}</b><span>{q.newSetupSub}</span></button>
      <button type="button" className="eq-opt" onClick={() => open("fix")}><b>{q.fix}</b><span>{q.fixSub}</span></button>
      <button type="button" className="btn-ghost" onClick={() => setMode(null)}>{q.cancel}</button>
    </div>
  );
  if (mode) return (
    <form className="eq form" onSubmit={save}>
      {!cur && legacy && <p className="muted">{q.legacy}</p>}
      <div>
        <label>{q.bowType}</label>
        <div className="rg-chips" role="radiogroup" aria-label={q.bowType}>
          {[["", q.notCompound], ["compound", q.compound]].map(([k, text]) => <button key={k} type="button" role="radio" aria-checked={form.bowType === k} className={`chip ${form.bowType === k ? "active" : ""}`} onClick={() => set("bowType", k)}>{text}</button>)}
        </div>
        <p className="muted eq-help">{q.bowTypeHelp}</p>
      </div>
      <label>{q.bow}<input value={form.bow} onChange={(e) => set("bow", e.target.value)} /></label>
      <div className="form-row">
        <label>{q.drawWeight}<input inputMode="decimal" value={form.drawWeight} onChange={(e) => set("drawWeight", e.target.value)} /></label>
        <label>{q.drawLength}<input inputMode="decimal" value={form.drawLength} onChange={(e) => set("drawLength", e.target.value)} /></label>
      </div>
      <label>{q.arrows}<input value={form.arrows} onChange={(e) => set("arrows", e.target.value)} /></label>
      <div>
        <label>{q.shaft}</label>
        <div className="rg-chips">
          <button type="button" className={`chip ${!other && !form.shaftMm ? "active" : ""}`} aria-pressed={!other && !form.shaftMm} onClick={() => { setOther(false); set("shaftMm", ""); }}>{q.shaftNone}</button>
          {SHAFTS.map((v) => <button key={v} type="button" className={`chip ${!other && form.shaftMm === v ? "active" : ""}`} aria-pressed={!other && form.shaftMm === v} onClick={() => { setOther(false); set("shaftMm", v); }}>{v}</button>)}
          <button type="button" className={`chip ${other ? "active" : ""}`} aria-pressed={other} onClick={() => setOther(true)}>{q.other}</button>
          {other && <input className="rg-other" type="number" inputMode="decimal" min="1" max="15" step="0.1" value={form.shaftMm} aria-label={q.shaft} autoFocus onChange={(e) => set("shaftMm", e.target.value)} />}
        </div>
        <p className="muted eq-help">{q.shaftHelp}</p>
      </div>
      <label>{q.arrowCount}<input type="number" inputMode="numeric" min="1" max="24" step="1" value={form.arrowCount} onChange={(e) => set("arrowCount", e.target.value)} /></label>
      <p className="muted eq-help">{q.arrowCountHelp}</p>
      <label>{q.notes}<input value={form.notes} onChange={(e) => set("notes", e.target.value)} /></label>
      <div className="btn-row">
        <button className="btn-primary">{q.save}</button>
        <button type="button" className="btn-ghost" onClick={() => setMode(null)}>{q.cancel}</button>
      </div>
    </form>
  );
  return (
    <div className="eq">
      {cur ? <dl className="eq-list">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : <p className="muted">{q.none}</p>}
      <div className="btn-row"><button type="button" className="btn-primary" onClick={() => (cur ? setMode("choose") : open("new"))}>{cur ? q.change : q.add}</button></div>
      {msg && <p className="muted" role="status">{msg}</p>}
      {list.length > 1 && (
        <details className="fold eq-history">
          <summary>{fill(q.historyN, { n: list.length })}</summary>
          <ul>{[...list].reverse().map((g, i) => <li key={g.id}><i>{g.from ? day(g.from) : ""}</i><span>{gearLine(g, units)}{i === 0 && <em>{q.current}</em>}</span></li>)}</ul>
          <p className="muted">{q.sessionUses}</p>
        </details>
      )}
    </div>
  );
}
