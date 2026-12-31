import { download } from "./download.js";
import { pack, unpack } from "./pack.js";
import { deleteClipsOf, clearClips } from "./clipStore.js";

const KEY = {
  athletes:      "racm_athletes",
  sessions:      "racm_sessions",
  assessments:   "racm_assessments",
  plans:         "racm_plans",
  goals:         "racm_goals",
  progressLogs:  "racm_progress_logs",
  checkIns:      "racm_checkins",
  exercises:     "racm_exercises",
  goalTemplates: "racm_goal_templates",
  settings:      "racm_settings",
  attendance:    "racm_attendance",
  reviews:       "racm_reviews", // one short record per reviewed clip; the full labels stay next to the clip on disk
  range:         "racm_range", // {live: the session being shot, setups: {athleteId: last setup}}
};
// Every kind that is a list of records: what a backup holds and what syncs. `settings` is one object, `range` stays on the device.
export const RECORD_LISTS = Object.keys(KEY).filter((k) => k !== "settings" && k !== "range");

const DAMAGED = "racm_damaged";
export const damaged = () => { try { return JSON.parse(localStorage.getItem(DAMAGED)) || []; } catch { return []; } };
export const repaired = (kind) => { if (damaged().includes(kind)) localStorage.setItem(DAMAGED, JSON.stringify(damaged().filter((x) => x !== kind))); };

// Unpacking costs tens of milliseconds on a long history and screens read the same list several times, so the last
// text of each key is kept. The parse stays per call: callers change what they are given.
const unpacked = new Map(); // key → [raw, text]
const textOf = (k, raw) => {
  const last = unpacked.get(k);
  if (last?.[0] === raw) return last[1];
  const text = unpack(raw);
  unpacked.set(k, [raw, text]);
  return text;
};

const load = (k, def) => {
  const raw = localStorage.getItem(k);
  const fallback = JSON.parse(def);
  if (raw == null) return fallback;
  try {
    const v = JSON.parse(textOf(k, raw));
    if (!v || typeof v !== "object" || Array.isArray(v) !== Array.isArray(fallback)) throw new Error("wrong shape");
    return v;
  } catch (e) {
    // Move the bad value aside so the next save can't overwrite it. Remove first: a copy could exceed the quota.
    localStorage.removeItem(k);
    localStorage.setItem(`${k}_corrupt`, raw);
    // sync.js must not read the empty list as "everything was deleted": it takes the cloud's copy back instead
    const kind = Object.keys(KEY).find((x) => KEY[x] === k);
    if (kind) localStorage.setItem(DAMAGED, JSON.stringify([...new Set([...damaged(), kind])]));
    console.error(`Unreadable data in ${k}, moved to ${k}_corrupt`, e);
    window.alert(`Some saved data could not be read and was set aside (${k}).\nتعذّرت قراءة بعض البيانات المحفوظة وتم عزلها.`);
    return fallback;
  }
};

// Only the sessions grow without end, so only they are packed, and only once they are long: a small history stays
// plain text. shortcut: about 6,000 sessions fit this way; past that they need IndexedDB.
export const PACK_OVER = 500_000;
const encode = (k, v) => {
  const text = JSON.stringify(v);
  return k === KEY.sessions && text.length > PACK_OVER ? pack(text) : text;
};

const store = (k, v) => {
  try {
    localStorage.setItem(k, encode(k, v));
    window.dispatchEvent?.(new CustomEvent("racm-change", { detail: { cloud: k !== KEY.range } })); // sync.js sends the change to the cloud copy; the session being shot is not part of it
  } catch (e) {
    window.alert("Could not save: device storage is full. Download a backup and free up space.\nتعذّر الحفظ: مساحة التخزين ممتلئة. نزّل نسخة احتياطية ثم أفرغ مساحة.");
    throw e; // stop the caller from reporting a successful save
  }
};

