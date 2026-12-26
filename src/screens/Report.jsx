import { useEffect, useMemo, useState } from "react";
import { listSnaps, deleteClip, hasClipStore } from "../clipStore";
import { createPortal } from "react-dom";
import { getAthletes, getSessions, getReviews, getAssessments, getGoals, getProgressLogs, getSettings, calcWACategory } from "../storage";
import { periodOf, shiftPeriod, isoDay } from "../stats";
import { reportData } from "../report";
import { waName } from "../ui";
import { useApp } from "../context";
import ArcherSelect from "../ArcherSelect";
import ReportDoc from "./ReportDoc";
import Icon from "../icons";
import "./report.css";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Chip, Field, Fold, Input } from "../components/parts";

const KINDS = ["week", "month", "year", "custom", "all"];
const SECTIONS = ["points", "map", "progress", "technique", "video", "equipment", "goals", "sessions"];

// The archer report: choose the archer, the period and the sections; the page below is the report itself.
// Save as PDF prints only that page (A4), never the app around it.
export default function Report({ tr, lang, selectedId }) {
  const rp = tr.rp;
  const { setSelectedId } = useApp();
  const athletes = getAthletes();
  const athlete = athletes.find((a) => a.id === selectedId);
  const sessions = useMemo(() => getSessions().filter((x) => x.athleteId === selectedId), [selectedId]);
  const today = isoDay(new Date());
  const latest = sessions.map((x) => x.date).sort().at(-1) || today;
  const first = sessions.map((x) => x.date).sort()[0] || today;

  const [kind, setKind] = useState("month");
  const [anchor, setAnchor] = useState(latest);
  const [custom, setCustom] = useState({ from: first, to: latest });
  const [show, setShow] = useState(SECTIONS);

  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const date = (iso, o = { day: "numeric", month: "short", year: "numeric" }) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale, o); };
  const base = kind === "custom" ? { kind, ...custom } : periodOf(kind, kind === "all" ? today : anchor, { first });
  const label = kind === "month" ? date(base.from, { month: "long", year: "numeric" }) : kind === "year" ? base.from.slice(0, 4) : `${date(base.from)} – ${date(base.to)}`;
  const period = { ...base, label };
  const valid = period.from <= period.to;
  const d = useMemo(() => athlete && valid && reportData(period, { athlete, sessions, reviews: getReviews(), assessments: getAssessments(), goals: getGoals(), logs: getProgressLogs() }),
    [athlete, period.from, period.to, sessions]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (dir) => {
    const q = shiftPeriod(base, dir, { first });
    if (!q) return;
    if (kind === "custom") setCustom({ from: q.from, to: q.to }); else setAnchor(q.from);
  };
  const print = () => {
    const title = document.title;
    document.title = `ERA Lab report ${athlete.name} ${period.from} ${period.to}`; // the PDF's suggested file name
    document.documentElement.classList.add("rd-printing");
    const done = () => { document.documentElement.classList.remove("rd-printing"); document.title = title; window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
  };
  // Snapshots the coach added from the labeller, taken in this period. They live on this device only.
  const [snaps, setSnaps] = useState([]);
  const [snapTick, setSnapTick] = useState(0);
  useEffect(() => {
    if (!athlete || !hasClipStore()) return;
    let live = true, urls = [];
    listSnaps(athlete.id).then((all) => {
      if (!live) return;
      const inside = all.filter((x) => x.inReport && isoDay(new Date(x.takenAt)) >= period.from && isoDay(new Date(x.takenAt)) <= period.to).sort((a, b) => a.takenAt - b.takenAt);
      urls = inside.map((x) => URL.createObjectURL(x.blob));
      setSnaps(inside.map((x, i) => ({ id: x.id, url: urls[i], takenAt: x.takenAt })));
    }).catch(() => setSnaps([]));
    return () => { live = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [athlete?.id, period.from, period.to, snapTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const removeSnap = async (id) => { if (window.confirm(rp.snapRemove)) { await deleteClip(id); setSnapTick((n) => n + 1); } };
  const toggle = (k) => setShow(show.includes(k) ? show.filter((x) => x !== k) : [...show, k]);
  const doc = d && <ReportDoc d={d} athlete={athlete} tr={tr} lang={lang} show={show} coach={getSettings().coachName} snaps={snaps} onRemoveSnap={removeSnap}
    waCategory={waName(calcWACategory(athlete), tr.profile.wa)} />;

  return (
    <div className="screen rp">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      <h2 className="mb-0">{rp.title}</h2>
      <ArcherSelect tr={tr} athletes={athletes} selectedId={selectedId} onPick={setSelectedId} prompt={rp.pick} />

      {athlete && (
        <>
          <Box>
            <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[kind]} onSelectionChange={(k) => setKind([...k][0])} aria-label={tr.stats.periodLabel} spacing={1} className="w-full flex-wrap rounded-xl bg-muted p-1.5">
              {KINDS.map((k) => <ToggleGroupItem key={k} id={k} className="h-11 min-w-0 flex-1 px-2 font-semibold data-selected:!bg-foreground data-selected:!text-background">{rp.kinds[k]}</ToggleGroupItem>)}
            </ToggleGroup>
            {kind === "custom" ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label={rp.from}><Input type="date" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} /></Field>
                <Field label={rp.to}><Input type="date" value={custom.to} min={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} /></Field>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <Button variant="outline" className="size-11" onPress={() => step(-1)} isDisabled={kind === "all"} aria-label={tr.stats.prev}><Icon name="prev" /></Button>
                <h3 className="mb-0 min-w-0 flex-1 text-center">{label}</h3>
                <Button variant="outline" className="size-11" onPress={() => step(1)} isDisabled={kind === "all" || period.to >= today} aria-label={tr.stats.next}><Icon name="next" /></Button>
              </div>
            )}
            <Fold title={`${rp.include} · ${show.length}`}>
              <div className="flex flex-wrap gap-2" role="group" aria-label={rp.include}>
                {SECTIONS.map((k) => <Chip key={k} isSelected={show.includes(k)} onChange={() => toggle(k)}>{show.includes(k) && <Icon name="check" size={14} />}{rp.sections[k]}</Chip>)}
              </div>
            </Fold>
            <Button className="h-11 w-full gap-2 text-base font-bold" onPress={print} isDisabled={!d}><Icon name="download" size={20} />{rp.save}</Button>
            <p className="text-xs text-muted-foreground">{rp.saveHint}</p>
          </Box>

          {!valid ? <p className="text-muted-foreground">{rp.badRange}</p> : <div className="rp-paper" key={`${period.from}|${period.to}`}>{doc}</div>}
          {doc && createPortal(<div className="rd-print-root">{doc}</div>, document.body)}
        </>
      )}
      </div>
    </div>
  );
}
