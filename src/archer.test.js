import test from "node:test";
import assert from "node:assert/strict";

let mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = {};
const { newSession, record, finish } = await import("./range.js");
const A = await import("./archer.js");

const adult = { id: "a1", name: "Sam", dob: "1990-01-01" };
const shot = () => {
  const s = newSession({ athlete: adult, setup: { distance: "18", face: "40", perEnd: "3", type: "Technical" }, now: 1000 });
  record(s, 0, null, { x: 0.1, y: 0.1, score: "9" }, 2000);
  return s;
};
const signIn = () => mem.set("racm_auth", JSON.stringify({ email: "x@y", token: "t", refresh: "r", expires: Date.now() + 3.6e6, uid: "u1", aal: "aal2" }));

test("invite codes are 8 unambiguous characters; only adults can be invited", () => {
  for (let i = 0; i < 50; i++) assert.match(A.newCode(), /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(A.canInvite(adult), true);
  assert.equal(A.canInvite({ id: "c", name: "Kid", dob: "2015-01-01" }), false);
  assert.equal(A.canInvite({ id: "n", name: "No date" }), false);
});

test("a session from an archer's phone is rebuilt to the known shape and bound to the coach's own profile", () => {
  const s = shot();
  const evil = { ...s, athlete_id: "someone-else", athlete: "<img onerror=x>", extra: { big: "x".repeat(5000) }, context: { ...s.context, face: "999", distance_m: 1e9 } };
  evil.ends[0].arrows.push({ arrow: 9, score: "<b>", x: 55, y: "no", notes: "n".repeat(900), spot: 7 });
  const c = A.cleanSession(evil, adult);
  assert.equal(c.athlete_id, "a1"); assert.equal(c.athlete, "Sam"); assert.equal("extra" in c, false);
  assert.equal(c.context.face, "122"); assert.equal(c.context.distance_m, 150);
  assert.deepEqual([c.ends[0].arrows[0].score, c.ends[0].arrows[0].x], ["9", 0.1]);
  const bad = c.ends[0].arrows[1];
  assert.deepEqual([bad.score, bad.x, bad.y, bad.notes.length, bad.spot], [null, null, null, 300, 2]);
  for (const junk of [null, {}, { schema: "racm.session.v1" }, { ...s, ends: "x" }, { ...s, session_id: "" }]) assert.equal(A.cleanSession(junk, adult), null);
});

test("the archer's phone sends a session once, and again only after it changes", async () => {
  mem = new Map(); signIn();
  mem.set("racm_link", JSON.stringify({ coach_id: "c1", athlete_id: "a1", name: "Sam" }));
  const posts = [];
  globalThis.fetch = async (url, o) => { posts.push(JSON.parse(o.body)); return { ok: true, status: 201, text: async () => "" }; };
  const s = shot();
  assert.equal(A.waiting(s, []), 1);
  assert.equal(await A.uploadSessions(s, []), 1);
  assert.deepEqual([posts[0][0].coach_id, posts[0][0].athlete_id, posts[0][0].session_id], ["c1", "a1", s.session_id]);
  assert.equal(await A.uploadSessions(s, []), 0);
  record(s, 0, null, { x: 0, y: 0, score: "X" }, 9000);
  assert.equal(await A.uploadSessions(s, [{ range: { ...s, athlete_id: "not-me" } }]), 1, "only the changed session, never another archer's");
  mem.delete("racm_link");
  assert.equal(await A.uploadSessions(s, []), 0, "not linked: nothing leaves");
});

test("a new phone gets the archer's own sessions back once; a deleted one stays deleted", async () => {
  mem = new Map(); signIn();
  mem.set("racm_link", JSON.stringify({ coach_id: "c1", athlete_id: "a1", name: "Sam" }));
  const s = shot(); s.end_ms = 5000;
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(url); return { ok: true, status: 200, text: async () => JSON.stringify([{ session_id: s.session_id, data: s }]) }; };
  assert.equal(await A.restoreHistory(), 1);
  const kept = JSON.parse(mem.get("racm_sessions"));
  assert.deepEqual([kept.length, kept[0].athleteId, kept[0].score], [1, "a1", "9"]);
  assert.match(asked[0], /archer_id=eq\.u1/);
  assert.equal(A.waiting(null, kept), 0, "nothing to send back");
  mem.set("racm_sessions", "[]");
  assert.equal(await A.restoreHistory(), 0);
  assert.equal(asked.length, 1);
});

