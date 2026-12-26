// The match parts of the app: choosing the match, the score bar over the target, and the result table.
import { fill } from "./fill.js";
import { useState } from "react";
import { ROUNDS, LEVELS, PRESETS, ENOUGH, PER, poolOf, points, status, suggestLevel, matchStats } from "./match";
import { arrowsOf } from "./stats";
import { currentGear } from "./gear";
import { getAthletes, getSessions } from "./storage";
import { scoreKeys, scoreValue, innerTenFor, faceOf } from "./range";
import { Button } from "@/components/ui/button";
import { Box, Chip, Field, Group, Input, Select } from "./components/parts";

const total = (e) => (e?.arrows || []).reduce((t, a) => t + scoreValue(a.score), 0);

function Chips({ label, options, value, onChange }) {
  return (
    <Group label={label}>
      <div className="flex flex-wrap gap-2">
        {options.map(([k, text]) => <Chip key={k} isSelected={value === k} onChange={() => onChange(k)} className="flex-1 justify-center rounded-lg">{text}</Chip>)}
      </div>
    </Group>
  );
}

const others = (athlete) => getAthletes().filter((a) => a.id !== athlete.id);
const personName = (x) => x.name || (x.opponent_id && getAthletes().find((a) => a.id === x.opponent_id)?.name) || "";

// What the setup chose, with the defaults filled in: the format from the archer's bow, the setting from past matches.
// eslint-disable-next-line react-refresh/only-export-components
export const matchChoice = (athlete, setup) => {
  const sessions = getSessions();
  const pool = poolOf(arrowsOf(sessions.filter((x) => x.athleteId === athlete.id)), setup.face, Math.round(+setup.distance) || 70);
  const next = suggestLevel(sessions, athlete.id);
  return {
    format: setup.mFormat || (currentGear(athlete.id)?.bowType === "compound" ? "total" : "set"), opponent: setup.mOpp || "cpu",
    name: setup.mName || "", opponentId: others(athlete).some((a) => a.id === setup.mOppId) ? setup.mOppId : "", round: setup.mRound || "", event: setup.mEvent || "",
    level: setup.mLevel || next.level, stepped: !setup.mLevel && next.stepped, preset: setup.mPreset || "national", pool,
  };
};

