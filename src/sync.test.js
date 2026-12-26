// Two devices syncing through a stand-in for Supabase's records table. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";

let mem = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
globalThis.window = { alert: () => {} };

const { plan, hash, isAdult, shareable, syncNow, awayTooLong, markSeen, AWAY_MS, signUp, forgetBase, resumeSync } = await import("./sync.js");
const st = await import("./storage.js");

// The cloud: rows keyed "kind/id", answering the three requests sync.js makes.
const cloud = new Map();
const q = (url) => Object.fromEntries(new URL("http://x" + url).searchParams);
const fakeFetch = async (url, { method, body }) => {
  const p = q(url);
  let out = "";
  if (method === "GET") {
    const rows = [...cloud.values()].sort((a, b) => (a.kind + a.id).localeCompare(b.kind + b.id));
    out = JSON.stringify(rows.slice(+p.offset, +p.offset + +p.limit));
  } else if (method === "POST") for (const r of JSON.parse(body)) cloud.set(`${r.kind}/${r.id}`, structuredClone(r));
  else if (method === "DELETE") cloud.delete(`${p.kind.slice(3)}/${p.id.slice(3)}`);
  return { ok: true, status: 200, text: async () => out };
};

const devices = { phone: new Map(), desktop: new Map() };
const on = (name) => {
  mem = devices[name];
  if (!mem.has("racm_auth")) mem.set("racm_auth", JSON.stringify({ email: "c@x", token: "t", refresh: "r", expires: Date.now() + 3.6e6 }));
};
const today = new Date("2026-11-13");
const sync = () => syncNow(fakeFetch, today);
const adult = { id: "a1", name: "Adult Archer", dob: "1990-05-01" };
const child = { id: "c1", name: "Young Archer", dob: "2012-05-01" };

test("plan: one-sided changes travel, both-sided changes keep this device's and flag a conflict", () => {
  const h = (x) => plan({ x }, { x }, {}).next.x; // hash of a record
  const v1 = { id: "x", n: 1 }, v2 = { id: "x", n: 2 }, v3 = { id: "x", n: 3 };
  assert.deepEqual(plan({ x: v2 }, { x: v1 }, { x: h(v1) }).push, ["x"]);       // changed here
  assert.deepEqual(plan({ x: v1 }, { x: v2 }, { x: h(v1) }).take, ["x"]);       // changed in the cloud
  assert.deepEqual(plan({}, { x: v1 }, { x: h(v1) }).drop, ["x"]);              // deleted here
  assert.deepEqual(plan({ x: v1 }, {}, { x: h(v1) }).remove, ["x"]);            // deleted in the cloud
  assert.deepEqual(plan({ x: v1 }, {}, {}).push, ["x"]);                        // new here
  const c = plan({ x: v2 }, { x: v3 }, { x: h(v1) });
  assert.deepEqual([c.push, c.conflicts], [["x"], ["x"]]);
});

test("under-18s and athletes with no birth date stay on the device, with everything about them", () => {
  assert.equal(isAdult("2008-11-13", today), true);
  assert.equal(isAdult("2008-11-14", today), false);
  assert.equal(isAdult("", today), false);
  const lists = {
    athletes: [adult, child, { id: "n1", name: "No Date" }],
    sessions: [{ id: "s1", athleteId: "a1" }, { id: "s2", athleteId: "c1" }],
    goals: [{ id: "g1", athleteId: "c1" }], progressLogs: [{ id: "p1", goalId: "g1" }], checkIns: [],
    assessments: [], plans: [], exercises: [{ id: "e1" }], goalTemplates: [], reviews: [{ id: "clip.mp4", athleteId: "c1" }], attendance: [{ id: "t1", athleteId: "c1" }],
    settings: { coachName: "Coach" },
  };
  const s = shareable(lists, today);
  assert.deepEqual(Object.keys(s.athletes), ["a1"]);
  assert.deepEqual(Object.keys(s.sessions), ["s1"]);
  assert.deepEqual([s.goals, s.progressLogs, s.reviews, s.attendance].map((x) => Object.keys(x)), [[], [], [], []]);
  assert.deepEqual(Object.keys(s.exercises), ["e1"]);
  assert.equal(s.settings.main.coachName, "Coach");
});

