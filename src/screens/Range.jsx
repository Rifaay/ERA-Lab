import { download } from "../download.js";
import { PHONE } from "../ui.js";
import { TYPES, WINDS } from "../range.js";
import { fill } from "../fill.js";
import { useState, useRef } from "react";
import { createPortal } from "react-dom";
import Grip from "../Grip";
import EquipmentView from "../EquipmentView";
import { MatchSetup, MatchBar, matchChoice } from "../MatchViews";
import { newMatch, finishSet, shootOff, PER } from "../match";
import { gearSetup, currentGear } from "../gear";
import { getAthletes, getRange, saveRange, saveSession, getReviews, saveReview, uid } from "../storage";
import { dropUpload } from "../archer";
import { saveFilmed } from "../saveFilmed";
import { shotOf, refreshShots } from "../clips";
import Recorder from "../Recorder";
import QuickTag from "../QuickTag";
import { useApp } from "../context";
import { ringOf } from "../insights";
import Icon from "../icons";
import { FACES, innerTenFor, scoreKeys, scoreValue, newSession, newEnd, faceOf, distanceOf, scoredEnds, places, placeAt, setPlace, setWarmup, addBale, shotCount, record, undoLast, summary, shotIn, closeSession, rememberedSetup } from "../range";
import Scorecard from "./Scorecard";
import { scorecardFile } from "../scorecardFile";
import SessionOverview, { PdfButton } from "../SessionOverview";
import { Dispersion } from "../TargetFace";
import EndVideo from "../EndVideo";
import { localize } from "../digits";
import SwipeRow from "../SwipeRow";
import { PULSE } from "../readiness";
import { TuningVerdict, TuningSetup, TuningRound, ShaftPicker } from "../TuningViews";
import ChatSheet from "../ChatSheet";
import useChat from "../useChat";
import { useBackLayer, closeSheet } from "../Sheet";
import { userId } from "../sync";
import { Scale, Choice, FaceMark, Who, Pick } from "../RangePickers";
import { Target } from "../TargetInput";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Chip, Field, Fold, Group, Input, Select, Textarea, Tick } from "../components/parts";

// Stored values, like TYPES and WINDS in range.js.
const WIND_DIRS = ["Head", "Tail", "From left", "From right", "Variable"];
const LIGHTS = ["Sunny", "Cloudy", "Indoor", "Floodlights"];
const ROUTINES = ["Yes", "Partly", "No"];
const BLANK = { distance: "70", face: "122", perEnd: "6", type: "Technical", place: "", wind: "Calm", windFrom: "", temp: "", light: "Sunny",
  tuning: false, hand: "right", style: "recurve", plunger: "", point: "", nock: "", readiness: null, confidence: null, focus: null, energy: null, sleep: "", goal: "" };

// Saves the scorecard rendered (hidden) on the done screen as one standalone, interactive web file.
const downloadScorecard = (host, s, lang) => {
  const title = `Scorecard ${s.session_id}`;
  host = host.cloneNode(true); localize(host, lang); // a copy: the hidden original stays as React drew it
  download(new Blob([scorecardFile(host.innerHTML, { lang, title })], { type: "text/html" }), `${title}.html`);
};

