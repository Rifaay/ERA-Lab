import { fill } from "./fill.js";
import { useEffect, useRef, useState } from "react";
import { cleanName, USERNAME_RE, myUsername, setUsername, findPeople, myRequests, answerLink, withdrawRequest, problem } from "./people";
import { getAthletes, saveAthlete, calcAgeBand, uid } from "./storage";
import { isLinked, canInvite, saveLink, refreshInvites } from "./archer";


// Picking a username: first thing after the account exists, and again for accounts made before usernames.
export function UsernamePrompt({ tr, initial = "", note = "", onDone, onLater }) {
  const p = tr.people;
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(note);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { const n = await setUsername(name); if (n) onDone(n); else setErr(p.taken); }
    catch (x) { setErr(problem(x, p)); }
    setBusy(false);
  };
  return (
    <main className="welcome" dir={tr.dir} lang={tr.lang}>
      <div className="welcome-body">
        <h1>{p.promptTitle}</h1>
        <p className="muted">{p.promptIntro}</p>
        <form className="card form" onSubmit={save}>
          <label>{p.label}
            <input dir="ltr" autoCapitalize="none" autoComplete="username" spellCheck="false" maxLength={20} autoFocus
              value={name} onChange={(e) => setName(cleanName(e.target.value))} />
          </label>
          <button className="btn-primary wide-btn" disabled={busy || !USERNAME_RE.test(name)}>{p.save}</button>
          {err && <p className="error-msg" role="alert">{err}</p>}
          {onLater && <button type="button" className="link-btn" onClick={onLater}>{p.later}</button>}
        </form>
      </div>
    </main>
  );
}

// "Your username: name  Change", on the account card.
export function UsernameLine({ tr }) {
  const p = tr.people;
  const [name, setName] = useState(null); // null: not known (offline, or the server doesn't have usernames yet): shows nothing
  const [edit, setEdit] = useState(false);
  useEffect(() => { myUsername().then(setName).catch(() => {}); }, []);
  if (name === null) return null;
  if (edit) return <UsernameEdit tr={tr} initial={name} onDone={(n) => { setName(n); setEdit(false); }} onCancel={() => setEdit(false)} />;
  return (
    <p>{p.yours} <b dir="ltr">{name ? `@${name}` : "-"}</b> <button type="button" className="link-btn" onClick={() => setEdit(true)}>{name ? p.change : p.choose}</button></p>
  );
}
function UsernameEdit({ tr, initial, onDone, onCancel }) {
  const p = tr.people;
  const [name, setName] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      try { const n = await setUsername(name); if (n) onDone(n); else setErr(p.taken); } catch (x) { setErr(problem(x, p)); }
      setBusy(false);
    }}>
      <label>{p.label}<input dir="ltr" autoCapitalize="none" spellCheck="false" maxLength={20} value={name} onChange={(e) => setName(cleanName(e.target.value))} /></label>
      <div className="btn-row">
        <button className="btn-primary small" disabled={busy || !USERNAME_RE.test(name) || name === initial}>{p.save}</button>
        <button type="button" className="btn-ghost small" onClick={onCancel}>{tr.lock.cancel}</button>
      </div>
      {err && <p className="error-msg" role="alert">{err}</p>}
    </form>
  );
}

// Search as you type. onPick gets the username; the parent decides what picking means.
export function FindPeople({ tr, label, onPick, busy = false }) {
  const p = tr.people;
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null); // null: not searched yet
  const [err, setErr] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the list when the box is emptied
    if (q.length < 3) { setFound(null); setErr(""); return; }
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      try { const r = await findPeople(q); if (mine === seq.current) { setFound(r); setErr(""); } }
      catch (x) { if (mine === seq.current) { setFound([]); setErr(problem(x, p)); } }
    }, 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="people-find">
      <label>{label}
        <input dir="ltr" autoCapitalize="none" autoComplete="off" spellCheck="false" maxLength={20} placeholder={p.placeholder} value={q} onChange={(e) => setQ(cleanName(e.target.value))} />
      </label>
      {q.length > 0 && q.length < 3 && <p className="muted">{p.typeMore}</p>}
      {found && !found.length && !err && <p className="muted">{p.none}</p>}
      {err && <p className="error-msg" role="alert">{err}</p>}
      {found?.length > 0 && <ul className="people-results">{found.map((r) => (
        <li key={r.username}><button type="button" className="btn-ghost" disabled={busy} onClick={() => onPick(r.username)}><b dir="ltr">@{r.username}</b> <span>{p.send}</span></button></li>
      ))}</ul>}
    </div>
  );
}

