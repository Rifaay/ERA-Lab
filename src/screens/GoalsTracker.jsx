import { fill } from "../fill.js";
import { useMemo, useState } from "react";
import Icon from "../icons";
import ArcherSelect from "../ArcherSelect";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Badge, Field, Figure, Input, Select, Textarea } from "../components/parts";
import { useApp } from "../context";
import { suggestGoals, measure } from "../goals";
import { isoDay } from "../stats";
import { FAULTS } from "../clips";
import {
  getAthletes, getGoals, saveGoal, deleteGoal, getSessions, getReviews,
  getProgressLogs, saveProgressLog, deleteProgressLog,
  getCheckIns, saveCheckIn, deleteCheckIn,
  getGoalTemplates, saveGoalTemplate,
  uid,
} from "../storage";

const DIGITS = { avg: 2, late: 2, offset: 1, group: 1, fliers: 1, misses: 1, routine: 0, fault: 0 };
const fmt = (kind, v) => (v == null ? "—" : (+v).toFixed(DIGITS[kind] ?? 1));
// What ERA Lab measures today for a goal it suggested (none for goals made by hand).
const measured = (goal) => (goal.metric ? measure(goal.metric, { sessions: getSessions(), reviews: getReviews(), athleteId: goal.athleteId }, isoDay(new Date())) : null);

const calcPct = (goal, auto) => {
  const logs = getProgressLogs().filter((l) => l.goalId === goal.id);
  const latest = logs.length ? logs[logs.length - 1].value : auto;
  if (latest == null || goal.baseline == null || goal.baseline === "" || goal.target == null || goal.target === "") return null;
  const range = goal.target - goal.baseline;
  if (range === 0) return 100;
  return Math.min(100, Math.max(0, Math.round(((latest - goal.baseline) / range) * 100)));
};

const daysLeft = (due) => {
  if (!due) return null;
  return Math.ceil((new Date(due) - new Date()) / 86400000);
};

