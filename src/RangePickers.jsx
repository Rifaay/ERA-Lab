// The pickers of the range screen: chips, scales, target faces and "who's shooting".
import { useState } from "react";
import { getAthletes, getPlans } from "./storage";
import { dayFilled } from "./plan";
import { isoDay } from "./stats";
import { initials } from "./ui";
import { RING_FILL, rings, spotsOf, spotAt } from "./range";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Chip, inputCls } from "./components/parts";

export function Scale({ n, value, onChange }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(44px, 1fr))" }}>
      {Array.from({ length: n }, (_, i) => i + 1).map((i) => (
        <Chip key={i} isSelected={value === i} onChange={() => onChange(value === i ? null : i)} className="justify-center rounded-lg px-0 text-base">{i}</Chip>
      ))}
    </div>
  );
}

// stacked: each choice is a small picture over its name (the target faces)
export function Choice({ values, labels, names, value, onChange, stacked = false }) {
  return (
    <div className="flex flex-wrap gap-2">
      {values.map((v, i) => (
        <Chip key={v} isSelected={value === v} onChange={() => onChange(value === v ? "" : v)} aria-label={names?.[i]}
          className={stacked ? "h-auto min-w-20 flex-1 flex-col justify-center gap-1 rounded-lg px-2 py-2 [&_svg]:size-9 [&_small]:text-xs" : "flex-1 justify-center rounded-lg"}>{labels[i]}</Chip>
      ))}
    </div>
  );
}

// A target face drawn small, so it is picked by its look rather than read.
export function FaceMark({ face }) {
  const n = rings(face), spots = spotsOf(face);
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      {Array.from({ length: spots }, (_, k) => spotAt(face, k)).map(([x, y]) => Array.from({ length: n }, (_, i) => <circle key={`${x} ${y} ${i}`} cx={x * 0.037} cy={y * 0.037} r={(spots > 1 ? 3.8 : 11.5) * (n - i) / n} fill={RING_FILL[10 - n + i]} stroke={i ? undefined : "#111"} strokeWidth=".5" />))}
    </svg>
  );
}

// "Who's shooting?" (and "who are you filming?"): every archer, those with training planned today first. The coach's app only.
export function Who({ label, selectedId, onPick }) {
  const iso = isoDay(new Date()), year = +iso.slice(0, 4);
  const today = new Set(getPlans().filter((p) => p.year === year && dayFilled(p.days?.[iso])).flatMap((p) => p.archers));
  const list = getAthletes().sort((a, b) => Number(today.has(b.id)) - Number(today.has(a.id)) || a.name.localeCompare(b.name));
  return (
    <ToggleGroup selectionMode="single" selectedKeys={selectedId ? [selectedId] : []} onSelectionChange={(k) => { const id = [...k][0]; if (id) onPick(id); }} aria-label={label} spacing={2} className="max-w-full flex-wrap">
      {list.map((a) => (
        <ToggleGroupItem key={a.id} id={a.id} className="h-auto w-20 flex-col gap-1 bg-transparent py-2 text-xs font-semibold data-selected:bg-transparent">
          <i aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-muted text-base font-bold not-italic group-data-selected/toggle:bg-foreground group-data-selected/toggle:text-background group-data-selected/toggle:ring-2 group-data-selected/toggle:ring-primary group-data-selected/toggle:ring-offset-2">{initials(a.name)}</i>
          <span className="max-w-full truncate">{a.name.split(/\s+/)[0]}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

// The usual values as chips, and "Other" for any whole number from 1 to max (a 4-arrow end, a 25 m line).
export function Pick({ values, value, onChange, max, other }) {
  const [typing, setTyping] = useState(() => !values.includes(value));
  return (
    <div className="flex flex-wrap gap-2">
      {values.map((v) => <Chip key={v} isSelected={!typing && value === v} onChange={() => { setTyping(false); onChange(v); }} className="flex-1 justify-center rounded-lg">{v}</Chip>)}
      <Chip isSelected={typing} onChange={() => setTyping(true)} className="flex-1 justify-center rounded-lg">{other}</Chip>
      {/* the margin keeps the field clear of the Start bar when it takes the focus */}
      {typing && <label className="flex scroll-mb-32 items-center gap-2 text-sm text-muted-foreground"><input className={`${inputCls} w-24 scroll-mb-32`} type="number" inputMode="numeric" min={1} max={max} step={1} value={value} aria-label={other}
        autoFocus onChange={(e) => onChange(+e.target.value > max ? String(max) : e.target.value)} onBlur={() => onChange(String(Math.min(max, Math.max(1, Math.round(+value) || 1))))} /><bdi>1–{max}</bdi></label>}
    </div>
  );
}
