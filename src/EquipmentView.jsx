import { fill } from "./fill.js";
import { useState } from "react";
import { gearOf, saveGear, legacyGear, SHAFTS, gearLine, gearRows, changeLine } from "./gear";
import { Button } from "@/components/ui/button";
import { Chip, Field, Group, Input, Saved } from "./components/parts";

const BLANK = { bowType: "", bow: "", drawWeight: "", drawLength: "", arrows: "", shaftMm: "", arrowCount: "", braceHeight: "", tiller: "", nocking: "", button: "", notes: "" };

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
  const day = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", year: "numeric" }); };
  const open = (m) => {
    const start = cur ? { ...BLANK, ...cur } : legacy || BLANK; // a new setup starts from the current one: only what changed is retyped
    setForm(start); setOther(Boolean(start.shaftMm) && !SHAFTS.includes(String(start.shaftMm))); setMode(m); setMsg("");
  };
  const save = (e) => {
    e.preventDefault();
    saveGear(athleteId, form, mode); setMode(null); setMsg(q.saved); setTick((n) => n + 1); onSaved?.();
  };
  const rows = cur && [...gearRows(cur, q), ...(cur.shaftMm ? [] : [["shaftMm", q.shaft, q.shaftNone]]), ...(cur.from ? [["from", q.since, day(cur.from)]] : [])];

  const opt = "h-auto w-full flex-col items-start gap-1 whitespace-normal rounded-xl p-4 text-start";
  if (mode === "choose") return (
    <div className="flex flex-col gap-3">
      <p>{q.how}</p>
      <Button variant="outline" className={opt} onPress={() => open("new")}><b>{q.newSetup}</b><span className="font-normal text-muted-foreground">{q.newSetupSub}</span></Button>
      <Button variant="outline" className={opt} onPress={() => open("fix")}><b>{q.fix}</b><span className="font-normal text-muted-foreground">{q.fixSub}</span></Button>
      <Button variant="ghost" className="h-11 self-start px-3" onPress={() => setMode(null)}>{q.cancel}</Button>
    </div>
  );
  if (mode) return (
    <form className="flex flex-col gap-4" onSubmit={save}>
      {!cur && legacy && <p className="text-sm text-muted-foreground">{q.legacy}</p>}
      <Group label={q.bowType}>
        <div className="flex flex-wrap gap-2">
          {[["", q.notCompound], ["compound", q.compound]].map(([k, text]) => <Chip key={k} isSelected={form.bowType === k} onChange={() => set("bowType", k)} className="flex-1 justify-center rounded-lg">{text}</Chip>)}
        </div>
        <p className="text-xs text-muted-foreground">{q.bowTypeHelp}</p>
      </Group>
      <Field label={q.bow}><Input value={form.bow} onChange={(e) => set("bow", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={q.drawWeight}><Input inputMode="decimal" value={form.drawWeight} onChange={(e) => set("drawWeight", e.target.value)} /></Field>
        <Field label={q.drawLength}><Input inputMode="decimal" value={form.drawLength} onChange={(e) => set("drawLength", e.target.value)} /></Field>
      </div>
      <Field label={q.arrows}><Input value={form.arrows} onChange={(e) => set("arrows", e.target.value)} /></Field>
      <Group label={q.shaft}>
        <div className="flex flex-wrap gap-2">
          <Chip isSelected={!other && !form.shaftMm} onChange={() => { setOther(false); set("shaftMm", ""); }}>{q.shaftNone}</Chip>
          {SHAFTS.map((v) => <Chip key={v} isSelected={!other && form.shaftMm === v} onChange={() => { setOther(false); set("shaftMm", v); }}>{v}</Chip>)}
          <Chip isSelected={other} onChange={() => setOther(true)}>{q.other}</Chip>
          {other && <Input className="w-24" type="number" inputMode="decimal" min="1" max="15" step="0.1" value={form.shaftMm} aria-label={q.shaft} autoFocus onChange={(e) => set("shaftMm", e.target.value)} />}
        </div>
        <p className="text-xs text-muted-foreground">{q.shaftHelp}</p>
      </Group>
      <Field label={q.arrowCount}><Input type="number" inputMode="numeric" min="1" max="24" step="1" value={form.arrowCount} onChange={(e) => set("arrowCount", e.target.value)} /></Field>
      <p className="-mt-2 text-xs text-muted-foreground">{q.arrowCountHelp}</p>
      <Group label={q.tuning}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={q.braceHeight}><Input type="number" inputMode="decimal" min="0" max="40" step="any" value={form.braceHeight} onChange={(e) => set("braceHeight", e.target.value)} /></Field>
          <Field label={q.tiller}><Input type="number" min="-50" max="50" step="any" value={form.tiller} onChange={(e) => set("tiller", e.target.value)} /></Field>
          <Field label={q.nocking}><Input type="number" min="-50" max="50" step="any" value={form.nocking} onChange={(e) => set("nocking", e.target.value)} /></Field>
          <Field label={q.button}><Input value={form.button} maxLength={40} onChange={(e) => set("button", e.target.value)} /></Field>
        </div>
      </Group>
      <Field label={q.notes}><Input value={form.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="h-11 px-6">{q.save}</Button>
        <Button variant="outline" className="h-11 px-4" onPress={() => setMode(null)}>{q.cancel}</Button>
      </div>
    </form>
  );
  return (
    <div className="flex flex-col gap-4">
      {cur ? <dl>{rows.map(([k, label, v]) => <div key={k} className="flex items-baseline justify-between gap-4 border-b border-border py-2 last:border-b-0"><dt className="text-muted-foreground">{label}</dt><dd className="text-end font-semibold"><bdi>{v}</bdi></dd></div>)}</dl> : <p className="text-muted-foreground">{q.none}</p>}
      <Button className="h-11 self-start px-5" onPress={() => (cur ? setMode("choose") : open("new"))}>{cur ? q.change : q.add}</Button>
      {msg && <Saved>{msg}</Saved>}
      {list.length > 1 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">{fill(q.historyN, { n: list.length })}</summary>
          <ul className="list-none">{list.map((g, i) => [g, list[i - 1]]).reverse().map(([g, before], i) => <li key={g.id} className="flex flex-wrap gap-x-3 border-b border-border py-2 text-sm"><i className="w-24 not-italic text-muted-foreground">{g.from ? day(g.from) : ""}</i><span className="min-w-0 flex-1">{(before && changeLine(before, g, q)) || gearLine(g, units)}{i === 0 && <em className="ms-2 font-semibold not-italic text-primary">{q.current}</em>}</span></li>)}</ul>
          <p className="mt-2 text-sm text-muted-foreground">{q.sessionUses}</p>
        </details>
      )}
    </div>
  );
}
