import { MEASURES } from "./form.js";
import { check } from "./habits.js";
import { fill } from "../fill.js";

const show = (m, v) => `${v > 0 && ["line", "shoulders", "lean", "creep"].includes(m.key) ? "+" : ""}${m.unit === "s" ? v.toFixed(2) : m.unit === "°" || Math.abs(v) >= 10 ? Math.round(v) : v.toFixed(1)}${m.unit === "s" ? "" : m.unit}`;
// eslint-disable-next-line react-refresh/only-export-components
export const figure = (key, v, fm) => { const m = MEASURES.find((x) => x.key === key); return v == null ? "—" : m.unit === "s" ? fill(fm.sec, { n: show(m, v) }) : show(m, v); };

// This arrow's form in numbers, each against the coach's own range or the archer's usual.
// form: formOf() of the arrow on screen; others: the archer's other arrows by the same tracker; ranges: the coach's.
export default function FormPanel({ form, others, ranges, view, tracked, released, busy, onTrack, onSharper, onAll, l, fm }) {
  const rows = form ? MEASURES.filter((m) => form[m.key] != null).map((m) => ({ m, v: form[m.key], c: check(m.key, form[m.key], others, ranges?.[m.key]) })) : [];
  const off = rows.filter((r) => r.c && r.c.at !== "in").length, judged = rows.some((r) => r.c);
  return (
    <section aria-label={fm.title}>
      <h3>{fm.title}</h3>
      {!form ? (
        <>
          <p className="lb-hint" role="status">{busy || (view && view !== "side" ? fm.needSide : !tracked ? fm.needTrack : !view ? fm.needView : !released ? fm.needRelease : fm.needClear)}</p>
          {!busy && !tracked && (!view || view === "side") && <button className="lb-b y" onClick={onTrack}>{l.ai}</button>}
        </>
      ) : (
        <>
          <p className="lb-hint" role="status">{!judged ? fm.noUsual : off ? fill(off === 1 ? fm.offOne : fm.off, { n: off }) : fm.allIn}</p>
          {["draw", "time", "release"].map((g) => rows.some((r) => r.m.group === g) && (
            <div key={g} className="lb-form">
              <h4>{fm.groups[g]}</h4>
              <dl>{rows.filter((r) => r.m.group === g).map(({ m, v, c }) => (
                <div key={m.key} className={c && c.at !== "in" ? "off" : ""}>
                  <dt>{fm.names[m.key]}<small>{fm.hints[m.key]}</small></dt>
                  <dd><bdi dir="ltr">{figure(m.key, v, fm)}</bdi>
                    {c && <small>{c.at !== "in" && <b>{fm[c.at]} · </b>}{fill(fm.by[c.by], { lo: "\u2066" + figure(m.key, c.lo, fm), hi: figure(m.key, c.hi, fm) + "\u2069" })}</small>}</dd>
                </div>
              ))}</dl>
            </div>
          ))}
          <p className="lb-hint">{fm.note}</p>
        </>
      )}
      {onSharper && <><p className="lb-hint" role="status">{l.weakArm}</p><button className="lb-b y" onClick={onSharper}>{l.trySharper}</button></>}
      {onAll && <button className="lb-b" onClick={onAll}>{fm.openAll}</button>}
    </section>
  );
}
