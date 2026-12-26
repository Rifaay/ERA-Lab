// The planner's week editor, load chart and rules.
import { fill } from "../fill.js";
import { PHASES, COLORS, MIX, DEFAULT_RULES, weekStart, loadRatio } from "../plan";
import Help from "../Help";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { Box, Field, Input, Select, Textarea, Tick } from "../components/parts";

export function WeekEditor({ w, plan, year, lang, pl, shot, comps, ramadan, goals, exercises, edited, onChange, onAuto, onRamadan, onClose }) {
  const k = plan.weeks?.[w] || "", t = plan.targets?.[w] || { arrows: "", mix: { tech: 0, dist: 0, score: 0, sim: 0 }, physical: 0, mental: 0 };
  const set = (patch) => onChange({ targets: { ...plan.targets, [w]: { ...t, ...patch } } });
  const toggle = (field, id) => { const list = t[field] || []; set({ [field]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] }); };
  const mixSum = MIX.reduce((s, m) => s + (+t.mix?.[m] || 0), 0);
  const [y, mo, d] = weekStart(year, w).split("-").map(Number);
  const num = (v, on, extra) => <Input type="number" inputMode="decimal" min="0" value={v} onChange={(e) => on(e.target.value)} {...extra} />;
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-background p-4" role="region" aria-label={`${pl.wk}${w}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="mb-0 text-lg">{pl.wk}{w} · {new Date(y, mo - 1, d).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" })}</h3>
        <span className="flex items-center gap-1"><Help text={pl.help.week} /><Button variant="outline" className="size-11" onPress={onClose} aria-label={pl.close}><Icon name="x" size={16} /></Button></span>
      </div>
      {comps.filter((x) => x.week === w).map((x) => <p key={x.id}><b className="me-1 rounded-full bg-foreground px-2 text-background">{x.priority}</b>{x.name}</p>)}
      <Field label={pl.phase}>
        <Select value={k} onChange={(e) => { const weeks = { ...plan.weeks }; if (e.target.value) weeks[w] = e.target.value; else delete weeks[w]; onChange({ weeks }); }}>
          <option value="">—</option>
          {PHASES.map((p) => <option key={p} value={p}>{pl.phases[p]}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={pl.arrows}><Input type="number" inputMode="numeric" min="0" step="10" value={t.arrows ?? ""} onChange={(e) => set({ arrows: e.target.value === "" ? "" : +e.target.value })} /></Field>
        <Field label={pl.shot}><Input value={shot[w] ?? "–"} readOnly tabIndex={-1} /></Field>
      </div>
      <fieldset className="flex flex-col gap-3 border-0 p-0">
        <legend className="mb-1 text-sm font-semibold">{pl.mix} <small className={mixSum === 100 ? "" : "text-destructive"}>{mixSum}%</small></legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {MIX.map((m) => <Field key={m} label={pl.mixKinds[m]}>{num(t.mix?.[m] ?? 0, (v) => set({ mix: { ...t.mix, [m]: +v } }), { max: 100 })}</Field>)}
        </div>
      </fieldset>
      <div className="grid grid-cols-3 gap-3">
        <Field label={pl.physical}>{num(t.physical ?? 0, (v) => set({ physical: +v }), { max: 14, inputMode: "numeric" })}</Field>
        <Field label={pl.mental}>{num(t.mental ?? 0, (v) => set({ mental: +v }), { max: 14, inputMode: "numeric" })}</Field>
        <Field label={pl.drawWeight}>{num(t.drawWeight ?? "", (v) => set({ drawWeight: v === "" ? "" : +v }), { max: 80, step: "0.5" })}</Field>
      </div>
      <Tick checked={ramadan.includes(w)} onChange={(e) => onRamadan(e.target.checked)}>{pl.ramadanWeek}</Tick>
      {exercises.length > 0 && <fieldset className="border-0 p-0"><legend className="text-sm font-semibold">{pl.exercises}</legend>
        {exercises.map((x) => <Tick key={x.id} checked={(t.exercises || []).includes(x.id)} onChange={() => toggle("exercises", x.id)}>{x.name}</Tick>)}
      </fieldset>}
      {goals.length > 0 && <fieldset className="border-0 p-0"><legend className="text-sm font-semibold">{pl.goals}</legend>
        {goals.map((g) => <Tick key={g.id} checked={(t.goals || []).includes(g.id)} onChange={() => toggle("goals", g.id)}>{g.name}</Tick>)}
      </fieldset>}
      <Field label={pl.note}><Textarea rows={2} value={t.note || ""} onChange={(e) => set({ note: e.target.value })} /></Field>
      {edited.has(w) && <Button variant="outline" className="h-11 self-start px-4" onPress={onAuto}>{pl.backToAuto}</Button>}
    </section>
  );
}

