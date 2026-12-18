import { download } from "../download.js";
import { fill } from "../fill.js";
import Help from "../Help";
import { useEffect, useRef, useState } from "react";
import { getAthletes, getReviews, saveReview, deleteReview, getSessions, getRange, saveRange } from "../storage";
import { FAULTS, quickReview, suggestShot, arrowChoices } from "../clips";
import { saveFilmed } from "../saveFilmed";
import Recorder from "../Recorder";
import Sheet, { afterSheet } from "../Sheet";
import { Who } from "../RangePickers";
import { listClips, listSnaps, getClip, putClip, deleteClip, updateClip, hasClipStore } from "../clipStore";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import Scorecard from "./Scorecard";
import { scorecardFile, saveHtmlFile } from "../scorecardFile";
import { localize } from "../digits";
import { useApp } from "../context";
import QuickTag from "../QuickTag";
import Icon from "../icons";
import { getUi, setUi } from "../ui";
import SwipeRow from "../SwipeRow";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box, Field, Select } from "../components/parts";
import { isoDay } from "../stats";

// How long a video file runs, read from the file itself; 0 when the browser cannot tell.
const durationOf = (file) => new Promise((resolve) => {
  const v = document.createElement("video"), url = URL.createObjectURL(file);
  const done = (d) => { URL.revokeObjectURL(url); resolve(Number.isFinite(d) ? d : 0); };
  v.preload = "metadata"; v.onloadedmetadata = () => done(v.duration); v.onerror = () => done(0);
  setTimeout(() => done(v.duration), 4000);
  v.src = url;
});

// One still from a clip, as a small JPEG for the archer's result file. A phone clip of one shot is mostly set-up and
// draw, so the frame comes from 60% of the way in; null when the clip cannot be read.
// shortcut: a fixed point in the clip; use the release time once the computer's phase labels travel with the record.
const stillOf = (blob) => new Promise((resolve) => {
  const v = document.createElement("video"), url = URL.createObjectURL(blob);
  const done = (img) => { URL.revokeObjectURL(url); resolve(img); };
  v.muted = true; v.preload = "auto"; v.playsInline = true;
  v.onloadedmetadata = () => { v.currentTime = Number.isFinite(v.duration) ? v.duration * 0.6 : 0; };
  v.onseeked = () => {
    const w = 640, h = Math.round((v.videoHeight / v.videoWidth) * w) || 360, cv = document.createElement("canvas");
    cv.width = w; cv.height = h; cv.getContext("2d").drawImage(v, 0, 0, w, h);
    done(cv.toDataURL("image/jpeg", 0.72));
  };
  v.onerror = () => done(null);
  setTimeout(() => done(null), 8000);
  v.src = url;
});

const mb = (bytes) => Math.max(0.1, bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0);

// Saves one clip off the phone: the share sheet where there is one (Save Video, Drive, Nearby Share, AirDrop),
// otherwise a download. Returns true when the coach went through with it.
async function saveOut(clip) {
  const file = new File([clip.blob], clip.id, { type: clip.mime });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: clip.id }); return true; } catch (e) { if (e.name === "AbortError") return false; }
  }
  download(clip.blob, clip.id);
  return true;
}

function Player({ id }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let u = null, alive = true;
    getClip(id).then((c) => { if (alive && c) { u = URL.createObjectURL(c.blob); setUrl(u); } });
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [id]);
  const cls = "block aspect-video max-h-[60vh] w-full rounded-lg bg-black";
  return url ? <video className={cls} src={url} controls playsInline preload="metadata" /> : <div className={cls} />;
}

