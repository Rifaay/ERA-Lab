import { useState } from "react";
import { getExercises, saveExercise, deleteExercise, getGoals, uid } from "../storage";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Field, Input, Select, Textarea } from "../components/parts";

const BLANK = { id: "", name: "", category: "technique", sets: "", reps: "", frequency: "", goalLink: "", videoUrl: "", notes: "" };

function ExForm({ athleteId, existing, tr, onSaved, onCancel }) {
  const e = tr.exercises;
  const goals = getGoals().filter((g) => g.athleteId === athleteId);
  const [form, setForm] = useState(existing ? { ...existing } : { ...BLANK, athleteId });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = () => {
    if (!form.name.trim()) return;
    saveExercise({ ...form, id: form.id || uid(), athleteId });
    onSaved();
  };

  return (
    <Box title={existing ? e.edit : e.add}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={e.name}><Input value={form.name} onChange={(x) => set("name", x.target.value)} autoFocus /></Field>
        <Field label={e.category}>
          <Select value={form.category} onChange={(x) => set("category", x.target.value)}>
            {Object.entries(e.categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-3">
        <Field label={e.sets}><Input type="number" inputMode="numeric" value={form.sets} onChange={(x) => set("sets", x.target.value)} min="0" /></Field>
        <Field label={e.reps}><Input value={form.reps} onChange={(x) => set("reps", x.target.value)} /></Field>
        <Field label={e.frequency}><Input value={form.frequency} onChange={(x) => set("frequency", x.target.value)} placeholder={e.freqNote} /></Field>
      </div>
      {goals.length > 0 && (
        <Field label={e.goalLink}>
          <Select value={form.goalLink || ""} onChange={(x) => set("goalLink", x.target.value)}>
            <option value="">—</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
        </Field>
      )}
      <Field label={e.videoUrl}><Input type="url" dir="ltr" value={form.videoUrl} onChange={(x) => set("videoUrl", x.target.value)} placeholder="https://…" /></Field>
      <Field label={e.notes}><Textarea rows={2} value={form.notes} onChange={(x) => set("notes", x.target.value)} /></Field>
      <div className="flex gap-3">
        <Button className="h-11 flex-1" onPress={handleSave} isDisabled={!form.name.trim()}>{e.save}</Button>
        <Button variant="outline" className="size-11" onPress={onCancel} aria-label={e.cancel}><Icon name="x" size={16} /></Button>
      </div>
    </Box>
  );
}

// The coach's exercise library, for every plan and archer. Older exercises made for one archer stay in it.
export default function Exercises({ tr }) {
  const e = tr.exercises;
  const [exercises, setExercises] = useState(getExercises);
  const [editing, setEditing] = useState(null);
  const [filterCat, setFilterCat] = useState("all");

  const refresh = () => setExercises(getExercises());

  const handleDelete = (id) => {
    if (!window.confirm(e.confirmDelete)) return;
    deleteExercise(id);
    refresh();
  };

  const cats = ["all", ...Object.keys(e.categories)];
  const filtered = filterCat === "all" ? exercises : exercises.filter((ex) => ex.category === filterCat);
  const goals = getGoals();

  return (
    <div className="screen"><div className="flex flex-col gap-6 !max-w-[1280px]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="mb-0">{e.title}</h2>
        <Button className="h-11 px-4" onPress={() => setEditing({})}>{e.add}</Button>
      </div>

      <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[filterCat]} onSelectionChange={(k) => setFilterCat([...k][0])} aria-label={e.category} variant="outline" className="flex-wrap">
        {cats.map((c) => <ToggleGroupItem key={c} id={c} className="h-11 rounded-full px-4 data-selected:!bg-foreground data-selected:!text-background">{c === "all" ? tr.common.all : e.categories[c]}</ToggleGroupItem>)}
      </ToggleGroup>

      {editing && (
        <ExForm key={editing.id || "new"} athleteId={editing.athleteId || ""} existing={editing.id ? editing : null} tr={tr}
          onSaved={() => { refresh(); setEditing(null); }} onCancel={() => setEditing(null)} />
      )}

      {filtered.length === 0 && !editing && <p className="text-muted-foreground">{e.noExercises}</p>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((ex) => {
          const catColor = e.catColors[ex.category] || "#72728A";
          const linkedGoal = goals.find((g) => g.id === ex.goalLink);
          return (
            <Box key={ex.id}>
              <div className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 flex-col">
                  <b className="text-lg">{ex.name}</b>
                  <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground"><i className="size-2.5 rounded-full" style={{ background: catColor }} />{e.categories[ex.category]}</span>
                    {ex.sets && <span>{ex.sets} {e.sets.toLowerCase()}</span>}
                    {ex.reps && <span>× <bdi>{ex.reps}</bdi></span>}
                    {ex.frequency && <span>· <bdi>{ex.frequency}</bdi></span>}
                    {linkedGoal && <span>· {linkedGoal.name}</span>}
                  </span>
                </span>
                <span className="flex gap-1">
                  <Button variant="outline" className="h-11 px-3" onPress={() => setEditing(ex)}>{e.edit}</Button>
                  <Button variant="destructive" className="h-11 px-3" onPress={() => handleDelete(ex.id)}>{e.delete}</Button>
                </span>
              </div>
              {ex.notes && <p className="text-sm text-muted-foreground">{ex.notes}</p>}
              {/^https?:\/\//i.test(ex.videoUrl) && <a className="inline-flex min-h-11 items-center font-semibold text-primary underline" href={ex.videoUrl} target="_blank" rel="noreferrer">▶ Video</a>}
            </Box>
          );
        })}
      </div>
    </div></div>
  );
}
