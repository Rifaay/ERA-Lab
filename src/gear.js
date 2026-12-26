// An archer's equipment log: every setup they have used, oldest first; the last one is the current setup.
// It lives on the athlete record (athlete.gear), so it saves and syncs with the athlete. Sessions copy the current
// setup when they start, so a session always shows what it was shot with, whatever the archer changes later.
import { getAthletes, saveAthlete, getRange, uid } from "./storage.js";
import { isoDay } from "./stats.js";

export const SHAFTS = ["4.2", "5.5", "6.0"]; // common shaft widths in mm; "Other" takes any value
const FIELDS = ["bowType", "bow", "drawWeight", "drawLength", "arrows", "shaftMm", "arrowCount", "braceHeight", "tiller", "nocking", "button", "notes"];

export const gearOf = (id) => getAthletes().find((a) => a.id === id)?.gear || [];
export const currentGear = (id) => gearOf(id).at(-1) || null;

// "new": a changed setup, kept beside the old one. "fix": a correction, written over the current one.
// Pure: returns the new list.
export const nextGear = (list, entry, mode, today, id) => {
  const clean = Object.fromEntries(FIELDS.map((k) => [k, String(entry[k] ?? "").trim()]));
  if (mode === "fix" && list.length) return [...list.slice(0, -1), { ...list.at(-1), ...clean }];
  return [...list, { id, from: today, ...clean }];
};

export const saveGear = (athleteId, entry, mode) => {
  const a = getAthletes().find((x) => x.id === athleteId);
  if (a) saveAthlete({ ...a, gear: nextGear(a.gear || [], entry, mode, isoDay(new Date()), uid()) });
};

// The setup an older version remembered with the last session: offered as the first entry, so nothing is retyped.
export const legacyGear = (id) => {
  const s = getRange().setups?.[id];
  return s && (s.bow || s.drawWeight || s.arrows || s.drawLength || s.eqNotes)
    ? { bow: s.bow || "", drawWeight: s.drawWeight || "", drawLength: s.drawLength || "", arrows: s.arrows || "", shaftMm: "", notes: s.eqNotes || "" } : null;
};

// What the session setup carries from the current gear (newSession reads these names).
export const gearSetup = (g) => ({ bowType: g?.bowType || "", bow: g?.bow || "", drawWeight: g?.drawWeight || "", arrows: g?.arrows || "", drawLength: g?.drawLength || "", eqNotes: g?.notes || "", shaftMm: g?.shaftMm || "", arrowCount: g?.arrowCount || "", braceHeight: g?.braceHeight || "", tiller: g?.tiller || "", nocking: g?.nocking || "", button: g?.button || "" });

// "Hoyt · 38 lb · 5.5 mm": one line for a summary.
export const gearLine = (g, u = { lb: "lb", in: "in", mm: "mm" }) => !g ? "" : [g.bow, g.drawWeight && `${g.drawWeight} ${u.lb}`, g.arrows, g.shaftMm && `${g.shaftMm} ${u.mm}`].filter(Boolean).join(" · ");

// A setup as [field, label, value] rows, empty ones left out. q: tr.equip.
export const gearRows = (g, q) => [
  ["bowType", q.bowType, g.bowType === "compound" ? q.compound : q.notCompound], ["bow", q.bow, g.bow], ["drawWeight", q.drawWeight, g.drawWeight && `${g.drawWeight} ${q.lb}`],
  ["drawLength", q.drawLength, g.drawLength && `${g.drawLength} ${q.in}`], ["arrows", q.arrows, g.arrows], ["shaftMm", q.shaft, g.shaftMm && `${g.shaftMm} ${q.mm}`], ["arrowCount", q.arrowCount, g.arrowCount],
  ["braceHeight", q.braceHeight, g.braceHeight && `${g.braceHeight} ${q.cm}`], ["tiller", q.tiller, g.tiller && `${g.tiller} ${q.mm}`], ["nocking", q.nocking, g.nocking && `${g.nocking} ${q.mm}`],
  ["button", q.button, g.button], ["notes", q.notes, g.notes],
].filter(([, , v]) => v).map(([k, label, v]) => [k, label.replace(/ \([^)]*\)$/, ""), v]); // the unit is with the value

// What a setup changed from the one before it: [label, new value] ("–" when it was cleared).
// changeLine: the same as one line; the marks keep an English value in order inside Arabic text.
export const gearChanges = (before, g, q) => {
  const now = gearRows(g, q), was = gearRows(before, q);
  return [...now, ...was.filter(([k]) => !now.some(([n]) => n === k)).map(([k, label]) => [k, label, "–"])]
    .filter(([k]) => String(before[k] ?? "") !== String(g[k] ?? "")).map(([, label, v]) => [label, v]);
};
export const changeLine = (before, g, q) => gearChanges(before, g, q).map(([label, v]) => `${label}: \u2068${v}\u2069`).join(" · ");

const ofSession = ({ date, range: { equipment: e = {}, discipline } }) => Object.fromEntries(Object.entries({
  from: date, bowType: discipline, bow: e.bow, drawWeight: e.draw_weight_lb, drawLength: e.draw_length_in, arrows: e.arrows, shaftMm: e.shaft_mm, arrowCount: e.arrow_count,
  braceHeight: e.brace_height_cm, tiller: e.tiller_mm, nocking: e.nocking_mm, button: e.button, notes: e.notes }).map(([k, v]) => [k, String(v ?? "")]));

// For the report: the setup in use at the end of a period and each change made in it. An archer who shoots with their own
// app keeps the log on their phone, so the coach's copy is read from the setups their sessions were shot with.
export const gearIn = (list = [], sessions, { from, to }) => {
  const same = (a, b) => FIELDS.every((k) => (a[k] || "") === (b[k] || ""));
  const log = list.length ? list.filter((g) => !g.from || g.from <= to)
    : sessions.filter((x) => x.range).sort((a, b) => a.range.start_ms - b.range.start_ms).map(ofSession)
      .filter((g) => FIELDS.some((k) => g[k])).filter((g, i, all) => !i || !same(all[i - 1], g));
  return { now: log.at(-1) || null, changes: log.map((g, i) => ({ g, before: log[i - 1] })).filter((x) => x.before && x.g.from >= from) };
};
