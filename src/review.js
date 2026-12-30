import { releaseMoves } from "./review/moves.js";
import { slowOf, unsureRelease } from "./review/labels.js";
import { formsOf } from "./review/form.js";
// Turns a clip's saved labels into the short record the rest of the app keeps: who, when, verdict, faults, hold time.
// The full labels (phases frame by frame, body points) stay in the .labels.json next to the clip on disk.

const flat = (name) => String(name || "").toLowerCase().replace(/\s+/g, "");

// Whose clip is it? The linked arrow's session is the surest answer, then the clip's own name, then the archer on screen.
export function archerOf(labels, { sessions, athletes, selectedId }) {
  const linked = labels.shot && sessions.find((s) => s.range?.session_id === labels.shot.session_id);
  if (linked) return linked.athleteId;
  const named = labels.athlete && athletes.find((a) => flat(a.name) === flat(labels.athlete));
  return named ? named.id : selectedId || "";
}

// Phases that are still the app's own guess: saved and shown like any other, but never learned from.
export const guessedIn = (phases) => (phases || []).filter((p) => p.source === "auto" && p.start_s != null).map((p) => p.key);

// What the coach said about the clip, as the record keeps it.
export const saidIn = (labels) => ({
  verdict: labels.verdict || null, faults: [...(labels.faults || [])], notes: labels.notes || "",
  shot: labels.shot ? { session_id: labels.shot.session_id, end: labels.shot.end, arrow: labels.shot.arrow, score: labels.shot.score ?? null } : null,
});

// The same, once the record has moved on since the labels were opened: another device may have added to it. What wasn't
// touched here follows the record; fault by fault, both sides' changes count; a note written on both keeps both.
// opened: saidIn() the record as last read, taken in or saved.
export function catchUp(labels, record, opened) {
  const now = saidIn(labels);
  if (!record || !opened) return now;
  const there = saidIn(record), same = (x, y) => JSON.stringify(x) === JSON.stringify(y), out = {};
  for (const k in now) out[k] = same(now[k], opened[k]) ? there[k] : now[k];
  out.faults = [...there.faults.filter((f) => now.faults.includes(f) || !opened.faults.includes(f)), ...now.faults.filter((f) => !opened.faults.includes(f) && !there.faults.includes(f))];
  if (now.notes && there.notes && !same(now.notes, opened.notes) && !same(there.notes, opened.notes) && !same(now.notes, there.notes)) {
    // whichever side only added lines round the old note takes the other side's version of it in its place; else both stand
    const was = opened.notes, round = (t) => was && `\n${t}\n`.includes(`\n${was}\n`), put = (t, x) => `\n${t}\n`.replace(`\n${was}\n`, () => `\n${x}\n`).slice(1, -1);
    out.notes = round(there.notes) ? put(there.notes, now.notes) : round(now.notes) ? put(now.notes, there.notes) : `${there.notes}\n${now.notes}`;
  }
  return out;
}

export function reviewFromLabels(labels, ctx) {
  // several arrows in one clip: the times are always the first one's, not those of whichever was on screen last
  const phases = labels.arrows?.[0] || labels.phases;
  const at = Object.fromEntries((phases || []).map((p) => [p.key, p.start_s]));
  const slow = slowOf(labels), rel = unsureRelease(phases) ? null : at.release;
  const hold = rel != null && at.anchor != null ? +((rel - at.anchor) / slow).toFixed(3) : null;
  return {
    id: labels.clip, athleteId: archerOf(labels, ctx), athlete: labels.athlete || "",
    date: labels.date || (labels.labelled_at || "").slice(0, 10), cameraAngle: labels.camera_angle || "",
    ...saidIn(labels),
    moves: releaseMoves(labels.points, rel, labels.playback_fps, ctx.aspect, labels.camera_angle, slow),
    // every arrow in the clip, measured (review/form.js), and the tracker its points came from
    forms: formsOf(labels, ctx.aspect),
    engine: labels.engine || "", drill: labels.drill || "",
    slow,
    holdS: hold, phasesMarked: Object.values(at).filter((t) => t != null).length,
    phases: Object.fromEntries(Object.entries(at).filter(([, t]) => t != null).map(([k, t]) => [k, +(+t).toFixed(3)])),
    guessed: guessedIn(phases),
    clipStart: ctx.clipStart || "stance",
    savedAt: labels.labelled_at || null,
  };
}

// Saving labels for a clip that already has a record. The labels opened with that record's verdict, faults, note and
// arrow, so what they say now stands, cleared ones too; only whose clip it is stays with the record.
export const mergeReview = (prev, next) => !prev ? next : { ...prev, ...next, athleteId: prev.free ? "" : prev.athleteId || next.athleteId, ...(prev.free && { athlete: "" }) };

const tagged = (r) => !!(r.verdict || r.faults?.length || r.phasesMarked);

// What the archer screen says about an archer's reviewed clips (clips filmed but not tagged yet count as waiting).
export function reviewFacts(reviews, athleteId) {
  const all = reviews.filter((r) => r.athleteId === athleteId);
  const mine = all.filter(tagged).sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || ""));
  const counts = {};
  for (const r of mine) for (const f of r.faults) counts[f] = (counts[f] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  // a hold between marks nobody confirmed is the app's guess, not the archer's habit
  const holds = mine.filter((r) => !r.guessed?.some((k) => k === "anchor" || k === "release")).map((r) => r.holdS).filter((h) => h != null);
  return {
    count: mine.length, waiting: all.length - mine.length, faulty: mine.filter((r) => r.verdict === "fault").length,
    topFault: top ? { name: top[0], count: top[1] } : null,
    avgHold: holds.length ? holds.reduce((s, h) => s + h, 0) / holds.length : null,
    last: mine[0] || null,
  };
}
