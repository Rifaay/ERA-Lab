// Cloud copy on Supabase: the device stays the working copy (the app runs offline), and sync makes the coach's
// devices agree. Each record is compared with what both sides held at the last sync (a hash per record), so a change
// on one side wins, a deletion on one side is carried over, and when both sides changed the same record this device
// wins and the other version is kept in racm_sync_conflicts (it goes into the backup file).
// Athletes under 18, or with no birth date, and everything about them never leave the device: the owner's rule is no
// children's data on a server until guardian consent is settled.
import { readKind, writeKind, damaged, repaired, getRange, clearRecords, RECORD_LISTS } from "./storage.js";
import { qrImage } from "./qr.js";
import { UPDATED } from "./legal.js";
import { setUi } from "./ui.js";

const env = import.meta.env || {};
const URL_ = (env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
export const configured = Boolean(URL_ && KEY);
export const project = { url: URL_, key: KEY }; // chat.js opens its own socket to the same project

export const KINDS = [...RECORD_LISTS, "settings"];
const AUTH = "racm_auth", STATE = "racm_sync", CONFLICTS = "racm_sync_conflicts", OWNER = "racm_owner"; // OWNER: whose records are on this device

const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// cyrb53: a fast 53-bit hash, enough to tell whether a record changed.
export const hash = (str) => {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

export const isAdult = (dob, today = new Date()) => {
  if (!dob) return false;
  const b = new Date(dob);
  if (isNaN(b)) return false;
  const age = today.getFullYear() - b.getFullYear() - (today < new Date(today.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
  return age >= 18;
};

// The records allowed to sync, by kind and id. `lists` holds every kind as stored on the device.
export const shareable = (lists, today) => {
  const adults = new Set(lists.athletes.filter((a) => isAdult(a.dob, today)).map((a) => a.id));
  const goals = new Set(lists.goals.filter((g) => adults.has(g.athleteId)).map((g) => g.id));
  const ok = (kind, x) => {
    if (kind === "athletes") return adults.has(x.id);
    if (kind === "exercises" && !x.athleteId) return true; // the coach's library, made for no one archer
    if (kind === "progressLogs" || kind === "checkIns") return goals.has(x.goalId);
    if ("athleteId" in x) return adults.has(x.athleteId);
    return true; // exercises, goal templates, settings
  };
  const out = {};
  for (const kind of KINDS) {
    out[kind] = Object.create(null); // no prototype: a record id like "__proto__" is then just a key
    const items = kind === "settings" ? [{ ...lists.settings, id: "main" }] : lists[kind];
    for (const x of items) if (x && typeof x.id === "string" && x.id && ok(kind, x)) out[kind][x.id] = x;
  }
  return out;
};

// The cloud (Postgres jsonb) hands records back with their keys in another order, so records are compared by content.
const sorted = (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);
const stamp = (rec) => hash(JSON.stringify(rec, sorted));

// Three-way comparison of one kind. local/remote: {id: record}; base: {id: hash at last sync}.
export const plan = (local, remote, base) => {
  const push = [], drop = [], take = [], remove = [], conflicts = [], next = Object.create(null);
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base)])) {
    const L = id in local ? stamp(local[id]) : null;
    const R = id in remote ? stamp(remote[id]) : null;
    let B = base[id] ?? null;
    // a base saved before records were compared by content hashed one side's key order
    if (B && L && hash(JSON.stringify(local[id])) === B) B = L;
    else if (B && R && hash(JSON.stringify(remote[id])) === B) B = R;
    if (L === R) { if (L) next[id] = L; continue; }
    if (L === B) { if (R) take.push(id); else remove.push(id); if (R) next[id] = R; continue; } // only the cloud changed
    if (R !== B && R) conflicts.push(id); // both changed: this device wins, the cloud's version is kept aside
    if (L) push.push(id); else drop.push(id);
    if (L) next[id] = L;
  }
  return { push, drop, take, remove, conflicts, next };
};