// For sync.js: read or replace one kind as stored. Settings is an object, every other kind a list.
export const readKind  = (kind) => load(KEY[kind], kind === "settings" ? '{"coachName":"","club":""}' : "[]");
export const writeKind = (kind, v) => { localStorage.setItem(KEY[kind], encode(KEY[kind], v)); window.dispatchEvent?.(new Event("racm-synced")); };

const upsert = (k, item) => {
  const list = load(k, "[]");
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx >= 0) list[idx] = item; else list.push(item);
  store(k, list);
};

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(36).padStart(2, "0")).join(""));

// ── Athletes ──────────────────────────────────────────────────────────────
export const getAthletes  = () => load(KEY.athletes, "[]");
export const saveAthlete  = (a) => upsert(KEY.athletes, a);
// Removes everything recorded about the athlete, as the confirm prompt promises.
// A backup downloads first: that file is the only undo, and must itself be deleted for a real erasure request.
export const deleteAthlete = (id) => {
  exportBackup();
  const goalIds = new Set(getGoals().filter((g) => g.athleteId === id).map((g) => g.id));
  const theirs = (x) => x.athleteId === id || goalIds.has(x.goalId);
  for (const k of ["sessions", "assessments", "goals", "progressLogs", "checkIns", "reviews", "attendance"]) {
    store(KEY[k], load(KEY[k], "[]").filter((x) => !theirs(x)));
  }
  // A plan made for this archer alone (named after them) goes; a plan others follow stays, without them.
  store(KEY.plans, getPlans().filter((p) => p.athleteId !== id).map((p) => ({ ...p, archers: p.archers.filter((a) => a !== id) })));
  const range = getRange();
  if (range.live?.athlete_id === id) range.live = null;
  delete range.setups?.[id];
  saveRange(range);
  store(KEY.athletes, getAthletes().filter((a) => a.id !== id)); // last: if a step fails, the athlete is still there to retry
  deleteClipsOf(id).catch((e) => console.error("Could not delete the archer's clips", e)); // their video on this device too
};

// ── Range (live session and each athlete's last setup) ─────────────────────
export const getRange  = () => load(KEY.range, "{}");
export const saveRange = (r) => store(KEY.range, r);

// ── Attendance (rules in attendance.js) ──────────────────────────────────
export const getAttendance = () => load(KEY.attendance, "[]");
export const saveArrival = (a) => upsert(KEY.attendance, a);
export const deleteArrival = (id) => store(KEY.attendance, getAttendance().filter((a) => a.id !== id));

// ── Video reviews ─────────────────────────────────────────────────────────
// An athlete's bare-shaft tests, newest first.
export const testsOf = (athleteId) => getSessions().filter((x) => x.athleteId === athleteId && x.test).sort((a, b) => b.test.start_ms - a.test.start_ms);

export const getReviews = () => load(KEY.reviews, "[]");
export const saveReview = (r) => upsert(KEY.reviews, r); // saving a clip again replaces its record
export const deleteReview = (id) => store(KEY.reviews, getReviews().filter((r) => r.id !== id));

// ── Sessions ─────────────────────────────────────────────────────────────
export const getSessions = () => load(KEY.sessions, "[]");
export const saveSession = (s) => { const list = getSessions(); list.push(s); store(KEY.sessions, list); };
export const deleteSession = (id) => store(KEY.sessions, getSessions().filter((s) => s.id !== id));

// ── Assessments ──────────────────────────────────────────────────────────
export const getAssessments  = () => load(KEY.assessments, "[]");
export const saveAssessment  = (a) => { const list = getAssessments(); list.push(a); store(KEY.assessments, list); };

