// The planner's week editor, load chart and rules.
import { fill } from "../fill.js";
import { PHASES, COLORS, MIX, DEFAULT_RULES, weekStart, loadRatio } from "../plan";
import Help from "../Help";
import Icon from "../icons";

export function WeekEditor({ w, plan, year, lang, pl, shot, comps, ramadan, goals, exercises, edited, onChange, onAuto, onRamadan, onClose }) {
  const k = plan.weeks?.[w] || "", t = plan.targets?.[w] || { arrows: "", mix: { tech: 0, dist: 0, score: 0, sim: 0 }, physical: 0, mental: 0 };
  const set = (patch) => onChange({ targets: { ...plan.targets, [w]: { ...t, ...patch } } });
  const toggle = (field, id) => { const list = t[field] || []; set({ [field]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] }); };
  const mixSum = MIX.reduce((s, m) => s + (+t.mix?.[m] || 0), 0);
  const [y, mo, d] = weekStart(year, w).split("-").map(Number);
  return (
    <div className="card pz-week" role="region" aria-label={`${pl.wk}${w}`}>
      <div className="card-header">
        <div className="card-title">{pl.wk}{w} · {new Date(y, mo - 1, d).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" })}</div>
        <span><Help text={pl.help.week} /><button className="del-btn" onClick={onClose} aria-label={pl.close}><Icon name="x" size={16} /></button></span>
      </div>
      {comps.filter((x) => x.week === w).map((x) => <p key={x.id}><span className={`wk-comp p${x.priority}`}>{x.priority}</span> {x.name}</p>)}
      <div className="form">
        <label>{pl.phase}
          <select value={k} onChange={(e) => { const weeks = { ...plan.weeks }; if (e.target.value) weeks[w] = e.target.value; else delete weeks[w]; onChange({ weeks }); }}>
            <option value="">—</option>
            {PHASES.map((p) => <option key={p} value={p}>{pl.phases[p]}</option>)}
          </select>
        </label>
        <div className="form-row">
          <label>{pl.arrows}<input type="number" min="0" step="10" value={t.arrows ?? ""} onChange={(e) => set({ arrows: e.target.value === "" ? "" : +e.target.value })} /></label>
          <label>{pl.shot}<input value={shot[w] ?? "–"} readOnly tabIndex={-1} /></label>
        </div>
        <fieldset className="pz-mix">
          <legend>{pl.mix} <small className={mixSum === 100 ? "" : "warn"}>{mixSum}%</small></legend>
          {MIX.map((m) => <label key={m}>{pl.mixKinds[m]}<input type="number" min="0" max="100" value={t.mix?.[m] ?? 0} onChange={(e) => set({ mix: { ...t.mix, [m]: +e.target.value } })} /></label>)}
        </fieldset>
        <div className="form-row">
          <label>{pl.physical}<input type="number" min="0" max="14" value={t.physical ?? 0} onChange={(e) => set({ physical: +e.target.value })} /></label>
          <label>{pl.mental}<input type="number" min="0" max="14" value={t.mental ?? 0} onChange={(e) => set({ mental: +e.target.value })} /></label>
          <label>{pl.drawWeight}<input type="number" min="0" max="80" step="0.5" value={t.drawWeight ?? ""} onChange={(e) => set({ drawWeight: e.target.value === "" ? "" : +e.target.value })} /></label>
        </div>
        <label className="pz-check"><input type="checkbox" checked={ramadan.includes(w)} onChange={(e) => onRamadan(e.target.checked)} />{pl.ramadanWeek}</label>
        {exercises.length > 0 && <fieldset className="pz-pick"><legend>{pl.exercises}</legend>
          {exercises.map((x) => <label key={x.id} className="pz-check"><input type="checkbox" checked={(t.exercises || []).includes(x.id)} onChange={() => toggle("exercises", x.id)} />{x.name}</label>)}
        </fieldset>}
        {goals.length > 0 && <fieldset className="pz-pick"><legend>{pl.goals}</legend>
          {goals.map((g) => <label key={g.id} className="pz-check"><input type="checkbox" checked={(t.goals || []).includes(g.id)} onChange={() => toggle("goals", g.id)} />{g.name}</label>)}
        </fieldset>}
        <label>{pl.note}<textarea rows={2} value={t.note || ""} onChange={(e) => set({ note: e.target.value })} /></label>
        {edited.has(w) && <button className="btn-ghost small" style={{ alignSelf: "flex-start" }} onClick={onAuto}>{pl.backToAuto}</button>}
      </div>
    </div>
  );
}

