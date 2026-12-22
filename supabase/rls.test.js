// Runs the real migration on an in-process Postgres and tries to reach another coach's data. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const R = "00000000-0000-0000-0000-0000000000c1"; // an archer
const R2 = "00000000-0000-0000-0000-0000000000c2"; // another archer

const db = new PGlite();
// Minimal stand-in for what Supabase provides: its roles, auth.users and auth.uid() reading the login token.
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
`);
// …and for 0006: the Vault, pg_net (each call is recorded in net.calls instead of sent) and pg_cron.
await db.exec(`
  create role service_role nologin; grant usage on schema public to service_role;
  create schema extensions; create function extensions.gen_random_bytes(int) returns bytea language sql as $$ select decode(repeat('ab', $1), 'hex') $$;
  create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
  create function vault.create_secret(s text, n text, d text) returns uuid language sql as $$ insert into vault.decrypted_secrets values (n, s); select gen_random_uuid() $$;
  create schema net; create table net.calls (url text, headers jsonb, body jsonb);
  create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into net.calls values (url, headers, body); select 1::bigint $$;
  create schema cron; create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ select 1::bigint $$;
`);
for (const m of readdirSync(new URL("./migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort())
  await db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), "utf8").replace(/^create extension .*$/gm, ""));

// Every test starts from an empty table with both coaches present, even if an earlier one failed midway.
test.beforeEach(() => db.exec(`delete from link_requests; delete from rate_log; update profiles set username = null; delete from claim_attempts; delete from net.calls; delete from push_subs; delete from shared_plans; delete from archer_sessions; delete from arrivals; delete from invites; delete from records; insert into auth.users values ('${A}', null), ('${B}', '{"role":"coach"}'), ('${R}', '{"role":"archer"}'), ('${R2}', '{"role":"archer"}') on conflict do nothing`));

// Each call runs as the given visitor and is rolled back, so tests can't leak into each other.
const as = async (who, sql, params, aal = "aal2") => {
  try {
    await db.exec("begin");
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [who ? JSON.stringify({ sub: who, aal }) : ""]);
    await db.exec(`set local role ${who ? "authenticated" : "anon"}`);
    return await db.query(sql, params);
  } finally {
    await db.exec("rollback");
  }
};
const seed = (coach) => db.query(`insert into records (coach_id, kind, id, data) values ($1, 'athletes', 'a1', '{"name":"Ali"}')`, [coach]);
const insertAthlete = `insert into records (kind, id, data) values ('athletes', 'x', '{"name":"Ali"}') returning coach_id`;

test("a coach's insert is stamped with their own id", async () => {
  const r = await as(A, insertAthlete);
  assert.equal(r.rows[0].coach_id, A);
});

test("another coach can't see, change or delete it", async () => {
  await seed(A);
  assert.equal((await as(A, "select * from records")).rows.length, 1);
  assert.equal((await as(B, "select * from records")).rows.length, 0);
  assert.equal((await as(B, `update records set data = '{"name":"x"}'`)).affectedRows, 0);
  assert.equal((await as(B, "delete from records")).affectedRows, 0);
});

test("a coach can't write rows into another coach's account", async () => {
  await assert.rejects(as(B, `insert into records (coach_id, kind, id, data) values ('${A}', 'athletes', 'y', '{}')`), /row-level security/);
});

test("a coach can't move their row into another account", async () => {
  await seed(A);
  await assert.rejects(as(A, `update records set coach_id = '${B}'`), /row-level security/);
});

test("logged-out visitors are refused outright", async () => {
  await assert.rejects(as(null, "select * from records"), /permission denied/);
  await assert.rejects(as(null, insertAthlete), /permission denied/);
});

test("bad records are rejected by the database", async () => {
  const bad = [
    `('nonsense', 'x', '{}')`,                                // unknown kind
    `('athletes', '', '{}')`,                                 // empty id
    `('athletes', 'x', '[1]')`,                               // not an object
    `('athletes', 'x', '{"a":"${"x".repeat(1_000_001)}"}')`,  // over 1 MB
  ];
  for (const v of bad) await assert.rejects(as(A, `insert into records (kind, id, data) values ${v}`), /violates check constraint/);
});

test("review records are accepted; ping is the only thing logged-out visitors may run", async () => {
  await as(A, `insert into records (kind, id, data) values ('reviews', 'clip.mp4', '{}')`);
  assert.equal((await as(null, "select public.ping() as p")).rows[0].p, 1);
});

test("deleting the account erases its data", async () => {
  await seed(A);
  await db.query(`delete from auth.users where id = $1`, [A]);
  assert.equal((await db.query("select * from records")).rows.length, 0);
});

test("a password-only sign-in (no authenticator code) reaches nothing", async () => {
  await seed(A);
  assert.equal((await as(A, "select * from records", [], "aal1")).rows.length, 0);
  await assert.rejects(as(A, insertAthlete, [], "aal1"), /row-level security/);
});

// ── Archers ─────────────────────────────────────────────────────────────────────────────────────────────
const invite = (coach = A) => db.query(`insert into invites (code, coach_id, athlete_id, name) values ('ABCDEFGH', $1, 'a1', 'Sam')`, [coach]);
const claim = (who, code = "abcdefgh") => as(who, "select * from claim_invite($1)", [code], "aal1");
// as() rolls back, so a claim that must last is written directly.
const link = () => db.exec(`update invites set claimed_by = '${R}' where code = 'ABCDEFGH'`);
const upload = (who, coach = A, athlete = "a1") => as(who, `insert into archer_sessions (session_id, coach_id, athlete_id, data) values ('s1', $1, $2, '{"ends":[]}')`, [coach, athlete], "aal1");

test("an invite is made by a coach with both sign-in steps, and can't be pre-claimed", async () => {
  const make = `insert into invites (code, athlete_id, name) values ('ABCDEFGH', 'a1', 'Sam')`;
  await assert.rejects(as(A, make, [], "aal1"), /row-level security/);
  await as(A, make);
  await assert.rejects(as(A, `insert into invites (code, athlete_id, name, claimed_by) values ('ABCDEFGJ', 'a2', 'Kim', '${R}')`), /row-level security/);
  await assert.rejects(as(A, `insert into invites (code, athlete_id, name) values ('abc', 'a3', 'Lee')`), /violates check constraint/);
});

test("an archer claims with the code (any letter case), once; strangers can't read or guess invites", async () => {
  await invite();
  assert.equal((await as(R, "select * from invites", [], "aal1")).rows.length, 0, "unclaimed invites are invisible to archers");
  assert.equal((await claim(R, "WRONGCDE")).rows.length, 0);
  assert.deepEqual((await claim(R)).rows[0], { coach_id: A, athlete_id: "a1", name: "Sam" });
  await link();
  assert.equal((await claim(R2)).rows.length, 0, "a used code is dead");
  assert.equal((await as(R, "select * from invites", [], "aal1")).rows.length, 1);
  assert.equal((await as(R2, "select * from invites", [], "aal1")).rows.length, 0);
  await assert.rejects(claim(null), /permission denied/);
});

test("an expired code, or a coach's own code, can't be claimed; a linked archer can't take a second coach", async () => {
  await invite();
  await assert.rejects(claim(A), /archers only/, "a coach's account can't join");
  await db.exec(`update invites set expires_at = now() - interval '1 minute'`);
  assert.equal((await claim(R)).rows.length, 0, "expired");
  await db.exec(`update invites set expires_at = now() + interval '1 day'`);
  await link();
  await db.query(`insert into invites (code, coach_id, athlete_id, name) values ('ZZZZZZZZ', $1, 'b1', 'Sam')`, [B]);
  await assert.rejects(claim(R, "ZZZZZZZZ"), /already linked/);
});

test("a linked archer uploads only for their own coach and profile; only that coach reads it, with both steps", async () => {
  await invite(); await link();
  await assert.rejects(upload(R2), /row-level security/, "not linked");
  await assert.rejects(upload(R, B), /row-level security/, "another coach");
  await assert.rejects(upload(R, A, "a2"), /row-level security/, "another profile");
  await upload(R);
  await db.query(`insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) values ($1, 's1', $2, 'a1', '{"ends":[]}')`, [R, A]);
  assert.equal((await as(A, "select * from archer_sessions")).rows.length, 1);
  assert.equal((await as(A, "select * from archer_sessions", [], "aal1")).rows.length, 0, "coach without the second step");
  assert.equal((await as(B, "select * from archer_sessions")).rows.length, 0);
  assert.equal((await as(R2, "select * from archer_sessions", [], "aal1")).rows.length, 0);
  assert.equal((await as(A, `update archer_sessions set data = '{"x":1}'`)).affectedRows, 0, "the coach can't rewrite an archer's session");
  await assert.rejects(as(null, "select * from archer_sessions"), /permission denied/);
});

test("an archer who leaves takes their sessions: the coach can no longer read them", async () => {
  await invite(); await link();
  await db.query(`insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) values ($1, 's1', $2, 'a1', '{"ends":[]}')`, [R, A]);
  assert.equal((await as(A, "select * from archer_sessions")).rows.length, 1, "linked: the coach reads it");
  await db.exec(`delete from invites where claimed_by = '${R}'`); // the archer leaves
  assert.equal((await as(A, "select * from archer_sessions")).rows.length, 0, "left: gone from the coach's view");
  assert.equal((await as(R, `delete from archer_sessions where archer_id = '${R}'`, [], "aal1")).affectedRows, 1, "and the archer can delete it");
});

test("when the coach removes the link, the archer can no longer upload", async () => {
  await invite(); await link();
  await db.exec("delete from invites");
  await assert.rejects(upload(R), /row-level security/);
});

// ── Roles ───────────────────────────────────────────────────────────────────────────────────────────────
test("the role is set once at sign-up and its owner can't change it", async () => {
  assert.deepEqual((await as(R, "select role from profiles", [], "aal1")).rows, [{ role: "archer" }], "sees only their own");
  assert.equal((await as(A, "select public.my_role() as r")).rows[0].r, "coach", "no role chosen: coach");
  await assert.rejects(as(R, `update profiles set role = 'coach'`, [], "aal1"), /permission denied/);
  await assert.rejects(as(R, `insert into profiles values ('${R}', 'coach')`, [], "aal1"), /permission denied/);
  await db.exec(`update auth.users set raw_user_meta_data = '{"role":"coach"}' where id = '${R}'`); // the owner edits the note on their account
  assert.equal((await as(R, "select public.my_role() as r", [], "aal1")).rows[0].r, "archer", "nothing changes");
});

test("an archer's account can't act as a coach, even with both sign-in steps; a coach's can't upload as an archer", async () => {
  await assert.rejects(as(R, insertAthlete), /row-level security/, "keep records");
  await assert.rejects(as(R, `insert into invites (code, athlete_id, name) values ('ABCDEFGH', 'a1', 'Sam')`), /row-level security/, "make invites");
  await invite(); await link();
  await db.query(`insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) values ($1, 's9', $2, 'a1', '{}')`, [R2, R]);
  assert.equal((await as(R, "select * from archer_sessions where session_id = 's9'")).rows.length, 0, "read another archer's sessions as their coach");
  await db.exec(`update invites set claimed_by = '${B}' where code = 'ABCDEFGH'`); // a coach account wrongly holding a link
  await assert.rejects(upload(B), /row-level security/);
});

// ── Notifications ───────────────────────────────────────────────────────────────────────────────────────
const P256 = "B".repeat(87), AUTHK = "a".repeat(22);
const phone = (who, prefs = "{}") => db.query(`insert into push_subs (user_id, endpoint, p256dh, auth, prefs) values ($1, $2, $3, $4, $5)`, [who, `https://fcm.googleapis.com/fcm/send/${who}`, P256, AUTHK, prefs]);
const calls = async () => (await db.query("select body from net.calls")).rows.map((r) => r.body);

