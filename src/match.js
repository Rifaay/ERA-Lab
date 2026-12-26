// A match is a plotted session with `s.match` beside it: the archer's sets are ordinary ends (so every stat and drawing
// works as usual), and only the opponent, the set points and the result live here. Rules: World Archery Book 3, 12.1.4
// (set system, first to 6; compound: 5 ends, highest total) and 12.5.2 (one-arrow shoot-off: score, then closest).
import { scoreOf, scoreValue, rings, newEnd, innerTenFor } from "./range.js";

export const ENDS = 5, PER = 3, POOL = 90, ENOUGH = 30;
export const ROUNDS = ["1/48", "1/32", "1/16", "1/8", "QF", "SF", "bronze", "gold"];
export const LEVELS = ["warm", "mirror", "even", "tough"];
// The opponent's group size against the archer's own: k = 0.8 + 0.2 × a random "form of the day" from this band.
const BAND = { warm: [0.75, 1.75], mirror: [1, 1], even: [0.25, 1.5], tough: [0, 1] };
// Too few arrows of one's own: a set level instead, as a group size in ring widths (about 8.0, 8.8 and 9.4 an arrow).
export const PRESETS = { club: 2.03, national: 1.43, elite: 0.91 };

const total = (arrows) => arrows.reduce((t, a) => t + scoreValue(a.score), 0);

// The archer's last 90 plotted arrows at this distance and face (arrowsOf output, oldest session first).
export const poolOf = (arrows, face, distance) => [...arrows]
  .filter((a) => a.face === face && a.distance === distance && (a.x != null || a.score === "M"))
  .sort((a, b) => a.date.localeCompare(b.date))
  .slice(-POOL)
  .map((a) => (a.score === "M" ? { miss: true } : { x: a.x, y: a.y }));

const gauss = (rnd) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

// One opponent arrow: one of the archer's own, nearer or further from the centre by k; or from the set level's group.
const draw = ({ pool, k, preset, face, shaft, inner, rnd }) => {
  let x, y;
  if (preset) {
    const sd = (PRESETS[preset] * k) / rings(face); // ring widths → face radii
    x = gauss(rnd) * sd; y = gauss(rnd) * sd;
  } else {
    const p = pool[Math.floor(rnd() * pool.length)];
    if (p.miss) return { score: "M", r: 2 }; // a miss stays a miss, however good the form
    x = p.x * k; y = p.y * k;
  }
  return { score: scoreOf(face, x, y, shaft, inner), r: +Math.hypot(x, y).toFixed(4) };
};

// Everything the computer will shoot is drawn now, so nothing can be re-rolled by undoing or reloading.
export function newMatch({ format, opponent, name = "", opponentId = "", round = "", event = "", level = "even", preset = "national", pool = [], face, shaft = 0, discipline, rnd = Math.random }) {
  const base = { format: format === "total" ? "total" : "set", opponent: opponent === "person" ? "person" : "cpu", name, round, event, done: 0, result: null, opp: [] };
  // Another of the coach's archers is kept by id only: a match is copied to the archer's app, their name must not be.
  if (base.opponent === "person") return opponentId ? { ...base, name: "", opponent_id: opponentId } : base;
  const own = pool.length >= ENOUGH, band = own ? BAND[level] || BAND.even : [0.75, 1.25];
  const k = 0.8 + 0.2 * (band[0] + rnd() * (band[1] - band[0]));
  const inner = innerTenFor({ discipline }, face);
  const one = () => draw({ pool, k, preset: own ? null : PRESETS[preset] ? preset : "national", face, shaft, inner, rnd });
  const planned = Array.from({ length: ENDS }, () => { const arrows = Array.from({ length: PER }, one); return { total: total(arrows), arrows }; });
  return { ...base, ...(own ? { level } : { preset }), planned, soPlanned: [one(), one(), one()] };
}

// Set points (or compound totals) of the sets already finished.
export const points = (s) => {
  let me = 0, them = 0;
  for (let i = 0; i < s.match.done; i++) {
    const a = total(s.ends[i]?.arrows || []), b = s.match.opp[i]?.total || 0;
    if (s.match.format === "total") { me += a; them += b; } else if (a > b) me += 2; else if (a < b) them += 2; else { me++; them++; }
  }
  return { me, them };
};

// "play" | "so" (shoot-off) | "won" | "lost"
export const status = (s) => {
  const m = s.match;
  if (m.result) return m.result;
  const p = points(s);
  if (m.format === "set") {
    if (p.me >= 6) return "won";
    if (p.them >= 6) return "lost";
    return m.done >= ENDS ? "so" : "play";
  }
  if (m.done < ENDS) return "play";
  return p.me > p.them ? "won" : p.me < p.them ? "lost" : "so";
};

// Closes the set on screen and reveals the opponent's. A person's total is typed in; the computer's was drawn at the start.
export const finishSet = (s, theirs) => {
  const m = s.match, i = m.done;
  if (m.result || status(s) !== "play" || (s.ends[i]?.arrows.length || 0) < PER) return null;
  m.opp[i] = m.opponent === "cpu" ? m.planned[i] : { total: Math.min(30, Math.max(0, Math.round(+theirs) || 0)) };
  m.done = i + 1;
  const now = status(s);
  if (now === "play" || now === "so") s.ends.push({ ...newEnd(s.ends.length + 1, s.ends[i]), ...(now === "so" && { so: true }) });
  else m.result = now;
  return now;
};

