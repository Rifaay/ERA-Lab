// An archer's equipment log: every setup they have used, oldest first; the last one is the current setup.
// It lives on the athlete record (athlete.gear), so it saves and syncs with the athlete. Sessions copy the current
// setup when they start, so a session always shows what it was shot with, whatever the archer changes later.
import { getAthletes, saveAthlete, getRange, uid } from "./storage.js";
import { isoDay } from "./stats.js";

export const SHAFTS = ["4.2", "5.5", "6.0"]; // common shaft widths in mm; "Other" takes any value
const FIELDS = ["bowType", "bow", "drawWeight", "drawLength", "arrows", "shaftMm", "arrowCount", "notes"];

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
export const gearSetup = (g) => ({ bowType: g?.bowType || "", bow: g?.bow || "", drawWeight: g?.drawWeight || "", arrows: g?.arrows || "", drawLength: g?.drawLength || "", eqNotes: g?.notes || "", shaftMm: g?.shaftMm || "", arrowCount: g?.arrowCount || "" });

// "Hoyt · 38 lb · 5.5 mm": one line for a summary.
export const gearLine = (g, u = { lb: "lb", in: "in", mm: "mm" }) => !g ? "" : [g.bow, g.drawWeight && `${g.drawWeight} ${u.lb}`, g.arrows, g.shaftMm && `${g.shaftMm} ${u.mm}`].filter(Boolean).join(" · ");
