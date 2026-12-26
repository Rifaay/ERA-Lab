// Archers with their own sign-in. A coach makes an invite code for an adult archer; the archer's phone then uploads the
// range sessions it plots, and the coach's app shows them live and copies finished ones into the coach's records.
// Only archers aged 18 or over can be invited: the owner's rule is no children's data on a server.
import { api, token, userId, hash, isAdult } from "./sync.js";
import { FACES, finish, shotIn } from "./range.js";
import { PULSE } from "./readiness.js";
import { CHANGES } from "./tuning.js";
import { getAthletes, getSessions, saveSession } from "./storage.js";

const LINK = "racm_link", SENT = "racm_uploaded", BACK = "racm_history_back", INVITES = "racm_invites", PLANS = "racm_shared_plans";
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const rest = async (path, opt = {}) => api("/rest/v1/" + path, { ...opt, token: await token() });

// The invite as a link (and QR code): opening it starts the archer's sign-up with the code already filled in.
export const INVITE_RE = /^[A-HJ-NP-Z2-9]{8}$/;
export const inviteUrl = (code, at = location) => `${at.origin}${at.pathname}?invite=${code}`;
// Opens WhatsApp or the mail app with the invitation already written; works on a computer too, where there is no share sheet.
export const whatsappUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export const mailUrl = (subject, body) => `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
export const inviteFrom = (search) => { const c = new URLSearchParams(search).get("invite")?.toUpperCase() || ""; return INVITE_RE.test(c) ? c : ""; };

// ── Archer's phone ──────────────────────────────────────────────────────────────────────────────────────
export const saveLink = (row) => put(LINK, row); // the link a request just made, kept like a claimed code
export const myLink = () => get(LINK, null); // { coach_id, athlete_id, name } once joined
// Using a code only puts the archer in the coach's waiting list: nothing is shared until the coach approves (migration 0016).
export const claim = async (code) => {
  const rows = await rest("rpc/claim_invite", { method: "POST", body: { invite_code: code.trim() } });
  if (!rows?.length) throw Object.assign(new Error("That code isn't valid"), { code: "bad_invite" });
  return rows[0]; // { coach_id, athlete_id, name }: the archer is waiting, not linked
};
// "linked", "waiting" or "" (neither), and the name of the archer profile the claim is for.
export const claimStatus = async () => (await rest("rpc/my_claim_status", { method: "POST", body: {} }))?.[0] || { state: "", name: "" };
// Coach: who used a link and is waiting, and the answer.
export const pendingClaims = () => rest("rpc/pending_claims", { method: "POST", body: {} });
export const decideClaim = (code, approve) => rest("rpc/decide_claim", { method: "POST", body: { invite_code: code, approve } });
// After signing in on a new phone: the link lives on the server.
export const loadLink = async () => {
  const rows = await rest(`invites?select=coach_id,athlete_id,name&claimed_by=eq.${userId()}`);
  if (rows[0]) put(LINK, rows[0]); else localStorage.removeItem(LINK);
  return rows[0] || null;
};
// Leaving takes the archer's uploaded sessions with them: deleted first, while the link still says whose they are.
export const leaveCoach = async () => {
  await rest(`archer_sessions?archer_id=eq.${userId()}`, { method: "DELETE" });
  await rest(`arrivals?archer_id=eq.${userId()}`, { method: "DELETE" });
  await rest(`invites?claimed_by=eq.${userId()}`, { method: "DELETE" });
  localStorage.removeItem(LINK); localStorage.removeItem(PLANS); localStorage.removeItem("racm_arrivals_out");
};

// Season plans the coach sent this archer, newest year first. Kept on the phone for the range with no signal.
export const sharedPlans = () => get(PLANS, []);
export const loadSharedPlans = async () => {
  const rows = await rest(`shared_plans?select=year,data,updated_at&archer_id=eq.${userId()}&order=year.desc`);
  put(PLANS, rows);
  return rows;
};

// A new phone: the archer's own finished sessions come back from the server, once per phone and account, so one deleted
// here later stays deleted. A phone that already holds sessions from before this existed is left as it is.
export const restoreHistory = async () => {
  const link = myLink(), uid = userId();
  if (!link || get(BACK) === uid) return 0;
  if (get(BACK) == null && getSessions().length) { put(BACK, uid); return 0; }
  put(BACK, "started"); // a session shot before the first full read must not look like an old phone
  const sent = get(SENT, {}), have = new Set(getSessions().map((x) => shotIn(x)?.session_id));
  let n = 0;
  for (let from = 0; ; from += 100) {
    const rows = await rest(`archer_sessions?select=session_id,data&archer_id=eq.${uid}&ended_by_coach=is.null&data->>end_ms=not.is.null&order=session_id&limit=100&offset=${from}`) || [];
    for (const r of rows) {
      const s = cleanSession(r.data, { id: link.athlete_id, name: link.name });
      if (!s || have.has(s.session_id) || !s.ends.some((e) => e.arrows.length || e.shot)) continue;
      saveSession(finish(s, s.session_id));
      have.add(s.session_id); sent[s.session_id] = hash(JSON.stringify(s)); n++;
    }
    if (rows.length < 100) break;
  }
  put(SENT, { ...get(SENT, {}), ...sent });
  put(BACK, uid);
  return n;
};

// Sends the session being shot and any finished one that changed since it was last sent. Returns how many went.
export const uploadSessions = async (live, sessions) => {
  const link = myLink();
  if (!link) return 0;
  const sent = get(SENT, {});
  const all = [live, ...sessions.map(shotIn)].filter((x) => x?.session_id && x.athlete_id === link.athlete_id);
  const rows = all.filter((x) => sent[x.session_id] !== hash(JSON.stringify(x)));
  if (!rows.length) return 0;
  await rest("archer_sessions?on_conflict=archer_id,session_id", {
    method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
    body: rows.map((x) => ({ session_id: x.session_id, coach_id: link.coach_id, athlete_id: link.athlete_id, data: x })),
  });
  for (const x of rows) sent[x.session_id] = hash(JSON.stringify(x));
  put(SENT, sent);
  return rows.length;
};
// Whether the coach has Live scores open right now (the server decides, by its own clock).
export const coachWatching = async () => Boolean(await rest("rpc/coach_watching", { method: "POST", body: {} }));
export const waiting = (live, sessions) => {
  const link = myLink(), sent = get(SENT, {});
  if (!link) return 0;
  return [live, ...sessions.map(shotIn)].filter((x) => x?.session_id && x.athlete_id === link.athlete_id && sent[x.session_id] !== hash(JSON.stringify(x))).length;
};

// ── Coach's side ────────────────────────────────────────────────────────────────────────────────────────
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 symbols, 8 of them: 40 bits, and none that look alike
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => LETTERS[b % 32]).join("");
export const canInvite = (athlete, today) => isAdult(athlete?.dob, today);

export const invites = () => get(INVITES, []);
export const linkOf = (athleteId) => invites().find((i) => i.athlete_id === athleteId) || null;
export const isExpired = (link, now = Date.now()) => Boolean(link && !link.claimed_by && Date.parse(link.expires_at) < now);
export const isLinked = (athleteId) => Boolean(linkOf(athleteId)?.claimed_by);
export const refreshInvites = async () => {
  const rows = await rest(`invites?select=code,athlete_id,name,claimed_by,expires_at&coach_id=eq.${userId()}`);
  put(INVITES, rows);
  return rows;
};
// What the archer's app gets of a season plan: each week's phase, the days (exercises by name, since the archer
// doesn't have the coach's exercise list) and the competitions. Rules, targets and notes on load stay with the coach.
export const planForArcher = (plan, exercises = []) => {
  const name = new Map(exercises.map((x) => [x.id, x.name]));
  const days = Object.fromEntries(Object.entries(plan.days || {}).filter(([, d]) => d).map(([iso, d]) => [iso, { ...d, exercises: (d.exercises || []).map((id) => name.get(id)).filter(Boolean) }]));
  const targets = Object.fromEntries(Object.entries(plan.targets || {}).filter(([, t]) => +t?.arrows).map(([w, t]) => [w, { arrows: +t.arrows }]));
  return { name: plan.name || "", weeks: plan.weeks || {}, days, targets, comps: (plan.comps || []).map(({ name, date, priority }) => ({ name, date, priority })) };
};
// An archer taken off a plan: that season's copy leaves their phone.
export const unsharePlan = (athleteId, year) => rest(`shared_plans?athlete_id=eq.${encodeURIComponent(athleteId)}&coach_id=eq.${userId()}&year=eq.${year}`, { method: "DELETE" });
export const sharePlan = async (plan, athlete, exercises) => {
  const link = linkOf(athlete.id);
  if (!link?.claimed_by) throw Object.assign(new Error("Not linked"), { code: "unlinked" });
  await rest("shared_plans?on_conflict=coach_id,athlete_id,year", {
    method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
    body: { athlete_id: athlete.id, archer_id: link.claimed_by, year: plan.year, data: planForArcher(plan, exercises) },
  });
};
export const createInvite = async (athlete) => {
  if (!canInvite(athlete)) throw Object.assign(new Error("Only archers aged 18 or over"), { code: "minor" });
  await rest(`invites?athlete_id=eq.${encodeURIComponent(athlete.id)}&coach_id=eq.${userId()}&claimed_by=is.null`, { method: "DELETE" }); // an old, unused code
  const code = newCode();
  await rest("invites", { method: "POST", prefer: "return=minimal", body: { code, athlete_id: athlete.id, name: athlete.name.slice(0, 100) } });
  await refreshInvites();
  return code;
};
// Coach: a copied archer session deleted from the records goes from the cloud too, or the next check copies it back.
export const forgetArcherSession = (session) => rest(`archer_sessions?coach_id=eq.${userId()}&session_id=eq.${encodeURIComponent(session)}`, { method: "DELETE" });
export const unlink = async (athleteId) => {
  await rest(`invites?athlete_id=eq.${encodeURIComponent(athleteId)}&coach_id=eq.${userId()}`, { method: "DELETE" });
  await rest(`archer_sessions?athlete_id=eq.${encodeURIComponent(athleteId)}&coach_id=eq.${userId()}`, { method: "DELETE" });
  await rest(`shared_plans?athlete_id=eq.${encodeURIComponent(athleteId)}&coach_id=eq.${userId()}`, { method: "DELETE" });
  await refreshInvites();
};

// What an archer's phone sent is outside input: keep only the shape the app understands, and bind it to the coach's
// own archer profile whatever the file claims. Returns null when it isn't a range session.
const num = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
// The changes an archer noted after a round of a bare-shaft test: only known fixes and directions get through.
const cleanChanges = (list) => (Array.isArray(list) ? list : []).filter((c) => Object.hasOwn(CHANGES, c?.fix) && CHANGES[c.fix].dirs.includes(c.dir)).slice(0, 6)
  .map((c) => ({ fix: c.fix, dir: c.dir, amount: num(c.amount, 0, 1000), note: text(c.note, 200) }));
const SCORES = new Set(["X", "M", "10", "9", "8", "7", "6", "5", "4", "3", "2", "1"]);
// The opponent's planned arrows stay on the archer's phone: the coach gets what has been revealed.
const cleanMatch = (m) => ({
  format: m.format === "total" ? "total" : "set", opponent: m.opponent === "person" ? "person" : "cpu",
  name: text(m.name, 80), round: text(m.round, 12), event: text(m.event, 120),
  ...(["warm", "mirror", "even", "tough"].includes(m.level) && { level: m.level }),
  ...(["club", "national", "elite"].includes(m.preset) && { preset: m.preset }),
  done: Math.round(num(m.done, 0, 5) ?? 0), result: m.result === "won" || m.result === "lost" ? m.result : null,
  opp: (Array.isArray(m.opp) ? m.opp : []).slice(0, 5).map((o) => ({ total: Math.round(num(o?.total, 0, 30) ?? 0) })),
  ...(m.shootoff && { shootoff: { mine: SCORES.has(String(m.shootoff.mine)) ? String(m.shootoff.mine) : "M", theirs: SCORES.has(String(m.shootoff.theirs)) ? String(m.shootoff.theirs) : "M" } }),
});
export const cleanSession = (d, athlete) => {
  if (!d || d.schema !== "racm.session.v1" || !Array.isArray(d.ends) || d.ends.length > 80 || typeof d.context !== "object" || !d.context) return null;
  if (typeof d.session_id !== "string" || !d.session_id || d.session_id.length > 120 || !Number.isFinite(d.start_ms)) return null;
  const c = d.context, obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const eq = obj(d.equipment), mp = obj(d.mental_pre), post = obj(d.post);
  return {
    schema: d.schema, session_id: d.session_id, athlete: athlete.name, athlete_id: athlete.id, type: text(d.type, 40),
    start_ms: d.start_ms, end_ms: Number.isFinite(d.end_ms) ? d.end_ms : null, tz_offset_min: num(d.tz_offset_min, -900, 900) ?? 0,
    context: {
      distance_m: num(c.distance_m, 1, 150) ?? 18, face: FACES.includes(c.face) ? c.face : "122",
      arrows_per_end: num(c.arrows_per_end, 1, 24) ?? 6, place: text(c.place, 120), wind: text(c.wind, 20) || null, wind_from: text(c.wind_from, 20) || null,
      temp_c: num(c.temp_c, -40, 60), light: text(c.light, 20),
    },
    equipment: { bow: text(eq.bow, 80), draw_weight_lb: num(eq.draw_weight_lb, 0, 100), arrows: text(eq.arrows, 80), draw_length_in: num(eq.draw_length_in, 0, 40), shaft_mm: num(eq.shaft_mm, 0, 15), arrow_count: num(eq.arrow_count, 1, 24), notes: text(eq.notes, 500),
      ...(num(eq.brace_height_cm, 0, 40) != null && { brace_height_cm: num(eq.brace_height_cm, 0, 40) }), ...(num(eq.tiller_mm, -50, 50) != null && { tiller_mm: num(eq.tiller_mm, -50, 50) }), ...(num(eq.nocking_mm, -50, 50) != null && { nocking_mm: num(eq.nocking_mm, -50, 50) }), ...(eq.button && { button: text(eq.button, 40) }) },
    mental_pre: { readiness: num(mp.readiness, 1, 10), confidence: num(mp.confidence, 1, 10), focus: num(mp.focus, 1, 10), energy: num(mp.energy, 1, 10), sleep_h: num(mp.sleep_h, 0, 24), goal: text(mp.goal, 300) },
    ends: d.ends.map((e, i) => ({
      end: i + 1, focus: num(e?.focus, 1, 5), routine: text(e?.routine, 20) || null, notes: text(e?.notes, 500),
      ...(d.tuning && e?.changes?.length && { changes: cleanChanges(e.changes) }),
      ...(num(e?.distance_m, 1, 150) != null && { distance_m: num(e.distance_m, 1, 150) }),
      ...(FACES.includes(e?.face) && { face: e.face }),
      ...((e?.warmup === "face" || e?.warmup === "bale") && { warmup: e.warmup }),
      ...(e?.warmup === "bale" && { shot: Math.round(num(e.shot, 0, 999) ?? 0) }),
      ...(d.match && e?.so === true && { so: true }),
      arrows: (Array.isArray(e?.arrows) ? e.arrows : []).slice(0, 24).map((a, j) => {
        const x = num(a?.x, -1.08, 1.08), y = num(a?.y, -1.08, 1.08), spot = num(a?.spot, 0, 2);
        return {
          arrow: j + 1, plot_ms: Number.isFinite(a?.plot_ms) ? a.plot_ms : d.start_ms, score: SCORES.has(String(a?.score)) ? String(a.score) : null,
          x: y == null ? null : x, y: x == null ? null : y, feel: num(a?.feel, 1, 5), notes: text(a?.notes, 300), ...(spot != null && { spot: Math.round(spot) }), ...(num(a?.no, 1, 24) != null && { no: Math.round(num(a.no, 1, 24)) }),
          ...(d.tuning && { kind: a?.kind === "bare" ? "bare" : "fletched" }),
        };
      }),
    })),
    post: { rating: num(post.rating, 1, 10), effort: num(post.effort, 1, 10), ...Object.fromEntries(PULSE.map((k) => [k, num(post[k], 1, 5)])) }, coach_notes: text(d.coach_notes, 1000),
    ...(d.discipline === "compound" && { discipline: "compound" }),
    ...(d.match && typeof d.match === "object" && { match: cleanMatch(d.match) }),
    ...(d.tuning && typeof d.tuning === "object" && { tuning: { hand: d.tuning.hand === "left" ? "left" : "right", bow: d.tuning.bow === "barebow" ? "barebow" : "recurve", plunger: text(d.tuning.plunger, 40), point: text(d.tuning.point, 40), nock: text(d.tuning.nock, 40) } }),
  };
};

// Rows from archer_sessions, newest first. A row counts as live while unfinished and touched in the last 30 minutes.
// The board asks every 5 seconds, so each pass first reads only who changed when (a few KB), then downloads the sessions
// that did. No clock is compared: a row is fetched again when the server's updated_at differs from the one held.
const COLUMNS = "archer_id,session_id,athlete_id,updated_at,ended_by_coach";
const rowsOf = (extra, columns = `${COLUMNS},data`, limit = 60) => rest(`archer_sessions?select=${columns}&coach_id=eq.${userId()}${extra}&order=updated_at.desc&limit=${limit}`);
const onlyThese = (ids) => `&session_id=in.(${encodeURIComponent(ids.map((id) => JSON.stringify(id)).join(","))})`; // quoted: ids hold the archer's name
const rowKey = (r) => `${r.archer_id} ${r.session_id}`;
let held = { owner: "", rows: new Map() };
export const fetchArcherRows = async () => {
  const owner = userId();
  if (held.owner !== owner) held = { owner, rows: new Map() };
  let list = held.rows.size ? await rowsOf("", COLUMNS) : null;
  const changed = list?.filter((r) => held.rows.get(rowKey(r))?.updated_at !== r.updated_at);
  if (!list || changed.length > 8) list = await rowsOf(""); // first pass, or much to catch up on: one full read
  else if (changed.length) {
    const fresh = new Map((await rowsOf(onlyThese(changed.map((r) => r.session_id)))).map((r) => [rowKey(r), r]));
    list = list.map((r) => fresh.get(rowKey(r)) || r);
  }
  const rows = list.map((r) => ("data" in r ? r : held.rows.get(rowKey(r)) && { ...held.rows.get(rowKey(r)), ...r })).filter(Boolean);
  held = { owner, rows: new Map(rows.map((r) => [rowKey(r), r])) };
  return rows;
};
const sessionsOf = (rows, athletes) =>
  rows.filter((r) => !r.ended_by_coach).map((r) => ({ row: r, athlete: athletes.find((a) => a.id === r.athlete_id) }))
    .filter((x) => x.athlete && isLinked(x.athlete.id))
    .map((x) => ({ athlete: x.athlete, archer: x.row.archer_id, updated: Date.parse(x.row.updated_at), session: cleanSession(x.row.data, x.athlete) }))
    .filter((x) => x.session);
export const liveOf = (rows, athletes, now = Date.now()) => sessionsOf(rows, athletes).filter((x) => !x.session.end_ms && now - x.updated < 30 * 60_000);
// Sessions that ended today (this phone's calendar): the coach can still open them to link ends to video.
// Not the row's updated_at: a later upload of an old session would bring it back.
export const finishedOf = (rows, athletes, now = Date.now()) => sessionsOf(rows, athletes).filter((x) => x.session.end_ms && new Date(x.session.end_ms).toDateString() === new Date(now).toDateString());
// Something wrong with a session (migrations/0009). Coach: end one still being shot (the archer's phone closes it), or
// remove one for good. Archer: take one off the coach's board (discarded on the phone), and see if the coach ended it.
export const endArcherSession = (archer, session) => rest("rpc/end_archer_session", { method: "POST", body: { archer, session } });
export const removeArcherSession = (archer, session) => rest(`archer_sessions?archer_id=eq.${archer}&session_id=eq.${encodeURIComponent(session)}`, { method: "DELETE" });
export const dropUpload = (session) => rest(`archer_sessions?archer_id=eq.${userId()}&session_id=eq.${encodeURIComponent(session)}`, { method: "DELETE" });
export const endedByCoach = async (session) => Boolean((await rest(`archer_sessions?select=session_id&archer_id=eq.${userId()}&session_id=eq.${encodeURIComponent(session)}&ended_by_coach=not.is.null`))?.length);
// Coach: tells the linked archers' apps that Live scores is open.
export const watching = () => rest("rpc/watching", { method: "POST", body: {} });

// Copies each finished session the coach doesn't have yet into the coach's own sessions. Returns how many.
export const importFinished = (rows, { athletes, sessions, saveSession }) => {
  let n = 0;
  const have = new Set(sessions.map((x) => shotIn(x)?.session_id).filter(Boolean));
  for (const r of rows) {
    const athlete = athletes.find((a) => a.id === r.athlete_id);
    if (!athlete || !isLinked(athlete.id) || have.has(r.session_id) || r.ended_by_coach) continue;
    const s = cleanSession(r.data, athlete);
    if (!s || !s.end_ms || s.session_id !== r.session_id || !s.ends.some((e) => e.arrows.length || e.shot)) continue;
    saveSession({ ...finish(s, `archer-${s.session_id}`), fromArcher: true }); // the same id on every device of the coach's, so two devices copying it make one record
    have.add(r.session_id); n++;
  }
  return n;
};

// One pass for the coach: who is linked, what their phones have sent, and finished sessions copied into the coach's
// own records. Returns the rows and how many sessions were copied.
// The board reads only the newest rows. Once per app start, every finished session the coach doesn't have yet is fetched
// too, so one that fell behind the newest 60 while the app was closed isn't lost.
let caughtUp = "";
const olderRows = async () => {
  const have = new Set(getSessions().map((x) => shotIn(x)?.session_id)), missing = [];
  for (let from = 0; ; from += 1000) {
    const page = await rowsOf(`&ended_by_coach=is.null&data->>end_ms=not.is.null&offset=${from}`, "session_id,athlete_id", 1000) || [];
    missing.push(...page.filter((r) => !have.has(r.session_id) && isLinked(r.athlete_id)));
    if (page.length < 1000) break;
  }
  const out = [];
  for (let i = 0; i < missing.length; i += 20) out.push(...await rowsOf(onlyThese(missing.slice(i, i + 20).map((r) => r.session_id))));
  return out;
};
// Only adults may be linked. When the coach saves a linked archer as under 18 and confirms it, the unlink waits here
// until the cloud is reached: it removes that archer's rows there; what was already copied to the coach stays.
const TO_UNLINK = "racm_unlink";
export const queueUnlink = (athleteId) => put(TO_UNLINK, [...new Set([...get(TO_UNLINK, []), athleteId])]);
const unlinkQueued = async () => {
  for (const id of get(TO_UNLINK, [])) {
    const a = getAthletes().find((x) => x.id === id);
    try { if (a && !canInvite(a) && linkOf(id)) await unlink(id); } catch (e) { console.warn("Unlink waits for a connection", e); continue; }
    put(TO_UNLINK, get(TO_UNLINK, []).filter((x) => x !== id));
  }
};
export const pullArchers = async () => {
  await refreshInvites();
  if (!invites().some((i) => i.claimed_by)) { await unlinkQueued(); return { rows: [], copied: 0 }; }
  // if the search for older ones fails, the newest are still read; it is tried again next time
  const older = caughtUp === userId() ? [] : await olderRows().catch((e) => { console.warn("Older sessions not read", e); return null; });
  const rows = await fetchArcherRows();
  const copied = importFinished([...rows, ...(older || [])], { athletes: getAthletes(), sessions: getSessions(), saveSession });
  if (older) caughtUp = userId();
  await unlinkQueued();
  return { rows, copied };
};
