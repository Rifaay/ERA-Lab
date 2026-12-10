// A target face with arrows on it and, per group, its centre and the oval that holds most of its arrows.
// Everything is drawn with attributes and an optional fixed size: the PDF maker cannot read the style sheet into a drawing.
import { RING_FILL, rings } from "./range";
import { dispersion } from "./overview";

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

export default function TargetFace({ face, arrows, groups = [], latest, fit, size, label, className = "" }) {
  const n = rings(face);
  const reach = Math.max(0, ...arrows.map((a) => Math.hypot(a.x, a.y))) * 120;
  const half = fit && arrows.length ? Math.min(112, Math.max(42, reach)) : 108; // zoomed to the arrows, never past the inner third
  const dot = half / 30;
  return (
    <svg className={`tf ${className}`} viewBox={`${-half} ${-half} ${2 * half} ${2 * half}`} width={size} height={size} dir="ltr" role="img" aria-label={label}>
      {Array.from({ length: n }, (_, i) => <circle key={i} r={(100 * (n - i)) / n - 0.3} fill={RING_FILL[10 - n + i]} stroke={10 - n + i < 2 ? "#222" : 10 - n + i < 4 ? "#bbb" : "#111"} strokeWidth=".6" />)}
      {arrows.map((a, i) => {
        const flier = groups.some((g) => g.fliers.has(a));
        const look = a.kind === "bare" ? { fill: "#fff", stroke: "#e0007a", strokeWidth: dot * 0.7 }
          : { fill: a.end === latest ? "#ffff00" : "#00c2ac", stroke: flier ? "#c40000" : "#000", strokeWidth: dot * (flier ? 0.8 : 0.35) };
        return <circle key={i} cx={a.x * 100} cy={-a.y * 100} r={dot} {...look} />;
      })}
      {groups.map((g) => ["#000", g.kind === "bare" ? "#ff5cb3" : "#fff"].map((c, i) => (
        <g key={`${g.kind}${c}`} stroke={c} fill="none" strokeWidth={dot * (i ? 0.35 : 0.9)}>
          {g.sdX != null && <ellipse cx={g.cx * 100} cy={-g.cy * 100} rx={Math.max(g.sdX * 200, dot)} ry={Math.max(g.sdY * 200, dot)} />}
          <line x1={g.cx * 100 - dot * 2} x2={g.cx * 100 + dot * 2} y1={-g.cy * 100} y2={-g.cy * 100} />
          <line x1={g.cx * 100} x2={g.cx * 100} y1={-g.cy * 100 - dot * 2} y2={-g.cy * 100 + dot * 2} />
        </g>
      )))}
    </svg>
  );
}

// "right 4.9 cm · low 3.2 cm", a group's centre on the real face.
const centreText = (g, tr) => {
  const r = tr.range, cm = (v) => `${Math.abs(v).toFixed(1)} ${tr.common.cm}`;
  return `${g.cxCm > 0 ? r.right : r.left} ${cm(g.cxCm)} · ${g.cyCm > 0 ? r.high : r.low} ${cm(g.cyCm)}`;
};

// Under the target while a session is shot: where every arrow so far has gone, redrawn with each one plotted.
export function Dispersion({ s, tr }) {
  const o = tr.range.ov, d = dispersion(s);
  if (!d.arrows.length) return null;
  const latest = d.arrows.at(-1).end;
  return (
    <div className="card disp">
      <h3>{o.pattern}</h3>
      <TargetFace face={s.context.face} arrows={d.arrows} groups={d.groups} latest={latest} fit label={o.pattern} />
      {d.groups.map((g) => (
        <p key={g.kind || "all"}>{g.kind && <b>{tr.tuning[g.kind]}: </b>}{fill(o.groupLine, { size: g.sizeCm.toFixed(1), n: g.n })}<br /><span className="muted">{centreText(g, tr)}</span></p>
      ))}
      <p className="muted disp-key"><i />{o.latest}</p>
    </div>
  );
}
