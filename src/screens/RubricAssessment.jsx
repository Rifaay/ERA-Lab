import { useState } from "react";
import Icon from "../icons";
import { getAthletes, getAssessments, saveAssessment, uid } from "../storage";
import { useApp } from "../context";
import { isoDay } from "../stats";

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
      <h2>{r.title}</h2>
      <div className="card">
        <h3>{r.pickArcher}</h3>
        {athletes.map((a) => (
          <button key={a.id} className="picker-row" onClick={() => setSelectedId(a.id)}>
            <b>{a.name}</b>
            <small>{tr.archer.stage.replace("{n}", Number(a.stage || 0) + 1)} · {a.discipline === "barebow" ? tr.profile.barebow : tr.profile.recurve}</small>
          </button>
        ))}
        {!athletes.length && <p>{tr.shell.noArchers}</p>}
      </div>
    </div>
  );

  const domains = Object.keys(DOMAIN_MAP[discipline]);
  const elements = DOMAIN_MAP[discipline][tab] || [];

  return (
    <div className="screen">
      <h2>{r.title}</h2>

      <div className="card">
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
          <label style={{ margin: 0 }}>{r.date}
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: "auto" }} />
          </label>
          {overallAvg() && <span className="badge lime">Avg: {overallAvg()}</span>}
        </div>

        {/* Domain tabs */}
        <div className="tabs">
          {domains.map((d) => {
            const avg = domainAvg(d);
            return (
              <button key={d} className={`tab ${tab === d ? "active" : ""}`} onClick={() => setTab(d)}>
                {r.domains[d]} {avg && <span style={{ opacity: .7 }}>({avg})</span>}
              </button>
            );
          })}
        </div>

        {/* One skill at a time: dots show where you are, Next goes on, the last one saves */}
        {(() => {
          const el = elements[step], key = `${tab}__${el}`, cur = scores[key] || 0;
          const label = (tab === "technical" ? tr.rubric[discipline === "barebow" ? "bareboweElements" : "recurveElements"] : tr.rubric.elements[tab])?.[step] ?? el;
          const lastDomain = tab === domains[domains.length - 1], last = step === elements.length - 1, final = last && lastDomain;
          const next = () => { if (!last) setStep(step + 1); else if (!lastDomain) setTab(domains[domains.indexOf(tab) + 1]); };
          return (
            <div className="rubric-step">
              <div className="rubric-dots" role="group" aria-label={`${step + 1} / ${elements.length}`}>
                {elements.map((e, n) => (
                  <button key={e} type="button" className={`${n === step ? "on" : ""} ${scores[`${tab}__${e}`] ? "done" : ""}`} aria-label={`${n + 1}`} aria-current={n === step ? "step" : undefined} onClick={() => setStep(n)} />
                ))}
              </div>
              <h3 className="rubric-skill">{label}</h3>
              <div className="rubric-score big">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" className={`score-btn ${cur === n ? "selected" : ""}`} aria-pressed={cur === n} onClick={() => setScore(key, n)}>{n}</button>
                ))}
              </div>
              <div className="btn-row rubric-nav">
                <button type="button" className="btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}><Icon name={lang === "ar" ? "next" : "prev"} size={18} />{tr.range.ov.back}</button>
                {final
                  ? <button type="button" className="btn-primary" onClick={handleSave}>{r.save}</button>
                  : <button type="button" className="btn-primary" onClick={next}>{tr.common.next}<Icon name={lang === "ar" ? "prev" : "next"} size={18} /></button>}
              </div>
            </div>
          );
        })()}

        {saved && <p className="success-msg">{r.saved}</p>}
      </div>

      {/* History */}
      {history.length > 0 && (
        <>
          <h3 style={{ color: "var(--txm)", marginTop: 4, marginBottom: 8 }}>{r.history}</h3>
          {history.map((a) => {
            const vals = Object.values(a.scores || {}).filter(Boolean);
            const avg = vals.length ? (vals.reduce((x, y) => x + y, 0) / vals.length).toFixed(2) : "—";
            return (
              <div key={a.id} className="card" style={{ padding: "8px 12px", marginBottom: 6 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className="badge gray">{a.date}</span>
                  <span className="badge lime">{r.average}: {avg}</span>
                  <span className="badge blue">{a.discipline === "barebow" ? "BB" : "RC"}</span>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