test("the emailed sign-in link signs in and is wiped from the address", async () => {
  const { finishLinkSignIn } = await import("./sync.js");
  mem = new Map();
  const replaced = [];
  globalThis.history = { replaceState: (_, __, url) => replaced.push(url) };
  globalThis.location = { href: "https://x.test/ERA-Lab/#access_token=AT&refresh_token=RT&expires_in=3600&type=magiclink", hash: "#access_token=AT&refresh_token=RT&expires_in=3600&type=magiclink" };
  globalThis.fetch = async (url, { headers }) => ({ ok: headers.Authorization === "Bearer AT", status: 200, text: async () => JSON.stringify({ id: "u1", email: "c@x" }) });
  assert.equal(await finishLinkSignIn(), true);
  assert.deepEqual(replaced, ["https://x.test/ERA-Lab/"]);
  assert.equal(JSON.parse(mem.get("racm_auth")).refresh, "RT");
  globalThis.location = { href: "https://x.test/ERA-Lab/", hash: "" };
  assert.equal(await finishLinkSignIn(), false, "an ordinary visit does nothing");
});

test("two devices: adds, deletions and conflicts carry over; children never reach the cloud", async () => {
  on("phone");
  st.saveAthlete(adult); st.saveAthlete(child);
  st.saveSession({ id: "s1", athleteId: "a1", score: 50 });
  st.saveSession({ id: "s2", athleteId: "c1", score: 40 });
  await sync();
  assert.deepEqual([...cloud.keys()].sort(), ["athletes/a1", "sessions/s1", "settings/main"]);

  on("desktop");
  await sync();
  assert.deepEqual(st.getAthletes().map((a) => a.id), ["a1"]);
  assert.deepEqual(st.getSessions().map((s) => s.id), ["s1"]);

  st.deleteSession("s1");
  await sync();
  on("phone");
  await sync();
  assert.deepEqual(st.getSessions().map((s) => s.id), ["s2"], "deleted on the desktop, gone on the phone; the child's session stays");

  // Both change the same athlete: the device that syncs last keeps its version, the other is set aside.
  st.saveAthlete({ ...adult, notes: "phone" });
  await sync();
  on("desktop");
  st.saveAthlete({ ...adult, notes: "desktop" });
  const r = await sync();
  assert.equal(r.conflicts, 1);
  assert.equal(cloud.get("athletes/a1").data.notes, "desktop");
  assert.equal(JSON.parse(mem.get("racm_sync_conflicts"))[0].data.notes, "phone");

  // A birth date corrected to under 18 replaces the athlete in the cloud with a stub holding only the id.
  st.saveAthlete({ ...adult, dob: "2015-01-01" });
  await sync();
  assert.deepEqual(cloud.get("athletes/a1").data, { id: "a1", private: true });
  on("phone");
  await sync();
  await sync();
  assert.deepEqual(st.getAthletes().map((a) => a.id).sort(), ["a1", "c1"], "the phone keeps its copy");
  assert.deepEqual(cloud.get("athletes/a1").data, { id: "a1", private: true }, "and never uploads it again");});

test("a new phone takes the coach's name and club from the cloud instead of blanking them", async () => {
  const c = account2(), first = new Map(), second = new Map();
  mem = first; asUser("coachA"); st.saveSettings({ coachName: "Coach", club: "Club" }); await syncNow(c.f, today);
  mem = second; asUser("coachA"); await syncNow(c.f, today);
  assert.deepEqual(st.getSettings(), { coachName: "Coach", club: "Club" });
  st.saveSettings({ coachName: "", club: "" }); await syncNow(c.f, today); // emptied on purpose later: that travels
  mem = first; await syncNow(c.f, today);
  assert.equal(st.getSettings().coachName, "");
});

test("a restore on one device merges with the cloud instead of deleting the other device's records", async () => {
  on("phone");
  st.saveSession({ id: "new-on-phone", athleteId: "a1", score: 70 });
  await sync();
  on("desktop");
  await sync();
  assert.ok(st.getSessions().some((s) => s.id === "new-on-phone"));
  st.writeKind("sessions", []); // an older backup restored: the new session isn't in it
  forgetBase();
  await sync();
  assert.ok(cloud.has("sessions/new-on-phone"), "still in the cloud");
  assert.ok(st.getSessions().some((s) => s.id === "new-on-phone"), "and back on this device");
});