export function MatchSetup({ tr, athlete, setup, set }) {
  const m = tr.match, c = matchChoice(athlete, setup), own = c.pool.length >= ENOUGH, mates = others(athlete);
  return (
    <Box>
        <Chips label={m.scoring} value={c.format} onChange={(v) => set("mFormat", v)} options={[["set", m.sets], ["total", m.totals]]} />
        <Chips label={m.opponent} value={c.opponent} onChange={(v) => set("mOpp", v)} options={[["cpu", m.cpu], ["person", m.person]]} />
        {c.opponent === "person" ? <>
          {mates.length > 0 && <Field label={m.who}><Select value={c.opponentId} onChange={(e) => set("mOppId", e.target.value)}><option value="">{m.someone}</option>{mates.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>}
          {!c.opponentId && <Field label={m.name}><Input value={c.name} maxLength={80} onChange={(e) => set("mName", e.target.value)} /></Field>}
        </>
          : own ? (
            <div className="flex flex-col gap-2">
              <Chips label={m.setting} value={c.level} onChange={(v) => set("mLevel", v)} options={LEVELS.map((k) => [k, m.levels[k]])} />
              <p className="text-sm text-muted-foreground">{fill(m.fromYours, { n: c.pool.length })}{c.stepped && ` ${fill(m.stepped, { level: m.levels[c.level] })}`}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Chips label={m.level} value={c.preset} onChange={(v) => set("mPreset", v)} options={Object.keys(PRESETS).map((k) => [k, m.presets[k]])} />
              <p className="text-sm text-muted-foreground">{fill(m.fewArrows, { n: c.pool.length, need: ENOUGH })}</p>
            </div>
          )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={m.round}><Select value={c.round} onChange={(e) => set("mRound", e.target.value)}><option value="">–</option>{ROUNDS.map((k) => <option key={k} value={k}>{m.rounds[k] || k}</option>)}</Select></Field>
          <Field label={m.event}><Input value={c.event} maxLength={120} onChange={(e) => set("mEvent", e.target.value)} /></Field>
        </div>
    </Box>
  );
}

// Over the target: the set points, and the one thing to do next (finish the set, settle the shoot-off, or save).
export function MatchBar({ tr, s, onFinish, onShootOff, onSave }) {
  const m = tr.match, match = s.match, now = status(s), p = points(s), end = s.ends.at(-1);
  const [theirs, setTheirs] = useState("");
  const [ask, setAsk] = useState(false); // a tie that only the distance to the centre can settle
  const ready = now === "play" && end.arrows.length >= PER, soReady = now === "so" && end.arrows.length > 0;
  const person = match.opponent === "person";
  const them = person ? personName(match) || m.them : match.level ? m.levels[match.level] : m.presets[match.preset];
  const settle = (closer) => { const out = onShootOff({ theirs, closer }); setAsk(out === "ask"); if (out !== "ask") setTheirs(""); };
  return (
    <div className="mt-bar">
      <div className="mt-score" role="status">
        <div><b>{p.me}</b><span>{m.you}</span></div>
        <small>{match.format === "set" ? m.setPoints : m.total}{match.opponent === "cpu" && <em>{m.practice}</em>}</small>
        <div><b>{p.them}</b><span>{them}</span></div>
      </div>
      {match.done > 0 && (
        <ol className="mt-sets">{match.opp.map((o, i) => <li key={i}><i>{i + 1}</i><b>{total(s.ends[i])}–{o.total}</b></li>)}</ol>
      )}
      {match.shootoff && <p className="muted">{fill(m.soLine, { a: match.shootoff.mine, b: match.shootoff.theirs })}</p>}
      {now === "so" && !soReady && <p className="mt-msg">{m.shootOff}</p>}
      {ready && (
        <form className="mt-next" onSubmit={(e) => { e.preventDefault(); onFinish(theirs); setTheirs(""); }}>
          {person && <Input aria-label={m.theirSet} placeholder="0–30" type="number" inputMode="numeric" min="0" max="30" required value={theirs} onChange={(e) => setTheirs(e.target.value)} />}
          <Button type="submit" className="h-11">{person ? m.finishSet : m.reveal}</Button>
        </form>
      )}
      {soReady && !ask && (
        <form className="mt-next" onSubmit={(e) => { e.preventDefault(); settle(); }}>
          {person && <Select aria-label={m.theirArrow} required value={theirs} onChange={(e) => setTheirs(e.target.value)}><option value="">{them}</option>{scoreKeys(faceOf(s, end), innerTenFor(s, faceOf(s, end))).map((k) => <option key={k} value={k}>{k}</option>)}</Select>}
          <Button type="submit" className="h-11">{m.settle}</Button>
        </form>
      )}
      {ask && (
        <div className="mt-next">
          <p>{m.closer}</p>
          <div className="flex gap-3"><Button className="h-11 flex-1" onPress={() => settle("me")}>{m.you}</Button><Button variant="outline" className="h-11 flex-1" onPress={() => settle("them")}>{them}</Button></div>
        </div>
      )}
      {(now === "won" || now === "lost") && (
        <div className="mt-next"><p className="mt-msg">{now === "won" ? m.won : m.lost}</p><Button className="h-11" onPress={onSave}>{m.save}</Button></div>
      )}
    </div>
  );
}

// The match in the session overview and its PDF: who, what, the result and each set.
export function MatchResult({ tr, s }) {
  const m = tr.match, match = s.match, p = points(s);
  const them = match.opponent === "person" ? personName(match) || m.them : `${m.cpu} · ${match.level ? m.levels[match.level] : m.presets[match.preset]}`;
  return (
    <section className="so-block">
      <h3>{match.result === "won" ? m.won : match.result === "lost" ? m.lost : m.unfinished} <span>{p.me}–{p.them}</span></h3>
      <p className="muted">{[match.opponent === "cpu" && m.practice, them, m.rounds[match.round] || match.round, match.event, match.shootoff && fill(m.soLine, { a: match.shootoff.mine, b: match.shootoff.theirs })].filter(Boolean).join(" · ")}</p>
      {match.done > 0 && <ol className="mt-sets">{match.opp.map((o, i) => <li key={i}><i>{i + 1}</i><b>{total(s.ends[i])}–{o.total}</b></li>)}</ol>}
    </section>
  );
}

const f2 = (v) => (v == null ? "–" : v.toFixed(2));
const shortDay = (iso, lang) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }); };
const opponentName = (m, x) => personName(x) || (x.level ? `${m.cpu} · ${m.levels[x.level]}` : x.preset ? `${m.cpu} · ${m.presets[x.preset]}` : m.them);
const findingLine = (m, f) => f.kind === "so" ? fill(m.fSo, { won: f.won, n: f.n })
  : f.kind === "first" ? fill(m.fFirst, { first: f.first.toFixed(2), later: f.later.toFixed(2) })
    : fill(f.kind === "below" ? m.fBelow : m.fAbove, { v: f.v.toFixed(2) });