test("the coach's app shows unfinished sessions as live and copies each finished one once, for linked archers only", () => {
  mem = new Map();
  mem.set("racm_invites", JSON.stringify([{ code: "ABCDEFGH", athlete_id: "a1", claimed_by: "u9" }, { code: "ABCDEFGJ", athlete_id: "a2", claimed_by: null }]));
  const live = shot(), done = finish(shot(), "x").range;
  done.session_id = "done-1";
  const row = (data, athlete_id = "a1") => ({ session_id: data.session_id, athlete_id, data, updated_at: new Date().toISOString() });
  const athletes = [adult, { id: "a2", name: "Kim", dob: "1991-01-01" }];
  const rows = [row(live), row(done), row({ ...done, session_id: "done-2" }, "a2"), row({ ...done, session_id: "other" }, "zz")];
  assert.deepEqual(A.liveOf(rows, athletes).map((x) => x.athlete.name), ["Sam"]);
  assert.equal(A.liveOf([{ ...row(live), updated_at: new Date(Date.now() - 31 * 60_000).toISOString() }], athletes).length, 0, "stale");
  assert.deepEqual(A.finishedOf(rows, athletes).map((x) => x.session.session_id), ["done-1"], "finished today, linked archers only");
  assert.equal(A.finishedOf([row({ ...done, end_ms: Date.now() - 48 * 3600_000 })], athletes).length, 0, "ended yesterday, uploaded just now");
  const saved = [];
  const env = { athletes, sessions: saved, saveSession: (e) => saved.push(e) };
  assert.equal(A.importFinished(rows, env), 1);
  assert.deepEqual([saved[0].athleteId, saved[0].range.session_id, saved[0].score, saved[0].fromArcher], ["a1", "done-1", "9", true]);
  assert.equal(A.importFinished(rows, env), 0, "already there");
  const other = []; // the coach's second device copies the same session before the two have synced
  A.importFinished(rows, { ...env, sessions: other, saveSession: (e) => other.push(e) });
  assert.equal(other[0].id, saved[0].id, "the same id on both devices, so the sync keeps one record");
});

test("invite link: carries the code, and only a well-formed code is read back", () => {
  const url = A.inviteUrl("ABCD2345", { origin: "https://x.io", pathname: "/ERA-Lab/" });
  assert.equal(url, "https://x.io/ERA-Lab/?invite=ABCD2345");
  assert.equal(A.inviteFrom(new URL(url).search), "ABCD2345");
  assert.equal(A.inviteFrom("?invite=abcd2345"), "ABCD2345");     // typed in lower case
  assert.equal(A.inviteFrom("?invite=ABCD0O11"), "");             // 0, O, 1 are never used
  assert.equal(A.inviteFrom("?invite=<script>"), "");
  assert.equal(A.inviteFrom(""), "");
});

test("the pulse answers reach the coach, clamped to 1 to 5", () => {
  const c = A.cleanSession({ ...shot(), post: { rating: 7, execution: 4, freedom: 99, reset: "x" } }, adult);
  assert.deepEqual([c.post.rating, c.post.execution, c.post.freedom, c.post.reset, c.post.body], [7, 4, 5, null, null]); // 99 is clamped to 5, text becomes null
});

