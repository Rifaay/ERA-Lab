// Attendance. One record is one arrival: { id, athleteId, at (ms), by: "coach" | "archer" }. The coach's records sync
// like the others; a linked archer's check-in waits on the server (migrations/0022) until the coach answers it.
import { api, token, userId } from "./sync.js";
import { myLink } from "./archer.js";
import { getAttendance, saveArrival, uid } from "./storage.js";
import { isoDay } from "./stats.js";

export const SAME_ARRIVAL = 3600_000; // closer together than this is one arrival: a double tap, or both marking it
const OUTBOX = "racm_arrivals_out"; // the archer's check-ins still to send, and when they last tapped
const WEEK = 7 * 86400_000;
const rest = async (path, opt = {}) => api("/rest/v1/" + path, { ...opt, token: await token() });
const get = () => { try { return JSON.parse(localStorage.getItem(OUTBOX)) || {}; } catch { return {}; } };
const put = (v) => { localStorage.setItem(OUTBOX, JSON.stringify(v)); window.dispatchEvent?.(new Event("racm-arrivals")); };

export const dayOf = (at) => isoDay(new Date(at));
export const now = () => Date.now(); // screens ask here: the lint rule rejects Date.now() inside a component
export const arrivalsOn = (list, day) => list.filter((x) => dayOf(x.at) === day).sort((a, b) => a.at - b.at);
export const daysIn = (list, athleteId, month) => new Set(list.filter((x) => x.athleteId === athleteId).map((x) => dayOf(x.at)).filter((d) => d.startsWith(month))).size;
// "HH:MM" on a "YYYY-MM-DD", in this phone's time.
export const onDay = (day, time) => { const [y, m, d] = day.split("-").map(Number), [h, min] = time.split(":").map(Number); return new Date(y, m - 1, d, h, min).getTime(); };
export const timeOf = (at) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

// Coach: writes an arrival unless this archer already has one within the hour. Returns whether it was written.
export const addArrival = ({ id = uid(), athleteId, at, by = "coach" }) => {
  if (getAttendance().some((x) => x.id !== id && x.athleteId === athleteId && Math.abs(x.at - at) < SAME_ARRIVAL)) return false;
  saveArrival({ id, athleteId, at, by });
  return true;
};

// ── Coach: check-ins waiting for an answer ──
export const pendingArrivals = () => rest(`arrivals?select=archer_id,id,athlete_id,at&coach_id=eq.${userId()}&order=at`);
export const decideArrival = async (row, approve) => {
  if (approve) addArrival({ id: row.id, athleteId: row.athlete_id, at: Date.parse(row.at), by: "archer" });
  try { await rest("rpc/decide_arrival", { method: "POST", body: { archer: row.archer_id, arrival: row.id, approve } }); }
  catch (e) { if (e.message !== "nothing waiting") throw e; } // answered already: the first reply was lost
};

// ── Archer's phone ──
export const lastCheckIn = () => get().last || 0;
export const unsent = () => (get().queue || []).length;
export const refused = () => Boolean(get().refused);
// Kept on the phone first, with the time of the tap: there may be no signal at the range.
export const checkIn = (now = Date.now()) => {
  const s = get();
  if (now - (s.last || 0) < SAME_ARRIVAL) return false;
  put({ last: now, queue: [...(s.queue || []), { id: uid(), at: now }] });
  return true;
};
let sending = null;
const send = async () => {
  const link = myLink();
  if (!link) return;
  for (const x of get().queue || []) {
    let lost = x.at < Date.now() - WEEK; // the server takes a week, no older
    if (!lost) try {
      await rest("arrivals?on_conflict=archer_id,id", { method: "POST", prefer: "resolution=ignore-duplicates,return=minimal", body: { id: x.id, coach_id: link.coach_id, athlete_id: link.athlete_id, at: new Date(x.at).toISOString() } });
    } catch (e) {
      if (e.code !== "42501") throw e; // no signal or a limit: it stays and goes later
      lost = true; // the server's rules refuse it (the phone's clock is wrong, or the link is gone): never accepted
    }
    const s = get();
    put({ ...s, queue: (s.queue || []).filter((q) => q.id !== x.id), ...(lost ? { refused: true, last: 0 } : { refused: false }) });
  }
};
export const sendCheckIns = () => (sending ||= send().finally(() => { sending = null; }));
// Whether a sent check-in is still waiting for the coach.
export const waitingForCoach = async () => (await rest(`arrivals?select=id&archer_id=eq.${userId()}&limit=1`)).length > 0;