test("a cloud with nothing at all removes nothing here: sync stops until asked, then uploads again", async () => {
  cloud.clear(); devices.phone = new Map(); devices.desktop = new Map();
  on("phone"); st.saveAthlete(adult); await sync();
  assert.equal(st.getAthletes().length, 1);
  cloud.clear(); // the account was deleted on another device while this one's sign-in was still good
  const r = await sync();
  assert.equal(r.paused, true);
  assert.equal(st.getAthletes().length, 1, "nothing removed on this device");
  assert.equal(cloud.size, 0, "nothing uploaded until asked");
  resumeSync(); await sync();
  assert.ok(cloud.has(`athletes/${adult.id}`), "asked: everything goes up again");
});

test("password rules: long enough, not the email, not a common word", async () => {
  const { passwordProblem } = await import("./sync.js");
  assert.equal(passwordProblem("short1!"), "short");
  assert.equal(passwordProblem("coach.ahmed-2026", "coach.ahmed@x.com"), "email");
  assert.equal(passwordProblem("MyArcheryPass99"), "common");
  assert.equal(passwordProblem("aaaaaaaaaaaaaa"), "common");
  assert.equal(passwordProblem("river-tent-oak-42"), "");
});

test("only a token that passed both sign-in steps counts as signed in", async () => {
  const { signedIn, verifyApp } = await import("./sync.js");
  const jwt = (aal) => `h.${btoa(JSON.stringify({ aal }))}.s`;
  mem = new Map();
  mem.set("racm_auth", JSON.stringify({ email: "c@x", token: jwt("aal1"), refresh: "r", expires: Date.now() + 3.6e6, aal: "aal1" }));
  assert.equal(signedIn(), false);
  globalThis.fetch = async (url) => ({ ok: true, status: 200, text: async () => JSON.stringify(url.endsWith("/challenge") ? { id: "ch" } : { access_token: jwt("aal2"), refresh_token: "r2", expires_in: 3600, user: { id: "u1", email: "c@x" } }) });
  await verifyApp("f1", "123456");
  assert.equal(signedIn(), true);
});

test("a session ended elsewhere signs this device out; being offline does not", async () => {
  const { syncNow, account } = await import("./sync.js");
  const old = () => mem.set("racm_auth", JSON.stringify({ email: "c@x", token: "t", refresh: "r", expires: 0, aal: "aal2" }));
  mem = new Map(); old();
  await assert.rejects(syncNow(async () => { throw new TypeError("offline"); }));
  assert.equal(account(), "c@x");
  await assert.rejects(syncNow(async () => ({ ok: false, status: 400, text: async () => JSON.stringify({ error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }) })));
  assert.equal(account(), "");
});

test("the account's role comes from the server, not from the note the owner can edit", async () => {
  const { loadRole, role } = await import("./sync.js");
  const auth = () => mem.set("racm_auth", JSON.stringify({ email: "c@x", token: "t", refresh: "r", expires: Date.now() + 3.6e6, uid: "u1", role: "coach" }));
  mem = new Map(); auth();
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify([{ role: "archer" }]) });
  assert.equal(await loadRole(), "archer");
  auth();
  globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => "{}" });
  assert.equal(await loadRole(), "coach", "project without the roles table: the note is the fallback");
  assert.equal(role(), "coach");
});

test("a record the cloud hands back with its keys reordered is not a change", () => {
  const mine = { id: "p", name: "S", weeks: { 2: "a" } }, theirs = { weeks: { 2: "a" }, id: "p", name: "S" };
  for (const base of [{}, { p: hash(JSON.stringify(mine)) }, { p: hash(JSON.stringify(theirs)) }]) {
    const p = plan({ p: mine }, { p: theirs }, base);
    assert.deepEqual([p.push, p.take, p.drop, p.remove, p.conflicts], [[], [], [], [], []]);
  }
  const edited = plan({ p: { ...mine, name: "T" } }, { p: theirs }, { p: hash(JSON.stringify(mine)) });
  assert.deepEqual([edited.push, edited.conflicts], [["p"], []], "my edit after a reordered echo is a plain push");
});

test("away more than 12 hours: sign in again; less, or never noted, or signed out: stay", () => {
  assert.equal(AWAY_MS, 12 * 3600_000);
  mem = new Map();
  const now = 1_800_000_000_000;
  assert.equal(awayTooLong(now), false);                              // signed out
  mem.set("racm_auth", JSON.stringify({ email: "c@x" }));
  assert.equal(awayTooLong(now), false);                              // no time noted yet
  markSeen(now - AWAY_MS + 60_000); assert.equal(awayTooLong(now), false);
  markSeen(now - AWAY_MS - 60_000); assert.equal(awayTooLong(now), true);
});

