// Crashes and "report a problem" notes, sent to the maintainer (problem_reports, migrations/0023). No athlete data:
// quoted text is cut from error messages, and a pointed-at element is described by its tags and the app's own words.
// Reports wait on the device until there is a connection. Without a cloud project (the offline file) nothing is sent.
/* global __APP_VERSION__ */
import { configured, project } from "./sync.js";
import { getUi, appRole } from "./ui.js";
import { t } from "./i18n.js";

const QUEUE = "racm_report_queue", SEEN = "racm_report_seen";
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

// Error messages can quote what was being read (a JSON parse error shows the record). Only code-like names stay.
export const scrub = (s) => String(s ?? "")
  .replace(/"[^"]*"?/g, '"…"')
  .replace(/'([^']*)'/g, (m, x) => (/^[A-Za-z_$][\w$.]{0,40}$/.test(x) ? m : "'…'"));
export const frames = (stack) => String(stack ?? "").split("\n").filter((l) => /^\s*at |@/.test(l)).slice(0, 6).join("\n");

const words = new Set();
const collect = (v) => { if (typeof v === "string") words.add(v.trim().toLowerCase()); else if (v) Object.values(v).forEach(collect); };
collect(t);

// Where on the page: up to four levels of tag.class, and the element's text only when it is one of the app's own words
// (a button's label), never typed or stored text such as a name.
export const describe = (el) => {
  const path = [];
  for (let n = el; n && n.tagName && n.tagName !== "BODY" && path.length < 4; n = n.parentElement) {
    path.unshift([n.tagName.toLowerCase(), ...String(n.getAttribute("class") || "").split(/\s+/).filter((c) => /^[a-z][a-z0-9-]*$/i.test(c)).slice(0, 2)].join("."));
  }
  const text = String(el?.textContent || "").trim();
  return (words.has(text.toLowerCase()) ? `"${text}" ` : "") + path.join(" > ");
};

export const screenName = () => {
  const who = appRole(configured) || "welcome";
  return who === "coach" ? `coach:${getUi().screen || ""}` : who;
};

// The language on screen, the way Root.jsx chooses it (the page's lang attribute is not set on every screen).
export const uiLang = () => ((getUi().lang || navigator.language || "").startsWith("ar") ? "ar" : "en");

let sending = false;
export const flush = async (f = fetch) => {
  if (!configured || sending) return;
  sending = true;
  try {
    for (let q = get(QUEUE, []); q.length; q = get(QUEUE, [])) {
      const res = await f(`${project.url}/rest/v1/problem_reports`, {
        method: "POST", headers: { apikey: project.key, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify(q[0]),
      });
      if (!res.ok && res.status !== 400) break; // 400: a row the database will never take; anything else: try again later
      localStorage.setItem(QUEUE, JSON.stringify(get(QUEUE, []).slice(1)));
    }
  } catch { /* offline: the queue stays */ } finally { sending = false; }
};

export const report = ({ kind, message = "", target = "", stack = "" }) => {
  try {
    const row = {
      kind, target: target.slice(0, 300), screen: screenName().slice(0, 80),
      message: (kind === "crash" ? scrub(message) : message).slice(0, 2000), stack: frames(stack).slice(0, 1200),
      app_version: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "",
      agent: navigator.userAgent.slice(0, 160), lang: uiLang(),
    };
    if (kind === "crash") { // once a day each: a crash in a loop must not fill the table
      const day = new Date().toISOString().slice(0, 10), seen = get(SEEN, {});
      const keys = seen.day === day ? seen.keys : [], key = `${row.screen}|${row.message}`;
      if (keys.includes(key) || keys.length >= 10) return;
      localStorage.setItem(SEEN, JSON.stringify({ day, keys: [...keys, key] }));
    }
    localStorage.setItem(QUEUE, JSON.stringify([...get(QUEUE, []), row].slice(-20)));
    flush();
  } catch { /* storage full or blocked: reporting must never cause an error */ }
};