// Stats: the record of the period's matches, real and practice apart. Nothing is drawn when there were none.
export function MatchStats({ tr, lang, sessions }) {
  const m = tr.match, all = matchStats(sessions);
  const [pick, setPick] = useState(null);
  if (!all.real && !all.practice) return null;
  const kind = pick && all[pick] ? pick : all.real ? "real" : "practice", d = all[kind];
  const bars = [[m.training, all.training], [m.matches, d.avg], [m.firstSet, d.first], [m.deciding, d.deciding]];
  return (
    <section className="card span">
      <div className="card-title">{m.matches}</div>
      {all.real && all.practice && (
        <div className="seg" role="radiogroup" aria-label={m.matches}>
          {[["real", m.real], ["practice", m.practiceMany]].map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? "active" : ""} onClick={() => setPick(k)}>{label}</button>)}
        </div>
      )}
      <div className="mt-hero">
        <div><b>{d.won}–{d.lost}</b><span>{m.wonLost}</span></div>
        <div><b>{d.setShare == null ? "–" : `${Math.round(d.setShare * 100)}%`}</b><span>{m.setShare}</span></div>
        <div><b>{d.soShot ? `${d.soWon}/${d.soShot}` : "–"}</b><span>{m.soWon}</span></div>
      </div>
      <p className="st-note">{m.perArrow}</p>
      {bars.map(([label, v]) => v != null && (
        <div className="mt-vs" key={label}><span>{label}</span><i><em style={{ width: `${Math.max(0, Math.min(100, ((v - 6) / 4) * 100))}%` }} /></i><b>{f2(v)}</b></div>
      ))}
      {d.findings.length > 0 && <ul className="mt-find">{d.findings.map((f) => <li key={f.kind}>{findingLine(m, f)}</li>)}</ul>}
      <ul className="mt-list">
        {d.matches.slice(0, 10).map((x) => (
          <li key={x.id}>
            <i className={x.result || ""}>{x.result === "won" ? m.w : x.result === "lost" ? m.l : "–"}</i>
            <span>{opponentName(m, x)}<small>{[m.rounds[x.round] || x.round, x.event, shortDay(x.date, lang)].filter(Boolean).join(" · ")}</small></span>
            <b>{x.me}–{x.them}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

// The report's competition page: real matches as a table, practice matches as one line.
export function MatchReport({ tr, lang, sessions }) {
  const m = tr.match, { training, real, practice } = matchStats(sessions);
  if (!real && !practice) return null;
  return (
    <section className="rd-sec">
      <h2>{m.competition}</h2>
      {real && <>
        <p>{fill(m.record, { won: real.won, lost: real.lost })}{real.setShare != null && ` · ${Math.round(real.setShare * 100)}% ${m.setShare}`} · {m.matches} {f2(real.avg)} · {m.training} {f2(training)}</p>
        {real.findings.map((f) => <p key={f.kind}>{findingLine(m, f)}</p>)}
        <table className="rd-table">
          <thead><tr><th>{tr.session.date}</th><th>{m.opponent}</th><th>{m.round}</th><th className="n">{m.result}</th></tr></thead>
          <tbody>{real.matches.map((x) => <tr key={x.id}><td>{shortDay(x.date, lang)}</td><td>{opponentName(m, x)}</td><td>{[m.rounds[x.round] || x.round, x.event].filter(Boolean).join(" · ")}</td><td className="n">{x.result === "won" ? m.w : x.result === "lost" ? m.l : "–"} {x.me}–{x.them}</td></tr>)}</tbody>
        </table>
      </>}
      {practice && <p className="rd-note">{m.practiceMany}: {fill(m.record, { won: practice.won, lost: practice.lost })} · {f2(practice.avg)}</p>}
    </section>
  );
}