export default function Range({ tr, lang, selectedId }) {
  const r = tr.range;
  const { setSelectedId, archer } = useApp(); // archer: this is the archer's own app
  const athlete = getAthletes().find((a) => a.id === selectedId) || null;

  const [live, setLive] = useState(() => getRange().live || null);
  const [step, setStep] = useState(() => (!getRange().live ? "setup" : history.state?.layer === "review" ? "review" : "range"));
  useBackLayer(step === "review" ? "review" : null, () => setStep((k) => (k === "review" ? "range" : k)));
  const leaveReview = () => { if (history.state?.layer === "review") closeSheet(); }; // saved or discarded: its Back step is used up
  const [setup, setSetup] = useState(() => ({ ...BLANK, ...(getRange().setups?.[selectedId] || {}) }));
  const [view, setView] = useState(() => Math.max(0, (getRange().live?.ends.length || 1) - 1));
  const [pick, setPick] = useState(null);
  const [placeOpen, setPlaceOpen] = useState(false); // the distance and face picker under the score bar
  const [askWarm, setAskWarm] = useState(false); // "face or blank bale?" after ticking Warm-up
  const [folds, setFolds] = useState({}); // the sections under the target that are open: pattern, details, chat, more
  const [note, setNote] = useState(null); // { text, at }: "at" gives each message its own key, so its fade-out restarts
  const [savedEntry, setSavedEntry] = useState(null);
  const noteTimer = useRef(0);
  const cardRef = useRef(null);
  const [filming, setFilming] = useState(false);
  const [tagId, setTagId] = useState(null); // the clip just linked, offered for a quick tag

  const say = (text) => { setNote({ text, at: Date.now() }); clearTimeout(noteTimer.current); noteTimer.current = setTimeout(() => setNote(null), 1800); };
  const chat = useChat(archer && live ? userId() : null, "archer", (t) => say(`${tr.live.fromCoach}: ${t}`)); // the coach, over the live channel
  const set = (k, v) => setSetup((f) => ({ ...f, [k]: v }));
  // Every change goes to storage at once: a refresh or a phone call must not cost the session.
  // Reads the stored session, not this render's copy: a clip can finish saving after newer arrows were plotted.
  const change = (fn) => { const s = structuredClone(getRange().live); const out = fn(s); setLive(s); saveRange({ ...getRange(), live: s }); return out; };

  // A finished clip is stored on the phone at once, then waits for the next arrow plotted (or re-scored).
  const clipDone = async ({ blob, mime, recordedAt, durationS }) => {
    setFilming(false);
    let id;
    try { id = await saveFilmed(athlete, { blob, mime, recordedAt, durationS }); }
    catch (e) { window.alert(`${r.clipFailed}\n${e.message}`); return; }
    change((s) => { s.pendingClip = id; });
    say(r.clipWaiting);
  };
  const linkClip = (s, endIndex, arrowIndex) => {
    if (!s.pendingClip) return null;
    const id = s.pendingClip, shot = shotOf(s, endIndex, arrowIndex);
    delete s.pendingClip;
    const rv = getReviews().find((x) => x.id === id);
    if (rv && shot) saveReview({ ...rv, shot });
    return id;
  };

  const start = () => {
    const match = setup.match && !setup.tuning;
    const s = newSession({ athlete, setup: { ...setup, ...gearSetup(currentGear(athlete.id)), ...(match && { perEnd: String(PER), type: "Competition" }) } }); // the equipment log, not the form
    if (match) s.match = newMatch({ ...matchChoice(athlete, setup), face: s.context.face, shaft: s.equipment.shaft_mm || 0, discipline: s.discipline });
    const store = getRange();
    saveRange({ live: s, setups: { ...store.setups, [athlete.id]: rememberedSetup(setup, store.setups?.[athlete.id], BLANK, match) } });
    setLive(s); setView(0); setPick(null); setSavedEntry(null); setStep("range");
  };
  const hit = (h) => {
    const out = change((s) => {
      // a newly plotted arrow takes the shaft chosen; moving or re-scoring one keeps its label
      const o = record(s, view, pick, s.tuning && pick == null ? { ...h, kind: s.shaft || "fletched" } : h);
      if (!o.refused) o.linked = linkClip(s, o.view, pick != null ? pick : s.ends[o.view].arrows.length - 1);
      return o;
    });
    if (out.refused) { say(out.refused === "double" ? r.refusedDouble : out.refused === "locked" ? tr.match.locked : live.match ? tr.match.setFull : live.tuning ? tr.tuning.roundFull : r.refusedFull); return; }
    setView(out.view); setPick(null); navigator.vibrate?.(30);
    if (out.linked) { setTagId(out.linked); say(r.clipLinked); }
  };
  const undo = () => {
    const v = change((s) => undoLast(s));
    if (v == null) { say(r.nothingToUndo); return; }
    setView(v); setPick(null); say(r.removed);
  };
  const nextEnd = () => {
    if (view < live.ends.length - 1) setView(view + 1);
    else if (!live.match && (shotCount(live.ends[view]) || live.ends[view].warmup)) { change((s) => { s.ends.push(newEnd(s.ends.length + 1, s.ends[view])); }); setView(view + 1); }
    setPick(null);
  };
  const save = () => {
    const entry = closeSession(live, uid());
    saveSession(entry);
    const reviews = getReviews(), fresh = refreshShots(reviews, shotIn(entry)); // clips take their arrows' final scores
    fresh.forEach((x, i) => { if (x !== reviews[i]) saveReview(x); });
    setTagId(null);
    saveRange({ ...getRange(), live: null });
    setLive(null); setSavedEntry(entry); setStep("done"); leaveReview();
  };
  const discard = () => {
    if (!window.confirm(r.confirmDiscard)) return;
    if (archer && live) dropUpload(live.session_id).catch(() => {}); // off the coach's board too; offline, it drops off in 30 minutes
    saveRange({ ...getRange(), live: null }); setLive(null); setStep("setup"); leaveReview();
  };

  if (live && live.athlete_id !== selectedId) return (
    <div className="screen" key={step}>
      <div className="flex flex-col gap-6">
        <Box>
          <p>{archer ? r.otherOnPhone : fill(r.otherAthlete, { name: live.athlete })}</p>
          <div className="flex flex-wrap gap-3">
            {/* The archer's app has one archer: an open session left on this phone (from before it was linked) becomes theirs */}
            <Button className="h-11 px-4" onPress={() => archer ? change((s) => { s.athlete_id = selectedId; s.athlete = athlete?.name || s.athlete; }) : setSelectedId(live.athlete_id)}>{archer ? r.keepMine : r.resume}</Button>
            <Button variant="destructive" className="h-11 px-4" onPress={discard}>{r.discard}</Button>
          </div>
        </Box>
      </div>
    </div>
  );
  if (!athlete) return archer ? (
    <div className="screen" key={step}><div className="no-athlete"><div className="no-athlete-icon"><Icon name="target" size={56} /></div><div className="no-athlete-text">{r.noAthlete}</div></div></div>
  ) : (
    <div className="screen" key={step}><div className="flex flex-col gap-6"><h2 className="mb-0">{r.newSessionTitle}</h2><Box><Group label={r.who}><Who label={r.who} selectedId="" onPick={setSelectedId} /></Group>{!getAthletes().length && <p className="text-muted-foreground">{r.noAthlete}</p>}</Box></div></div>
  );

  const LABEL = (k) => ({ pattern: r.pattern, details: r.detailsShort, more: r.moreShort, chat: tr.live.chat })[k];
  const stepIndex = { setup: 0, range: 1, review: 2, done: 2 }[step];
  const header = (
    <>
      <h2 className="mb-0">{r.title}</h2>
      <ol className="grid list-none grid-cols-3 gap-2">
        {r.steps.map((label, i) => <li key={label} className={`rounded-lg px-1 py-3 text-center text-sm font-semibold ${i === stepIndex ? "bg-black text-white" : i < stepIndex ? "bg-muted" : "border border-border text-muted-foreground"}`} aria-current={i === stepIndex ? "step" : undefined}>{i + 1} · {label}</li>)}
      </ol>
    </>
  );

  const last = getRange().setups?.[selectedId], same = !!last && ["distance", "face", "perEnd", "type"].every((k) => last[k] === setup[k]);
  if (step === "setup") return (
    <div className="screen rg-setup-screen" key={step}>
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      {header}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Box>
            {!archer && <Group label={r.who}><Who label={r.who} selectedId={selectedId} onPick={setSelectedId} /></Group>}
            {!setup.tuning && (
              <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[setup.match ? "match" : "session"]} onSelectionChange={(k) => set("match", [...k][0] === "match")} aria-label={tr.match.mode} spacing={1} className="w-full rounded-xl bg-muted p-1.5">
                {[["session", tr.match.session], ["match", tr.match.match]].map(([k, label]) => <ToggleGroupItem key={k} id={k} className="h-11 flex-1 font-semibold data-selected:!bg-black data-selected:!text-white">{label}</ToggleGroupItem>)}
              </ToggleGroup>
            )}
            <Group label={r.distance}><Pick values={["18", "30", "50", "70", "90"]} value={setup.distance} onChange={(v) => set("distance", v)} max={150} other={r.other} /></Group>
            <Group label={r.face}><Choice stacked values={FACES} names={FACES.map((f) => r.faces[f])} labels={FACES.map((f) => <><FaceMark face={f} /><small>{r.faceShort[f]}</small></>)} value={setup.face} onChange={(v) => v && set("face", v)} /></Group>
            {!(setup.match && !setup.tuning) && <Group label={r.perEnd}><Pick values={["3", "6"]} value={setup.perEnd} onChange={(v) => set("perEnd", v)} max={24} other={r.other} /></Group>}
          </Box>
          <Fold title={r.more}>
            <Group label={r.type}><Choice values={TYPES} labels={tr.session.types} value={setup.type} onChange={(v) => v && set("type", v)} /></Group>
            <p className="text-sm text-muted-foreground">{r.remembered}</p>
            <Group label={r.wind}><Choice values={WINDS} labels={r.winds} value={setup.wind} onChange={(v) => set("wind", v)} /></Group>
            <Group label={r.windFrom}><Choice values={WIND_DIRS} labels={r.windDirs} value={setup.windFrom} onChange={(v) => set("windFrom", v)} /></Group>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={r.temp}><Input inputMode="decimal" value={setup.temp} onChange={(e) => set("temp", e.target.value)} /></Field>
              <Field label={r.light}><Select value={setup.light} onChange={(e) => set("light", e.target.value)}>{LIGHTS.map((l, i) => <option key={l} value={l}>{r.lights[i]}</option>)}</Select></Field>
              <Field label={r.place}><Input value={setup.place} onChange={(e) => set("place", e.target.value)} /></Field>
            </div>
          </Fold>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {setup.match && !setup.tuning ? <MatchSetup tr={tr} athlete={athlete} setup={setup} set={set} /> : <TuningSetup tr={tr} setup={setup} set={set} athlete={athlete} />}
          <Fold title={r.checkIn}>
            {["readiness", "confidence", "focus", "energy"].map((k) => <Group key={k} label={r[k]}><Scale n={10} value={setup[k]} onChange={(v) => set(k, v)} /></Group>)}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={r.sleep}><Input inputMode="decimal" value={setup.sleep} onChange={(e) => set("sleep", e.target.value)} /></Field>
              <Field label={r.goal}><Input value={setup.goal} onChange={(e) => set("goal", e.target.value)} placeholder={r.goalPh} /></Field>
            </div>
          </Fold>
          <Fold title={tr.equip.summary}><EquipmentView tr={tr} lang={lang} athleteId={athlete.id} /></Fold>
        </div>
      </div>

      <div className="rg-startbar">
        <p>{same && <b>{r.sameAsLast} · </b>}{fill(r.setupLine, { d: setup.distance, face: r.faceShort[setup.face] || setup.face, n: setup.perEnd, type: tr.session.types[TYPES.indexOf(setup.type)] || setup.type })}</p>
        <Button className="h-12 w-full text-base font-bold" onPress={start}>{setup.match && !setup.tuning ? tr.match.start : r.start}</Button>
      </div>
      </div>
    </div>
  );

  if (step === "done") return (
    <div className="screen" key={step}>
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      {header}
      <Box>
        <p className="font-semibold text-primary" role="status">{r.saved}</p>
        {!savedEntry.test && <p>{archer || PHONE ? r.pdfNote : r.fileNote}</p>}
        <div className="flex flex-wrap gap-3">
          <PdfButton s={shotIn(savedEntry)} tr={tr} lang={lang} />
          {/* a phone opens the downloaded web file in viewers that drop its design (and print it plain): there, the PDF only */}
          {!archer && !PHONE && <Button variant="outline" className="h-11 px-4" onPress={() => downloadScorecard(cardRef.current, shotIn(savedEntry), lang)}>{r.file}</Button>}
          <Button variant="outline" className="h-11 px-4" onPress={() => setStep("setup")}>{r.newSession}</Button>
        </div>
      </Box>
      <SessionOverview s={shotIn(savedEntry)} tr={tr} lang={lang} />
      <div hidden ref={cardRef}><Scorecard s={shotIn(savedEntry)} tr={tr} lang={lang} /></div>
      </div>
    </div>
  );

  const e = live.ends[view], per = live.context.arrows_per_end, face = faceOf(live, e), dist = distanceOf(live, e);
  const bale = e.warmup === "bale";
  const here = placeAt(live, e); // this end's distance and face, for the pattern
  const place = (patch) => { setView(change((s) => setPlace(s, view, patch))); setPick(null); };
  const warm = (kind) => { change((s) => setWarmup(s.ends[view], kind)); setAskWarm(false); setPick(null); };
  const nockArrow = pick != null ? pick : e.arrows.length - 1;
  const endSum = (x) => x.arrows.reduce((t, a) => t + scoreValue(a.score), 0);
  const shown = pick != null ? e.arrows[pick] : e.arrows[e.arrows.length - 1]; // the arrow the feel and note apply to
  const shownIndex = shown ? e.arrows.indexOf(shown) : -1;

  if (step === "review") {
    const sum = summary(live);
    return (
      <div className="screen" key={step}>
        <div className="flex flex-col gap-6 !max-w-[1280px]">
        {header}
        {live.tuning && <Box><TuningVerdict tr={tr} s={live} /></Box>}
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            <Box title={r.summary}>
              <div className="rg-total">{sum.total}<span> / {sum.outOf} · {sum.arrows} {r.arrowsWord} · {r.avg} {sum.avg == null ? "–" : sum.avg.toFixed(2)}</span></div>
              <p>{r.tens}: {sum.tens} · {r.misses}: {sum.misses}{sum.warm > 0 && ` · ${r.warmShot}: ${sum.warm}`}
                {sum.cx != null && places(live).length < 2 && ` · ${r.centre} ${sum.cx > 0 ? r.right : r.left} ${Math.abs(sum.cx * 100).toFixed(0)}%, ${sum.cy > 0 ? r.high : r.low} ${Math.abs(sum.cy * 100).toFixed(0)}%`}</p>
            </Box>
            <Box title={r.ends}>
              <div className="rg-scroll">
              <div className="rg-ends" style={{ "--per": per }}>
                <div className="rg-end head"><span>{r.end}</span>{Array.from({ length: per }, (_, i) => <span key={i}>{i + 1}</span>)}<span>{r.sum}</span></div>
                {live.ends.filter((x) => shotCount(x) || x.arrows.length).map((x) => (
                  // An end is cleared, not removed: the ends after it keep their numbers, so linked clips stay right
                  <SwipeRow key={x.end} label={tr.results.del} onDelete={() => { if (live.match || !window.confirm(fill(r.confirmEnd, { n: x.end }))) return false; change((s) => { const y = s.ends.find((z) => z.end === x.end); y.arrows = []; setWarmup(y, null); }); }}>
                    <div className={`rg-end ${x.warmup ? "warm" : ""}`} title={x.warmup ? r.warm : undefined}><span>{x.end}</span>{Array.from({ length: per }, (_, i) => <span key={i}>{x.arrows[i]?.score ?? ""}</span>)}<b>{x.warmup ? `${r.warmShort} ${shotCount(x)}` : endSum(x)}</b></div>
                  </SwipeRow>
                ))}
              </div>
              </div>
              {!live.match && <p className="text-xs text-muted-foreground">{r.swipeEnd}</p>}
            </Box>
          </div>
          <Box title={r.after}>
            <Group label={r.rating}><Scale n={10} value={live.post.rating ?? null} onChange={(v) => change((s) => { s.post.rating = v; })} /></Group>
            <Group label={r.effort}><Scale n={10} value={live.post.effort ?? null} onChange={(v) => change((s) => { s.post.effort = v; })} /></Group>
            {PULSE.map((k) => <Group key={k} label={r.pulse[k]}><Scale n={5} value={live.post[k] ?? null} onChange={(v) => change((s) => { s.post[k] = v; })} /></Group>)}
            <Field label={r.coachNotes}><Textarea rows={3} value={live.coach_notes} onChange={(ev) => change((s) => { s.coach_notes = ev.target.value; })} /></Field>
          </Box>
        </div>
        <div className="rg-session-actions grid-cols-1 gap-3 px-0 sm:grid-cols-3">
          <Button className="h-11" onPress={save} isDisabled={!sum.arrows && !sum.warm}>{r.save}</Button>
          <Button variant="outline" className="h-11" onPress={closeSheet}>{r.back}</Button>
          <Button variant="destructive" className="h-11" onPress={discard}>{r.discard}</Button>
        </div>
        </div>
      </div>
    );
  }

  // The strip, the whole face, Miss and Undo fit a phone screen without scrolling; on a computer the face has its own column.
  return (
    <div className={`screen rg-plot ${live.tuning ? "tuning" : ""}`} key={step}>
      <h2 className="sr-only">{r.title}</h2>
      <div className="rg-board">
        <div className="rg-top">
          {live.match && <MatchBar tr={tr} s={live} onSave={() => setStep("review")}
            onFinish={(theirs) => { setView(change((s) => { finishSet(s, theirs); return s.ends.length - 1; })); setPick(null); }}
            onShootOff={(opts) => { const out = change((s) => shootOff(s, opts)); setView(getRange().live.ends.length - 1); return out; }} />}
          <div className="rg-endbar">
            <button aria-label={r.prevEnd} disabled={view === 0} onClick={() => { setView(view - 1); setPick(null); }}><Icon name="prev" /></button>
            <b>{e.so ? tr.match.shootOff : live.match ? `${tr.match.set} ${e.end}` : `${r.end} ${e.end}`}</b>
            <button aria-label={r.nextEnd} onClick={nextEnd}><Icon name="next" /></button>
            <span className="rg-tot">{e.warmup ? <em>{r.warmShort}</em> : endSum(e)}<small>{r.total} {scoredEnds(live).reduce((t, x) => t + endSum(x), 0)}</small></span>
          </div>
          <div className={`rg-arrows ${e.warmup ? "warm" : ""}`} hidden={bale}>
            {e.arrows.map((a, i) => (
              <button key={i} type="button" className={`rg-arrow ${a.score == null ? "ring-none" : `ring-${ringOf(a.score)}`} ${i === pick ? "on" : ""}`} aria-pressed={i === pick} aria-label={`${r.end} ${e.end}, A${a.arrow}: ${a.score ?? ""}`} onClick={() => setPick(pick === i ? null : i)}>{a.score ?? "·"}</button>
            ))}
          </div>
          {!live.tuning && !live.match && (
            <div className="rg-ctl">
              <Button variant="outline" className="h-11 px-4" aria-expanded={placeOpen} isDisabled={view < live.ends.length - 1} onPress={() => setPlaceOpen(!placeOpen)}>{dist} {tr.common.m} · {r.faceShort[face]} <Icon name="down" size={14} /></Button>
              <Tick checked={Boolean(e.warmup)} onChange={(ev) => (ev.target.checked ? setAskWarm(true) : warm(null))}>{r.warm}</Tick>
            </div>
          )}
          {placeOpen && view === live.ends.length - 1 && !live.tuning && (
            <div className="rg-place flex flex-col gap-4 rounded-xl border border-border bg-background p-4">
              <Group label={r.distance}><Pick values={["18", "30", "50", "70", "90"]} value={String(dist)} onChange={(v) => +v >= 1 && +v <= 150 && +v !== dist && place({ distance_m: +v })} max={150} other={r.other} /></Group>
              <Group label={r.face}><Choice stacked values={FACES} names={FACES.map((f) => r.faces[f])} labels={FACES.map((f) => <><FaceMark face={f} /><small>{r.faceShort[f]}</small></>)} value={face} onChange={(v) => v && v !== face && place({ face: v })} /></Group>
              <p className="text-sm text-muted-foreground">{r.placeNote}</p>
              <Button variant="outline" className="h-11 self-start px-4" onPress={() => setPlaceOpen(false)}>{r.close}</Button>
            </div>
          )}
          {/* "how": only the press-and-slide instruction, which a short phone drops once the first arrow is in */}
          <p hidden={bale} className={`rg-hint ${pick == null && e.arrows.length < per && live.ends.some((x) => x.arrows.length) ? "how" : ""}`} role="status">
            {pick != null ? fill(r.hintPicked, { n: e.arrows[pick].arrow })
              : live.match && (view < live.match.done || live.match.result) ? tr.match.locked
              : e.so ? tr.match.soHint
              : e.arrows.length >= per ? (live.match ? tr.match.setFull : live.tuning ? tr.tuning.roundFull : fill(r.hintFull, { n: e.end, m: e.end + 1 }))
              : fill(r.hintPlot, { n: e.arrows.length + 1, per })}
          </p>
          {live.tuning && <ShaftPicker tr={tr} s={live} end={e} picked={pick != null ? e.arrows[pick] : null}
            onPick={(kind) => change((s) => { if (pick != null) s.ends[view].arrows[pick].kind = kind; else s.shaft = kind; })} />}
        </div>
        <div className="rg-field">
          {bale ? (
            <div className="rg-bale" dir="ltr">
              <div>{[1, per].map((n, i) => <Button key={i} variant="outline" className="h-11 min-w-14" isDisabled={!e.shot} aria-label={fill(r.baleDel, { n })} onPress={() => change((s) => addBale(s.ends[view], -n))}>−{n}</Button>)}</div>
              <p role="status"><b>{e.shot || 0}</b><span>{r.baleShot}</span></p>
              <div>{[1, per].map((n, i) => <Button key={i} variant="outline" className="h-11 min-w-14" aria-label={fill(r.baleAdd, { n })} onPress={() => { change((s) => addBale(s.ends[view], n)); navigator.vibrate?.(20); }}>+{n}</Button>)}</div>
            </div>
          ) : <Target face={face} label={r.faces[face] || face} zoomOut={r.zoomOut} arrows={e.arrows} pick={pick} shaftMm={live.equipment?.shaft_mm || 0} innerTen={innerTenFor(live, face)} onHit={hit} />}
        </div>
        <div className="rg-side">
          {live.pendingClip && (
            <p className="rg-pending" role="status">{r.clipWaitingLong}
              <Button variant="ghost" className="h-11 px-2 text-primary" onPress={() => change((s) => { delete s.pendingClip; })}>{r.dontLink}</Button></p>
          )}
          {tagId && <QuickTag key={tagId} id={tagId} tr={tr} onClose={() => setTagId(null)} />}
          {live.tuning && <TuningRound key={e.end} tr={tr} s={live} view={view} onChanges={(list) => change((s) => { s.ends[view].changes = list; })} onNext={nextEnd} />}
        </div>
      </div>
      <div className="rg-thumb" hidden={bale}>
        <Button variant="outline" className="h-12 flex-1 text-base" onPress={undo}>{r.undoShort}</Button>
        <Button variant="outline" className="h-12 flex-1 text-base" onPress={() => hit({ score: "M" })}>{r.miss}</Button>
        {!live.tuning && <Button className="h-12 flex-[1.4] gap-2 text-base" onPress={() => setFilming(true)}><i className="size-3 rounded-full bg-red-500" aria-hidden="true" />{live.pendingClip ? r.recordAgain : r.record}</Button>}
      </div>
      {!bale && !live.tuning && live.equipment?.arrow_count > 0 && nockArrow >= 0 && e.arrows[nockArrow] && (
        <div className="rg-nocks" role="radiogroup" aria-label={r.nock}>
          <span aria-hidden="true">{r.nock}</span>
          {Array.from({ length: live.equipment.arrow_count }, (_, i) => i + 1).map((n) => (
            <Chip key={n} isSelected={e.arrows[nockArrow].no === n} onChange={() => change((s) => { s.ends[view].arrows[nockArrow].no = n; })} className="min-w-11 justify-center px-0">{n}</Chip>
          ))}
        </div>
      )}
      {askWarm && createPortal(
        <div className="rg-sheet-wrap" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} onClick={() => setAskWarm(false)}>
          <div className="rg-sheet" role="dialog" aria-modal="true" aria-label={r.warmQ} onClick={(ev) => ev.stopPropagation()}>
            <Grip onClose={() => setAskWarm(false)} />
            <h3>{r.warmQ}</h3>
            <div className="flex flex-col gap-3">
              <Button autoFocus className="h-11" onPress={() => warm("face")}>{r.onFace}</Button>
              <Button variant="outline" className="h-11" onPress={() => warm("bale")}>{r.onBale}</Button>
              <Button variant="outline" className="h-11" onPress={() => setAskWarm(false)}>{r.cancel}</Button>
            </div>
          </div>
        </div>, document.body)}
      <div className="rg-folds">
        {["pattern", "details", ...(archer || chat.on ? ["chat"] : []), "more"].map((k) => (
          <section key={k} className={`rg-fold ${folds[k] ? "on" : ""}`}>
            <button type="button" className="rg-fold-head" aria-expanded={Boolean(folds[k])} onClick={() => setFolds({ ...folds, [k]: !folds[k] })}>
              <span>{LABEL(k)}{k === "chat" && chat.unread > 0 && <b className="badge-dot">{chat.unread}</b>}</span><i aria-hidden="true" />
            </button>
            {folds[k] && <div className="rg-fold-body">
              {k === "pattern" && <Dispersion s={here} tr={tr} />}
              {k === "details" && (<>
            <h3>{!shown ? r.lastArrow : pick != null ? fill(r.pickedArrow, { n: shown.arrow }) : `${r.lastArrow} (A${shown.arrow})`}</h3>
            <div className="flex flex-col gap-4">
              <Group label={r.feel}><Scale n={5} value={shown?.feel ?? null} onChange={(v) => shown && change((s) => { s.ends[view].arrows[shownIndex].feel = v; })} /></Group>
              {(shown || !bale) && <Field label={r.arrowNote}><Input value={shown?.notes ?? ""} disabled={!shown} placeholder={r.arrowNotePh} onChange={(ev) => change((s) => { s.ends[view].arrows[shownIndex].notes = ev.target.value; })} />{!shown && <span className="text-xs font-normal text-muted-foreground">{r.arrowNoteFirst}</span>}</Field>}
            </div>
            <h3 className="rg-endhead">{r.thisEnd}</h3>
            <div className="flex flex-col gap-4">
              <Group label={r.endFocus}><Scale n={5} value={e.focus} onChange={(v) => change((s) => { s.ends[view].focus = v; })} /></Group>
              <Group label={r.routine}><Choice values={ROUTINES} labels={r.routines} value={e.routine || ""} onChange={(v) => change((s) => { s.ends[view].routine = v || null; })} /></Group>
              <Field label={r.endNote}><Input value={e.notes} onChange={(ev) => change((s) => { s.ends[view].notes = ev.target.value; })} /></Field>
              {!archer && !live.tuning && <EndVideo tr={tr} athlete={athlete} sessionId={live.session_id} end={e.end} />}
            </div>
                      </>)}
              {k === "chat" && <ChatSheet inline lang={lang} tr={tr} me="archer" name={tr.live.fromCoach} chat={chat} presets={tr.live.archerPresets} />}
              {k === "more" && (<>
              <span className="text-sm font-semibold">{r.scoreOnly}</span>
              <div className="rg-pad" dir="ltr">{scoreKeys(face, innerTenFor(live, face)).map((k) => <Button key={k} variant="outline" className="h-11 px-0 text-base" onPress={() => { hit({ score: k }); setFolds({ ...folds, more: false }); }}>{k}</Button>)}</div>
            </>)}
            </div>}
          </section>
        ))}
      </div>
      <div className="rg-session-actions grid-cols-2 gap-3 px-0">
        <Button className="h-11" onPress={() => setStep("review")}>{r.finish}</Button>
        <Button variant="destructive" className="h-11" onPress={discard}>{r.discard}</Button>
      </div>
      {filming && <Recorder tr={tr} onDone={clipDone} onClose={() => setFilming(false)} />}
      {note && <div key={note.at} className="rg-toast" role="status">{note.text}</div>}
    </div>
  );
}