test("each account sees and changes only its own phones; push keys and the secret check are out of reach", async () => {
  await phone(A);
  const mine = `insert into push_subs (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/r', '${P256}', '${AUTHK}') returning user_id`;
  assert.equal((await as(R, mine, [], "aal1")).rows[0].user_id, R, "an archer signs up a phone without the second step");
  assert.equal((await as(B, "select * from push_subs")).rows.length, 0);
  assert.equal((await as(B, "delete from push_subs")).affectedRows, 0);
  await assert.rejects(as(B, `insert into push_subs (user_id, endpoint, p256dh, auth) values ('${A}', 'https://fcm.googleapis.com/x', '${P256}', '${AUTHK}')`), /row-level security/);
  await assert.rejects(as(null, "select * from push_subs"), /permission denied/);
  await assert.rejects(as(A, "select * from push_keys"), /permission denied/);
  await assert.rejects(as(A, "select public.notify_secret_ok('x')"), /permission denied/);
  await assert.rejects(as(A, "select public.push_notify('joined', null, '{}')"), /permission denied/);
});

test("the coach hears when an archer joins, starts and finishes; nothing is sent to an account with no phone", async () => {
  await invite(); await link();
  assert.deepEqual(await calls(), [], "no phone signed up: no call");
  await db.exec(`update invites set claimed_by = null`); await phone(A); await link();
  const send = (sql) => db.query(sql, [R, A]);
  await send(`insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) values ($1, 's1', $2, 'a1', '{"context":{"distance_m":70},"ends":[]}')`);
  await send(`update archer_sessions set data = '{"context":{"distance_m":70},"ends":[{"arrows":[{"score":"X"},{"score":"9"}]}]}' where archer_id = $1 and coach_id = $2`);
  await send(`update archer_sessions set data = '{"end_ms":5,"context":{"distance_m":70},"ends":[{"arrows":[{"score":"X"},{"score":"9"},{"score":"M"},{"score":"bad"},{"score":null}]},{"arrows":"oops"}]}' where archer_id = $1 and coach_id = $2`);
  await send(`update archer_sessions set data = data || '{"coach_notes":"x"}' where archer_id = $1 and coach_id = $2`);
  assert.deepEqual((await calls()).map((b) => [b.kind, b.to, b.args]), [
    ["joined", A, { name: "Sam" }],
    ["started", A, { name: "Sam", dist: 70 }],
    ["finished", A, { name: "Sam", dist: 70, arrows: 4, total: 19 }],
  ], "one call each, a strange score counts as a miss and never stops the upload");
  const h = (await db.query("select headers from net.calls limit 1")).rows[0].headers;
  assert.equal((await db.query("select public.notify_secret_ok($1) as ok", [h["x-notify-secret"]])).rows[0].ok, true, "the call carries the secret");
  assert.equal((await db.query("select public.notify_secret_ok('nope') as ok")).rows[0].ok, false);
});