export function LoadView({ plan, year, pl, shot, byDay, warns, nowWeek, onDismiss, onRestore, onOpen }) {
  const weeks = Array.from({ length: 52 }, (_, i) => i + 1);
  const max = Math.max(100, ...weeks.map((w) => Math.max(+plan.targets?.[w]?.arrows || 0, shot[w] || 0)));
  const W = 640, H = 200, bw = W / 52, y = (v) => H - 20 - (v / max) * (H - 40), ry = (r) => H - 20 - (Math.min(2, r) / 2) * (H - 40);
  const ratios = weeks.map((w) => (w <= nowWeek ? loadRatio(byDay, year, w) : null));
  return <>
    <Box title={<span className="flex items-center justify-between gap-3">{pl.loadTitle}<Help text={pl.help.load} /></span>}>
      <p className="text-sm text-muted-foreground">{pl.loadIntro}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={pl.loadTitle} dir="ltr">
        {weeks.map((w, i) => {
          const p = +plan.targets?.[w]?.arrows || 0, s = shot[w] || 0, k = plan.weeks?.[w];
          return <g key={w}>
            {p > 0 && <rect x={i * bw + 1} y={y(p)} width={bw - 2} height={H - 20 - y(p)} fill="none" stroke={k ? COLORS[k] : "#999"} strokeWidth="1.5" />}
            {s > 0 && <rect x={i * bw + 3} y={y(s)} width={bw - 6} height={H - 20 - y(s)} fill="var(--ink)" />}
            {i % 4 === 0 && <text x={i * bw + bw / 2} y={H - 6} fontSize="9" textAnchor="middle" fill="var(--soft-ink)">{w}</text>}
          </g>;
        })}
        <line x1="0" x2={W} y1={ry(1.5)} y2={ry(1.5)} stroke="#e74c3c" strokeDasharray="4 4" strokeWidth="1" />
        <polyline fill="none" stroke="#e74c3c" strokeWidth="2" points={ratios.map((r, i) => (r == null ? null : `${i * bw + bw / 2},${ry(r)}`)).filter(Boolean).join(" ")} />
      </svg>
      <p className="text-xs text-muted-foreground">{pl.chartKey}</p>
    </Box>
    <Box title={<span className="flex items-center justify-between gap-3">{pl.warnTitle}<Help text={pl.help.warnings} /></span>}>
      {!warns.length && <p className="text-muted-foreground">{pl.noWarn}</p>}
      {warns.map((x) => (
        <div key={x.key} className="flex flex-wrap items-center gap-3 border-b border-border pb-2 last:border-b-0">
          <Button variant="outline" className="h-11 px-3" onPress={() => onOpen(x.week)}>{pl.wk}{x.week}</Button>
          <span className="min-w-0 flex-1 basis-40 font-semibold text-destructive">{fill(pl.warn[x.kind], x)}</span>
          <Button variant="outline" className="h-11 px-3" onPress={() => onDismiss(x.key)}>{pl.dismiss}</Button>
        </div>
      ))}
      {(plan.dismissed || []).length > 0 && <Button variant="ghost" className="h-11 self-start px-2 text-primary" onPress={onRestore}>{fill(pl.restore, { n: plan.dismissed.length })}</Button>}
    </Box>
  </>;
}

export function RulesView({ rules, pl, set, onReset }) {
  const n = (path, v, step = 1, label) => <Input aria-label={label} type="number" inputMode="decimal" min="0" step={step} value={v} onChange={(e) => set(path, e.target.value === "" ? "" : Math.max(0, +e.target.value))} />;
  const F = (label, node) => <Field label={label}>{node}</Field>;
  return <>
    <Box title={<span className="flex items-center justify-between gap-3">{pl.rulesTitle}<Help text={pl.help.rules} /></span>}>
      <p className="text-sm text-muted-foreground">{pl.rulesIntro}</p>
      {F(pl.peakArrows, n(["peakArrows"], rules.peakArrows, 10))}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {F(pl.len.spp, n(["weeks", "spp"], rules.weeks.spp))}
        {F(pl.len.precomp, n(["weeks", "precomp"], rules.weeks.precomp))}
        {F(pl.len.taper, n(["weeks", "taper"], rules.weeks.taper))}
        {F(pl.len.transition, n(["weeks", "transition"], rules.weeks.transition))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {F(pl.deloadEvery, n(["deloadEvery"], rules.deloadEvery))}
        {F(pl.deloadCut, n(["deloadCut"], rules.deloadCut))}
        {F(pl.ramadanCut, n(["ramadanCut"], rules.ramadanCut))}
        {F(pl.bCut, n(["bCut"], rules.bCut))}
      </div>
    </Box>
    <Box title={pl.byPhase}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead><tr><th />{["share", ...MIX, "physical", "mental"].map((h) => <th key={h} className="px-1 pb-1 text-start font-semibold">{h === "share" ? pl.share : pl.mixKinds[h] || pl[h]}</th>)}</tr></thead>
          <tbody>{PHASES.map((k) => (
            <tr key={k}><th className="pe-2 text-start" style={{ color: COLORS[k] }}>{pl.phases[k]}</th>
              <td className="p-1">{n(["share", k], rules.share[k], 1, `${pl.phases[k]}: ${pl.share}`)}</td>
              {MIX.map((m) => <td key={m} className="p-1">{n(["mix", k, m], rules.mix[k][m], 1, `${pl.phases[k]}: ${pl.mixKinds[m] || pl[m]}`)}</td>)}
              <td className="p-1">{n(["physical", k], rules.physical[k], 1, `${pl.phases[k]}: ${pl.physical}`)}</td><td className="p-1">{n(["mental", k], rules.mental[k], 1, `${pl.phases[k]}: ${pl.mental}`)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Box>
    <Box title={pl.warnRules}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {F(pl.maxJump, n(["warn", "maxJump"], rules.warn.maxJump))}
        {F(pl.acwrHigh, n(["warn", "acwrHigh"], rules.warn.acwrHigh, 0.1))}
        {F(pl.compShare, n(["warn", "compShare"], rules.warn.compShare))}
        {F(pl.buildRun, n(["warn", "buildRun"], rules.warn.buildRun))}
      </div>
      <Button variant="outline" className="h-11 self-start px-4" onPress={onReset}>{pl.resetRules}</Button>
      <p className="text-xs text-muted-foreground">{fill(pl.defaultsNote, { peak: DEFAULT_RULES.peakArrows })}</p>
    </Box>
  </>;
}