test("sign-up: an address that already has an account is told apart from a new one", async () => {
  mem = new Map();
  const answer = (body) => async () => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
  assert.equal(await signUp("a@x", "pw", "coach", answer({ id: "u", identities: [] })), "exists");
  assert.equal(await signUp("b@x", "pw", "coach", answer({ id: "u", identities: [{ id: "i" }] })), true);
});

test("authenticator setup: the QR code is drawn from the setup link as an image every browser shows", async () => {
  const { qrImage } = await import("./qr.js");
  const img = qrImage("otpauth://totp/ERA%20Lab:a@x?secret=JBSWY3DPEHPK3PXP&issuer=ERA%20Lab");
  assert.match(img, /^data:image\/gif;base64,[A-Za-z0-9+/=]+$/);
});

test("a password typed with the other keyboard's digits still signs in", async () => {
  const { signIn, digitForms } = await import("./sync.js");
  assert.deepEqual(digitForms("bow٢٠٢٦"), ["bow٢٠٢٦", "bow2026"]);
  assert.deepEqual(digitForms("nodigits"), ["nodigits"]);
  const sent = [];
  const f = async (url, { body }) => {
    const pw = JSON.parse(body).password; sent.push(pw);
    if (pw !== "bow٢٠٢٦") return { ok: false, status: 400, text: async () => JSON.stringify({ error_code: "invalid_credentials", msg: "Invalid login credentials" }) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ access_token: "a.e30.s", refresh_token: "r", expires_in: 3600, user: { id: "u9", email: "s@x", user_metadata: { role: "archer" } } }) };
  };
  await signIn("s@x", "bow2026", f);
  assert.deepEqual(sent, ["bow2026", "bow٢٠٢٦"], "tried as typed, then with Arabic digits");
  await assert.rejects(signIn("s@x", "wrong1", f), (e) => e.code === "invalid_credentials");
  await assert.rejects(signIn("s@x", "nodigits", f), (e) => e.code === "invalid_credentials");
  assert.equal(sent.filter((p) => p === "nodigits").length, 1, "no retry without digits");
});

test("a new account on this phone (or the same email after deleting) starts without the last archer's coach link", async () => {
  const { signIn } = await import("./sync.js");
  const as = (id) => async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ access_token: "a.e30.s", refresh_token: "r", expires_in: 3600, user: { id, email: "s@x", user_metadata: { role: "archer" } } }) });
  await signIn("s@x", "pw", as("old"));
  localStorage.setItem("racm_link", JSON.stringify({ coach_id: "c1", athlete_id: "a1" }));
  await signIn("s@x", "pw", as("old"));
  assert.ok(localStorage.getItem("racm_link"), "same account signing in again keeps its link");
  await signIn("s@x", "pw", as("new"));
  assert.equal(localStorage.getItem("racm_link"), null);
});

test("a request that hangs on slow data gives up as 'offline'", async () => {
  const { api } = await import("./sync.js");
  const stalled = async () => { throw Object.assign(new Error("signal timed out"), { name: "TimeoutError" }); };
  await assert.rejects(api("/x", {}, stalled), (e) => e instanceof TypeError);
});

test("a record id of __proto__ is an ordinary key and pollutes nothing", () => {
  const local = Object.create(null), remote = Object.create(null);
  local["__proto__"] = { n: 1 }; remote["__proto__"] = { n: 2 };
  const p = plan(local, remote, Object.create(null));
  assert.deepEqual(p.conflicts, ["__proto__"]);
  assert.equal(Object.getPrototypeOf(p.next), null);
  assert.equal({}.n, undefined);
});

test("requests that find the token expired share one renewal", async () => {
  const { token } = await import("./sync.js");
  mem = new Map(); mem.set("racm_auth", JSON.stringify({ email: "c@x", token: "t", refresh: "r1", expires: 0, aal: "aal2" }));
  let calls = 0;
  const f = async () => { calls++; await new Promise((r) => setTimeout(r, 5)); return { ok: true, status: 200, text: async () => JSON.stringify({ access_token: "a.e30.s", refresh_token: "r2", expires_in: 3600 }) }; };
  assert.deepEqual(await Promise.all([token(f), token(f), token(f)]), ["a.e30.s", "a.e30.s", "a.e30.s"]);
  assert.equal(calls, 1);
});