// ── Supabase calls (plain fetch: password sign-in, an authenticator app and one table need no client library) ──
const call = async (path, { method = "GET", body, token, prefer } = {}, f = fetch) => {
  let res;
  try {
    res = await f(URL_ + path, {
      method,
      headers: { apikey: KEY, "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }), ...(prefer && { Prefer: prefer }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout?.(60_000), // a stalled connection on slow data would otherwise hang sync for good
    });
  } catch (e) { throw e.name === "TimeoutError" ? new TypeError("timed out") : e; } // TypeError: shown as "offline" everywhere
  const text = await res.text();
  if (!res.ok) {
    let j = {}; try { j = JSON.parse(text); } catch { /* not JSON: a proxy or outage page */ }
    const e = new Error(j.msg || j.message || j.error_description || `HTTP ${res.status}`); e.status = res.status; e.code = j.error_code || j.code; e.oauth = j.error; throw e;
  }
  return text ? JSON.parse(text) : null;
};

export const api = (path, opt, f) => call(path, opt, f); // archer.js talks to the same project

// Sign-in has two steps: email + password (aal1), then a code from an authenticator app (aal2). The database only
// answers aal2 tokens (migrations/0003), so a stolen password alone reaches nothing.
const claims = (jwt) => { try { return JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return {}; } };
export const account = () => get(AUTH, null)?.email || "";
export const userId = () => get(AUTH, null)?.uid || (get(AUTH, null) && get(STATE, {}).user) || ""; // sessions from before uid was kept
export const role = () => get(AUTH, null)?.role || ""; // "coach" | "archer"
// The server's word on whose account this is (profiles, migrations/0005): fixed at sign-up, not editable by its owner.
// The note on the account is only the fallback for a project where that migration hasn't been run.
export const loadRole = async (f) => {
  try {
    const rows = await call(`/rest/v1/profiles?select=role&id=eq.${userId()}`, { token: await token(f) }, f);
    if (rows?.[0]?.role) put(AUTH, { ...get(AUTH, {}), role: rows[0].role });
  } catch (e) { if (e.status !== 404) throw e; }
  return role();
};
export const signedIn = () => get(AUTH, null)?.aal === "aal2"; // both steps done: sync may run
export const resetting = () => Boolean(get(AUTH, null)?.recovery);
export const needsName = () => Boolean(get(AUTH, null)?.needsName); // accounts made since a username became required
const here = () => location.href.split("#")[0];
const keep = (s, extra = {}) => {
  if (!get(OWNER, "") && get(STATE, {}).user) put(OWNER, get(STATE, {}).user); // a device that synced before this rule
  if (get(STATE, {}).user !== s.user.id) { // another account (or the same email after deleting): compare from scratch,
    put(STATE, { user: s.user.id, base: {} }); // and drop the last archer's coach link so this one doesn't upload into it
    for (const k of ["racm_link", "racm_uploaded", "racm_shared_plans", "racm_arrivals_out"]) localStorage.removeItem(k);
  }
  setUi({ loggedOut: false, day: "" }); // any new sign-in, an emailed link included, ends an earlier log-out and starts at the dashboard
  put(AUTH, { email: s.user.email, token: s.access_token, refresh: s.refresh_token, expires: Date.now() + s.expires_in * 1000, aal: claims(s.access_token).aal || "aal1", uid: s.user.id, needsName: Boolean(s.user.user_metadata?.needs_name), role: s.user.user_metadata?.role === "archer" ? "archer" : "coach", ...extra });
  globalThis.window?.dispatchEvent?.(new Event("racm-account")); // a sign-in finished: Root asks for a missing username
};

// Client-side rules are for the coach's benefit; set the same minimum in Supabase so the server enforces it too.
const COMMON = ["password", "123456", "qwerty", "archery", "eralab", "letmein", "welcome", "admin", "iloveyou", "abc123"];
export const passwordProblem = (pw, email = "") => {
  if (pw.length < 12) return "short";
  const low = pw.toLowerCase(), name = email.split("@")[0].toLowerCase();
  if (name.length >= 3 && low.includes(name)) return "email";
  if (/^(.)\1+$/.test(pw) || COMMON.some((w) => low.includes(w)) || "0123456789abcdefghijklmnopqrstuvwxyz".includes(low)) return "common";
  return "";
};

// true: Supabase wants the address confirmed first (an email is on its way). false: signed in already.
// "exists": the address already has an account. Supabase then answers as if it worked but sends nothing; the sign that
// gives it away is a user with no identities.
export const signUp = async (email, password, as = "coach", f = fetch) => {
  const r = await call(`/auth/v1/signup?redirect_to=${encodeURIComponent(here())}`, { method: "POST", body: { email, password, data: { role: as, needs_name: true, consent_at: new Date().toISOString(), policy: UPDATED } } }, f); // sent only once both sign-up boxes are ticked
  if (r?.access_token) { keep(r); return false; }
  if (Array.isArray(r?.identities) && r.identities.length === 0) return "exists";
  return true;
};
export const resendSignup = (email) => call(`/auth/v1/resend?redirect_to=${encodeURIComponent(here())}`, { method: "POST", body: { type: "signup", email } });
// A password with digits may have been made on an Arabic keyboard (١٢٣) and typed now on an English one (123), or the
// other way round: the server sees different passwords. Refused, the other digit forms are tried once each.
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const digitForms = (pw) => [...new Set([pw, pw.replace(/[٠-٩]/g, (d) => AR_DIGITS.indexOf(d)), pw.replace(/\d/g, (d) => AR_DIGITS[d])])];
export const signIn = async (email, password, f = fetch) => {
  const forms = digitForms(password);
  for (const [i, pw] of forms.entries()) {
    try { return keep(await call("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password: pw } }, f)); }
    catch (e) { if (e.code !== "invalid_credentials" || i === forms.length - 1) throw e; }
  }
};
export const sendReset = (email) => call(`/auth/v1/recover?redirect_to=${encodeURIComponent(here())}`, { method: "POST", body: { email } });
export const setPassword = async (password) => {
  await call("/auth/v1/user", { method: "PUT", body: { password }, token: await token() });
  put(AUTH, { ...get(AUTH, {}), recovery: false });
};

// Authenticator app (TOTP). A verified factor means "ask for a code"; none means "set one up".
export const factors = async () => ((await call("/auth/v1/user", { token: await token() })).factors || []).filter((x) => x.factor_type === "totp");
export const enrollApp = async () => {
  const t = await token();
  for (const x of await factors()) if (x.status !== "verified") await call(`/auth/v1/factors/${x.id}`, { method: "DELETE", token: t }).catch(() => {}); // an earlier, unfinished setup
  const r = await call("/auth/v1/factors", { method: "POST", token: t, body: { factor_type: "totp", friendly_name: `ERA Lab ${new Date().toISOString().slice(0, 16)}`, issuer: "ERA Lab" } });
  // Drawn here from the setup link: the SVG Supabase sends often doesn't show in iPhone Safari.
  return { id: r.id, qr: r.totp.uri ? qrImage(r.totp.uri, 5) : r.totp.qr_code, secret: r.totp.secret };
};
// Signing in: the code may come from any of the coach's authenticators (the main one or a backup).
export const verifyAny = async (code) => {
  const list = (await factors()).filter((x) => x.status === "verified");
  let last = new Error("No authenticator");
  for (const x of list) { try { return await verifyApp(x.id, code); } catch (e) { last = e; if (e.status === 429) break; } }
  throw last;
};
export const verifyApp = async (factorId, code) => {
  const t = await token();
  const ch = await call(`/auth/v1/factors/${factorId}/challenge`, { method: "POST", token: t, body: {} });
  const s = await call(`/auth/v1/factors/${factorId}/verify`, { method: "POST", token: t, body: { challenge_id: ch.id, code: code.trim() } });
  keep(s, { recovery: resetting() });
};

// The code in the same email, typed into the app: works when the link would open in another browser (iPhone home-screen
// app, mail app's own browser) or was already used up by a mail scanner. type: "signup" | "recovery".
export const verifyEmailCode = async (email, code, type) =>
  keep(await call("/auth/v1/verify", { method: "POST", body: { type, email, token: code.trim() } }), { recovery: type === "recovery" });

// Opening an emailed link (confirm address, reset password) lands here with a session in the address. Keep it, wipe it.
export const finishLinkSignIn = async () => {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get("access_token") || !h.get("refresh_token")) return h.get("error_description") || false;
  history.replaceState(null, "", here());
  const user = await call("/auth/v1/user", { token: h.get("access_token") });
  keep({ user, access_token: h.get("access_token"), refresh_token: h.get("refresh_token"), expires_in: Number(h.get("expires_in")) || 3600 }, { recovery: h.get("type") === "recovery" });
  return true;
};
// Supabase's own words for "this sign-in is over". Anything else (a blocked network page, a rate limit, an outage)
// keeps the coach signed in, and the next request tries again.
const DEAD = new Set(["refresh_token_not_found", "refresh_token_already_used", "session_not_found", "session_expired", "user_not_found", "user_banned"]);
let renewing = null; // one renewal in progress, shared by every request that needs it
export const token = async (f) => {
  const a = get(AUTH, null);
  if (!a) throw new Error("Not signed in");
  if (Date.now() < a.expires - 60_000) return a.token;
  if (renewing?.refresh !== a.refresh) {
    const mine = { refresh: a.refresh };
    mine.done = renew(a, f).finally(() => { if (renewing === mine) renewing = null; });
    renewing = mine;
  }
  return renewing.done;
};
const renew = async (a, f) => {
  // Another tab may have renewed, or the coach signed out, while the request was out: the stored sign-in then wins.
  const moved = () => get(AUTH, null)?.refresh !== a.refresh;
  const current = () => { const now = get(AUTH, null); if (!now) throw new Error("Not signed in"); return now.token; };
  let s;
  try { s = await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: a.refresh } }, f); }
  catch (e) {
    if (moved()) return current();
    if (DEAD.has(e.code) || e.oauth === "invalid_grant") { localStorage.removeItem(AUTH); globalThis.dispatchEvent?.(new Event("racm-signed-out")); }
    throw e;
  }
  if (moved()) return current();
  put(AUTH, { ...a, token: s.access_token, refresh: s.refresh_token, expires: Date.now() + s.expires_in * 1000, aal: claims(s.access_token).aal || a.aal });
  return s.access_token;
};
// everywhere: also ends the sessions on the coach's other devices (a lost phone).
// Signing out of this device shows the sign-in page at once; the server is told afterwards. `before` is server cleanup
// that still needs the old sign-in (notifications), so it is handed the token and user id.
export const signOut = async (everywhere = false, before) => {
  if (!everywhere) {
    const auth = get(AUTH, null), uid = userId();
    localStorage.removeItem(AUTH);
    globalThis.dispatchEvent?.(new Event("racm-signed-out"));
    let tok = auth?.token;
    if (tok && Date.now() > auth.expires - 60_000) { // the server refuses an expired token, so renew it just to end it
      try { tok = (await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: auth.refresh } })).access_token; } catch { /* offline, or already over */ }
    }
    // Started, not awaited first: stopping notifications can stall on the phone, and the session must still end.
    const cleanup = Promise.resolve(before?.(tok && { token: tok, uid })).catch(() => {});
    if (tok) try { await call("/auth/v1/logout?scope=local", { method: "POST", token: tok }); } catch { /* local sign-out must still finish offline */ }
    await cleanup;
    return;
  }
  // "Everywhere" is for a lost phone: if the server wasn't reached, say so. A session that is already over still ends here.
  const end = async (path, method) => {
    try { await call(path, { method, token: await token() }); }
    catch (e) { if (e instanceof TypeError || e.status >= 500 || e.status === 429) throw e; }
  };
  await end(`/rest/v1/push_subs?user_id=eq.${userId()}`, "DELETE"); // the lost phone must stop getting notifications too
  await end("/auth/v1/logout?scope=global", "POST");
  localStorage.removeItem(AUTH);
  globalThis.dispatchEvent?.(new Event("racm-signed-out"));
};
// Away from the app for more than 12 hours (closed, or in the background): sign in again. The app notes the time
// every minute while it is open and whenever it is hidden, so a phone that kills the app still leaves a recent time.
export const AWAY_MS = 12 * 3600_000;
export const OPEN_SESSION_AWAY_MS = 24 * 3600_000; // an unfinished range session holds the sign-in, up to a day
const SEEN = "racm_seen";
export const markSeen = (now = Date.now()) => { try { localStorage.setItem(SEEN, String(now)); } catch { /* storage full */ } };
export const awayTooLong = (now = Date.now()) => {
  const seen = Number(localStorage.getItem(SEEN));
  return Boolean(account()) && seen > 0 && now - seen > (getRange().live ? OPEN_SESSION_AWAY_MS : AWAY_MS); // no time noted yet (first open after this update): stay in
};

