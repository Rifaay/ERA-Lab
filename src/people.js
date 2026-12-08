// Usernames, and finding a coach or an archer by one. The rules live on the server (migrations/0015_usernames.sql);
// this file only asks. A username is 3 to 20 lowercase letters, digits or underscores, starting with a letter.
import { api, token, userId } from "./sync.js";

const rest = async (path, opt = {}) => api("/rest/v1/" + path, { ...opt, token: await token() });

export const USERNAME_RE = /^[a-z][a-z0-9_]{2,19}$/;
export const cleanName = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);

// The name typed on the sign-up form is kept until the account exists and can save it.
const PENDING = "racm_pending_username";
export const rememberName = (n) => { try { localStorage.setItem(PENDING, n); } catch { /* storage full: the prompt asks again */ } };
export const takeName = () => { const n = localStorage.getItem(PENDING) || ""; localStorage.removeItem(PENDING); return n; };

export const myUsername = async () => (await rest(`profiles?select=username&id=eq.${userId()}`))?.[0]?.username || "";
export const setUsername = (name) => rest("rpc/set_username", { method: "POST", body: { name } }); // the name, or null when taken
export const findPeople = (prefix) => rest("rpc/find_people", { method: "POST", body: { prefix } });
export const requestLink = (target, athlete = null, athleteName = null) =>
  rest("rpc/request_link", { method: "POST", body: { target, athlete, athlete_name: athleteName } });
export const answerLink = (request, accept, athlete = null, athleteName = null) =>
  rest("rpc/answer_link", { method: "POST", body: { request, accept, athlete, athlete_name: athleteName } });
export const withdrawRequest = (id) => rest(`link_requests?id=eq.${Number(id)}`, { method: "DELETE" });
// Pending requests the caller sent or got (the database only shows a person their own).
export const myRequests = async () => {
  const rows = await rest(`link_requests?select=id,from_user,to_user,from_username,athlete_id,athlete_name&status=eq.pending&expires_at=gt.${new Date().toISOString()}&order=id.desc`);
  const me = userId();
  return { got: rows.filter((r) => r.to_user === me), sent: rows.filter((r) => r.from_user === me) };
};

// The server's plain answers, as words the person can read.
export const problem = (e, p) => {
  if (navigator.onLine === false || e instanceof TypeError) return p.offline;
  return { "too many tries": p.tooMany, "no such person": p.noPerson, "already linked": p.linked, "bad username": p.bad, "which archer": p.which, "request not found": p.gone, "choose a username first": p.nameFirst }[e.message] || e.message;
};