test("a coach sends a season plan only to the archer linked to that profile; only that archer reads it", async () => {
  await invite(); await link(); await phone(R, '{"plan":true}');
  const sendPlan = (who, archer, athlete = "a1", aal = "aal2") => as(who, `insert into shared_plans (athlete_id, archer_id, year, data) values ($1, $2, 2027, '{"days":{}}')`, [athlete, archer], aal);
  await assert.rejects(sendPlan(A, R2), /row-level security/, "an archer who isn't linked");
  await assert.rejects(sendPlan(A, R, "a2"), /row-level security/, "another profile");
  await assert.rejects(sendPlan(B, R), /row-level security/, "another coach");
  await assert.rejects(sendPlan(A, R, "a1", "aal1"), /row-level security/, "without the second step");
  await assert.rejects(sendPlan(R, R), /row-level security/, "an archer's own account");
  await db.query(`insert into shared_plans (coach_id, athlete_id, archer_id, year, data) values ($1, 'a1', $2, 2027, '{"days":{}}')`, [A, R]);
  assert.equal((await as(R, "select year from shared_plans", [], "aal1")).rows.length, 1);
  assert.equal((await as(R2, "select year from shared_plans", [], "aal1")).rows.length, 0);
  assert.deepEqual((await calls()).at(-1), { kind: "plan", to: R, args: { year: 2027 } });
  await db.exec("delete from invites");
  assert.equal((await as(R, "select year from shared_plans", [], "aal1")).rows.length, 0, "unlinked: the plan is gone from the archer's view");
});