// Erases this login and, through the database's cascades (migrations/0011), everything the cloud keeps for it.
// What is on this device stays: a coach's archers and sessions, an archer's own plotted ends.
export const deleteAccount = async () => {
  if (!(await call("/rest/v1/rpc/delete_my_account", { method: "POST", body: {}, token: await token() }))) throw Object.assign(new Error("not deleted"), { code: "not_deleted" });
  localStorage.removeItem(AUTH); localStorage.removeItem(STATE);
  globalThis.dispatchEvent?.(new Event("racm-signed-out"));
};
// Erases this coach's whole cloud copy: their records, their archers' uploaded sessions, invites and shared plans, and
// this account's phone subscriptions. The device keeps its data. (Quick notes clear themselves after two days.)
export const deleteCloudCopy = async (f) => {
  const t = await token(f), me = get(STATE, {}).user || userId(), at = new Date().toISOString();
  // A mark goes up first and stays: a coach's other devices then know the records weren't deleted one by one, keep
  // theirs, and stop syncing until asked. `range` is a kind the database accepts and sync never reads as records.
  await call("/rest/v1/records?on_conflict=coach_id,kind,id", { method: "POST", body: [{ kind: "range", id: "cleared", data: { at } }], token: t, prefer: "resolution=merge-duplicates,return=minimal" }, f);
  for (const path of [`records?coach_id=eq.${me}&kind=neq.range`, `archer_sessions?coach_id=eq.${me}`, `arrivals?coach_id=eq.${me}`, `shared_plans?coach_id=eq.${me}`, `invites?coach_id=eq.${me}`, `push_subs?user_id=eq.${me}`])
    await call(`/rest/v1/${path}`, { method: "DELETE", token: t }, f);
  put(STATE, { ...get(STATE, {}), base: {}, cleared: at, paused: true });
};
export const paused = () => get(STATE, {}).paused || false; // true, or "empty": the cloud came back with nothing
export const resumeSync = () => put(STATE, { ...get(STATE, {}), paused: false });

