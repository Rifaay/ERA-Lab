import { useState } from "react";
import Icon from "../icons";
import { getAthletes, getAssessments, saveAssessment, uid } from "../storage";
import { useApp } from "../context";
import { isoDay } from "../stats";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Badge, Field, Input, RowButton } from "../components/parts";

const DOMAIN_MAP = {
  recurve: {
    technical:   ["Stance", "Hook", "Grip", "Set-up", "Draw", "Anchor", "Transfer / Hold", "Aim", "Release", "Follow-through"],
    physical:    ["Core stability", "Draw weight capacity", "Shoulder endurance", "Fitness level"],
    mental:      ["Focus / concentration", "Pre-shot routine", "Competition nerves", "Resilience"],
    competition: ["Strategy", "Score management", "Pressure performance", "Adaptability"],
  },
  barebow: {
    technical:   ["Stance", "Hook", "Grip", "Set-up", "Draw", "Anchor", "Transfer / Hold", "Aim", "Release", "Follow-through", "String Walking", "Face Walking", "Barebow Aiming System"],
    physical:    ["Core stability", "Draw weight capacity", "Shoulder endurance", "Fitness level"],
    mental:      ["Focus / concentration", "Pre-shot routine", "Competition nerves", "Resilience"],
    competition: ["Strategy", "Score management", "Pressure performance", "Adaptability"],
  },
};