test("only the linked archer's own coach, with both steps, can show the 'coach is watching' sign", async () => {
  await invite(); await link();
  const stamp = async (who, aal = "aal2") => { // runs watching() as `who`, then reads the stamp as the database owner
    try {
      await db.exec("begin");
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who, aal })]);
      await db.exec("set local role authenticated");
      await db.query("select public.watching()");
      await db.exec("reset role");
      return (await db.query("select watched_at from invites")).rows[0].watched_at;
    } finally { await db.exec("rollback"); }
  };
  assert.ok(await stamp(A), "the coach stamps their linked archer");
  assert.equal(await stamp(A, "aal1"), null, "not without the second step");
  assert.equal(await stamp(B), null, "another coach can't");
  assert.equal(await stamp(R, "aal1"), null, "the archer can't fake it");
  const sees = (who) => as(who, "select public.coach_watching() as w", [], "aal1").then((r) => r.rows[0].w);
  assert.equal(await sees(R), false);
  await db.exec("update invites set watched_at = now()");
  assert.equal(await sees(R), true, "the linked archer sees a fresh stamp");
  assert.equal(await sees(R2), false, "another archer doesn't");
  await db.exec("update invites set watched_at = now() - interval '2 minutes'");
  assert.equal(await sees(R), false, "an old stamp means nobody is watching");
});

test("only the archer's own coach ends a session; the archer's phone sees it ended and can delete it", async () => {
  await invite(); await link();
  await db.query(`insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) values ($1, 's1', $2, 'a1', '{"ends":[]}')`, [R, A]);
  const end = async (who, aal = "aal2") => { // kept, not rolled back
    await db.exec("begin");
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who, aal })]);
    await db.exec("set local role authenticated");
    await db.query("select public.end_archer_session($1, 's1')", [R]);
    await db.exec("commit");
    return (await db.query("select ended_by_coach from archer_sessions")).rows[0].ended_by_coach;
  };
  assert.equal(await end(B), null, "another coach can't");
  assert.equal(await end(A, "aal1"), null, "not without the second step");
  assert.equal(await end(R, "aal1"), null, "the archer can't through this");
  assert.ok(await end(A), "the archer's own coach ends it");
  const seen = await as(R, "select session_id from archer_sessions where ended_by_coach is not null", [], "aal1");
  assert.equal(seen.rows.length, 1, "the archer's phone sees it ended");
  assert.equal((await as(R2, "select 1 from archer_sessions", [], "aal1")).rows.length, 0, "another archer sees nothing");
  assert.equal((await as(R, "delete from archer_sessions where session_id = 's1'", [], "aal1")).affectedRows, 1, "the archer may delete it");
  assert.equal((await as(A, "delete from archer_sessions where session_id = 's1'")).affectedRows, 1, "so may the coach");
  assert.equal((await as(B, "delete from archer_sessions where session_id = 's1'")).affectedRows, 0, "another coach may not");
});

test("delete my account: a coach needs both steps, an archer one; the login and everything tied to it go", async () => {
  await invite(); await link();
  await db.query(`insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) values ($1, 's1', $2, 'a1', '{"ends":[]}')`, [R, A]);
  const del = async (who, aal) => { // kept, not rolled back
    await db.exec("begin");
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who, aal })]);
    await db.exec("set local role authenticated");
    const r = await db.query("select public.delete_my_account() as ok");
    await db.exec("commit");
    return r.rows[0].ok;
  };
  assert.equal(await del(A, "aal1"), false, "a coach without the second step can't");
  assert.equal(await del(R, "aal1"), true, "the archer deletes their own account");
  const left = async (sql) => (await db.query(sql)).rows.length;
  assert.equal(await left(`select 1 from auth.users where id = '${R}'`), 0, "the login is gone");
  assert.equal(await left("select 1 from archer_sessions"), 0, "with their sessions");
  assert.equal(await left(`select 1 from invites where claimed_by = '${R}'`), 0, "and the link to the coach");
  assert.equal(await left(`select 1 from auth.users where id = '${A}'`), 1, "the coach is untouched");
  await assert.rejects(as(null, "select public.delete_my_account()"), /permission denied/);
  await db.query(`insert into auth.users values ($1, '{"role":"archer"}') on conflict do nothing`, [R]); // back for later tests
});