test("the live board downloads a session only when it changed", async () => {
  mem = new Map(); signIn();
  let cloud = [{ archer_id: "r1", session_id: "s1", athlete_id: "a1", updated_at: "1", ended_by_coach: null, data: { v: 1 } },
    { archer_id: "r2", session_id: 's2 "x",y', athlete_id: "a2", updated_at: "1", ended_by_coach: null, data: { v: 2 } }];
  const asked = [];
  globalThis.fetch = async (url) => {
    const u = new URL(url, "http://x"), full = u.searchParams.get("select").includes("data"), only = u.searchParams.get("session_id");
    asked.push(full ? (only ? `some ${only}` : "all") : "list");
    const rows = cloud.filter((r) => !only || only.includes(JSON.stringify(r.session_id))).map(({ data, ...r }) => (full ? { ...r, data } : r));
    return { ok: true, status: 200, text: async () => JSON.stringify(rows) };
  };
  assert.deepEqual((await A.fetchArcherRows()).map((r) => r.data.v), [1, 2]);
  assert.deepEqual((await A.fetchArcherRows()).map((r) => r.data.v), [1, 2]);
  cloud[1] = { ...cloud[1], updated_at: "2", data: { v: 3 } };
  assert.deepEqual((await A.fetchArcherRows()).map((r) => r.data.v), [1, 3]);
  cloud = [cloud[1]]; // discarded on the archer's phone
  assert.deepEqual((await A.fetchArcherRows()).map((r) => r.data.v), [3]);
  assert.deepEqual(asked, ["all", "list", "list", `some in.(${JSON.stringify('s2 "x",y')})`, "list"]);
});

test("a bare-shaft test keeps its labels on the way to the coach, and is copied once as a test", () => {
  const s = newSession({ athlete: adult, setup: { distance: "18", face: "40", perEnd: "3", type: "Technical", tuning: true, hand: "left" }, now: 5000 });
  record(s, 0, null, { x: 0.1, y: 0.1, score: "9", kind: "bare" }, 6000);
  const c = A.cleanSession({ ...s, end_ms: 9000 }, adult);
  assert.deepEqual([c.tuning.hand, c.ends[0].arrows[0].kind], ["left", "bare"]);
  assert.equal("kind" in A.cleanSession(shot(), adult).ends[0].arrows[0], false);
  mem = new Map(); mem.set("racm_invites", JSON.stringify([{ athlete_id: "a1", claimed_by: "r1" }]));
  const saved = [], rows = [{ athlete_id: "a1", session_id: s.session_id, data: { ...s, end_ms: 9000 } }];
  assert.equal(A.importFinished(rows, { athletes: [adult], sessions: saved, saveSession: (x) => saved.push(x) }), 1);
  assert.deepEqual([saved[0].score, saved[0].test.session_id, "range" in saved[0]], ["", s.session_id, false]);
  assert.equal(A.importFinished(rows, { athletes: [adult], sessions: saved, saveSession: (x) => saved.push(x) }), 0);
});

const restOf = (handle) => { globalThis.fetch = async (url, o = {}) => { const out = handle(new URL(url, "http://x"), o); return { ok: true, status: 200, text: async () => JSON.stringify(out ?? []) }; }; };

test("finished sessions beyond the newest 60 are still copied", async () => {
  mem = new Map(); signIn(); mem.set("racm_athletes", JSON.stringify([adult]));
  const all = Array.from({ length: 70 }, (_, i) => { const s = shot(); s.session_id = `old-${i}`; s.end_ms = 9000; return { archer_id: "r1", athlete_id: "a1", session_id: s.session_id, updated_at: String(100 - i), data: s }; });
  restOf((u) => {
    if (u.pathname.endsWith("/invites")) return [{ athlete_id: "a1", claimed_by: "r1" }];
    const only = u.searchParams.get("session_id"), offset = +u.searchParams.get("offset") || 0, limit = +u.searchParams.get("limit") || 60;
    return all.filter((r) => !only || only.includes(JSON.stringify(r.session_id))).slice(offset, offset + limit);
  });
  assert.equal((await A.pullArchers()).copied, 70);
});

test("a linked archer is unlinked for being under 18 only once the coach has confirmed it", async () => {
  mem = new Map(); signIn(); mem.set("racm_athletes", JSON.stringify([{ id: "a1", name: "Young", dob: "2015-01-01" }]));
  let linked = true; const deleted = [];
  restOf((u, o) => {
    if (o.method === "DELETE") { deleted.push(u.pathname.split("/").pop()); if (u.pathname.endsWith("/invites")) linked = false; return null; }
    return u.pathname.endsWith("/invites") && linked ? [{ athlete_id: "a1", claimed_by: "r1" }] : [];
  });
  await A.pullArchers();
  assert.deepEqual(deleted, [], "a typo or an old backup alone deletes nothing");
  A.queueUnlink("a1");
  await A.pullArchers();
  assert.deepEqual(deleted.sort(), ["archer_sessions", "invites", "shared_plans"]);
});