// Requests waiting for this person. An archer accepts a coach's request; a coach says which of their archers an
// archer's request is. onLinked runs after an archer has accepted (their app opens).
export function Requests({ tr, mode, onChange, onLinked }) {
  const p = tr.people;
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(null); // a coach accepting: the request being filled in
  const [pick, setPick] = useState("");
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () => myRequests().then((r) => setRows(r.got.filter((x) => (mode === "archer" ? x.athlete_id : !x.athlete_id)))).catch(() => {});
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows.length) return null;
  const free = getAthletes().filter((a) => !isLinked(a.id) && canInvite(a)); // adults only, as with invite codes
  const run = async (fn) => { setBusy(true); setErr(""); try { await fn(); } catch (x) { setErr(problem(x, p)); } setBusy(false); };
  const decline = (r) => run(async () => { await answerLink(r.id, false); await load(); });
  const accept = (r) => run(async () => {
    if (mode === "archer") {
      const link = (await answerLink(r.id, true))?.[0];
      if (link) { saveLink(link); onLinked?.(); }
      return;
    }
    const fresh = pick === "new";
    const a = fresh ? { id: uid(), name: name.trim() } : free.find((x) => x.id === pick);
    if (!a || !a.name) return setErr(p.which);
    if (fresh && !dob) return setErr(p.dobNeeded); // the age group comes from it
    if (fresh && !canInvite({ dob })) return setErr(tr.live.minor); // no children's data on the server
    await answerLink(r.id, true, a.id, a.name);
    if (fresh) saveAthlete({ id: a.id, name: a.name, dob, gender: "male", discipline: "recurve", stage: "0", startDate: "", ageBand: calcAgeBand(dob), focusArea: ["technical"], coachNotes: "", notes: "" });
    await refreshInvites().catch(() => {});
    setOpen(null); await load(); onChange?.();
  });
  return (
    <div className="card people-requests">
      <div className="card-title">{p.requests}</div>
      {rows.map((r) => (
        <div key={r.id} className="people-request">
          <p>{mode === "archer" ? fill(p.fromCoach, { name: `@${r.from_username}`, archer: r.athlete_name }) : fill(p.fromArcher, { name: `@${r.from_username}` })}</p>
          {open === r.id ? (
            <form className="form" onSubmit={(e) => { e.preventDefault(); accept(r); }}>
              <label>{p.pickArcher}
                <select value={pick} onChange={(e) => { setPick(e.target.value); setName(r.from_username); }}>
                  <option value="">-</option>
                  {free.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  <option value="new">{p.newArcher}</option>
                </select>
              </label>
              {pick === "new" && <>
                <label>{p.fullName}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></label>
                <label>{p.dob}<input type="date" value={dob} onChange={(e) => setDob(e.target.value)} /></label>
              </>}
              <div className="btn-row">
                <button className="btn-primary small" disabled={busy || !pick}>{p.confirm}</button>
                <button type="button" className="btn-ghost small" onClick={() => setOpen(null)}>{tr.lock.cancel}</button>
              </div>
            </form>
          ) : (
            <div className="btn-row">
              <button className="btn-primary small" disabled={busy} onClick={() => (mode === "archer" ? accept(r) : (setOpen(r.id), setPick(""), setErr("")))}>{p.accept}</button>
              <button className="btn-ghost small" disabled={busy} onClick={() => decline(r)}>{p.decline}</button>
            </div>
          )}
        </div>
      ))}
      {err && <p className="error-msg" role="alert">{err}</p>}
    </div>
  );
}

// What this coach has asked of an archer and not heard back: shown on that archer's card, with a way to withdraw.
export function SentRequest({ tr, athleteId, tick, onChange }) {
  const p = tr.people;
  const [row, setRow] = useState(null);
  useEffect(() => { myRequests().then((r) => setRow(r.sent.find((x) => x.athlete_id === athleteId) || null)).catch(() => {}); }, [athleteId, tick]);
  if (!row) return null;
  return (
    <p className="muted">{fill(p.waiting, { name: "" })}
      <button type="button" className="link-btn" onClick={() => withdrawRequest(row.id).then(() => { setRow(null); onChange?.(); }).catch(() => {})}>{p.withdraw}</button></p>
  );
}