test("10 wrong invite codes in an hour lock guessing; the right code is then refused too, until the hour passes", async () => {
  await invite();
  try {
    await db.exec("begin");
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: R, aal: "aal1" })]);
    await db.exec("set local role authenticated");
    for (let i = 0; i < 10; i++) assert.equal((await db.query("select * from claim_invite($1)", ["WRONGCDE"])).rows.length, 0);
    await assert.rejects(db.query("select * from claim_invite($1)", ["ABCDEFGH"]), /too many tries/);
  } finally { await db.exec("rollback"); }
  assert.equal((await claim(R)).rows.length, 1, "a rolled-back run left nothing behind: the real code still works");
  // anyone can't read the attempts
  await assert.rejects(as(R, "select * from claim_attempts", [], "aal1"), /permission denied/);
});

test("an account holds at most 20,000 records; saving one it already has still works at the ceiling", async () => {
  const fill = (n) => db.query(`insert into records (coach_id, kind, id, data) select $1, 'sessions', 'n' || i, '{}' from generate_series(1, $2::int) i`, [A, n]);
  await fill(20000);
  await assert.rejects(as(A, insertAthlete), /record limit reached/);
  const upsert = `insert into records (kind, id, data) values ('sessions', 'n1', '{"a":1}') on conflict (coach_id, kind, id) do update set data = excluded.data returning id`;
  assert.equal((await as(A, upsert)).rows.length, 1);
  assert.equal((await as(B, insertAthlete)).rows.length, 1, "another account has its own ceiling");
});

const sub1 = (url) => `insert into push_subs (endpoint, p256dh, auth) values ('${url}', '${P256}', '${AUTHK}')`;

test("notifications: a coach needs both steps; only the browsers' push services; ten phones, the oldest making room", async () => {
  await assert.rejects(as(A, sub1("https://fcm.googleapis.com/fcm/send/a"), [], "aal1"), /row-level security/);
  await as(A, sub1("https://fcm.googleapis.com/fcm/send/a"));
  await as(R, sub1("https://web.push.apple.com/abc"), [], "aal1");
  for (const ok of ["https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-am3p.notify.windows.com/w/?t=1"]) await as(A, sub1(ok));
  for (const bad of ["https://victim.example/x", "https://fcm.googleapis.com.evil.test/x", "https://push.apple.com.evil.test/x"]) await assert.rejects(as(A, sub1(bad)), /push_subs_known_service/);
  for (let i = 0; i < 12; i++) await db.query(`insert into push_subs (user_id, endpoint, p256dh, auth, updated_at) values ($1, $2, $3, $4, now() + $5 * interval '1 second')`, [A, `https://fcm.googleapis.com/fcm/send/${i}`, P256, AUTHK, i]);
  const left = (await db.query("select endpoint from push_subs where user_id = $1", [A])).rows.map((r) => r.endpoint);
  assert.deepEqual([left.length, left.includes("https://fcm.googleapis.com/fcm/send/0"), left.includes("https://fcm.googleapis.com/fcm/send/11")], [10, false, true]);
});

test("invites and archer sessions have a ceiling per account; saving an existing session still works there", async () => {
  await db.query(`insert into invites (coach_id, code, athlete_id, name) select $1, 'AAAAA' || substr('ABCDEFGHJK', 1 + i / 100, 1) || substr('ABCDEFGHJK', 1 + (i / 10) % 10, 1) || substr('ABCDEFGHJK', 1 + i % 10, 1), 'a' || i, 'n' from generate_series(0, 499) i`, [A]);
  await assert.rejects(db.query(`insert into invites (coach_id, code, athlete_id, name) values ($1, 'BBBBBBBB', 'z', 'n')`, [A]), /invite limit/);
  await db.query(`insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) select $1, 's' || i, $2, 'a1', '{}' from generate_series(1, 2000) i`, [R, A]);
  await assert.rejects(db.query(`insert into archer_sessions (archer_id, session_id, coach_id, athlete_id, data) values ($1, 'one-more', $2, 'a1', '{}')`, [R, A]), /session limit/);
  await db.query(`update archer_sessions set data = '{"x":1}' where session_id = 's1'`);
});

// ── Usernames and link requests (migration 0015) ───────────────────────────────────────────────────────────────────
// Several steps in one transaction, each as its own visitor, then rolled back.
const seq = async (steps) => {
  const out = [];
  try {
    await db.exec("begin");
    for (const [who, sql, params, aal = "aal2"] of steps) {
      await db.exec("reset role");
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who, aal })]);
      await db.exec("set local role authenticated");
      out.push(await db.query(sql, params));
    }
    return out;
  } finally { await db.exec("rollback"); }
};
const named = () => db.exec(`update profiles set username = 'coachali' where id = '${A}'; update profiles set username = 'archerone' where id = '${R}'; update profiles set username = 'archertwo' where id = '${R2}'`);

test("username: lowercased, unique, reserved names refused, and no one can write the column directly", async () => {
  const [a, b, c] = await seq([[A, "select set_username($1) as n", ["  CoachAli "]], [R, "select set_username($1) as n", ["coachali"]], [R, "select set_username($1) as n", ["Admin"]]]);
  assert.equal(a.rows[0].n, "coachali");
  assert.equal(b.rows[0].n, null); // taken, whatever the capitals
  assert.equal(c.rows[0].n, null); // reserved
  await assert.rejects(as(R, "select set_username($1)", ["9lives"], "aal1"), /bad username/);
  await assert.rejects(as(R, "select set_username($1)", ["ab"], "aal1"), /bad username/);
  await assert.rejects(as(R, "update profiles set username = 'sneaky' where id = $1", [R], "aal1"), /permission denied/);
  await assert.rejects(as(null, "select set_username($1)", ["x_name"]), /permission denied/);
});