// This device holds records another account put here. Nothing syncs until the new account takes the device over
// (its records are erased) or signs out again.
const hasRecords = () => KINDS.some((k) => k !== "settings" && readKind(k).length > 0);
export const otherAccount = () => {
  const owner = get(OWNER, ""), me = userId();
  return Boolean(role() !== "archer" && owner && me && owner !== me && hasRecords());
};
export const takeOver = async () => {
  await clearRecords();
  put(STATE, { user: userId(), base: {} });
  put(OWNER, userId());
};
// The next sync compares from scratch: nothing missing here is taken as deleted here. After a restore, records on the
// coach's other devices are merged back instead of deleted everywhere.
export const forgetBase = () => { const s = get(STATE, null); if (s) put(STATE, { ...s, base: {} }); };

const pullAll = async (t, f) => {
  const rows = [];
  for (let from = 0; ; from += 1000) { // Supabase returns at most 1000 rows per request
    const page = await call(`/rest/v1/records?select=kind,id,data&order=kind,id&limit=1000&offset=${from}`, { token: t }, f);
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
};

let running = null;
// One sync at a time in this tab. shortcut: two open tabs can sync at once; the next sync settles it.
export const syncNow = (f = fetch, today) => (running ||= runSync(f, today).finally(() => { running = null; }));

// A kind as stored, by record id.
const byId = (kind, list) => new Map(kind === "settings" ? [["main", { ...list, id: "main" }]] : list.map((x) => [x.id, x]));

const runSync = async (f, today) => {
  if (otherAccount()) { globalThis.dispatchEvent?.(new Event("racm-owner")); throw Object.assign(new Error("This device holds another account's records"), { code: "other_account" }); }
  const t = await token(f);
  if (userId()) put(OWNER, userId());
  const remote = Object.fromEntries(KINDS.map((k) => [k, Object.create(null)]));
  const rows = await pullAll(t, f);
  for (const r of rows) if (remote[r.kind]) remote[r.kind][r.id] = r.data;

  const mark = rows.find((r) => r.kind === "range" && r.id === "cleared")?.data?.at; // see deleteCloudCopy
  if (mark && mark !== get(STATE, {}).cleared) {
    const synced = Object.values(get(STATE, {}).base || {}).some((b) => Object.keys(b).length);
    put(STATE, { ...get(STATE, {}), base: {}, cleared: mark, paused: synced }); // a device new to this account just carries on
  }
  // Every synced account has at least its settings row (and deleteCloudCopy leaves a mark), so a cloud with nothing at
  // all, after this device has synced, is not a set of deletions: the account was deleted elsewhere, or the data was lost.
  // Nothing here is removed. Forgetting what was synced means "upload again" sends everything back.
  if (!rows.length && Object.values(get(STATE, {}).base || {}).some((b) => Object.keys(b).length)) put(STATE, { ...get(STATE, {}), base: {}, paused: "empty" });
  if (paused()) return { sent: 0, received: 0, conflicts: get(CONFLICTS, []).length, paused: true };

  const lists = Object.fromEntries(KINDS.map((k) => [k, readKind(k)])); // reading also finds a list that can't be read
  // A list that couldn't be read gets the cloud's copy back first, and is forgotten as synced. Only then are the lists
  // compared: with athletes missing, their records would look private and be replaced in the cloud by empty stubs.
  for (const kind of damaged()) {
    if (!KINDS.includes(kind)) { repaired(kind); continue; }
    const cloud = Object.values(remote[kind]).filter((x) => x?.private !== true);
    if (kind === "settings") { if (cloud[0]) writeKind(kind, (({ id, ...s }) => s)(cloud[0])); } // eslint-disable-line no-unused-vars
    else { const here = readKind(kind), have = new Set(here.map((x) => x.id)); writeKind(kind, [...here, ...cloud.filter((x) => !have.has(x.id))]); }
    const s = get(STATE, { base: {} });
    put(STATE, { ...s, base: { ...s.base, [kind]: {} } });
    repaired(kind);
    lists[kind] = readKind(kind);
  }
  const local = shareable(lists, today);

  const state = get(STATE, { base: {} });
  const base = { ...state.base };
  // A new phone starts with an empty name and club. They are not a change by the coach, so the cloud's are taken.
  if (remote.settings.main && !state.base.settings?.main && !Object.values(lists.settings).some(Boolean)) delete local.settings.main;
  let changedHere = 0, sent = 0;
  const kept = get(CONFLICTS, []);
  for (const kind of KINDS) {
    // A record that became private here (e.g. a birth date corrected to under 18) is replaced in the cloud by a stub
    // holding only its id. Other devices then keep their own copy and never upload it again, instead of deleting it.
    const was = { ...(state.base[kind] || {}) };
    const stubs = new Set(Object.keys(remote[kind]).filter((id) => remote[kind][id]?.private === true));
    const hidden = Object.keys(was).filter((id) => !(id in local[kind]) && !stubs.has(id) && lists[kind].some?.((x) => x.id === id));
    if (hidden.length) await call("/rest/v1/records?on_conflict=coach_id,kind,id", { method: "POST", body: hidden.map((id) => ({ kind, id, data: { id, private: true } })), token: t, prefer: "resolution=merge-duplicates,return=minimal" }, f);
    for (const id of [...stubs, ...hidden]) { delete local[kind][id]; delete remote[kind][id]; delete was[id]; }

    const p = plan(local[kind], remote[kind], was);
    for (const id of p.conflicts) kept.push({ kind, id, data: remote[kind][id], at: new Date().toISOString() });

    const up = p.push.map((id) => ({ kind, id, data: local[kind][id] }));
    for (let i = 0; i < up.length; i += 200) {
      await call("/rest/v1/records?on_conflict=coach_id,kind,id", { method: "POST", body: up.slice(i, i + 200), token: t, prefer: "resolution=merge-duplicates,return=minimal" }, f);
    }
    for (const id of p.drop) await call(`/rest/v1/records?kind=eq.${kind}&id=eq.${encodeURIComponent(id)}`, { method: "DELETE", token: t }, f);
    sent += up.length + p.drop.length;

    // A record saved here while the network was busy stays. Its old base stays too, so the next sync sees both sides
    // changed: this device wins and the cloud's version is kept aside.
    const incoming = [...p.take, ...p.remove];
    const before = byId(kind, incoming.length ? lists[kind] : []), now = byId(kind, incoming.length ? readKind(kind) : []);
    const moved = new Set(incoming.filter((id) => JSON.stringify(now.get(id)) !== JSON.stringify(before.get(id))));
    for (const id of moved) { if (was[id]) p.next[id] = was[id]; else delete p.next[id]; }
    const take = p.take.filter((id) => !moved.has(id)), remove = p.remove.filter((id) => !moved.has(id));
    if (take.length || remove.length) {
      changedHere += take.length + remove.length;
      if (kind === "settings") writeKind(kind, (({ id, ...s }) => s)(remote.settings.main)); // eslint-disable-line no-unused-vars
      else {
        const gone = new Set([...take, ...remove]);
        writeKind(kind, [...readKind(kind).filter((x) => !gone.has(x.id)), ...take.map((id) => remote[kind][id])]); // read again: the coach may have saved something while the network was busy
      }
    }
    base[kind] = p.next;
    put(STATE, { ...state, base }); // after each kind, so a failure part-way doesn't make the next sync redo or undo it
  }
  if (kept.length) put(CONFLICTS, kept.slice(-50));
  const at = new Date().toISOString();
  put(STATE, { ...get(STATE, {}), base, at });
  return { sent, received: changedHere, conflicts: kept.length, at };
};

export const lastSync = () => get(STATE, {}).at || "";
export const conflicts = () => get(CONFLICTS, []);
