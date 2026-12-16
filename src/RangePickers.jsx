// The pickers of the range screen: chips, scales, target faces and "who's shooting".
import { useState } from "react";
import { getAthletes, getPlans } from "./storage";
import { dayFilled } from "./plan";
import { isoDay } from "./stats";
import { RING_FILL, rings, spotsOf, spotAt } from "./range";

export function Scale({ n, value, onChange }) {
  return (
    <div className="rg-scale">
      {Array.from({ length: n }, (_, i) => i + 1).map((i) => (
        <button key={i} type="button" className={`chip ${value === i ? "active" : ""}`} aria-pressed={value === i} onClick={() => onChange(value === i ? null : i)}>{i}</button>
      ))}
    </div>
  );
}

export function Choice({ values, labels, names, value, onChange, className = "" }) {
  return (
    <div className={`rg-chips ${className}`}>
      {values.map((v, i) => (
        <button key={v} type="button" className={`chip ${value === v ? "active" : ""}`} aria-pressed={value === v} aria-label={names?.[i]} onClick={() => onChange(value === v ? "" : v)}>{labels[i]}</button>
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
    <div className="rg-who" role="radiogroup" aria-label={label}>
      {list.map((a) => (
        <button key={a.id} type="button" role="radio" aria-checked={a.id === selectedId} className={a.id === selectedId ? "on" : ""} onClick={() => onPick(a.id)}>
          <i aria-hidden="true">{a.name.split(/\s+/).map((w) => [...w][0]).slice(0, 2).join("").toUpperCase()}</i><span>{a.name.split(/\s+/)[0]}</span>
        </button>
      ))}
    </div>
  );
}

// The usual values as chips, and "Other" for any whole number from 1 to max (a 4-arrow end, a 25 m line).
export function Pick({ values, value, onChange, max, other }) {
  const [typing, setTyping] = useState(() => !values.includes(value));
  return (
    <div className="rg-chips">
      {values.map((v) => (
        <button key={v} type="button" className={`chip ${!typing && value === v ? "active" : ""}`} aria-pressed={!typing && value === v} onClick={() => { setTyping(false); onChange(v); }}>{v}</button>
      ))}
      <button type="button" className={`chip ${typing ? "active" : ""}`} aria-pressed={typing} onClick={() => setTyping(true)}>{other}</button>
      {typing && <input className="rg-other" type="number" inputMode="numeric" min={1} max={max} step={1} value={value} aria-label={other}
        autoFocus onChange={(e) => onChange(e.target.value)} onBlur={() => onChange(String(Math.min(max, Math.max(1, Math.round(+value) || 1))))} />}
    </div>
  );
}
