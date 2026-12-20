// Phone notifications (web push). This phone subscribes with the server's public key and leaves the subscription in
// push_subs, with which kinds it wants; the server (supabase/functions/notify) sends them. On iPhone this only works
// in the app opened from the Home Screen.
import { api, token, userId, role, signOut } from "./sync.js";
import { KINDS, isOn } from "../supabase/functions/notify/messages.js";
import { setUi } from "./ui.js";

const PUSH = "racm_push";
const get = () => { try { return JSON.parse(localStorage.getItem(PUSH)); } catch { return null; } };
const rest = async (path, opt = {}) => api("/rest/v1/" + path, { ...opt, token: opt.token || await token() });
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

export const kindsFor = (r = role()) => KINDS[r === "archer" ? "archer" : "coach"];
export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
// iPhone Safari offers push only to the app added to the Home Screen and opened from there.
export const needsHomeScreen = (nav = navigator) => /iPhone|iPad|iPod/.test(nav.userAgent) && !nav.standalone;
export { isOn };
export const pushState = () => get(); // { endpoint, prefs } once this phone is signed up

const save = async (sub, prefs, lang) => {
  const j = sub.toJSON();
  await rest("push_subs?on_conflict=user_id,endpoint", {
    method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
    body: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, prefs, lang, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" },
  });
  localStorage.setItem(PUSH, JSON.stringify({ endpoint: j.endpoint, prefs }));
};
const current = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();

// Asks the phone's permission (it must follow a tap), subscribes, and turns on every kind for this account's role.
export const turnOn = async (lang) => {
  if ((await Notification.requestPermission()) !== "granted") throw Object.assign(new Error("denied"), { code: "denied" });
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await api("/functions/v1/notify");
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey && b64u(sub.options.applicationServerKey) !== publicKey) { await sub.unsubscribe(); sub = null; } // made for another server key
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(publicKey) });
  await save(sub, Object.fromEntries(kindsFor().map((k) => [k, true])), lang);
};

export const setKind = async (kind, on, lang) => {
  const sub = await current();
  if (!sub) { localStorage.removeItem(PUSH); throw Object.assign(new Error("gone"), { code: "gone" }); } // the phone dropped it
  await save(sub, { ...get()?.prefs, [kind]: on }, lang);
};

// Before this device is erased: stop its notifications and end its sign-in on the server. Offline or slow, erasing
// goes ahead after a few seconds anyway.
export const leaveDevice = () => Promise.race([
  turnOff().then(() => (userId() ? signOut() : null)).catch(() => {}),
  new Promise((done) => setTimeout(done, 5000)),
]);

// This phone stops getting them. Also run on signing out, so the next person on this phone doesn't get yours.
// `as` is the sign-in that has just been removed from this device (see signOut); without it, the current one is used.
export const turnOff = async (as) => {
  const s = get(), uid = as?.uid || userId();
  localStorage.removeItem(PUSH);
  if (s?.endpoint && uid) try { await rest(`push_subs?user_id=eq.${uid}&endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: "DELETE", token: as?.token }); } catch { /* offline: the server drops it when the push service refuses it */ }
  if (s) try { await (await current())?.unsubscribe(); } catch { /* no service worker here */ } // only when signed up: `ready` never settles without a worker
};

// The "Log out" button, for coach and archer. The flag keeps device-only data from reopening the app.
export const logOut = () => {
  setUi({ role: "", local: false, selectedId: "", screen: "dashboard", loggedOut: true });
  return signOut(false, turnOff);
};
