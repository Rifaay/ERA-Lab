// The made-up club that scripts/demo.mjs starts with. Same numbers every time; dates count back from today.
import { newSession, closeSession, newEnd, scoreOf } from "../src/range.js";
import { autoPlan } from "../src/plan.js";

export const COACH = "coach@demo.test", ARCHER = "archer@demo.test", NEW_ARCHER = "new@demo.test", PASSWORD = "Practice-Range-70", CODE = "123456";

let n = 7;
const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
const near = (spread) => ((rand() + rand() + rand()) / 1.5 - 1) * spread;
const DAY = 864e5, ago = (d) => Date.now() - d * DAY, iso = (t) => new Date(t).toISOString().slice(0, 10);

const athletes = [
  { id: "a1", name: "Sam Demo", dob: "1998-03-04", gender: "male", discipline: "recurve", stage: "3", focusArea: ["technical", "mental"] },
  { id: "a2", name: "Lina Demo", dob: "2001-07-19", gender: "female", discipline: "recurve", stage: "2", focusArea: ["technical"] },
  { id: "a3", name: "Noor Demo", dob: "1995-11-02", gender: "female", discipline: "compound", stage: "4", focusArea: ["competition"] },
  { id: "a4", name: "Alexander Montgomery-Fitzgerald Demo", dob: "1989-01-30", gender: "male", discipline: "barebow", stage: "1", focusArea: ["physical"] },
];

export const demoSession = (a, day, spread, { distance = 70, face = "122", ends = 6, live = false } = {}) => {
  const s = newSession({ athlete: a, now: ago(day) - 3 * 36e5, setup: { distance, face, perEnd: 6, type: "Technical", bow: "Demo bow", arrows: "Demo arrows", shaftMm: 5.5, readiness: 4 } });
  s.ends = Array.from({ length: ends }, (_, i) => {
    const e = newEnd(i + 1);
    e.arrows = Array.from({ length: 6 }, (_, j) => {
      const x = +(near(spread) + 0.05).toFixed(3), y = +near(spread).toFixed(3);
      return { arrow: j + 1, plot_ms: s.start_ms + (i * 6 + j) * 30000, score: scoreOf(face, x, y, 5.5), x, y, feel: null, notes: "" };
    });
    return e;
  });
  return live ? s : closeSession(s, `s-${a.id}-${day}`, s.start_ms + 54e5);
};

export const demoRecords = () => {
  const year = new Date().getFullYear(), due = iso(ago(-60));
  const sessions = athletes.flatMap((a, k) => [1, 4, 8, 12, 17, 23, 30, 38, 47, 60].map((d) => demoSession(a, d + k, 0.35 + k * 0.08 + d / 250, a.id === "a3" ? { distance: 50, face: "80r" } : {})));
  const plan = { id: "p1", name: "Demo season", level: "performance", year, archers: ["a1", "a2"], weeks: {}, days: {}, targets: {}, edited: [], rules: { peakArrows: 900 },
    comps: [{ id: "c1", name: "Demo Open", date: `${year}-05-16`, priority: "A" }, { id: "c2", name: "Demo Indoor", date: `${year}-11-21`, priority: "B" }] };
  return {
    athletes, sessions,
    settings: [{ id: "main", coachName: "Demo Coach", club: "Demo Archery Club" }],
    plans: [{ ...plan, ...autoPlan(plan, year) }],
    goals: [
      { id: "g1", athleteId: "a1", name: "Shoot 640 at 70 m", type: "performance", specific: "72 arrows at 70 m", metricLabel: "points", baseline: "600", target: "640", achievable: "", relevant: "", dueDate: due },
      { id: "g2", athleteId: "a2", name: "Same shot routine on every arrow", type: "process", specific: "Routine kept on 50 of 60 arrows", metricLabel: "arrows", baseline: "30", target: "50", achievable: "", relevant: "", dueDate: due },
    ],
    progressLogs: [[40, 604], [25, 612], [10, 621]].map(([d, value], i) => ({ id: `l${i}`, goalId: "g1", date: iso(ago(d)), value, note: "" })),
    checkIns: [{ id: "k1", goalId: "g1", date: iso(ago(9)), status: "on_track", improved: "Steadier release", needsWork: "Wind", action: "One windy session a week" }],
    exercises: [{ id: "e1", athleteId: "a1", name: "Blank bale, eyes closed", category: "technique", sets: "3", reps: "10", frequency: "3 a week", goalLink: "g1", videoUrl: "", notes: "" }],
    attendance: athletes.slice(0, 3).map((a, i) => ({ id: `t${i}`, athleteId: a.id, at: new Date(ago(i)).toISOString(), by: "coach" })),
  };
};

export const seed = async (db, coach, archer) => {
  const rows = Object.entries(demoRecords()).flatMap(([kind, list]) => list.map((data) => ({ coach_id: coach, kind, id: data.id, data })));
  await db.query("insert into records (coach_id, kind, id, data) select coach_id, kind, id, data from jsonb_populate_recordset(null::records, $1::jsonb)", [JSON.stringify(rows)]);
  await db.query("insert into invites (code, coach_id, athlete_id, name, claimed_by) values ('DEMAAAAA', $1, 'a1', 'Sam Demo', $2), ('DEMQCQDE', $1, 'a2', 'Lina Demo', null)", [coach, archer]);
  await db.query("update profiles set username = case id when $1 then 'demo_coach' else 'demo_sam' end where id in ($1, $2)", [coach, archer]);
  const live = demoSession(athletes[0], 0.13, 0.4, { ends: 2, live: true });
  await db.query("insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) values ($1, $2, $3, 'a1', $4)", [archer, live.session_id, coach, live]);
};
