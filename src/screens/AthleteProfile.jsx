import { useState } from "react";
import { getAthletes, saveAthlete, deleteAthlete, calcAgeBand, calcWACategory, uid, mergeEdit } from "../storage";
import { configured, signedIn } from "../sync";
import { linkOf, unlink, canInvite, queueUnlink } from "../archer";

const BLANK = { id: "", name: "", dob: "", gender: "male", discipline: "recurve", stage: "0", startDate: "", focusArea: ["technical"], coachNotes: "", notes: "" };

export default function AthleteProfile({ tr, selectedId, onSelect, onSaved }) {
  const p = tr.profile;
  const [athletes, setAthletes] = useState(getAthletes);
  const formFor = (id, list) => { const a = list.find((x) => x.id === id); return a ? { ...a } : { ...BLANK }; };
  const [form, setForm] = useState(() => formFor(selectedId, getAthletes()));
  const [opened, setOpened] = useState(form); // as read: only what is changed here is written over newer data
  const [saved, setSaved] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const load = (f) => { setForm(f); setOpened(f); };

  const refresh = () => { setAthletes(getAthletes()); };
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // Another archer chosen outside this screen: show theirs. Once per change, also when that archer no longer exists.
  const [shown, setShown] = useState(selectedId);
  if (shown !== selectedId) { setShown(selectedId); load(formFor(selectedId, athletes)); }

  const ageBand  = calcAgeBand(form.dob);
  const waCategory = calcWACategory(form.discipline, form.gender, ageBand);

  const handleSave = () => {
    if (!form.name.trim()) return;
    const id = form.id || uid();
    const edited = { ...form, id, ageBand: ageBand || form.ageBand };
    const updated = mergeEdit(getAthletes().find((x) => x.id === id), opened, edited);
    if (linkOf(id) && !canInvite(updated)) { // only adults may be linked: the coach says so before anything is removed
      if (!window.confirm(p.confirmMinor)) return;
      queueUnlink(id);
    }
    saveAthlete(updated);
    refresh();
    load({ ...updated });
    onSelect(id);
    onSaved();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleDelete = async () => {
    if (!form.id) return;
    if (!window.confirm(p.confirmDelete)) return;
    if (linkOf(form.id) && configured && signedIn()) { // their own app's sessions, invite and plans are in the cloud too
      try { await unlink(form.id); } catch { window.alert(tr.sync.offline); return; }
    }
    deleteAthlete(form.id);
    refresh();
    load({ ...BLANK });
    onSelect("");
    onSaved();
  };

  const handleNew = () => {
    load({ ...BLANK });
    onSelect("");
  };

  return (
    <div className="screen">
      {!form.id && (
        <div className="player-hero" role="banner">
          <div className="player-hero-icon"><span aria-hidden="true">+</span></div>
          <div>
            <p className="player-hero-kicker">{tr.newAthlete}</p>
            <h2>{p.newTitle || "Add a new athlete"}</h2>
            <p>{p.newDescription || "Create an athlete profile to record sessions, plans, assessments, and progress."}</p>
          </div>
        </div>
      )}
      <div className="card-header" style={{ marginBottom: 12 }}>
        <h2>{p.title}</h2>
        <button className="btn-ghost small" onClick={handleNew}>+ {tr.newAthlete}</button>
      </div>

      <div className="form">
        <div className="form-row">
          <label className="wide">{p.name}
            <input
              value={form.name}
              required
              aria-invalid={nameTouched && !form.name.trim()}
              aria-describedby={nameTouched && !form.name.trim() ? "athlete-name-error" : undefined}
              onBlur={() => setNameTouched(true)}
              onChange={(e) => { set("name", e.target.value); setNameTouched(true); }}
              placeholder="e.g. Ahmed Ali"
            />
          </label>
          <label>{p.gender}
            <select value={form.gender} onChange={(e) => set("gender", e.target.value)}>
              <option value="male">{p.genders.male}</option>
              <option value="female">{p.genders.female}</option>
            </select>
          </label>
        </div>

        {nameTouched && !form.name.trim() && (
          <p id="athlete-name-error" className="error-msg" role="alert">{p.nameRequired || "Athlete name is required"}</p>
        )}

        <div className="form-row">
          <label>{p.dob}
            <input type="date" value={form.dob} onChange={(e) => set("dob", e.target.value)} />
          </label>
          <label>{p.startDate}
            <input type="date" value={form.startDate || ""} onChange={(e) => set("startDate", e.target.value)} />
          </label>
        </div>

        {ageBand && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
            <span className="badge teal">{p.ageBand}: {p.ageBands[ageBand]}</span>
            {waCategory && <span className="badge amber">{p.waCategory}: {waCategory}</span>}
          </div>
        )}

        <div className="form-row">
          <label>{p.discipline}
            <select value={form.discipline} onChange={(e) => set("discipline", e.target.value)}>
              <option value="recurve">{p.recurve}</option>
              <option value="barebow">{p.barebow}</option>
            </select>
          </label>
          <label>{p.stage}
            <select value={form.stage} onChange={(e) => set("stage", e.target.value)}>
              {p.stages.map((s, i) => <option key={i} value={String(i)}>{s}</option>)}
            </select>
          </label>
        </div>

        <details className="fold" open={Boolean(form.coachNotes || form.notes)}>
          <summary>{tr.common.more}</summary>
          <div className="form">
        <div><label>{p.focusArea}</label>
          <div className="chip-list" role="group" aria-label={p.focusArea}>
            {Object.entries(p.focusAreas).map(([k, v]) => {
              const on = [].concat(form.focusArea || []).includes(k); // older profiles keep one area as a string
              return <button key={k} type="button" className={`chip ${on ? "active" : ""}`} aria-pressed={on}
                onClick={() => { const list = [].concat(form.focusArea || []); set("focusArea", on ? list.filter((x) => x !== k) : [...list, k]); }}>{v}</button>;
            })}
          </div>
        </div>

        <label>{p.coachNotes}
          <textarea rows={2} value={form.coachNotes || ""} onChange={(e) => set("coachNotes", e.target.value)} />
        </label>

        <label>{p.notes}
          <textarea rows={2} value={form.notes || ""} onChange={(e) => set("notes", e.target.value)} />
        </label>
          </div>
        </details>

        <div className="btn-row player-save-actions">
          <button className="btn-primary" onClick={handleSave} disabled={!form.name.trim()}>{p.save}</button>
          {form.id && (
            <button className="btn-ghost danger" onClick={handleDelete}>{p.delete}</button>
          )}
        </div>
        {saved && <p className="success-msg" role="status" aria-live="polite">{p.saved}</p>}
      </div>
    </div>
  );
}