// ── Plans ─────────────────────────────────────────────────────────────────
// A plan is the coach's, not one archer's: a name, a level, one season (a calendar year) and the archers who follow
// it. An archer follows at most one plan a season. Plans from before (one per archer) read as plans with that archer.
export const LEVELS = { foundation: 400, developing: 600, performance: 900, elite: 1200 }; // the season's biggest week, in arrows
const upPlan = (p) => (Array.isArray(p.archers) ? p : {
  ...p, archers: p.athleteId ? [p.athleteId] : [],
  name: p.name || `${getAthletes().find((a) => a.id === p.athleteId)?.name || "Plan"} ${p.year}`,
});
export const getPlans = () => load(KEY.plans, "[]").map(upPlan);
export const getPlanById = (id) => getPlans().find((p) => p.id === id) || null;
export const planFor = (athleteId, year) => getPlans().find((p) => p.year === year && p.archers.includes(athleteId)) || null;
export const savePlan = (plan) => upsert(KEY.plans, plan);
export const newPlan = ({ name, level = "performance", year }) => {
  const p = { id: uid(), name: name.trim(), level, year, archers: [], weeks: {}, days: {}, comps: [], targets: {}, edited: [], rules: { peakArrows: LEVELS[level] ?? LEVELS.performance } };
  savePlan(p);
  return p;
};
export const deletePlan = (id) => store(KEY.plans, load(KEY.plans, "[]").filter((p) => p.id !== id));
// Who follows a plan. Ticking an archer moves them off any other plan of the same season.
export const assignArchers = (planId, ids) => {
  const plans = getPlans(), plan = plans.find((p) => p.id === planId);
  if (!plan) return;
  const on = new Set(ids);
  store(KEY.plans, plans.map((p) => p.id === planId ? { ...p, archers: [...on] } : p.year === plan.year ? { ...p, archers: p.archers.filter((a) => !on.has(a)) } : p));
};

// ── Goals ──────────────────────────────────────────────────────────────────
export const getGoals    = () => load(KEY.goals, "[]");
export const saveGoal    = (g) => upsert(KEY.goals, g);
export const deleteGoal  = (id) => {
  store(KEY.goals,        getGoals().filter((g) => g.id !== id));
  store(KEY.progressLogs, getProgressLogs().filter((l) => l.goalId !== id));
  store(KEY.checkIns,     getCheckIns().filter((c) => c.goalId !== id));
};

// ── Progress Logs ──────────────────────────────────────────────────────────
export const getProgressLogs    = () => load(KEY.progressLogs, "[]");
export const saveProgressLog    = (l) => { const list = getProgressLogs(); list.push({ ...l, id: uid() }); store(KEY.progressLogs, list); };
export const deleteProgressLog  = (id) => store(KEY.progressLogs, getProgressLogs().filter((l) => l.id !== id));

// ── Check-ins ─────────────────────────────────────────────────────────────
export const getCheckIns    = () => load(KEY.checkIns, "[]");
export const saveCheckIn    = (c) => { const list = getCheckIns(); list.push({ ...c, id: uid() }); store(KEY.checkIns, list); };
export const deleteCheckIn  = (id) => store(KEY.checkIns, getCheckIns().filter((c) => c.id !== id));

// ── Exercises ─────────────────────────────────────────────────────────────
export const getExercises    = () => load(KEY.exercises, "[]");
export const saveExercise    = (ex) => upsert(KEY.exercises, ex);
export const deleteExercise  = (id) => store(KEY.exercises, getExercises().filter((ex) => ex.id !== id));

// ── Goal Templates (Goal Library) ─────────────────────────────────────────
export const getGoalTemplates   = () => load(KEY.goalTemplates, "[]");
export const saveGoalTemplate   = (t) => upsert(KEY.goalTemplates, t);

// ── Settings ──────────────────────────────────────────────────────────────
export const getSettings  = () => load(KEY.settings, '{"coachName":"","club":""}');
export const saveSettings = (s) => store(KEY.settings, s);

// ── Helpers ───────────────────────────────────────────────────────────────
export const calcAgeBand = (dob) => {
  if (!dob) return null;
  const today = new Date();
  const birth = new Date(dob);
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  if (age <= 13) return "youth";
  if (age <= 17) return "junior";
  if (age <= 39) return "adult";
  return "master";
};