test("a blocked network page keeps the coach signed in; another tab's renewal is not signed out", async () => {
  const { token, account } = await import("./sync.js");
  const old = () => { mem = new Map(); mem.set("racm_auth", JSON.stringify({ email: "c@x", token: "t", refresh: "r1", expires: 0, aal: "aal2" })); };
  old();
  await assert.rejects(token(async () => ({ ok: false, status: 403, text: async () => "<html>blocked</html>" })));
  assert.equal(account(), "c@x");
  const f = async () => { // the other tab finishes first, then Supabase refuses this request's old token
    mem.set("racm_auth", JSON.stringify({ email: "c@x", token: "other", refresh: "r2", expires: Date.now() + 3.6e6, aal: "aal2" }));
    return { ok: false, status: 400, text: async () => JSON.stringify({ error_code: "refresh_token_already_used" }) };
  };
  assert.equal(await token(f), "other");
  assert.equal(account(), "c@x");
  old();
  await assert.rejects(token(async () => ({ ok: false, status: 400, text: async () => JSON.stringify({ error: "invalid_grant" }) })));
  assert.equal(account(), "");
});

// A cloud of its own per account, for the account-level cases below.
const account2 = () => {
  const rows = new Map(), hooks = {};
  const f = async (url, { method, body }) => {
    const u = new URL("http://x" + url), out = method === "GET" ? JSON.stringify([...rows.values()]) : "";
    if (method === "GET") hooks.afterRead?.();
    if (method === "POST") for (const r of JSON.parse(body)) rows.set(`${r.kind}/${r.id}`, structuredClone(r));
    if (method === "DELETE" && u.pathname.endsWith("/records")) for (const [k, r] of rows) {
      const kind = u.searchParams.get("kind") || "", id = u.searchParams.get("id") || "";
      if (kind.startsWith("neq.") ? r.kind !== kind.slice(4) : (!kind || `eq.${r.kind}` === kind) && (!id || `eq.${r.id}` === id)) rows.delete(k);
    }
    return { ok: true, status: 200, text: async () => out };
  };
  return { rows, f, hooks };
};
const asUser = (uid) => mem.set("racm_auth", JSON.stringify({ email: `${uid}@x`, token: "t", refresh: "r", expires: Date.now() + 3.6e6, uid, aal: "aal2", role: "coach" }));

test("exercises made for everyone sync; one made for a child does not", () => {
  const lists = Object.fromEntries(["athletes", "sessions", "assessments", "plans", "goals", "progressLogs", "checkIns", "exercises", "goalTemplates", "reviews", "attendance"].map((k) => [k, []]));
  lists.settings = {}; lists.athletes = [child]; lists.exercises = [{ id: "all", athleteId: "" }, { id: "kid", athleteId: "c1" }];
  assert.deepEqual(Object.keys(shareable(lists, today).exercises), ["all"]);
});

test("another account on a device with records syncs nothing until it takes the device over", async () => {
  const { otherAccount, takeOver } = await import("./sync.js");
  const c = account2(); mem = new Map(); asUser("coachA");
  st.saveAthlete(adult); await syncNow(c.f, today);
  const b = account2(); asUser("coachB");
  await assert.rejects(syncNow(b.f, today), (e) => e.code === "other_account");
  assert.equal(b.rows.size, 0);
  assert.equal(otherAccount(), true);
  await takeOver();
  assert.deepEqual([otherAccount(), st.getAthletes().length], [false, 0]);
  await syncNow(b.f, today);
  assert.equal([...b.rows.keys()].some((k) => k.startsWith("athletes/")), false);
  mem = new Map(); asUser("coachB"); st.saveAthlete(adult); // a device that never had another account just uploads
  await syncNow(b.f, today);
  assert.equal(b.rows.has("athletes/a1"), true);
});

