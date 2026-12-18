// Sending a plan: the document's options, and the archers who follow it.
import { fill } from "../fill.js";
import { useState } from "react";
import { getAthletes, getPlans } from "../storage";
import { saveHtmlFile } from "../scorecardFile";
import { getSettings } from "../storage";
import { compsIn, short, weekStart, weekEnd, dayFilled } from "../plan";
import Help from "../Help";
import Icon from "../icons";
import { Button } from "@/components/ui/button";
import { Box, Field, Select, Tick } from "../components/parts";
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
  return (<div className="grid items-start gap-6 lg:grid-cols-2">
    <Summary {...{ plan, year, pl, lang }} />
    <Followers {...{ plan, pl, lang, exercises, onSent, onArchers }} />
    <Box title={<span className="flex items-center justify-between gap-3">{pl.sendTitle}<Help text={pl.help.send} /></span>}>
      <p className="text-sm text-muted-foreground">{pl.sendIntro}</p>
      <Field label={pl.fromLabel}>
        <Select value={opt.from} onChange={(e) => setOpt({ ...opt, from: e.target.value })}>
          <option value="now">{pl.fromNow}</option><option value="all">{pl.fromAll}</option>
        </Select>
      </Field>
      <div>
        {["comps", "targets", "mix", "exercises", "goals", "notes", "shot"].map((k) => <Tick key={k} checked={opt[k]} onChange={() => setOpt({ ...opt, [k]: !opt[k] })}>{pl.include[k]}</Tick>)}
      </div>
      <Button variant="outline" className="h-11 self-start px-4" onPress={send} isDisabled={busy}><Icon name="download" size={18} />{busy ? pl.making : pl.send}</Button>
      {msg && <p className="font-semibold text-primary" role="status">{msg}</p>}
    </Box>
  </div>);
}

// What is about to be sent, read before choosing who gets it: totals, the phases in order, the competitions.
function Summary({ plan, year, pl, lang }) {
  const f = pl.flow, comps = compsIn(plan.comps, year).sort((a, b) => a.date.localeCompare(b.date));
  const runs = []; // consecutive weeks of one phase, as one row
  for (let w = 1; w <= 52; w++) {
    const k = plan.weeks?.[w], last = runs.at(-1);
    if (!k) continue;
    if (last?.k === k && last.to === w - 1) last.to = w; else runs.push({ k, from: w, to: w });
  }
  const arrows = Object.values(plan.targets || {}).reduce((n, t) => n + (+t?.arrows || 0), 0);
  const days = Object.entries(plan.days || {}).filter(([iso, d]) => iso.startsWith(`${year}-`) && dayFilled(d)).length;
  const weeks = runs.reduce((n, r) => n + r.to - r.from + 1, 0);
  const count = (n, one, many) => (n === 1 ? one : fill(many, { n }));
  const row = "flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border py-1 last:border-b-0";
  return (
    <Box title={pl.glance} className="lg:col-span-2">
      <p className="font-semibold">{[weeks ? count(weeks, f.weekOne, f.weeks) : f.notPlanned, arrows > 0 && fill(f.plannedOnly, { p: arrows }), days > 0 && count(days, f.trainingDay, f.trainingDays)].filter(Boolean).join(" · ")}</p>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {runs.length > 0 && <div>{runs.map((r) => <p key={r.from} className={row}><b>{pl.phases[r.k]}</b><span className="text-sm text-muted-foreground">{short(lang, weekStart(year, r.from))} – {short(lang, weekEnd(year, r.to))}</span></p>)}</div>}
        {comps.length > 0 && <div>{comps.map((c) => <p key={c.id} className={row}><b>{c.priority} · <bdi>{c.name}</bdi></b><span className="text-sm text-muted-foreground">{short(lang, c.date)}</span></p>)}</div>}
      </div>
    </Box>
  );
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
  const pill = "ms-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold";
  const tag = (a) => app(a) ? <span className={`${pill} bg-accent text-primary`}>{f.ownApp}</span>
    : !isAdult(a.dob) ? <span className={pill}>{f.minor}</span>
    : elsewhere[a.id] ? <span className={`${pill} text-destructive`}>{fill(f.elsewhere, { plan: elsewhere[a.id] })}</span>
    : <span className={pill}>{f.here}</span>;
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
    <Box title={f.title}>
      {!athletes.length && <p className="text-muted-foreground">{f.none}</p>}
      <div>
        {athletes.map((a) => (
          <label key={a.id} className="flex min-h-14 cursor-pointer flex-row items-center gap-3 border-b border-border py-1 last:border-b-0">
            <input type="checkbox" className="size-5 accent-black" checked={on.has(a.id)} onChange={() => { const n = new Set(on); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); setOn(n); setState(""); }} />
            <span className="grid size-9 place-items-center rounded-full bg-muted text-xs font-bold" aria-hidden="true">{a.name.split(/\s+/).map((w) => [...w][0]).slice(0, 2).join("").toUpperCase()}</span>
            <span className="flex min-w-0 flex-1 flex-wrap items-center"><b>{a.name}</b>{tag(a)}</span>
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{cloud ? f.whatTheySee : !configured ? pl.flow.cant.noCloud : pl.flow.cant.signIn}</p>
      <Button className="h-11 w-full text-base" onPress={save} isDisabled={state === "busy"}>{state === "busy" ? f.sending : sending.length ? fill(sending.length === 1 ? f.sendOne : f.sendN, { n: sending.length }) : f.save}</Button>
      <p className="text-sm font-semibold text-muted-foreground">{plan.sentAt ? fill(pl.flow.lastSent, { date: new Date(plan.sentAt).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }) }) : pl.flow.neverSent}</p>
      {state === "done" && <p className="font-semibold text-primary" role="status">{sending.length ? fill(f.sent, { n: sending.length }) : f.saved}</p>}
      {state && state !== "busy" && state !== "done" && <p className="font-semibold text-destructive" role="alert">{state}</p>}
    </Box>
  );
}
