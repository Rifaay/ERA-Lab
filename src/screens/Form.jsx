import { useEffect, useRef, useState } from "react";
import { getAthletes, getReviews, saveAthlete } from "../storage";
import { arrowsOf, enginesIn, summary, goodAgainstFault, usual, ENOUGH } from "../review/habits";
import { MEASURES } from "../review/form";
import { figure } from "../review/FormPanel";
import { remeasure } from "../review/remeasure";
import { recordError } from "../errors";
import { hasClipStore } from "../clipStore";
import { setUi } from "../ui";
import { useApp } from "../context";
import { fill } from "../fill.js";
import ArcherSelect from "../ArcherSelect";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { Box, Field, Figure, Input, Select } from "../components/parts";

const W = 320, H = 132, PAD = 14;
// The sign is kept on its number: an Arabic unit after it would pull it to the other end.
const signed = (key, v, fm) => figure(key, v, fm).replace(/[+-]?[\d.]+/, (n) => `\u2066${v > 0 ? "+" : ""}${n.replace("+", "")}\u2069`);

// Every arrow as a dot, left to right in the order shot, a line between days. The slider under it picks one.
function Dots({ m, arrows, at, onPick, band, when, fm }) {
  const pts = arrows.map((a, i) => ({ a, i, v: a[m.key] })).filter((p) => p.v != null), vs = pts.map((p) => p.v);
  const mid = usual(arrows, m.key).mid, half = Math.max(2 * m.noise, ...vs.map((v) => Math.abs(v - mid)), ...(band || []).map((v) => Math.abs(v - mid))) * 1.08;
  const x = (k) => PAD + ((k + 0.5) / pts.length) * (W - 2 * PAD), y = (v) => H / 2 - ((v - mid) / half) * (H / 2 - PAD);
  const now = pts[at];
  return (
    <div className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${W} ${H}`} dir="ltr" aria-hidden="true" className="block w-full rounded-lg bg-muted"
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onPick(Math.max(0, Math.min(pts.length - 1, Math.floor((((e.clientX - r.left) / r.width) * W - PAD) / ((W - 2 * PAD) / pts.length))))); }}>
        {band && <rect x="0" width={W} y={y(band[1])} height={Math.max(2, y(band[0]) - y(band[1]))} fill="var(--blue)" opacity=".13" />}
        <line x1="0" x2={W} y1={y(mid)} y2={y(mid)} stroke="#767676" strokeWidth="1" strokeDasharray="4 4" />
        {pts.map((p, k) => k > 0 && p.a.date !== pts[k - 1].a.date && <line key={`d${k}`} x1={(x(k) + x(k - 1)) / 2} x2={(x(k) + x(k - 1)) / 2} y1="0" y2={H} stroke="var(--g300)" strokeWidth="1" />)}
        {pts.map((p, k) => {
          const r = k === at ? 7 : 4.5, line = { stroke: k === at ? "var(--ink)" : "var(--surface)", strokeWidth: k === at ? 2.5 : 1 }, id = `${p.a.id}/${p.a.k}`;
          return p.a.verdict === "fault" ? <path key={id} d={`M${x(k)} ${y(p.v) - r - 1}l${r + 1} ${r + 1}l${-r - 1} ${r + 1}l${-r - 1} ${-r - 1}z`} fill="var(--destructive)" {...line} />
            : <circle key={id} cx={x(k)} cy={y(p.v)} r={r} fill="var(--blue)" {...line} />;
        })}
      </svg>
      <input type="range" dir="ltr" className="h-11 w-full accent-foreground" min="0" max={pts.length - 1} value={at} onChange={(e) => onPick(+e.target.value)}
        aria-label={fm.pickArrow} aria-valuetext={`${when(now.a.date)}: ${figure(m.key, now.v, fm)}`} />
    </div>
  );
}

function Measure({ s, arrows, range, here, onRange, onOpen, when, fm }) {
  const m = MEASURES.find((x) => x.key === s.key), pts = arrows.filter((a) => a[s.key] != null);
  const [at, setAt] = useState(pts.length - 1);
  const [lo, setLo] = useState(range?.[0] ?? ""), [hi, setHi] = useState(range?.[1] ?? "");
  const k = Math.min(at, pts.length - 1), a = pts[k], bad = lo !== "" && hi !== "" && +lo >= +hi;
  const out = range ? pts.filter((p) => p[s.key] < range[0] || p[s.key] > range[1]).length : 0;
  return (
    <details className="group border-b border-border last:border-b-0">
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-2 active:bg-muted [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-col">
          <b>{fm.names[s.key]}</b>
          <small className="text-muted-foreground">{s.spread == null ? fill(fm.fewer, { need: ENOUGH }) : s.loose ? <>{fm.varies} <bdi dir="ltr">±{figure(s.key, s.spread, fm).replace("+", "")}</bdi></> : fm.steady}</small>
          {s.moved != null && <small className="font-semibold">{fill(fm.moved, { d: "\u2068" + signed(s.key, s.moved, fm) + "\u2069" })}</small>}
          {s.steadier != null && <small className={`font-semibold ${s.steadier > 0 ? "text-destructive" : "text-green-800"}`}>{s.steadier > 0 ? fm.looser : fm.tighter}</small>}
          {out > 0 && <small className="font-semibold text-destructive">{fill(fm.outOf, { n: out, of: pts.length })}</small>}
        </span>
        <span className="flex flex-none items-center gap-3"><Figure className="text-2xl" dir="ltr">{figure(s.key, s.mid, fm)}</Figure><span className="transition-transform group-open:rotate-180"><Icon name="down" size={20} /></span></span>
      </summary>
      <div className="flex flex-col gap-4 pb-5">
        <p className="text-sm text-muted-foreground">{fm.hints[s.key]}</p>
        <Dots m={m} arrows={arrows} at={k} onPick={setAt} band={range} when={when} fm={fm} />
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0"><b><bdi dir="ltr">{figure(s.key, a[s.key], fm)}</bdi></b> · {when(a.date)}{a.of > 1 && ` · ${fill(fm.arrowN, { n: a.k + 1 })}`}{a.verdict && ` · ${fm.verdicts[a.verdict]}`}</span>
          {!here ? null : here.has(a.id) ? <Button variant="outline" className="h-11 px-4" onPress={() => onOpen(a.id)}><Icon name="play" size={18} />{fm.openClip}</Button> : <small className="text-muted-foreground">{fm.notHere}</small>}
        </div>
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1 text-[15px] font-semibold">{fm.rangeTitle}</legend>
          <div className="grid grid-cols-2 gap-3">
            <Field label={fm.from}><Input inputMode="text" type="number" step="any" value={lo} onChange={(e) => setLo(e.target.value)} /></Field>
            <Field label={fm.to}><Input inputMode="text" type="number" step="any" value={hi} onChange={(e) => setHi(e.target.value)} /></Field>
          </div>
          {bad && <p role="alert" className="text-sm text-destructive">{fm.rangeBad}</p>}
          <div className="flex flex-wrap gap-3">
            <Button className="h-11 px-4" isDisabled={bad || lo === "" || hi === ""} onPress={() => onRange(s.key, [+lo, +hi])}>{fm.rangeSave}</Button>
            {range && <Button variant="outline" className="h-11 px-4" onPress={() => { setLo(""); setHi(""); onRange(s.key, null); }}>{fm.rangeClear}</Button>}
          </div>
          <p className="text-xs text-muted-foreground">{fm.rangeHint}</p>
        </fieldset>
      </div>
    </details>
  );
}

// How one archer shoots, arrow after arrow: what repeats, what doesn't, what moved since last time.
export default function Form({ tr, lang, selectedId, onGo }) {
  const fm = tr.form, { setSelectedId } = useApp();
  const athletes = getAthletes(), athlete = athletes.find((a) => a.id === selectedId);
  const [, setTick] = useState(0);
  const [here, setHere] = useState(null); // ids of the clips on this device
  const [pickedEngine, setEngine] = useState(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    if (!selectedId || !hasClipStore()) return;
    remeasure(selectedId).then((r) => { if (live.current) { setHere(r.here); if (r.gained) setTick((n) => n + 1); } }).catch((e) => recordError(e, "form"));
  }, [selectedId]);
  const every = arrowsOf(getReviews(), selectedId);
  const engines = enginesIn(every), engine = engines.includes(pickedEngine) ? pickedEngine : engines[0];
  const arrows = every.filter((a) => a.engine === engine);
  const rows = summary(arrows);
  const when = (iso) => { if (!iso) return ""; const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }); };
  const days = new Set(arrows.map((a) => a.date)).size, last = arrows.at(-1)?.date;
  const loose = rows.filter((r) => r.loose).sort((a, b) => b.loose - a.loose).slice(0, 3);
  const moved = rows.filter((r) => r.moved != null || r.steadier != null), gap = goodAgainstFault(arrows).slice(0, 2);
  const ranges = athlete?.formRanges || {};
  const setRange = (key, range) => {
    const now = getAthletes().find((a) => a.id === selectedId);
    if (!now) return; // the archer was removed on another device
    const next = { ...now.formRanges, [key]: range };
    if (!range) delete next[key];
    saveAthlete({ ...now, formRanges: next }); setTick((n) => n + 1);
  };
  return (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[900px]">
        <div><h2 className="mb-0">{fm.screen}</h2>{athlete && <p>{athlete.name}{arrows.length > 0 && ` · ${fill(fm.count, { n: arrows.length, days })}`}</p>}</div>
        <ArcherSelect tr={tr} athletes={athletes} selectedId={selectedId} onPick={setSelectedId} prompt={tr.shell.pickFirst} />
        {athlete && !arrows.length && (
          <Box title={fm.emptyTitle}>
            <ol className="flex list-decimal flex-col gap-2 ps-5">{fm.steps.map((x) => <li key={x}>{x}</li>)}</ol>
            <Button className="h-11 self-start px-5" onPress={() => onGo("clips")}><Icon name="clip" size={18} />{fm.toClips}</Button>
          </Box>
        )}
        {arrows.length > 0 && (
          <>
            <Box title={fm.headline}>
              {!rows.some((r) => r.spread != null || r.told) && !gap.length ? <p>{fill(fm.needMore, { need: ENOUGH })}</p> : (
                <ul className="flex list-none flex-col gap-3">
                  {loose.length > 0 && <li>{fm.looseLine}<ul className="mt-1 flex list-none flex-col gap-1">{loose.map((r) => <li key={r.key} className="flex justify-between gap-3"><b>{fm.names[r.key]}</b><bdi dir="ltr">±{figure(r.key, r.spread, fm).replace("+", "")}</bdi></li>)}</ul></li>}
                  {!loose.length && rows.some((r) => r.spread != null) && <li>{fm.allSteady}</li>}
                  {gap.map((g) => <li key={`g${g.key}`}><b>{fm.names[g.key]}</b> {fill(fm.goodFault, { good: "\u2066" + figure(g.key, g.good, fm) + "\u2069", fault: "\u2066" + figure(g.key, g.fault, fm) + "\u2069" })}</li>)}
                  {(moved.length > 0 || rows.some((r) => r.told)) && <li>{moved.length ? <>{fill(fm.since, { date: when(last) })} {moved.map((r) => fm.names[r.key]).join(lang === "ar" ? "، " : ", ")}</> : fill(fm.noChange, { date: when(last) })}</li>}
                </ul>
              )}
            </Box>
            {engines.length > 1 && (
              <Field label={fm.engine}>
                <Select value={engine} onChange={(e) => setEngine(e.target.value)}>{engines.map((k) => <option key={k} value={k}>{tr.lab.engines[k] || fm.engineOld} ({every.filter((a) => a.engine === k).length})</option>)}</Select>
                <small className="font-normal text-muted-foreground">{fm.engineHint}</small>
              </Field>
            )}
            {["draw", "time", "release"].map((g) => {
              const mine = rows.filter((r) => MEASURES.find((m) => m.key === r.key).group === g);
              return mine.length > 0 && <Box key={g} title={fm.groups[g]} className="!gap-1">{mine.map((r) => <Measure key={`${engine}${r.key}`} s={r} arrows={arrows} range={ranges[r.key]} here={here} onRange={setRange} when={when} fm={fm} onOpen={(id) => { setUi({ labClip: id }); onGo("review"); }} />)}</Box>;
            })}
            <p className="text-xs text-muted-foreground">{fm.legend} {fm.note}</p>
          </>
        )}
      </div>
    </div>
  );
}
