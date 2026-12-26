import { fill } from "./fill.js";
import { useEffect, useRef, useState } from "react";
import { cleanName, USERNAME_RE, myUsername, setUsername, findPeople, myRequests, answerLink, withdrawRequest, problem } from "./people";
import { getAthletes, saveAthlete, calcAgeBand, uid } from "./storage";
import { isoDay } from "./stats";
import { isLinked, canInvite, saveLink, refreshInvites } from "./archer";
import { Button } from "@/components/ui/button";
import { Box, Field, Input, Select } from "./components/parts";


// Picking a username: first thing after the account exists, and again for accounts made before usernames.
export function UsernamePrompt({ tr, initial = "", note = "", required = false, onDone, onLater }) {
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
        <p className="text-muted-foreground">{p.promptIntro}</p>
        <form onSubmit={save}><Box>
          <Field label={p.label}>
            <Input dir="ltr" autoCapitalize="none" autoComplete="username" spellCheck="false" maxLength={20} autoFocus
              value={name} onChange={(e) => setName(cleanName(e.target.value))} />
          </Field>
          <Button type="submit" className="h-11 w-full text-base font-bold" isDisabled={busy || !USERNAME_RE.test(name)}>{p.save}</Button>
          {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
          {onLater && (!required || err === p.tooMany) && <Button variant="ghost" className="h-11 text-primary" onPress={onLater}>{p.later}</Button>}
        </Box></form>
      </div>
    </main>
  );
}

// "Your username: name  Change", on the account card.
export function UsernameLine({ tr, onSaved }) {
  const p = tr.people;
  const [name, setName] = useState(null); // null: not known (offline, or the server doesn't have usernames yet): shows nothing
  const [edit, setEdit] = useState(false);
  useEffect(() => { myUsername().then(setName).catch(() => {}); }, []);
  if (name === null) return null;
  if (edit) return <UsernameEdit tr={tr} initial={name} onDone={(n) => { setName(n); setEdit(false); onSaved?.(); }} onCancel={() => setEdit(false)} />;
  return (
    <p className="flex flex-wrap items-center gap-2">{p.yours} <b dir="ltr">{name ? `@${name}` : "-"}</b> <Button variant="outline" className="h-11 px-4" onPress={() => setEdit(true)}>{name ? p.change : p.choose}</Button></p>
  );
}
function UsernameEdit({ tr, initial, onDone, onCancel }) {
  const p = tr.people;
  const [name, setName] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      try { const n = await setUsername(name); if (n) onDone(n); else setErr(p.taken); } catch (x) { setErr(problem(x, p)); }
      setBusy(false);
    }}>
      <Field label={p.label}><Input dir="ltr" autoCapitalize="none" spellCheck="false" maxLength={20} value={name} onChange={(e) => setName(cleanName(e.target.value))} /></Field>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="h-11 px-5" isDisabled={busy || !USERNAME_RE.test(name) || name === initial}>{p.save}</Button>
        <Button variant="outline" className="h-11 px-4" onPress={onCancel}>{tr.lock.cancel}</Button>
      </div>
      {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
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
    <div className="flex flex-col gap-3">
      <Field label={label}>
        <Input dir="ltr" autoCapitalize="none" autoComplete="off" spellCheck="false" maxLength={20} placeholder={p.placeholder} value={q} onChange={(e) => setQ(cleanName(e.target.value))} />
      </Field>
      {q.length > 0 && q.length < 3 && <p className="text-sm text-muted-foreground">{p.typeMore}</p>}
      {found && !found.length && !err && <p className="text-sm text-muted-foreground">{p.none}</p>}
      {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
      {found?.length > 0 && <ul className="flex list-none flex-col gap-2">{found.map((r) => (
        <li key={r.username}><Button variant="outline" className="h-11 w-full justify-between px-4" isDisabled={busy} onPress={() => onPick(r.username)}><b dir="ltr">@{r.username}</b> <span>{p.send}</span></Button></li>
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
  const [gender, setGender] = useState("");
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
    if (fresh && !gender) return setErr(p.genderNeeded);
    if (fresh && !canInvite({ dob })) return setErr(tr.live.minor); // no children's data on the server
    await answerLink(r.id, true, a.id, a.name);
    if (fresh) saveAthlete({ id: a.id, name: a.name, dob, gender, discipline: "recurve", stage: "0", startDate: "", ageBand: calcAgeBand(dob), focusArea: ["technical"], coachNotes: "", notes: "" });
    await refreshInvites().catch(() => {});
    setOpen(null); await load(); onChange?.();
  });
  return (
    <Box title={p.requests}>
      {rows.map((r) => (
        <div key={r.id} className="flex flex-col gap-3 border-b border-border pb-4 last:border-b-0 last:pb-0">
          <p>{mode === "archer" ? fill(p.fromCoach, { name: `@${r.from_username}`, archer: r.athlete_name }) : fill(p.fromArcher, { name: `@${r.from_username}` })}</p>
          {open === r.id ? (
            <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); accept(r); }}>
              <Field label={p.pickArcher}>
                <Select value={pick} onChange={(e) => { setPick(e.target.value); setName(r.from_username); }}>
                  <option value="">-</option>
                  {free.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  <option value="new">{p.newArcher}</option>
                </Select>
              </Field>
              {pick === "new" && <>
                <Field label={p.fullName}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></Field>
                <Field label={p.dob}><Input type="date" value={dob} max={isoDay(new Date())} onChange={(e) => setDob(e.target.value)} /></Field>
                <Field label={tr.profile.gender}><Select value={gender} onChange={(e) => setGender(e.target.value)}><option value="">-</option>{Object.entries(tr.profile.genders).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              </>}
              <div className="flex flex-wrap gap-3">
                <Button type="submit" className="h-11 px-5" isDisabled={busy || !pick}>{p.confirm}</Button>
                <Button variant="outline" className="h-11 px-4" onPress={() => setOpen(null)}>{tr.lock.cancel}</Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Button className="h-11 px-5" isDisabled={busy} onPress={() => (mode === "archer" ? accept(r) : (setOpen(r.id), setPick(""), setGender(""), setErr("")))}>{p.accept}</Button>
              <Button variant="outline" className="h-11 px-4" isDisabled={busy} onPress={() => decline(r)}>{p.decline}</Button>
            </div>
          )}
        </div>
      ))}
      {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
    </Box>
  );
}

// What this coach has asked of an archer and not heard back: shown on that archer's card, with a way to withdraw.
export function SentRequest({ tr, athleteId, tick, onChange }) {
  const p = tr.people;
  const [row, setRow] = useState(null);
  useEffect(() => { myRequests().then((r) => setRow(r.sent.find((x) => x.athlete_id === athleteId) || null)).catch(() => {}); }, [athleteId, tick]);
  if (!row) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{fill(p.waiting, { name: "" })}
      <Button variant="outline" className="h-11 px-4" onPress={() => withdrawRequest(row.id).then(() => { setRow(null); onChange?.(); }).catch(() => {})}>{p.withdraw}</Button></p>
  );
}