function GoalForm({ athleteId, existing, templates, tr, onSaved, onCancel }) {
  const g = tr.goals;
  const blank = { id: "", athleteId, name: "", type: "performance", specific: "", metricLabel: "", baseline: "", target: "", achievable: "", relevant: "", dueDate: "" };
  const [form, setForm] = useState(existing ? { ...existing } : { ...blank });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const applyTemplate = (tmpl) => setForm((f) => ({ ...f, name: tmpl.name, type: tmpl.type || "performance", specific: tmpl.specific || "", metricLabel: tmpl.metricLabel || "", achievable: tmpl.achievable || "", relevant: tmpl.relevant || "" }));

  const handleSave = () => {
    if (!form.name.trim()) return;
    saveGoal({ ...form, id: form.id || uid(), athleteId });
    onSaved();
  };

  const handleSaveAsTemplate = () => {
    if (!form.name.trim()) return;
    const tName = window.prompt(g.templateName, form.name);
    if (!tName) return;
    saveGoalTemplate({ id: uid(), name: tName, type: form.type, specific: form.specific, metricLabel: form.metricLabel, achievable: form.achievable, relevant: form.relevant });
  };

  return (
    <Box title={existing ? g.editGoal : g.addGoal}>
      {templates.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">{g.library}</p>
          <div className="flex flex-wrap gap-2">
            {templates.map((t) => <Button key={t.id} variant="outline" className="h-11 rounded-full px-4" onPress={() => applyTemplate(t)}>{t.name}</Button>)}
          </div>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <Field label={g.goalName}><Input value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label={g.goalType}>
          <Select value={form.type} onChange={(e) => set("type", e.target.value)}>
            {Object.entries(g.types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={g.specific}><Textarea rows={2} value={form.specific} onChange={(e) => set("specific", e.target.value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <Field label={g.metricLabel}><Input value={form.metricLabel} onChange={(e) => set("metricLabel", e.target.value)} /></Field>
        <Field label={g.baseline}><Input type="number" inputMode="decimal" value={form.baseline} onChange={(e) => set("baseline", e.target.value)} /></Field>
        <Field label={g.target}><Input type="number" inputMode="decimal" value={form.target} onChange={(e) => set("target", e.target.value)} /></Field>
      </div>
      <Field label={g.achievable}><Input value={form.achievable} onChange={(e) => set("achievable", e.target.value)} /></Field>
      <Field label={g.relevant}><Input value={form.relevant} onChange={(e) => set("relevant", e.target.value)} /></Field>
      <Field label={g.dueDate} className="max-w-56"><Input type="date" value={form.dueDate} onChange={(e) => set("dueDate", e.target.value)} /></Field>
      <div className="flex flex-wrap gap-3">
        <Button className="h-11 px-5" onPress={handleSave} isDisabled={!form.name.trim()}>{g.save}</Button>
        <Button variant="outline" className="h-11 px-4" onPress={handleSaveAsTemplate}>{g.addTemplate}</Button>
        <Button variant="outline" className="size-11" onPress={onCancel} aria-label={g.cancel}><Icon name="x" size={16} /></Button>
      </div>
    </Box>
  );
}

function ProgressPanel({ goal, tr, lang, onUpdate }) {
  const g = tr.goals;
  const [logs, setLogs] = useState(() => getProgressLogs().filter((l) => l.goalId === goal.id));
  const [form, setForm] = useState({ date: isoDay(new Date()), value: "", note: "" });
  const [open, setOpen] = useState(false);

  const handleSave = () => {
    if (!form.value) return;
    saveProgressLog({ goalId: goal.id, date: form.date, value: Number(form.value), note: form.note });
    setLogs(getProgressLogs().filter((l) => l.goalId === goal.id));
    setForm({ date: isoDay(new Date()), value: "", note: "" });
    setOpen(false);
    onUpdate && onUpdate();
  };

  const handleDelete = (id) => {
    deleteProgressLog(id);
    setLogs(getProgressLogs().filter((l) => l.goalId === goal.id));
    onUpdate && onUpdate();
  };

  const auto = useMemo(() => measured(goal), [goal]);
  const pct = calcPct(goal, auto);
  const latest = logs.length ? logs[logs.length - 1].value : auto != null ? fmt(goal.metric.kind, auto) : null;
  const dl = daysLeft(goal.dueDate);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {goal.metricLabel && <>
          <Badge>{g.baselineLabel}: {goal.baseline}</Badge>
          <Badge tone="blue">{g.current}: {latest ?? "—"}</Badge>
          <Badge tone="dark">{g.targetLabel}: {goal.target}</Badge>
        </>}
        {goal.metric && !logs.length && <Badge>{g.sug.auto}</Badge>}
        {goal.dueDate && (
          <Badge tone={dl != null && dl < 0 ? "red" : "gray"}>
            {dl != null && dl < 0 ? g.overdue : fill(g.daysLeft, { n: dl })}
          </Badge>
        )}
        {goal.dueDate && <Badge>{new Date(`${goal.dueDate}T12:00`).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", year: "numeric" })}</Badge>}
      </div>
      {pct != null && (
        <div className="flex items-center gap-3">
          <Progress aria-label={goal.name} value={pct} className="flex-1" />
          <Figure className="text-xl">{pct}%</Figure>
        </div>
      )}
      <div className="flex flex-col">
        {logs.length === 0 && <p className="text-sm text-muted-foreground">{g.noLogs}</p>}
        {[...logs].reverse().slice(0, 5).map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-x-3 border-b border-border py-1 last:border-b-0">
            <span className="text-sm text-muted-foreground">{l.date}</span>
            <b className="text-base">{l.value}</b>
            {l.note && <span className="min-w-0 flex-1 text-sm">{l.note}</span>}
            <Button variant="ghost" className="ms-auto h-11 px-2 text-destructive" onPress={() => handleDelete(l.id)}>{g.deleteLog}</Button>
          </div>
        ))}
      </div>
      <Button variant="outline" className="h-11 self-start px-4" aria-expanded={open} onPress={() => setOpen(!open)}>{g.logProgress}</Button>
      {open && (
        <div className="flex flex-col gap-3 rounded-lg bg-muted p-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={g.logDate}><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label={g.logValue}><Input type="number" inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></Field>
          </div>
          <Field label={g.logNote}><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          <Button className="h-11 self-start px-5" onPress={handleSave} isDisabled={!form.value}>{g.saveLog}</Button>
        </div>
      )}
    </div>
  );
}

function CheckInPanel({ goal, tr }) {
  const g = tr.goals;
  const [cis, setCis] = useState(() => getCheckIns().filter((c) => c.goalId === goal.id));
  const blank = { date: isoDay(new Date()), status: "on_track", improved: "", needsWork: "", action: "" };
  const [form, setForm] = useState(blank);
  const [open, setOpen] = useState(false);

  const STATUS_TONE = { on_track: "teal", progressing: "amber", struggling: "red" };

  const handleSave = () => {
    saveCheckIn({ goalId: goal.id, ...form });
    setCis(getCheckIns().filter((c) => c.goalId === goal.id));
    setForm(blank);
    setOpen(false);
  };

  const handleDelete = (id) => { deleteCheckIn(id); setCis(getCheckIns().filter((c) => c.goalId === goal.id)); };

  return (
    <div className="flex flex-col gap-4">
      {cis.length === 0 && <p className="text-sm text-muted-foreground">{g.noCI}</p>}
      {[...cis].reverse().slice(0, 3).map((c) => (
        <div key={c.id} className="flex flex-col gap-1 rounded-lg bg-muted p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">{c.date}</span>
            <Badge tone={STATUS_TONE[c.status]}>{g.ciStatuses[c.status]}</Badge>
            <Button variant="ghost" className="ms-auto size-11" onPress={() => handleDelete(c.id)} aria-label={g.deleteLog}><Icon name="x" size={16} /></Button>
          </div>
          {c.improved && <p><b>{g.ciImproved}</b> {c.improved}</p>}
          {c.needsWork && <p><b>{g.ciNeedsWork}</b> {c.needsWork}</p>}
          {c.action && <p>{c.action}</p>}
        </div>
      ))}
      <Button variant="outline" className="h-11 self-start px-4" aria-expanded={open} onPress={() => setOpen(!open)}>{g.checkIn}</Button>
      {open && (
        <div className="flex flex-col gap-3 rounded-lg bg-muted p-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={g.ciDate}><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label={g.ciStatus}>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {Object.entries(g.ciStatuses).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
          </div>
          <Field label={g.ciImproved}><Input value={form.improved} onChange={(e) => setForm({ ...form, improved: e.target.value })} /></Field>
          <Field label={g.ciNeedsWork}><Input value={form.needsWork} onChange={(e) => setForm({ ...form, needsWork: e.target.value })} /></Field>
          <Field label={g.ciAction}><Input value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} /></Field>
          <Button className="h-11 self-start px-5" onPress={handleSave}>{g.saveCI}</Button>
        </div>
      )}
    </div>
  );
}

function GoalCard({ goal, tr, lang, onEdit, onDelete, onUpdate }) {
  const g = tr.goals;
  const [tab, setTab] = useState("progress");
  const TYPE_TONE = { process: "blue", performance: "dark", outcome: "teal" };

  return (
    <Box>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col items-start gap-1">
          <b className="text-lg">{goal.name}</b>
          <Badge tone={TYPE_TONE[goal.type] || "gray"}>{g.types[goal.type]}</Badge>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-11 px-4" onPress={() => onEdit(goal)}>{g.editGoal}</Button>
          <Button variant="destructive" className="h-11 px-4" onPress={() => onDelete(goal.id)}>{g.deleteGoal}</Button>
        </div>
      </div>
      {goal.specific && <p className="text-muted-foreground">{goal.specific}</p>}
      <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[tab]} onSelectionChange={(k) => setTab([...k][0])} aria-label={goal.name} spacing={1} className="w-full rounded-xl bg-muted p-1.5">
        {[["progress", g.progress], ["checkin", g.checkInTitle]].map(([k, label]) => <ToggleGroupItem key={k} id={k} className="h-11 flex-1 font-semibold data-selected:!bg-foreground data-selected:!text-background">{label}</ToggleGroupItem>)}
      </ToggleGroup>
      {tab === "progress" && <ProgressPanel goal={goal} tr={tr} lang={lang} onUpdate={onUpdate} />}
      {tab === "checkin" && <CheckInPanel goal={goal} tr={tr} />}
    </Box>
  );
}

export default function GoalsTracker({ lang, tr, selectedId }) {
  const g = tr.goals;
  const athletes = getAthletes();
  const athlete = athletes.find((a) => a.id === selectedId) || null;

  const [goals, setGoals] = useState(() => getGoals().filter((x) => x.athleteId === selectedId));
  const [templates, setTemplates] = useState(() => getGoalTemplates());
  const [editing, setEditing] = useState(null);
  const { setSelectedId } = useApp();

  const refresh = () => {
    setGoals(getGoals().filter((x) => x.athleteId === selectedId));
    setTemplates(getGoalTemplates());
  };

  const handleDelete = (id) => {
    if (!window.confirm(g.confirmDelete)) return;
    deleteGoal(id);
    refresh();
  };

  if (!athlete) return (
    <div className="screen"><div className="flex flex-col gap-6"><h2 className="mb-0">{g.title}</h2><ArcherSelect tr={tr} athletes={athletes} selectedId={selectedId} onPick={setSelectedId} prompt={g.sug.pick} /></div></div>
  );

  return (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      <h2 className="mb-0">{g.title}</h2> {/* backup and restore live in Settings only */}

      {!editing && <GoalSuggestions athlete={athlete} goals={goals} tr={tr} lang={lang} onUse={setEditing} />}

      {goals.length === 0 && !editing && <p className="text-muted-foreground">{g.noGoals}</p>}

      <div className="grid items-start gap-6 lg:grid-cols-2">
      {goals.map((goal) =>
        editing?.id === goal.id ? (
          <GoalForm key={goal.id} athleteId={selectedId} existing={goal} templates={templates} tr={tr} onSaved={() => { refresh(); setEditing(null); }} onCancel={() => setEditing(null)} />
        ) : (
          <GoalCard key={goal.id} goal={goal} tr={tr} lang={lang} onEdit={setEditing} onDelete={handleDelete} onUpdate={refresh} />
        )
      )}
      </div>

      {editing && !editing.id && (
        <GoalForm athleteId={selectedId} existing={editing.name ? editing : null} templates={templates} tr={tr} onSaved={() => { refresh(); setEditing(null); }} onCancel={() => setEditing(null)} />
      )}

      {!editing && <Button className="h-11 self-start px-6" onPress={() => setEditing({})}>{g.addGoal}</Button>}
      </div>
    </div>
  );
}

// "Suggested by ERA Lab": SMART goals worked out from this archer's own sessions and clips (goals.js). The coach picks
// one, edits it in the usual form and saves; nothing is added without them. Writing a goal by hand works as before.
function GoalSuggestions({ athlete, goals, tr, lang, onUse }) {
  const g = tr.goals, S = g.sug;
  const today = isoDay(new Date());
  const [hidden, setHidden] = useState([]);
  const { suggestions, p } = useMemo(() => suggestGoals({ sessions: getSessions(), reviews: getReviews(), athleteId: athlete.id }, getGoals(), today),
    [athlete.id, goals, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const idOf = (x) => x.kind + (x.fault || "");
  const shown = suggestions.filter((x) => !hidden.includes(idOf(x)));
  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const date = (iso) => new Date(`${iso}T12:00`).toLocaleDateString(locale, { day: "numeric", month: "short", year: iso.slice(0, 4) === String(new Date().getFullYear()) ? undefined : "numeric" });

  const words = (x) => {
    const v = {
      d: x.distance, target: fmt(x.kind, x.target), base: fmt(x.kind, x.baseline), fault: tr.quick.faults[FAULTS.indexOf(x.fault)] || x.fault,
      chance: x.chance != null ? Math.round(x.chance * 100) : "", n: x.sessions ?? "",
      trend: x.trend != null ? `${x.trend >= 0 ? "+" : "−"}${Math.abs(x.trend).toFixed(2)}` : "",
      points: x.why ? x.why.points.toFixed(1) : "", days: Math.round((new Date(`${x.due}T12:00`) - new Date(`${today}T12:00`)) / 86400000),
    };
    const name = fill(S.name[x.kind], v);
    return {
      v, name, specific: `${name}. ${fill(S.measure[x.kind], v)}`, metricLabel: S.unit[x.kind],
      achievable: x.kind === "avg" ? fill(x.coldStart ? S.cold : S.forecast, v) : fill(S.step, v),
      relevant: x.why ? fill(S.why, { ...v, cause: tr.stats.causes[x.why.cause === "fault" ? "faults" : x.why.cause].toLowerCase() }) : S.main,
    };
  };

  if (!suggestions.length) return <Box title={S.title}><p className="text-muted-foreground">{S.none}</p></Box>;
  return (
    <Box title={S.title}>
      <p className="text-sm text-muted-foreground">{fill(S.lead, { p: Math.round(p * 100) })}</p>
      <ul className="flex list-none flex-col">
        {shown.map((x) => {
          const w = words(x);
          return (
            <li key={idOf(x)} className="flex flex-col gap-2 border-b border-border py-4 first:pt-0 last:border-b-0 last:pb-0">
              <Badge tone={x.type === "process" ? "blue" : "dark"} className="self-start">{g.types[x.type]}</Badge>
              <b className="text-base">{w.name}</b>
              <p className="text-sm">{fill(S.fromTo, { base: w.v.base, target: w.v.target, unit: w.metricLabel, due: date(x.due) })}{x.chance != null && ` · ${fill(S.chance, w.v)}`}</p>
              <p className="text-sm text-muted-foreground">{w.relevant}</p>
              <div className="flex flex-wrap gap-3">
                <Button className="h-11 px-5" onPress={() => onUse({
                  athleteId: athlete.id, name: w.name, type: x.type, specific: w.specific, metricLabel: w.metricLabel,
                  baseline: fmt(x.kind, x.baseline), target: fmt(x.kind, x.target), achievable: w.achievable, relevant: w.relevant, dueDate: x.due,
                  metric: x.metric, suggested: { at: today, p, chance: x.chance },
                })}>{S.use}</Button>
                <Button variant="outline" className="h-11 px-4" onPress={() => setHidden([...hidden, idOf(x)])}>{S.notNow}</Button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">{S.how}</p>
    </Box>
  );
}