test("deleting the cloud copy deletes nothing on other devices and nothing comes back until asked", async () => {
  const { deleteCloudCopy, paused, resumeSync } = await import("./sync.js");
  const c = account2(), one = new Map(), two = new Map();
  mem = one; asUser("u1"); st.saveAthlete(adult); await syncNow(c.f, today);
  mem = two; asUser("u1"); await syncNow(c.f, today);
  assert.equal(st.getAthletes().length, 1);
  mem = one; globalThis.fetch = c.f; await deleteCloudCopy(c.f); await syncNow(c.f, today);
  assert.deepEqual([c.rows.has("athletes/a1"), paused()], [false, true]);
  mem = two; await syncNow(c.f, today);
  assert.deepEqual([st.getAthletes().length, c.rows.has("athletes/a1"), paused()], [1, false, true]);
  resumeSync(); await syncNow(c.f, today);
  assert.equal(c.rows.has("athletes/a1"), true);
});

test("an unreadable list comes back from the cloud instead of being deleted there", async () => {
  const c = account2(); mem = new Map(); asUser("u1");
  st.saveAthlete(adult); st.saveAthlete({ id: "a2", name: "Second", dob: "1991-01-01" }); await syncNow(c.f, today);
  mem.set("racm_athletes", "{broken");
  st.saveAthlete({ id: "a3", name: "Added after", dob: "1992-01-01" });
  await syncNow(c.f, today);
  assert.deepEqual(st.getAthletes().map((a) => a.id).sort(), ["a1", "a2", "a3"]);
  assert.equal(c.rows.size >= 3, true);
});

test("an edit made while a sync waits for the network is kept, and the cloud's version set aside", async () => {
  const { conflicts } = await import("./sync.js");
  const c = account2(); mem = new Map(); asUser("u1"); st.saveAthlete(adult); await syncNow(c.f, today);
  c.rows.set("athletes/a1", { kind: "athletes", id: "a1", data: { ...adult, name: "From the other device" } });
  c.hooks.afterRead = () => { c.hooks.afterRead = null; st.saveAthlete({ ...adult, name: "Typed during sync" }); };
  await syncNow(c.f, today);
  assert.equal(st.getAthletes()[0].name, "Typed during sync");
  await syncNow(c.f, today);
  assert.equal(c.rows.get("athletes/a1").data.name, "Typed during sync");
  assert.equal(conflicts().at(-1).data.name, "From the other device");
});

test("sign out everywhere fails openly with no connection; a dead session still signs out here", async () => {
  const { signOut, account } = await import("./sync.js");
  mem = new Map(); asUser("u1");
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  await assert.rejects(signOut(true));
  assert.equal(account(), "u1@x");
  const localSignOut = signOut(false);
  assert.equal(account(), "");
  await localSignOut;
  asUser("u1"); globalThis.fetch = async () => ({ ok: false, status: 403, text: async () => JSON.stringify({ error_code: "session_not_found" }) });
  await signOut(true);
  assert.equal(account(), "");
});

test("an explicit local logout takes precedence over saved account and device-only state", async () => {
  const { appRole } = await import("./ui.js");
  mem = new Map();
  asUser("u1");
  mem.set("racm_ui", JSON.stringify({ loggedOut: true, local: true }));
  mem.set("racm_athletes", JSON.stringify([{ id: "a1" }]));
  assert.equal(appRole(false), "");
  // signing in again by an emailed link, which never passes through the Welcome page, opens the app
  const { finishLinkSignIn } = await import("./sync.js");
  globalThis.location = { href: "https://x.test/#access_token=a.b.c&refresh_token=r", hash: "#access_token=a.b.c&refresh_token=r" };
  globalThis.history = { replaceState: () => {} };
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ id: "u1", email: "u1@x", user_metadata: {} }) });
  await finishLinkSignIn();
  assert.equal(appRole(false), "coach");
});

test("a coach stays on the sign-in page until the authenticator code and any new password are done", async () => {
  const { appRole } = await import("./ui.js");
  mem = new Map([["racm_athletes", JSON.stringify([{ id: "a1" }])]]);
  const is = (a) => { mem.set("racm_auth", JSON.stringify(a)); return appRole(); };
  assert.equal(is({ role: "coach", aal: "aal1" }), "");
  assert.equal(is({ role: "coach", aal: "aal2", recovery: true }), "");
  assert.equal(is({ role: "coach", aal: "aal2" }), "coach");
  assert.equal(is({ role: "archer", aal: "aal1" }), "archer");
});