test("username: only 5 changes a day", async () => {
  const steps = ["one", "two", "three", "four", "five"].map((n) => [R, "select set_username($1)", ["arch_" + n], "aal1"]);
  await assert.rejects(seq([...steps, [R, "select set_username($1)", ["arch_six"], "aal1"]]), /too many tries/);
});

test("search: the opposite role only, from 3 letters, never yourself, nothing but the username and role", async () => {
  await named();
  const coachSees = await as(A, "select * from find_people($1)", ["arch"]);
  const archerSees = await as(R, "select * from find_people($1)", ["coa"], "aal1");
  const short = await as(A, "select * from find_people($1)", ["ar"]);
  const mine = await as(R, "select * from find_people($1)", ["archerone"], "aal1");
  assert.deepEqual(coachSees.rows.map((r) => r.username), ["archerone", "archertwo"]);
  assert.deepEqual(Object.keys(coachSees.rows[0]).sort(), ["role", "username"]);
  assert.deepEqual(archerSees.rows.map((r) => r.username), ["coachali"]);
  assert.equal(short.rows.length, 0);
  assert.equal(mine.rows.length, 0); // an archer never finds archers
  await assert.rejects(as(A, "select * from find_people($1)", ["arch"], "aal1"), /second step needed/);
  await assert.rejects(as(null, "select * from find_people($1)", ["arch"]), /permission denied/);
  assert.deepEqual((await as(A, "select * from find_people($1)", ["arch_%"])).rows, []); // % and _ are not wildcards
});

test("search: 300 an hour, then refused", async () => {
  await named();
  await db.query(`insert into rate_log (user_id, kind) select $1, 'search' from generate_series(1, 300)`, [A]);
  await assert.rejects(as(A, "select * from find_people($1)", ["arch"]), /too many tries/);
});

test("a coach asks an archer: the archer sees it, accepts, and is linked like a claimed code", async () => {
  await named();
  const [, mine, others, joined, link, again] = await seq([
    [A, "select request_link($1, 'a1', 'Layla')", ["archerone"]],
    [R, "select from_username, athlete_name, status from link_requests", [], "aal1"],
    [R2, "select * from link_requests", [], "aal1"],
    [R, "select * from answer_link((select id from link_requests), true)", [], "aal1"],
    [A, "select claimed_by, athlete_id, name from invites", []],
    [R, "select * from link_requests where status = 'pending'", [], "aal1"]]);
  assert.deepEqual(mine.rows, [{ from_username: "coachali", athlete_name: "Layla", status: "pending" }]);
  assert.equal(others.rows.length, 0); // a third person sees nothing
  assert.deepEqual([joined.rows[0].coach_id, joined.rows[0].athlete_id, joined.rows[0].name], [A, "a1", "Layla"]);
  assert.deepEqual(link.rows, [{ claimed_by: R, athlete_id: "a1", name: "Layla" }]);
  assert.equal(again.rows.length, 0);
});

test("an archer asks a coach: the coach picks which archer profile, then it links", async () => {
  await named();
  const [, got, joined, link] = await seq([
    [R, "select request_link($1)", ["coachali"], "aal1"],
    [A, "select id, from_username, athlete_id from link_requests", []],
    [A, "select * from answer_link((select id from link_requests), true, 'a9', 'Omar')", []],
    [R, "select coach_id, athlete_id, name from invites where claimed_by = $1", [R], "aal1"]]);
  assert.deepEqual([got.rows[0].from_username, got.rows[0].athlete_id], ["archerone", null]);
  assert.equal(joined.rows[0].athlete_id, "a9");
  assert.deepEqual(link.rows, [{ coach_id: A, athlete_id: "a9", name: "Omar" }]);
  await assert.rejects(seq([[R, "select request_link($1)", ["coachali"], "aal1"], [A, "select * from answer_link((select id from link_requests), true)", []]]), /which archer/);
});

test("requests: declined stays declined, wrong people and double links are refused, and nothing leaks which", async () => {
  await named();
  await assert.rejects(as(R, "select request_link($1)", ["archertwo"], "aal1"), /no such person/); // archer to archer
  await assert.rejects(as(R, "select request_link($1)", ["nobodyhere"], "aal1"), /no such person/);
  await assert.rejects(as(A, "select request_link($1, 'a1', 'Layla')", ["coachali"]), /no such person/); // yourself
  await assert.rejects(as(A, "select request_link($1)", ["archerone"]), /which archer/);
  await assert.rejects(as(A, "select request_link($1, 'a1', 'Layla')", ["archerone"], "aal1"), /second step needed/);
  const [, , declined] = await seq([
    [A, "select request_link($1, 'a1', 'Layla')", ["archerone"]],
    [R, "select answer_link((select id from link_requests), false)", [], "aal1"],
    [R, "select status from link_requests", [], "aal1"]]);
  assert.equal(declined.rows[0].status, "declined");
  await db.query(`insert into invites (code, coach_id, athlete_id, name, claimed_by) values ('ABCDEFGH', $1, 'a1', 'Layla', $2)`, [A, R]);
  await assert.rejects(as(A, "select request_link($1, 'a2', 'Omar')", ["archerone"]), /no such person/); // looks like any other miss
  await db.query("delete from invites");
  await assert.rejects(seq([ // the archer accepts twice
    [A, "select request_link($1, 'a1', 'Layla')", ["archerone"]],
    [R, "select answer_link((select id from link_requests), true)", [], "aal1"],
    [R, "select answer_link((select id from link_requests), true)", [], "aal1"]]), /request not found/);
});

