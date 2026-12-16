// Sending a plan: the document's options, and the archers who follow it.
import { fill } from "../fill.js";
import { useState } from "react";
import { getAthletes, getPlans } from "../storage";
import { saveHtmlFile } from "../scorecardFile";
import { getSettings } from "../storage";
import Help from "../Help";
import Icon from "../icons";
import { configured, signedIn, isAdult } from "../sync";
import { isLinked, sharePlan, unsharePlan } from "../archer";

export function SendView({ plan, year, pl, lang, goals, exercises, shot, ramadan, nowWeek, onSent, onArchers }) {
  const athlete = { name: plan.name }; // the PDF is titled with the plan
  const [opt, setOpt] = useState({ from: "now", comps: true, targets: true, mix: true, exercises: true, goals: true, notes: true, shot: false });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true); setMsg("");
    try {
      const [{ planPdf }, { default: fonts }] = await Promise.all([import("../planPdf"), import("../pdfFonts")]); // loaded only now
      const first = opt.from === "now" && nowWeek >= 1 && nowWeek <= 52 ? nowWeek : 1;
      const pdf = planPdf({ plan, year, first, opt, pl, lang, athlete, goals, exercises, shot, ramadan, fonts, coach: getSettings().coachName || "" });
      await saveHtmlFile(`${pl.fileName} ${plan.name}.pdf`, pdf, "application/pdf");
      setMsg(pl.sent);
    } catch (e) {
      console.warn("PDF failed", e);
      setMsg(location.protocol === "file:" ? pl.pdfOffline : pl.pdfFailed);
    }
    setBusy(false);
  };
  return (<div className="pz-sendview">
    <Followers {...{ plan, pl, lang, exercises, onSent, onArchers }} />
    <div className="card form">
      <div className="card-header"><div className="card-title">{pl.sendTitle}</div><Help text={pl.help.send} /></div>
      <p className="muted">{pl.sendIntro}</p>
      <label>{pl.fromLabel}
        <select value={opt.from} onChange={(e) => setOpt({ ...opt, from: e.target.value })}>
          <option value="now">{pl.fromNow}</option><option value="all">{pl.fromAll}</option>
        </select>
      </label>
      <div className="pz-include">
        {["comps", "targets", "mix", "exercises", "goals", "notes", "shot"].map((k) => (
          <label key={k} className="pz-check"><input type="checkbox" checked={opt[k]} onChange={() => setOpt({ ...opt, [k]: !opt[k] })} />{pl.include[k]}</label>
        ))}
      </div>
      <button className="btn-ghost" style={{ alignSelf: "flex-start" }} onClick={send} disabled={busy}><Icon name="download" size={18} />{busy ? pl.making : pl.send}</button>
      {msg && <p className="success-msg" role="status">{msg}</p>}
    </div>
  </div>);
}

// Who follows the plan: tick the archers. Saving sends it to every ticked archer with their own app (adults with a
// linked phone); archers ticked off lose that season's copy. Under-18s and archers without the app follow it on the
// coach's phone. Ticking an archer on another plan of the season moves them here.
function Followers({ plan, pl, lang, exercises, onSent, onArchers }) {
  const f = pl.followers, athletes = getAthletes();
  const [on, setOn] = useState(() => new Set(plan.archers));
  const [state, setState] = useState(""); // "" | busy | done | error text
  const elsewhere = Object.fromEntries(getPlans().filter((p) => p.year === plan.year && p.id !== plan.id).flatMap((p) => p.archers.map((a) => [a, p.name])));
  const cloud = configured && signedIn();
  const app = (a) => cloud && isAdult(a.dob) && isLinked(a.id);
  const ticked = athletes.filter((a) => on.has(a.id)), sending = ticked.filter(app);
  const tag = (a) => app(a) ? <span className="pz-tag app">{f.ownApp}</span>
    : !isAdult(a.dob) ? <span className="pz-tag">{f.minor}</span>
    : elsewhere[a.id] ? <span className="pz-tag move">{fill(f.elsewhere, { plan: elsewhere[a.id] })}</span>
    : <span className="pz-tag">{f.here}</span>;
  const save = async () => {
    const before = new Set(plan.archers), dropped = athletes.filter((a) => before.has(a.id) && !on.has(a.id) && app(a));
    onArchers([...on]);
    if (!sending.length && !dropped.length) { setState("done"); return; }
    setState("busy");
    try {
      for (const a of dropped) await unsharePlan(a.id, plan.year);
      for (const a of sending) await sharePlan({ ...plan, archers: [...on] }, a, exercises);
      setState("done"); if (sending.length) onSent?.(new Date().toISOString());
    } catch (e) { setState(navigator.onLine === false || e instanceof TypeError ? pl.app.offline : e.message); }
  };
  return (
    <div className="card form pz-followers">
      <div className="card-title">{f.title}</div>
      {!athletes.length && <p className="muted">{f.none}</p>}
      <div className="pz-list">
        {athletes.map((a) => (
          <label key={a.id} className="pz-arch">
            <input type="checkbox" checked={on.has(a.id)} onChange={() => { const n = new Set(on); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); setOn(n); setState(""); }} />
            <span className="pz-av" aria-hidden="true">{a.name.split(/\s+/).map((w) => [...w][0]).slice(0, 2).join("").toUpperCase()}</span>
            <span className="pz-arch-text"><b>{a.name}</b>{tag(a)}</span>
          </label>
        ))}
      </div>
      <p className="muted">{cloud ? f.whatTheySee : !configured ? pl.flow.cant.noCloud : pl.flow.cant.signIn}</p>
      <button className="btn-primary" onClick={save} disabled={state === "busy"}>{state === "busy" ? f.sending : sending.length ? fill(sending.length === 1 ? f.sendOne : f.sendN, { n: sending.length }) : f.save}</button>
      <p className="muted"><b>{plan.sentAt ? fill(pl.flow.lastSent, { date: new Date(plan.sentAt).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }) }) : pl.flow.neverSent}</b></p>
      {state === "done" && <p className="success-msg" role="status">{sending.length ? fill(f.sent, { n: sending.length }) : f.saved}</p>}
      {state && state !== "busy" && state !== "done" && <p className="error-msg" role="alert">{state}</p>}
    </div>
  );
}
