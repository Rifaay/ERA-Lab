import { useState } from "react";
import { getAthletes, saveAthlete, deleteAthlete, calcAgeBand, calcWACategory, uid, mergeEdit } from "../storage";
import { configured, signedIn } from "../sync";
import { isoDay } from "../stats";
import { linkOf, unlink, canInvite, queueUnlink } from "../archer";
import { Button } from "@/components/ui/button";
import { Box, Badge, Chip, Field, Fold, Input, Select, Textarea } from "../components/parts";

const BLANK = { id: "", name: "", dob: "", gender: "male", discipline: "recurve", stage: "0", startDate: "", focusArea: ["technical"], coachNotes: "", notes: "" };

// draft: a new archer half filled in, held by App so it is still there after leaving the screen by accident, and gone after logging out.
export default function AthleteProfile({ tr, selectedId, onSelect, onSaved, draft, onDraft }) {
  const p = tr.profile;
  const [athletes, setAthletes] = useState(getAthletes);
  const formFor = (id, list) => { const a = list.find((x) => x.id === id); return a ? { ...a } : { ...BLANK, ...draft }; };
  const [form, setForm] = useState(() => formFor(selectedId, getAthletes()));
  const [opened, setOpened] = useState(form); // as read: only what is changed here is written over newer data
  const [saved, setSaved] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const load = (f) => { setForm(f); setOpened(f); };

  const refresh = () => { setAthletes(getAthletes()); };
  const set = (k, v) => { setSaved(false); setForm((f) => ({ ...f, [k]: v })); if (!form.id) onDraft({ ...form, [k]: v }); };

  // Another archer chosen outside this screen: show theirs. Once per change, also when that archer no longer exists.
  const [shown, setShown] = useState(selectedId);
  if (shown !== selectedId) { setShown(selectedId); load(formFor(selectedId, athletes)); }

  const today = isoDay(new Date()), unborn = form.dob > today;
  const ageBand  = unborn ? null : calcAgeBand(form.dob);
  const waCategory = calcWACategory(form.discipline, form.gender, ageBand);

  const handleSave = () => {
    if (!form.name.trim() || unborn) return;
    const id = form.id || uid();
    const edited = { ...form, id, ageBand: ageBand || form.ageBand };
    const updated = mergeEdit(getAthletes().find((x) => x.id === id), opened, edited);
    if (linkOf(id) && !canInvite(updated)) { // only adults may be linked: the coach says so before anything is removed
      if (!window.confirm(p.confirmMinor)) return;
      queueUnlink(id);
    }
    saveAthlete(updated);
    if (!form.id) onDraft(null);
    refresh();
    load({ ...updated });
    onSelect(id);
    onSaved();
    setSaved(true); // stays until something changes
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
    setSaved(false);
    onSaved();
  };

  const handleNew = () => {
    setSaved(false);
    onDraft(null);
    load({ ...BLANK });
    onSelect("");
  };

  return (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      {!form.id && (
        <div className="rounded-xl bg-black p-5 text-white" role="banner">
          <p className="text-sm font-semibold text-[#ffff00]">{tr.newAthlete}</p>
          <h2 className="mb-1 text-white">{p.newTitle || "Add a new athlete"}</h2>
          <p className="max-w-none text-white/80">{p.newDescription || "Create an athlete profile to record sessions, plans, assessments, and progress."}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="mb-0">{p.title}</h2>
        <Button variant="outline" className="h-11 px-4" onPress={handleNew}>+ {tr.newAthlete}</Button>
      </div>

      <Box className="mx-auto w-full max-w-3xl">
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label={p.name}>
            <Input
              value={form.name}
              maxLength={60}
              required
              aria-invalid={nameTouched && !form.name.trim()}
              aria-describedby={nameTouched && !form.name.trim() ? "athlete-name-error" : undefined}
              onBlur={() => setNameTouched(true)}
              onChange={(e) => { set("name", e.target.value); setNameTouched(true); }}
              placeholder={p.namePh}
            />
            {nameTouched && !form.name.trim() && <p id="athlete-name-error" className="font-semibold text-destructive" role="alert">{p.nameRequired}</p>}
          </Field>
          <Field label={p.gender}>
            <Select value={form.gender} onChange={(e) => set("gender", e.target.value)}>
              <option value="male">{p.genders.male}</option>
              <option value="female">{p.genders.female}</option>
            </Select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={p.dob}><Input type="date" value={form.dob} max={today} aria-invalid={unborn} aria-describedby={unborn ? "athlete-dob-error" : undefined} onChange={(e) => set("dob", e.target.value)} /></Field>
          <Field label={p.startDate}><Input type="date" value={form.startDate || ""} onChange={(e) => set("startDate", e.target.value)} /></Field>
        </div>

        {unborn && <p id="athlete-dob-error" className="font-semibold text-destructive" role="alert">{p.dobFuture}</p>}

        {ageBand && (
          <div className="flex flex-wrap gap-2">
            <Badge tone="teal">{p.ageBand}: {p.ageBands[ageBand]}</Badge>
            {waCategory && <Badge tone="amber">{p.waCategory}: {waCategory}</Badge>}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={p.discipline}>
            <Select value={form.discipline} onChange={(e) => set("discipline", e.target.value)}>
              <option value="recurve">{p.recurve}</option>
              <option value="barebow">{p.barebow}</option>
            </Select>
          </Field>
          <Field label={p.stage}>
            <Select value={form.stage} onChange={(e) => set("stage", e.target.value)}>
              {p.stages.map((s, i) => <option key={i} value={String(i)}>{s}</option>)}
            </Select>
          </Field>
        </div>

        <Fold title={tr.common.more}>
          <div className="flex flex-col gap-2">
            <span className="text-[15px] font-semibold">{p.focusArea}</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label={p.focusArea}>
              {Object.entries(p.focusAreas).map(([k, v]) => {
                const on = [].concat(form.focusArea || []).includes(k); // older profiles keep one area as a string
                return <Chip key={k} isSelected={on} onChange={() => { const list = [].concat(form.focusArea || []); set("focusArea", on ? list.filter((x) => x !== k) : [...list, k]); }}>{v}</Chip>;
              })}
            </div>
          </div>
          <Field label={p.coachNotes}><Textarea rows={2} value={form.coachNotes || ""} onChange={(e) => set("coachNotes", e.target.value)} /></Field>
          <Field label={p.notes}><Textarea rows={2} value={form.notes || ""} onChange={(e) => set("notes", e.target.value)} /></Field>
        </Fold>

        <div className="flex flex-wrap justify-between gap-3">
          <Button className="h-11 px-6" onPress={handleSave} isDisabled={!form.name.trim() || unborn}>{p.save}</Button>
          {form.id && <Button variant="destructive" className="h-11 px-5" onPress={handleDelete}>{p.delete}</Button>}
        </div>
        {saved && <p className="font-semibold text-primary" role="status" aria-live="polite">{p.saved}</p>}
      </Box>
      </div>
    </div>
  );
}
