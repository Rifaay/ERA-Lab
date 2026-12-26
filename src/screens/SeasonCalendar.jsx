import { AREAS, dayFilled } from "../plan";
import { planWeek } from "../stats";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Field, Input, Textarea, Tick } from "../components/parts";

// One day of a plan: what the coach writes for it is kept in plan.days and goes into the plan sent to the archers.
export function DayEditor({ iso, plan, lang, pl, exercises, comps, onChange, onWeek, onClose, prev, next, onDay }) {
  const c = pl.cal, d = plan.days?.[iso] || {}, w = planWeek(iso), k = plan.weeks?.[w];
  const set = (patch) => onChange({ ...d, ...patch });
  const toggle = (field, id) => { const list = d[field] || []; set({ [field]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] }); };
  const links = (d.materials || "").split(/\s+/).filter((x) => /^https?:\/\/\S+$/i.test(x)); // only web links become clickable
  const [y, mo, da] = iso.split("-").map(Number);
  return (
    <div role="region" aria-label={iso}>
      <Box title={<span className="flex items-center justify-between gap-3">{new Date(y, mo - 1, da).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { weekday: "long", day: "numeric", month: "long" })}
        <span className="flex shrink-0 gap-1">
          <Button variant="ghost" className="size-11" isDisabled={!prev} onPress={() => onDay(prev)} aria-label={pl.flow.prevDay}><Icon name="prev" size={18} /></Button>
          <Button variant="ghost" className="size-11" isDisabled={!next} onPress={() => onDay(next)} aria-label={pl.flow.nextDay}><Icon name="next" size={18} /></Button>
          <Button variant="outline" className="size-11" onPress={onClose} aria-label={pl.close}><Icon name="x" size={16} /></Button>
        </span></span>}>
        {comps.map((x) => <p key={x.id}><b className="me-1 rounded-full bg-foreground px-2 text-background">{x.priority}</b>{x.name}</p>)}
        <Button variant="ghost" className="h-11 self-start px-2 text-primary" onPress={() => onWeek(w)}>
          {c.openWeek.replace("{w}", w).replace("{phase}", k ? pl.phases[k] : pl.flow.notPlanned)}
        </Button>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold">{c.areasLabel}</span>
          <ToggleGroup selectionMode="multiple" selectedKeys={d.areas || []} onSelectionChange={(keys) => set({ areas: [...keys] })} aria-label={c.areasLabel} variant="outline" className="flex-wrap">
            {AREAS.map((a) => <ToggleGroupItem key={a} id={a} className="h-11 rounded-full px-4 data-selected:!bg-foreground data-selected:!text-background">{c.areas[a]}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <Field label={c.focus}><Input value={d.focus || ""} placeholder={c.focusHint} onChange={(e) => set({ focus: e.target.value })} /></Field>
        <Field label={c.arrows}><Input type="number" inputMode="numeric" min="0" step="6" value={d.arrows ?? ""} onChange={(e) => set({ arrows: e.target.value === "" ? "" : Math.max(0, +e.target.value) })} /></Field>
        {exercises.length > 0 && <fieldset className="border-0 p-0"><legend className="text-sm font-semibold">{pl.exercises}</legend>
          {exercises.map((x) => <Tick key={x.id} checked={(d.exercises || []).includes(x.id)} onChange={() => toggle("exercises", x.id)}>{x.name}</Tick>)}
        </fieldset>}
        <Field label={c.materials}><Textarea rows={3} value={d.materials || ""} placeholder={c.materialsHint} onChange={(e) => set({ materials: e.target.value })} /></Field>
        {links.length > 0 && <ul className="list-none">{links.map((u, i) => <li key={i}><a className="inline-flex min-h-11 items-center break-all text-primary underline" href={u} target="_blank" rel="noopener noreferrer" dir="ltr">{u}</a></li>)}</ul>}
        <Field label={c.note}><Textarea rows={2} value={d.note || ""} onChange={(e) => set({ note: e.target.value })} /></Field>
        {dayFilled(d) && <Button variant="destructive" className="h-11 self-start px-4" onPress={() => window.confirm(c.confirmClear) && onChange(null)}>{c.clear}</Button>}
        <Button className="h-11 w-full text-base" onPress={onClose}>{pl.flow.done}</Button>
      </Box>
    </div>
  );
}