test("a coach can withdraw their own pending request; nobody else can", async () => {
  await named();
  const [, theirs, mine, left] = await seq([
    [A, "select request_link($1, 'a1', 'Layla')", ["archerone"]],
    [R, "delete from link_requests returning 1", [], "aal1"],
    [A, "select count(*)::int as n from link_requests", []],
    [A, "delete from link_requests returning 1", []]]);
  assert.equal(theirs.rows.length, 0); // the archer can't delete the coach's request
  assert.equal(mine.rows[0].n, 1);
  assert.equal(left.rows.length, 1);
});

// ── Coach approves a join (migration 0016) ─────────────────────────────────────────────────────────────────────────
test("using a code only makes a waiting claim: nothing is shared until the coach approves", async () => {
  await invite();
  await db.exec(`update auth.users set email = 'wrong@x.io' where id = '${R2}'`);
  await db.exec(`update invites set pending_by = '${R2}' where code = 'ABCDEFGH'`); // the wrong person opened the link
  assert.equal((await as(R2, "select * from invites", [], "aal1")).rows.length, 0, "a waiting claim sees no link");
  assert.deepEqual((await as(R2, "select * from my_claim_status()", [], "aal1")).rows, [{ state: "waiting", name: "Sam" }]);
  assert.equal((await claim(R)).rows.length, 0, "the code can't be taken over while someone waits");
  await assert.rejects(upload(R2), /row-level security/); // can't upload as the archer
  const seen = await as(A, "select * from pending_claims()");
  assert.deepEqual(seen.rows, [{ code: "ABCDEFGH", athlete_id: "a1", name: "Sam", email: "wrong@x.io" }]);
});

test("the coach rejects the stranger, the code opens again, and the right archer joins and is approved", async () => {
  await invite();
  await db.exec(`update invites set pending_by = '${R2}'`);
  await as(A, "select decide_claim('abcdefgh', false)");
  const [claimed, , linked, status, wrong] = await seq([
    [A, "select decide_claim('abcdefgh', false)", []],
    [R, "select * from claim_invite('abcdefgh')", [], "aal1"],
    [A, "select decide_claim('abcdefgh', true)", []],
    [R, "select * from my_claim_status()", [], "aal1"],
    [R2, "select * from my_claim_status()", [], "aal1"]]);
  assert.ok(claimed);
  assert.deepEqual(status.rows, [{ state: "linked", name: "Sam" }]);
  assert.equal(wrong.rows.length, 0);
  assert.ok(linked);
});

test("only the coach decides, with both steps, and only on their own waiting claims", async () => {
  await invite();
  await db.exec(`update invites set pending_by = '${R2}'`);
  await assert.rejects(as(R, "select decide_claim('ABCDEFGH', true)", [], "aal1"), /coaches only/);
  await assert.rejects(as(A, "select decide_claim('ABCDEFGH', true)", [], "aal1"), /coaches only/);
  await assert.rejects(as(B, "select decide_claim('ABCDEFGH', true)"), /nothing waiting/);
  await assert.rejects(as(R, "select * from pending_claims()", [], "aal1"), /coaches only/);
  assert.equal((await as(B, "select * from pending_claims()")).rows.length, 0);
  await as(A, "select decide_claim('ABCDEFGH', true)");
});

test("only the archer and their linked coach may join the archer's chat channel", async () => {
  await invite(); await link();
  const ok = async (who, ch, aal) => (await as(who, "select chat_allowed($1) as ok", [ch], aal)).rows[0].ok;
  assert.equal(await ok(R, `chat:${R}`, "aal1"), true); // archers sign in with one step
  assert.equal(await ok(R, `chat:${R}`), true);
  assert.equal(await ok(A, `chat:${R}`), true);
  assert.equal(await ok(B, `chat:${R}`), false); // another coach
  assert.equal(await ok(R2, `chat:${R}`), false); // another archer
  assert.equal(await ok(A, `chat:${R}`, "aal1"), false); // second step not done
  assert.equal(await ok(A, "chat:not-an-id"), false);
});

// ── A waiting claim is made only by the person it names (migration 0021) ──
test("a coach can't write a waiting claim in someone else's name", async () => {
  await assert.rejects(as(A, "insert into invites (code, athlete_id, name, pending_by) values ('ABCDEFGH', 'a1', 'Sam', $1)", [R]), /row-level security/);
});

test("anyone can file a problem report, nobody can read or edit one, and the day is capped", async () => {
  const add = "insert into problem_reports (kind, message) values ('feedback', 'x')";
  for (const who of [null, A, R]) assert.equal((await as(who, add)).affectedRows, 1);
  for (const sql of ["select * from problem_reports", "update problem_reports set message = 'y'", "delete from problem_reports",
    "insert into problem_reports (kind, status) values ('crash', 'done')"]) {
    await assert.rejects(as(null, sql), /permission denied/);
    await assert.rejects(as(A, sql), /permission denied/);
  }
  await assert.rejects(as(null, "insert into problem_reports (kind) values ('other')"), /check constraint/);
  await assert.rejects(as(null, "insert into problem_reports (kind) select 'crash' from generate_series(1, 501)"), /report limit/);
});