test("logging out with an expired sign-in renews it just long enough to tell the server", async () => {
  const { signOut, account } = await import("./sync.js");
  const sent = [];
  const expired = () => { asUser("u1"); mem.set("racm_auth", JSON.stringify({ ...JSON.parse(mem.get("racm_auth")), uid: "u1", expires: 0 })); };
  mem = new Map(); expired();
  globalThis.fetch = async (url, opt) => { sent.push([url.split("/auth/v1/")[1], opt.headers.Authorization]); return { ok: true, status: 200, text: async () => JSON.stringify({ access_token: "fresh" }) }; };
  let cleanup;
  const done = signOut(false, async (as) => { cleanup = as; });
  assert.equal(account(), ""); // the sign-in page does not wait for the server
  await done;
  assert.deepEqual(cleanup, { token: "fresh", uid: "u1" });
  assert.deepEqual(sent.at(-1), ["logout?scope=local", "Bearer fresh"]);
  expired(); globalThis.fetch = async () => { throw new TypeError("offline"); };
  cleanup = null;
  await signOut(false, async (as) => { cleanup = as; });
  assert.equal(cleanup.uid, "u1"); // offline: this phone still stops its notifications
  expired(); sent.length = 0;
  globalThis.fetch = async (url) => { sent.push(url.split("/auth/v1/")[1]); return { ok: true, status: 200, text: async () => JSON.stringify({ access_token: "fresh" }) }; };
  signOut(false, () => new Promise(() => {})); // notification cleanup that never finishes
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(sent.at(-1), "logout?scope=local");
});

test("an open range session keeps the sign-in for a day", async () => {
  const { OPEN_SESSION_AWAY_MS } = await import("./sync.js");
  mem = new Map(); asUser("u1"); markSeen(0 + 1);
  assert.equal(OPEN_SESSION_AWAY_MS, 24 * 3600_000);
  assert.equal(awayTooLong(AWAY_MS + 2), true);
  mem.set("racm_range", JSON.stringify({ live: { session_id: "s" } }));
  assert.equal(awayTooLong(AWAY_MS + 2), false);
  assert.equal(awayTooLong(OPEN_SESSION_AWAY_MS + 2), true);
});

test("a damaged athlete list is restored before anything else is compared, so their records stay in the cloud", async () => {
  const c = account2(); mem = new Map(); asUser("u1");
  st.saveAthlete(adult); st.saveSession({ id: "s1", athleteId: "a1", date: "2026-11-01", arrows: "6" }); await syncNow(c.f, today);
  mem.set("racm_athletes", "{broken");
  await syncNow(c.f, today);
  assert.deepEqual([c.rows.get("sessions/s1").data.private, c.rows.get("athletes/a1").data.name], [undefined, "Adult Archer"]);
  assert.deepEqual([st.getAthletes().map((a) => a.id), st.getSessions().map((x) => x.id)], [["a1"], ["s1"]]);
});

test("a free clip's record never leaves the device", () => {
  const empty = { athletes: [adult], sessions: [], assessments: [], goals: [], progressLogs: [], checkIns: [], plans: [], exercises: [], goalTemplates: [], attendance: [], settings: {} };
  const out = shareable({ ...empty, reviews: [{ id: "c.mp4", athleteId: "", free: true }] }, new Date(today));
  assert.deepEqual(Object.keys(out.reviews), []);
});

test("sign out everywhere also stops notifications on every phone of the account", async () => {
  const { signOut } = await import("./sync.js");
  mem = new Map(); asUser("u1");
  const calls = [];
  globalThis.fetch = async (url, opt) => { calls.push(`${opt.method} ${url.replace(/^.*?(?=\/(rest|auth)\/)/, "")}`); return { ok: true, status: 204, text: async () => "" }; };
  await signOut(true);
  assert.deepEqual(calls, ["DELETE /rest/v1/push_subs?user_id=eq.u1", "POST /auth/v1/logout?scope=global"]);
});

test("a new account is marked as needing a username; an older one is not", async () => {
  const { needsName } = await import("./sync.js");
  const as = (meta) => async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ access_token: "a.e30.s", refresh_token: "r", expires_in: 3600, user: { id: "n1", email: "n@x", user_metadata: meta } }) });
  let sent;
  await signUp("n@x", "pw", "archer", async (url, o) => { sent = JSON.parse(o.body); return as({ role: "archer", needs_name: true })(); });
  assert.equal(sent.data.needs_name, true);
  assert.equal(needsName(), true);
  await signUp("n@x", "pw", "archer", as({ role: "archer" }));
  assert.equal(needsName(), false);
});