test("if the search for older sessions fails, the newest are still read and copied", async () => {
  mem = new Map(); signIn(); mem.set("racm_auth", JSON.stringify({ email: "x@y", token: "t", refresh: "r", expires: Date.now() + 3.6e6, uid: "other", aal: "aal2" }));
  mem.set("racm_athletes", JSON.stringify([adult]));
  const s = shot(); s.end_ms = 9000;
  globalThis.fetch = async (url) => {
    if (url.includes("end_ms")) return { ok: false, status: 400, text: async () => "{}" };
    const out = url.includes("/invites") ? [{ athlete_id: "a1", claimed_by: "r1" }] : [{ archer_id: "r1", athlete_id: "a1", session_id: s.session_id, updated_at: "1", data: s }];
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
  };
  assert.equal((await A.pullArchers()).copied, 1);
});

test("an end of up to 24 arrows comes through from an archer's phone", () => {
  const s = newSession({ athlete: adult, setup: { distance: "18", face: "40", perEnd: "20", type: "Technical" }, now: 1000 });
  assert.equal(s.context.arrows_per_end, 20);
  for (let i = 0; i < 20; i++) record(s, 0, null, { x: 0.1, y: 0.1, score: "9" }, 2000 + i * 500);
  const c = A.cleanSession(s, adult);
  assert.deepEqual([c.context.arrows_per_end, c.ends[0].arrows.length], [20, 20]);
});

test("invite message: WhatsApp and mail links carry the whole text, link included, safely encoded", () => {
  const text = "Layla, join me on ERA Lab:\nhttps://x.io/ERA-Lab/?invite=ABCD2345";
  assert.equal(new URL(A.whatsappUrl(text)).searchParams.get("text"), text);
  const mail = A.mailUrl("Your ERA Lab invitation", text);
  assert.ok(mail.startsWith("mailto:?subject=Your%20ERA%20Lab%20invitation&body="));
  assert.equal(decodeURIComponent(mail.split("&body=")[1]), text);
});

test("a session from an archer's phone keeps warm-ups, per-end distance and face, and arrow numbers", async () => {
  const { cleanSession } = await import("./archer.js");
  const out = cleanSession({
    schema: "racm.session.v1", session_id: "s", start_ms: 1, context: { distance_m: 70, face: "122" }, equipment: { arrow_count: 12 },
    ends: [{ warmup: "bale", shot: 30, arrows: [] }, { distance_m: 18, face: "40", arrows: [{ score: "9", no: 7 }] }, { face: "nope", warmup: "yes", arrows: [] }],
  }, { id: "a", name: "A" });
  assert.deepEqual([out.ends[0].warmup, out.ends[0].shot], ["bale", 30]);
  assert.deepEqual([out.ends[1].distance_m, out.ends[1].face, out.ends[1].arrows[0].no, out.equipment.arrow_count], [18, "40", 7, 12]);
  assert.deepEqual([out.ends[2].face, out.ends[2].warmup], [undefined, undefined]);
});

test("a match from an archer's phone: the revealed sets travel, the opponent's unshot arrows do not", async () => {
  const { cleanSession } = await import("./archer.js");
  const out = cleanSession({
    schema: "racm.session.v1", session_id: "m", start_ms: 1, context: { distance_m: 18, face: "40t" }, discipline: "compound",
    match: { format: "total", opponent: "cpu", level: "even", done: 1, result: "x", opp: [{ total: 99, arrows: [1] }], planned: [{}], soPlanned: [{}] },
    ends: [{ arrows: [] }, { so: true, arrows: [] }],
  }, { id: "a", name: "A" });
  assert.deepEqual([out.context.face, out.discipline, out.match.format, out.match.result, out.match.opp, out.ends[1].so], ["40t", "compound", "total", null, [{ total: 30 }], true]);
  assert.equal(out.match.planned, undefined);
});