// ── Attendance (0022) ───────────────────────────────────────────────────────────────────────────────────
const arrive = (at = "now()", { id = "c1", coach = A, athlete = "a1" } = {}) =>
  [`insert into arrivals (id, coach_id, athlete_id, at) values ('${id}', '${coach}', '${athlete}', ${at}) on conflict (archer_id, id) do nothing`];
const checkIn = (who, at, opt) => as(who, ...arrive(at, opt), [], "aal1");
// Unlike `as`, this keeps what it did. The insert trigger needs a signed-in archer, so rows are seeded this way too.
const commit = async (who, sql, params, aal = "aal2") => {
  try {
    await db.exec("begin");
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who, aal })]);
    await db.exec("set local role authenticated");
    const r = await db.query(sql, params);
    await db.exec("commit");
    return r;
  } catch (e) { await db.exec("rollback"); throw e; }
};
const waitingRow = () => commit(R, ...arrive(), [], "aal1");

test("attendance records are accepted", async () => {
  await as(A, `insert into records (kind, id, data) values ('attendance', 't1', '{"athleteId":"a1"}')`);
});

test("only a linked archer checks in, only to their own coach and profile, with a believable time", async () => {
  await invite();
  await assert.rejects(checkIn(R), /row-level security/, "not linked yet");
  await link();
  await checkIn(R);
  await checkIn(R, "now() - interval '6 days'");
  await assert.rejects(checkIn(R, "now() - interval '8 days'"), /row-level security/);
  await assert.rejects(checkIn(R, "now() + interval '1 hour'"), /row-level security/);
  await assert.rejects(checkIn(R, "now()", { coach: B }), /row-level security/);
  await assert.rejects(checkIn(R, "now()", { athlete: "a2" }), /row-level security/);
  await assert.rejects(checkIn(R2), /row-level security/);
  await assert.rejects(checkIn(null), /permission denied/);
});

test("a waiting check-in is seen by that archer and by that coach with both steps, and nobody can change it", async () => {
  await invite(); await link(); await waitingRow();
  const count = async (who, aal) => (await as(who, "select * from arrivals", [], aal)).rows.length;
  assert.equal(await count(A), 1);
  assert.equal(await count(R, "aal1"), 1);
  assert.equal(await count(A, "aal1"), 0);
  assert.equal(await count(B), 0);
  assert.equal(await count(R2, "aal1"), 0);
  await assert.rejects(as(R, "update arrivals set at = now()", [], "aal1"), /permission denied/);
  assert.equal((await as(B, "delete from arrivals")).affectedRows, 0);
  assert.equal((await as(A, "delete from arrivals", [], "aal1")).affectedRows, 0);
  assert.equal((await as(A, "delete from arrivals")).affectedRows, 1, "Delete cloud copy");
});

test("the coach is told of a check-in once, and the archer of the answer", async () => {
  await invite(); await link(); await phone(A); await phone(R);
  const at = new Date().toISOString();
  await commit(R, ...arrive(`'${at}'`), [], "aal1");
  await commit(R, ...arrive(`'${at}'`), [], "aal1"); // the phone sends it again
  await commit(A, "select decide_arrival($1, 'c1', true)", [R]);
  assert.equal((await db.query("select * from arrivals")).rows.length, 0);
  const sent = await calls();
  assert.deepEqual(sent.map((b) => [b.kind, b.to]), [["checkin", A], ["answer", R]]);
  assert.equal(sent[0].args.name, "Sam");
  assert.equal(sent[1].args.ok, true);
});

test("only that coach, with both steps, can answer a check-in", async () => {
  await invite(); await link(); await waitingRow();
  const decide = (who, aal) => as(who, "select decide_arrival($1, 'c1', true)", [R], aal);
  await assert.rejects(decide(B), /nothing waiting/);
  await assert.rejects(decide(A, "aal1"), /coaches only/);
  await assert.rejects(decide(R, "aal1"), /coaches only/);
  await assert.rejects(decide(null), /permission denied/);
});

test("check-ins are limited: 20 waiting, and 20 sent a day", async () => {
  await invite(); await link();
  await db.query(`insert into rate_log (user_id, kind) select $1, 'checkin' from generate_series(1, 20)`, [R]);
  await assert.rejects(checkIn(R), /too many tries/);
  await db.exec("delete from rate_log");
  const many = Array.from({ length: 21 }, (_, i) => [R, ...arrive("now()", { id: `m${i}` }), [], "aal1"]);
  await assert.rejects(seq(many), /too many waiting/);
});

test("deleting either account removes its waiting check-ins", async () => {
  for (const who of [R, A]) {
    await db.exec(`delete from invites; insert into auth.users values ('${A}', null), ('${R}', '{"role":"archer"}') on conflict do nothing`);
    await invite(); await link(); await waitingRow();
    await db.query("delete from auth.users where id = $1", [who]);
    assert.equal((await db.query("select * from arrivals")).rows.length, 0);
  }
});