// Settles the shoot-off arrow just shot. theirs: a person's score; closer: "me" | "them" when only distance can decide.
// Returns "won", "lost", "again" (both missed) or "ask" (tied, and a distance is not known).
export const shootOff = (s, { theirs, closer } = {}) => {
  const m = s.match, end = s.ends.at(-1), mine = end?.so && end.arrows[0];
  if (!mine || m.result) return null;
  const tries = s.ends.filter((e) => e.so).length - 1;
  const them = m.opponent === "cpu" ? m.soPlanned[tries % m.soPlanned.length] : { score: String(theirs ?? "") };
  const a = scoreValue(mine.score), b = scoreValue(them.score);
  if (mine.score === "M" && them.score === "M") { s.ends.push({ ...newEnd(s.ends.length + 1, end), so: true }); return "again"; }
  let won;
  if (a !== b) won = a > b;
  else if (them.r != null && mine.x != null) won = Math.hypot(mine.x, mine.y) < them.r;
  else if (closer) won = closer === "me";
  else return "ask";
  m.result = won ? "won" : "lost";
  m.shootoff = { mine: mine.score, theirs: them.score };
  return m.result;
};

// The setting offered next: the last one used, one step up after four wins in the last five matches at that setting.
export const suggestLevel = (sessions, athleteId) => {
  const mine = sessions.filter((x) => x.athleteId === athleteId && x.range?.match?.result && x.range.match.level)
    .sort((a, b) => a.range.start_ms - b.range.start_ms).map((x) => x.range.match);
  const level = mine.at(-1)?.level || "even";
  const run = [];
  for (let i = mine.length - 1; i >= 0 && mine[i].level === level && run.length < 5; i--) run.push(mine[i]);
  const up = run.length === 5 && run.filter((x) => x.result === "won").length >= 4 ? LEVELS[LEVELS.indexOf(level) + 1] : null;
  return { level: up || level, stepped: Boolean(up) };
};


// ── The record, for Stats and the report ──────────────────────────────────────────────────
const avg = (arrows) => { const v = arrows.filter((a) => a.score != null); return v.length ? total(v) / v.length : null; };

// Figures for one archer's logbook entries (any period), real matches and practice (computer) matches apart.
// "Deciding": a set that could end the match (either side on 4 set points or more), or the last compound end.
export const matchStats = (sessions) => {
  const training = avg(sessions.filter((x) => x.range && !x.range.match).flatMap((x) => x.range.ends.filter((e) => !e.warmup).flatMap((e) => e.arrows)));
  const kind = (opponent) => {
    const list = sessions.filter((x) => x.range?.match?.opponent === opponent).sort((a, b) => b.range.start_ms - a.range.start_ms);
    if (!list.length) return null;
    const all = [], first = [], later = [], deciding = [], matches = [];
    let won = 0, lost = 0, setsMe = 0, setsThem = 0, soWon = 0, soShot = 0;
    for (const entry of list) {
      const s = entry.range, m = s.match, p = points(s);
      if (m.result === "won") won++; else if (m.result === "lost") lost++;
      if (m.format === "set" && m.result) { setsMe += p.me; setsThem += p.them; } // an unfinished match is no result
      if (m.shootoff) { soShot++; if (m.result === "won") soWon++; }
      let me = 0, them = 0;
      for (let i = 0; i < m.done; i++) {
        const arrows = s.ends[i]?.arrows || [];
        (i ? later : first).push(...arrows);
        if (m.format === "set" ? me >= 4 || them >= 4 : i === ENDS - 1) deciding.push(...arrows);
        const a = total(arrows), b = m.opp[i]?.total || 0;
        if (a > b) me += 2; else if (a < b) them += 2; else { me++; them++; }
      }
      all.push(...s.ends.filter((e) => !e.warmup).flatMap((e) => e.arrows));
      matches.push({ id: entry.id, date: entry.date, result: m.result, me: p.me, them: p.them, name: m.name, opponent_id: m.opponent_id, level: m.level, preset: m.preset, round: m.round, event: m.event });
    }
    const out = { won, lost, setShare: setsMe + setsThem ? setsMe / (setsMe + setsThem) : null, soWon, soShot, avg: avg(all), arrows: all.length, first: avg(first), later: avg(later), deciding: avg(deciding), matches };
    const findings = [];
    if (training != null && out.avg != null && out.arrows >= 30 && Math.abs(training - out.avg) >= 0.2) findings.push({ kind: training > out.avg ? "below" : "above", v: Math.abs(training - out.avg) });
    if (list.length >= 3 && out.first != null && out.later != null && out.later - out.first >= 0.3) findings.push({ kind: "first", first: out.first, later: out.later });
    if (soShot) findings.push({ kind: "so", won: soWon, n: soShot });
    return { ...out, findings };
  };
  return { training, real: kind("person"), practice: kind("cpu") };
};