// The clips filmed on this phone for one archer: watch, quick-tag, save off the phone, delete.
// Whole clips live only in this browser's storage until saved, so the screen keeps count of the ones at risk.
export default function Clips({ tr, lang, selectedId, onGo }) {
  const c = tr.clips;
  const { setSelectedId } = useApp();
  const athletes = getAthletes();
  const athlete = athletes.find((a) => a.id === selectedId);
  const [clips, setClips] = useState(() => (hasClipStore() ? null : []));
  const [open, setOpen] = useState(() => getUi().openClip || null); // set when saving or giving a clip changed whose are listed
  useEffect(() => { if (getUi().openClip) setUi({ openClip: "" }); }, []);
  const [asking, setAsking] = useState(false); // "who are you filming?"
  const [filming, setFilming] = useState(null); // { athlete } while the camera is up; athlete null: a free clip
  const [onlyFree, setOnlyFree] = useState(() => !selectedId && !!getUi().freeClips);
  const [space, setSpace] = useState(null);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0); // review records live in storage; this re-reads them after a change
  const fileRef = useRef(null);
  const [resultSid, setResultSid] = useState("");
  const [show, setShow] = useState("all"); // all | todo | done

  const load = () => listClips().then((all) => setClips(all.sort((a, b) => b.recordedAt - a.recordedAt))).catch(() => setClips([]));
  useEffect(() => {
    if (!hasClipStore()) return;
    load();
    navigator.storage?.estimate?.().then(setSpace).catch(() => {});
  }, []);

  const reviews = Object.fromEntries(getReviews().map((r) => [r.id, r]));
  const hasFree = (clips || []).some((x) => x.free), free = onlyFree && !athlete && hasFree;
  const mine = (clips || []).filter((x) => (athlete ? x.athleteId === selectedId : !free || x.free)); // no archer chosen: everyone's clips
  // Whose clips are listed. Choosing another archer remounts this screen, so what must outlast that is kept in ui.
  const showWhose = (id, justFree = false) => { setUi({ freeClips: justFree }); setOnlyFree(justFree); setSelectedId(id); };
  const withClips = athletes.filter((a) => (clips || []).some((x) => x.athleteId === a.id));
  const isDone = (x) => { const rv = reviews[x.id]; return !!(rv && (rv.verdict || rv.faults?.length || rv.phasesMarked)); };
  const todo = mine.filter((x) => !isDone(x)).length;
  const shown = mine.filter((x) => show === "all" || (show === "todo" ? !isDone(x) : isDone(x)));
  const atRisk = (clips || []).filter((x) => !x.savedOut);
  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const when = (t) => new Date(t).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const save = async (clip) => { if (await saveOut(clip)) { await updateClip(clip.id, { savedOut: true }); load(); } };
  const saveAll = async () => { setBusy(true); for (const x of atRisk) await save(x); setBusy(false); };
  const remove = async (clip) => {
    if (!window.confirm(clip.savedOut ? c.confirmDelete : c.confirmDeleteUnsaved)) return false;
    await deleteClip(clip.id);
    const rv = reviews[clip.id];
    if (rv && !rv.shot && !rv.verdict && !rv.faults.length && !rv.notes?.trim() && !rv.phasesMarked) deleteReview(rv.id); // an empty record goes with its video
    setOpen(null); load();
  };

  // The pick stays here, not in the selected archer: changing that remounts this screen and would drop the camera.
  const pickFilmed = (a) => afterSheet(() => setFilming({ athlete: a })); // the camera takes its Back step after the sheet gives its own up
  const filmed = async (rec) => {
    const { athlete: a } = filming;
    setFilming(null);
    let id;
    try { id = await saveFilmed(a, rec); } catch (e) { window.alert(`${tr.range.clipFailed}\n${e.message}`); return; }
    const range = getRange(); // their session open in the Range: the clip waits for the next arrow, as it does there
    if (a && range.live?.athlete_id === a.id) saveRange({ ...range, live: { ...range.live, pendingClip: id } });
    if (athlete ? athlete.id !== a?.id : free && a) { setUi({ openClip: id }); showWhose(a?.id || ""); return; } // this list would hide it
    await load(); setOpen(id);
  };
  // A free clip given to an archer: it is theirs from here on. Its file name keeps "Free": the name is its key.
  const assign = async (clip, athleteId) => {
    const a = athletes.find((x) => x.id === athleteId), rv = reviews[clip.id];
    if (!a) return;
    await updateClip(clip.id, { athleteId: a.id, free: false });
    const { free: _, ...rest } = rv || quickReview({ id: clip.id, athlete: a, at: clip.recordedAt }); // eslint-disable-line no-unused-vars
    saveReview({ ...rest, athleteId: a.id, athlete: a.name, savedAt: new Date().toISOString() });
    for (const snap of await listSnaps()) if (snap.clipId === clip.id) await updateClip(snap.id, { athleteId: a.id }); // stills taken from it, for their report
    if (free) { setUi({ openClip: clip.id }); showWhose(a.id); return; }
    await load();
  };

  // This archer's range sessions, the one being shot now included, and the arrows that already have a clip.
  const sessions = getSessions(), live = getRange().live;
  const liveHere = live?.athlete_id === selectedId ? [{ athleteId: selectedId, date: isoDay(new Date()), range: live }] : [];
  const ranges = [...sessions.filter((x) => x.athleteId === selectedId && x.range).map((x) => x.range), ...liveHere.map((x) => x.range)];
  const taken = new Set(Object.values(reviews).filter((r) => r.shot).map((r) => `${r.shot.session_id}/${r.shot.end}/${r.shot.arrow}`));
  const keyOf = (a) => `${a.session_id}/${a.end}/${a.arrow}`;
  const choicesFor = (x) => { const here = live?.athlete_id === x.athleteId ? [{ athleteId: x.athleteId, date: isoDay(new Date()), range: live }] : [];
    return [...arrowChoices(sessions, x.athleteId, x.recordedAt), ...arrowChoices(here, x.athleteId, x.recordedAt)]; };
  const link = (id, shot) => {
    const rv = reviews[id];
    if (!rv) return;
    saveReview({ ...rv, shot: shot && { session_id: shot.session_id, end: shot.end, arrow: shot.arrow, score: shot.score }, savedAt: new Date().toISOString() });
    setTick((n) => n + 1);
  };

  // The archer's result file for one session: the scorecard plus each tagged clip as a still with the coach's verdict,
  // faults and note. The video itself never goes in.
  const tagged = Object.values(reviews).filter((r) => r.athleteId === selectedId && r.shot && (r.verdict || r.faults?.length || r.notes));
  const resultSessions = sessions.filter((x) => x.athleteId === selectedId && x.range && tagged.some((r) => r.shot.session_id === x.range.session_id))
    .sort((a, b) => b.date.localeCompare(a.date));
  const makeResult = async () => {
    const se = resultSessions.find((x) => x.id === (resultSid || resultSessions[0]?.id));
    if (!se) return;
    setBusy(true);
    const rvs = tagged.filter((r) => r.shot.session_id === se.range.session_id).sort((a, b) => a.shot.end - b.shot.end || a.shot.arrow - b.shot.arrow);
    const items = [];
    for (const rv of rvs) {
      const clip = (clips || []).find((x) => x.id === rv.id) || (await getClip(rv.id).catch(() => null));
      items.push({ review: rv, still: clip ? await stillOf(clip.blob) : null });
    }
    const host = document.createElement("div"), root = createRoot(host);
    flushSync(() => root.render(<Scorecard s={se.range} tr={tr} lang={lang} clips={items} />));
    localize(host, lang);
    const html = host.innerHTML;
    root.unmount();
    setBusy(false);
    await saveHtmlFile(`Results ${se.range.session_id}.html`, scorecardFile(html, { lang, title: `${tr.range.sc.resultTitle} ${se.range.session_id}` }));
  };

  // Clips from another camera or the gallery. The file's time (the camera's clock) suggests the arrow; the coach confirms.
  const importFiles = async (files) => {
    setBusy(true);
    const have = new Set((clips || []).map((x) => x.id));
    let first = null;
    for (const file of files) {
      if (!file.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm)$/i.test(file.name)) continue;
      const durationS = await durationOf(file);
      const end = file.lastModified, start = end - durationS * 1000; // a camera stamps the file when it stops recording
      const id = have.has(file.name) ? `${start}_${file.name}` : file.name; // keep the camera's name, so the computer's copy matches
      have.add(id);
      try {
        // savedOut: the original is still on the camera or in the gallery, so this copy is not the only one
        await putClip({ id, athleteId: athlete.id, blob: file, mime: file.type || "video/mp4", size: file.size, durationS, recordedAt: start, savedOut: true, source: "import",
          suggest: suggestShot(ranges, start, end, taken) });
      } catch (e) { window.alert(`${tr.range.clipFailed}\n${e.message}`); break; }
      if (!reviews[id]) saveReview(quickReview({ id, athlete, at: start }));
      first ||= id;
    }
    setBusy(false); await load();
    if (first) setOpen(first);
  };

  const who = free ? "__free" : athlete ? selectedId : "__all";
  const pick = (k) => (k === "__all" ? showWhose("") : k === "__free" ? showWhose("", true) : showWhose(k));
  const pill = "h-11 rounded-full px-4 data-selected:!bg-black data-selected:!text-white";
  return (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="mb-0 flex items-center gap-3">{c.title}<Help text={{ title: tr.common.help, body: athlete ? c.importHint : c.pickToImport }} /></h2>
        <div className="flex flex-wrap gap-3">
          <Button className="h-11 px-4" onPress={() => setAsking(true)}><i className="size-3 rounded-full bg-red-500" aria-hidden="true" />{c.record}</Button>
          <Button variant="outline" className="h-11 px-4" isDisabled={busy || !athlete} onPress={() => fileRef.current.click()}><Icon name="import" size={18} />{busy ? c.importing : c.import}</Button>
        </div>
        <input ref={fileRef} type="file" accept="video/*,.mp4,.mov,.m4v,.webm" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) importFiles(f); }} />
      </div>
      {asking && <Sheet label={c.whoFilm} closeLabel={c.close} lang={lang} onClosed={() => setAsking(false)}>
        <div className="flex flex-col gap-4">
          <h3 className="mb-0">{c.whoFilm}</h3>
          <Who label={c.whoFilm} selectedId="" onPick={(id) => pickFilmed(athletes.find((a) => a.id === id))} />
          <Button variant="outline" className="h-11" onPress={() => pickFilmed(null)}>{c.freeLong}</Button>
          <Help text={{ title: tr.common.help, body: c.freeHint }} />
        </div>
      </Sheet>}
      {filming && <Recorder tr={tr} onDone={filmed} onClose={() => setFilming(null)} />}
      {(withClips.length > 0 || hasFree) && (
        <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[who]} onSelectionChange={(k) => pick([...k][0])} aria-label={c.whose} variant="outline" className="flex-wrap">
          <ToggleGroupItem id="__all" className={pill}>{c.everyone}</ToggleGroupItem>
          {withClips.map((a) => <ToggleGroupItem key={a.id} id={a.id} className={pill}>{a.name.split(/\s+/)[0]}</ToggleGroupItem>)}
          {hasFree && <ToggleGroupItem id="__free" className={pill}>{c.free}</ToggleGroupItem>}
        </ToggleGroup>
      )}

      {atRisk.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4" role="status">
          <Icon name="download" size={20} />
          <span className="min-w-0 flex-1 basis-48"><b className="block">{fill(atRisk.length === 1 ? c.riskOne : c.risk, { n: atRisk.length })}</b>{c.riskHint}</span>
          <Button className="h-11 px-4" isDisabled={busy} onPress={saveAll}>{c.saveAll}</Button>
        </div>
      )}

      {clips == null ? <p className="text-muted-foreground">{c.loading}</p> : !mine.length ? (
        <Box><p>{c.none}</p><Button className="h-12 self-start px-5" onPress={() => onGo("range")}><Icon name="target" size={20} />{c.toRange}</Button></Box>
      ) : (
        <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="mb-0 flex items-center gap-3">{fill(c.toReview, { n: todo })}<Help text={{ title: tr.common.help, body: c.swipe }} /></h3>
          <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[show]} onSelectionChange={(k) => setShow([...k][0])} aria-label={c.toReview} spacing={1} className="rounded-xl bg-muted p-1.5">
            {["all", "todo", "done"].map((k) => <ToggleGroupItem key={k} id={k} className="h-11 px-4 font-semibold data-selected:!bg-black data-selected:!text-white">{c.filter[k]}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <ul className="flex list-none flex-col gap-4">
          {shown.map((x) => {
            const rv = reviews[x.id], tagged = rv && (rv.verdict || rv.faults.length);
            return (
              <li key={x.id} className="overflow-hidden rounded-xl border border-border bg-background">
                <SwipeRow label={c.delete} onDelete={() => remove(x)}>
                <Button variant="ghost" className="h-auto min-h-20 w-full justify-start gap-4 whitespace-normal rounded-none bg-background p-4 text-start" onPress={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id}>
                  <span className="grid h-12 w-16 flex-none place-items-center content-center rounded-lg bg-black text-white" aria-hidden="true"><Icon name="play" size={18} /><small className="text-xs font-bold tabular-nums">{Math.floor(x.durationS / 60)}:{String(Math.round(x.durationS % 60)).padStart(2, "0")}</small></span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <b className="text-base">{rv?.shot?.whole ? fill(c.wholeEnd, rv.shot) : rv?.shot ? fill(c.endArrow, { end: rv.shot.end, n: rv.shot.arrow }) : c.noArrow}</b>
                    <small className="text-muted-foreground">{!athlete && `${x.free ? c.free : athletes.find((a) => a.id === x.athleteId)?.name || ""} · `}{when(x.recordedAt)} · {mb(x.size)} MB{!x.savedOut && ` · ${c.onlyHere}`}</small>
                    {tagged ? <small className="font-semibold">{rv.verdict === "good" ? c.good : rv.faults.map((f) => tr.quick.faults[FAULTS.indexOf(f)] || f).join(", ") || c.fault}</small> : <small className="text-muted-foreground">{c.untagged}</small>}
                  </span>
                  {rv?.shot?.score != null && <span className={`grid size-11 flex-none place-items-center rounded-full border-2 font-[family-name:var(--font-head)] text-lg font-extrabold ${rv?.verdict === "good" ? "border-green-700 text-green-700" : rv?.verdict === "fault" ? "border-destructive text-destructive" : "border-border"}`}>{rv.shot.score}</span>}
                </Button>
                </SwipeRow>
                {open === x.id && (
                  <div className="flex flex-col gap-4 border-t border-border p-4">
                    <Player id={x.id} />
                    {rv && !rv.shot && x.suggest && (
                      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-accent p-4" role="status">
                        <span className="min-w-0 flex-1 basis-48"><b>{fill(c.suggested, { end: x.suggest.end, n: x.suggest.arrow, score: x.suggest.score })}</b> {x.suggest.how === "end" ? c.suggestEnd : c.suggestArrow}</span>
                        <Button className="h-11 px-4" onPress={() => link(x.id, x.suggest)}><Icon name="check" size={16} />{c.confirm}</Button>
                      </div>
                    )}
                    {x.free && (
                      <Field label={c.giveTo}>
                        <Select value="" onChange={(e) => assign(x, e.target.value)}>
                          <option value="">{c.free}</option>
                          {athletes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </Select>
                      </Field>
                    )}
                    {rv && !x.free && (() => {
                      const choices = choicesFor(x);
                      return (
                        <Field label={c.linkTo}>
                          <Select value={rv.shot ? keyOf(rv.shot) : ""} onChange={(e) => link(x.id, choices.find((a) => keyOf(a) === e.target.value) || null)}>
                            <option value="">{c.noArrow}</option>
                            {rv.shot && !choices.some((a) => keyOf(a) === keyOf(rv.shot)) && <option value={keyOf(rv.shot)}>{rv.shot.whole ? fill(c.wholeEnd, rv.shot) : fill(c.endArrow, { end: rv.shot.end, n: rv.shot.arrow })}</option>}
                            {choices.map((a) => <option key={keyOf(a)} value={keyOf(a)}>{a.date} · {fill(c.endArrow, { end: a.end, n: a.arrow })} ({a.score})</option>)}
                          </Select>
                        </Field>
                      );
                    })()}
                    {rv && <QuickTag key={`${x.id}-${rv.shot ? keyOf(rv.shot) : ""}`} id={x.id} tr={tr} />}
                    <div className="flex flex-wrap gap-3">
                      <Button className="h-11 px-4" onPress={() => { setUi({ labClip: x.id }); onGo("review"); }}><Icon name="clip" size={18} />{c.analyse}</Button>
                      <Button variant="outline" className="h-11 px-4" onPress={() => save(x)}><Icon name="download" size={18} />{x.savedOut ? c.saveAgain : c.saveOut}</Button>
                      <Button variant="destructive" className="h-11 px-4" onPress={() => remove(x)}>{c.delete}</Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!shown.length && <p className="text-muted-foreground">{c.noneHere}</p>}
        </>
      )}

      {athlete && resultSessions.length > 0 && (
        <Box title={c.resultTitle}>
          <Help text={{ title: tr.common.help, body: c.resultHint }} />
          <Field label={c.resultSession}>
            <Select value={resultSid || resultSessions[0].id} onChange={(e) => setResultSid(e.target.value)}>
              {resultSessions.map((x) => <option key={x.id} value={x.id}>{x.date} · {fill(c.resultClips, { n: tagged.filter((r) => r.shot.session_id === x.range.session_id).length })}</option>)}
            </Select>
          </Field>
          <Button className="h-11 self-start px-4" isDisabled={busy} onPress={makeResult}><Icon name="download" size={18} />{busy ? c.resultMaking : c.resultMake}</Button>
        </Box>
      )}

      <p className="flex items-start gap-3 text-xs text-muted-foreground"><span className="flex-1">{c.privacy}</span>{space?.quota > 0 && <Help text={{ title: tr.common.help, body: fill(c.space, { used: mb(space.usage), free: mb(space.quota - space.usage) }) }} />}</p>
      </div>
    </div>
  );
}