// World Archery's own category for an archer, as division, class and code: "RU18M" (Book 2, 4.2 to 4.4). The class goes by
// the birthday reached in the competition's year, not the age today: U15 to 14, U18 to 17, U21 to 20, 50+ from 50.
// No connection with calcAgeBand, which is the coach's training model.
export const calcWACategory = ({ discipline, gender, dob, gear } = {}, year = new Date().getFullYear()) => {
  const age = year - parseInt(dob);
  if (!(age >= 0)) return null;
  const division = gear?.at(-1)?.bowType === "compound" ? "C" : discipline === "barebow" ? "B" : "R";
  const sex = gender === "female" ? "W" : "M", cls = age <= 14 ? "U15" : age <= 17 ? "U18" : age <= 20 ? "U21" : age >= 50 ? "50" : "";
  return { code: division + cls + sex, division, cls, sex };
};

export const storageUsageKB = () => {
  let total = 0;
  for (const k of Object.values(KEY)) {
    total += (localStorage.getItem(k) || "").length;
  }
  return Math.round(total / 1024 * 10) / 10;
};

// ── Backup / Restore ──────────────────────────────────────────────────────
export const exportBackup = () => {
  const data = {
    version: 2, exported: new Date().toISOString(),
    ...Object.fromEntries(RECORD_LISTS.map((k) => [k, k === "plans" ? getPlans() : load(KEY[k], "[]")])),
    settings:      getSettings(),
    syncConflicts: JSON.parse(localStorage.getItem("racm_sync_conflicts") || "[]"), // cloud versions that lost to this device's
  };
  download(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), `racm-backup-${new Date().toISOString().slice(0, 10)}.json`);
  localStorage.setItem("racm_last_backup", new Date().toISOString());
};

const isRecords = (a) => Array.isArray(a) && a.every((x) => x && typeof x === "object" && !Array.isArray(x));

export const importBackup = (jsonString) => {
  const d = JSON.parse(jsonString);
  // Validate everything before touching stored data.
  if (!d || d.version > 2) throw new Error("Unsupported backup");
  if (!isRecords(d.athletes) || !d.athletes.every((a) => typeof a.id === "string" && typeof a.name === "string")) throw new Error("Invalid backup");
  if (RECORD_LISTS.some((k) => d[k] !== undefined && !isRecords(d[k]))) throw new Error("Invalid backup");
  if (d.settings !== undefined && !isRecords([d.settings])) throw new Error("Invalid backup");

  if (getAthletes().length) exportBackup(); // safety copy: restoring replaces everything

  const before = Object.values(KEY).map((k) => [k, localStorage.getItem(k)]);
  try {
    for (const k of RECORD_LISTS) store(KEY[k], d[k] || []);
    if (d.settings) store(KEY.settings, d.settings);
  } catch (e) {
    for (const [k, v] of before) { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
    throw e;
  }
};

// Another account is taking this device over: every record and clip goes; the sign-in, the PIN and the language stay.
const OF_THE_DEVICE = ["racm_auth", "racm_lock", "racm_ui", "racm_seen"];
export const clearRecords = () => {
  for (const k of Object.keys(localStorage)) if (k.startsWith("racm_") && !OF_THE_DEVICE.includes(k)) localStorage.removeItem(k);
  return clearClips().catch((e) => console.error("Could not clear the clips", e));
};

// A form saved after newer data arrived: only what the person changed since opening it is written over the newest record.
export const mergeEdit = (newest, opened, form) => (newest
  ? { ...newest, ...Object.fromEntries(Object.entries(form).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(opened?.[k]))) }
  : form);

// Only RACM's keys: localStorage is shared with anything else on this origin.
export const clearAllData = () => {
  Object.keys(localStorage).filter((k) => k.startsWith("racm_")).forEach((k) => localStorage.removeItem(k));
  return clearClips().catch((e) => console.error("Could not clear the clips", e)); // callers that reload next must wait for this
};