export default function RubricAssessment({ tr, lang, selectedId }) {
  const r = tr.rubric;
  const { setSelectedId } = useApp();
  const athletes = getAthletes();
  const athlete = athletes.find((a) => a.id === selectedId) || null;
  const discipline = athlete?.discipline || "recurve";

  const [tab, setTabNow] = useState("technical");
  const [step, setStep] = useState(0); // the one skill on screen, within the domain
  const [date, setDate] = useState(isoDay(new Date()));
  const [scores, setScores] = useState({});
  const [saved, setSaved] = useState(false);
  const [history, setHistory] = useState(() => getAssessments().filter((a) => a.athleteId === selectedId).reverse().slice(0, 5));

  const setTab = (d) => { setTabNow(d); setStep(0); };
  const setScore = (key, val) => setScores((s) => ({ ...s, [key]: val }));

  const domainAvg = (domain) => {
    const els = DOMAIN_MAP[discipline][domain] || [];
    const vals = els.map((e) => scores[`${domain}__${e}`]).filter(Boolean);
    return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : null;
  };

  const overallAvg = () => {
    const all = Object.values(scores).filter(Boolean);
    return all.length ? (all.reduce((a, b) => a + b, 0) / all.length).toFixed(2) : null;
  };

  const handleSave = () => {
    if (saved) return; // a double tap must not create two assessments
    saveAssessment({ id: uid(), athleteId: selectedId, date, scores, discipline });
    setHistory(getAssessments().filter((a) => a.athleteId === selectedId).reverse().slice(0, 5));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  // No archer chosen yet: list everyone with a profile so the coach picks who to assess here.
  if (!athlete) return (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
        <h2 className="mb-0">{r.title}</h2>
        <Box title={r.pickArcher}>
          {athletes.map((a) => (
            <RowButton key={a.id} onPress={() => setSelectedId(a.id)}>
              <span className="flex min-w-0 flex-col"><b>{a.name}</b>
                <small className="text-muted-foreground">{tr.archer.stage.replace("{n}", Number(a.stage || 0) + 1)} · {a.discipline === "barebow" ? tr.profile.barebow : tr.profile.recurve}</small></span>
            </RowButton>
          ))}
          {!athletes.length && <p>{tr.shell.noArchers}</p>}
        </Box>
      </div>
    </div>
  );

  const domains = Object.keys(DOMAIN_MAP[discipline]);
  const elements = DOMAIN_MAP[discipline][tab] || [];

  return (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      <h2 className="mb-0">{r.title}</h2>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Box>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label={r.date} className="max-w-56"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          {overallAvg() && <Badge tone="blue">Avg: {overallAvg()}</Badge>}
        </div>

        <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[tab]} onSelectionChange={(k) => setTab([...k][0])} aria-label={r.title} spacing={1} className="grid w-full grid-cols-2 rounded-xl bg-muted p-1.5 sm:grid-cols-4">
          {domains.map((d) => {
            const avg = domainAvg(d);
            return <ToggleGroupItem key={d} id={d} className="h-11 min-w-0 flex-1 px-2 font-semibold data-selected:!bg-black data-selected:!text-white">{r.domains[d]}{avg && <span className="opacity-70"> ({avg})</span>}</ToggleGroupItem>;
          })}
        </ToggleGroup>

        {/* One skill at a time: dots show where you are, Next goes on, the last one saves */}
        {(() => {
          const el = elements[step], key = `${tab}__${el}`, cur = scores[key] || 0;
          const label = (tab === "technical" ? tr.rubric[discipline === "barebow" ? "bareboweElements" : "recurveElements"] : tr.rubric.elements[tab])?.[step] ?? el;
          const lastDomain = tab === domains[domains.length - 1], last = step === elements.length - 1, final = last && lastDomain;
          const next = () => { if (!last) setStep(step + 1); else if (!lastDomain) setTab(domains[domains.indexOf(tab) + 1]); };
          return (
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap justify-center gap-1" role="group" aria-label={`${step + 1} / ${elements.length}`} dir="ltr">
                {elements.map((e, n) => (
                  <Button key={e} variant="ghost" className="size-11 p-0" aria-label={`${n + 1}`} aria-current={n === step ? "step" : undefined} onPress={() => setStep(n)}>
                    <span className={`size-3 rounded-full border-2 border-black ${scores[`${tab}__${e}`] ? "bg-black" : ""} ${n === step ? "ring-2 ring-primary ring-offset-2" : ""}`} />
                  </Button>
                ))}
              </div>
              <h3 className="mb-0 text-center text-3xl">{label}</h3>
              <ToggleGroup selectionMode="single" selectedKeys={cur ? [String(cur)] : []} onSelectionChange={(k) => { const v = [...k][0]; if (v) setScore(key, +v); }} aria-label={label} spacing={2} className="grid w-full grid-cols-5" dir="ltr">
                {[1, 2, 3, 4, 5].map((n) => <ToggleGroupItem key={n} id={String(n)} variant="outline" className="h-16 text-2xl font-bold data-selected:!border-black data-selected:!bg-black data-selected:!text-white">{n}</ToggleGroupItem>)}
              </ToggleGroup>
              <div className="grid grid-cols-[1fr_2fr] gap-3">
                <Button variant="outline" className="h-11" isDisabled={step === 0} onPress={() => setStep(step - 1)}><Icon name={lang === "ar" ? "next" : "prev"} size={18} />{tr.range.ov.back}</Button>
                {final
                  ? <Button className="h-11" onPress={handleSave}>{r.save}</Button>
                  : <Button className="h-11" onPress={next}>{tr.common.next}<Icon name={lang === "ar" ? "prev" : "next"} size={18} /></Button>}
              </div>
            </div>
          );
        })()}

        {saved && <p className="font-semibold text-primary" role="status">{r.saved}</p>}
      </Box>

      {history.length > 0 && (
        <Box title={r.history}>
          {history.map((a) => {
            const vals = Object.values(a.scores || {}).filter(Boolean);
            const avg = vals.length ? (vals.reduce((x, y) => x + y, 0) / vals.length).toFixed(2) : "—";
            return (
              <div key={a.id} className="flex flex-wrap items-center gap-2 border-b border-border pb-3 last:border-b-0 last:pb-0">
                <Badge>{a.date}</Badge>
                <Badge tone="blue">{r.average}: {avg}</Badge>
                <Badge tone="dark">{a.discipline === "barebow" ? "BB" : "RC"}</Badge>
              </div>
            );
          })}
        </Box>
      )}
      </div>
      </div>
    </div>
  );
}