export function LoadView({ plan, year, pl, shot, byDay, warns, nowWeek, onDismiss, onRestore, onOpen }) {
  const weeks = Array.from({ length: 52 }, (_, i) => i + 1);
  const max = Math.max(100, ...weeks.map((w) => Math.max(+plan.targets?.[w]?.arrows || 0, shot[w] || 0)));
  const W = 640, H = 200, bw = W / 52, y = (v) => H - 20 - (v / max) * (H - 40), ry = (r) => H - 20 - (Math.min(2, r) / 2) * (H - 40);
  const ratios = weeks.map((w) => (w <= nowWeek ? loadRatio(byDay, year, w) : null));
  return <>
    <div className="card">
      <div className="card-header"><div className="card-title">{pl.loadTitle}</div><Help text={pl.help.load} /></div>
      <Help text={{ title: pl.help.load.title, body: pl.loadIntro }} />
      <svg viewBox={`0 0 ${W} ${H}`} className="pz-chart" role="img" aria-label={pl.loadTitle} dir="ltr">
        {weeks.map((w, i) => {
          const p = +plan.targets?.[w]?.arrows || 0, s = shot[w] || 0, k = plan.weeks?.[w];
          return <g key={w}>
            {p > 0 && <rect x={i * bw + 1} y={y(p)} width={bw - 2} height={H - 20 - y(p)} fill="none" stroke={k ? COLORS[k] : "#999"} strokeWidth="1.5" />}
            {s > 0 && <rect x={i * bw + 3} y={y(s)} width={bw - 6} height={H - 20 - y(s)} fill="#111" />}
            {i % 4 === 0 && <text x={i * bw + bw / 2} y={H - 6} fontSize="9" textAnchor="middle" fill="#777">{w}</text>}
          </g>;
        })}
        <line x1="0" x2={W} y1={ry(1.5)} y2={ry(1.5)} stroke="#e74c3c" strokeDasharray="4 4" strokeWidth="1" />
        <polyline fill="none" stroke="#e74c3c" strokeWidth="2" points={ratios.map((r, i) => (r == null ? null : `${i * bw + bw / 2},${ry(r)}`)).filter(Boolean).join(" ")} />
      </svg>
      <p className="muted pz-key">{pl.chartKey}</p>
    </div>
    <div className="card">
      <div className="card-header"><div className="card-title">{pl.warnTitle}</div><Help text={pl.help.warnings} /></div>
      {!warns.length && <p className="muted">{pl.noWarn}</p>}
      {warns.map((x) => (
        <div key={x.key} className="pz-warn">
          <button className="link-btn" onClick={() => onOpen(x.week)}>{pl.wk}{x.week}</button>
          <span>{fill(pl.warn[x.kind], x)}</span>
          <button className="btn-ghost small" onClick={() => onDismiss(x.key)}>{pl.dismiss}</button>
        </div>
      ))}
      {(plan.dismissed || []).length > 0 && <button className="link-btn" onClick={onRestore}>{fill(pl.restore, { n: plan.dismissed.length })}</button>}
    </div>
  </>;
}

export function RulesView({ rules, pl, set, onReset }) {
  const n = (path, v, step = 1) => <input type="number" min="0" step={step} value={v} onChange={(e) => set(path, e.target.value === "" ? "" : Math.max(0, +e.target.value))} />;
  return <>
    <div className="card form">
      <div className="card-header"><div className="card-title">{pl.rulesTitle}</div><Help text={pl.help.rules} /></div>
      <Help text={{ title: pl.help.load.title, body: pl.rulesIntro }} />
      <label>{pl.peakArrows}{n(["peakArrows"], rules.peakArrows, 10)}</label>
      <div className="form-row">
        <label>{pl.len.spp}{n(["weeks", "spp"], rules.weeks.spp)}</label>
        <label>{pl.len.precomp}{n(["weeks", "precomp"], rules.weeks.precomp)}</label>
        <label>{pl.len.taper}{n(["weeks", "taper"], rules.weeks.taper)}</label>
        <label>{pl.len.transition}{n(["weeks", "transition"], rules.weeks.transition)}</label>
      </div>
      <div className="form-row">
        <label>{pl.deloadEvery}{n(["deloadEvery"], rules.deloadEvery)}</label>
        <label>{pl.deloadCut}{n(["deloadCut"], rules.deloadCut)}</label>
        <label>{pl.ramadanCut}{n(["ramadanCut"], rules.ramadanCut)}</label>
        <label>{pl.bCut}{n(["bCut"], rules.bCut)}</label>
      </div>
    </div>
    <div className="card">
      <div className="card-title">{pl.byPhase}</div>
      <div className="pz-table-wrap">
        <table className="pz-table">
          <thead><tr><th />{["share", ...MIX, "physical", "mental"].map((h) => <th key={h}>{h === "share" ? pl.share : pl.mixKinds[h] || pl[h]}</th>)}</tr></thead>
          <tbody>{PHASES.map((k) => (
            <tr key={k}><th style={{ color: COLORS[k] }}>{pl.phases[k]}</th>
              <td>{n(["share", k], rules.share[k])}</td>
              {MIX.map((m) => <td key={m}>{n(["mix", k, m], rules.mix[k][m])}</td>)}
              <td>{n(["physical", k], rules.physical[k])}</td><td>{n(["mental", k], rules.mental[k])}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
    <div className="card form">
      <div className="card-title">{pl.warnRules}</div>
      <div className="form-row">
        <label>{pl.maxJump}{n(["warn", "maxJump"], rules.warn.maxJump)}</label>
        <label>{pl.acwrHigh}{n(["warn", "acwrHigh"], rules.warn.acwrHigh, 0.1)}</label>
        <label>{pl.compShare}{n(["warn", "compShare"], rules.warn.compShare)}</label>
        <label>{pl.buildRun}{n(["warn", "buildRun"], rules.warn.buildRun)}</label>
      </div>
      <button className="btn-ghost small" style={{ alignSelf: "flex-start" }} onClick={onReset}>{pl.resetRules}</button>
      <p className="muted">{fill(pl.defaultsNote, { peak: DEFAULT_RULES.peakArrows })}</p>
    </div>
  </>;
}
