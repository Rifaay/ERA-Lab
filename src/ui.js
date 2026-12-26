// Small things the app remembers between visits on this device: language, who uses it (coach or archer), and the
// coach's place in the app. Not records: never synced, never in the backup.
const KEY = "racm_ui";
export const getUi = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const setUi = (patch) => { try { localStorage.setItem(KEY, JSON.stringify({ ...getUi(), ...patch })); } catch { /* storage full: forget it */ } };

// Where an app starts: a session being shot wins (`live`); a new day or a new sign-in goes `home`; otherwise where
// you were (`saved`). seenToday() marks the day; a new sign-in clears it.
const dayNow = () => new Date().toDateString();
export const isNewDay = (day = dayNow()) => getUi().day !== day;
export const seenToday = (day = dayNow()) => setUi({ day });
export const openOn = (saved, { home, live, day }) => live || (!isNewDay(day) && saved) || home;

// "Recurve U18 Men (RU18M)" from calcWACategory(); "" when there is no birth date.
export const waName = (c, w) => (c ? `${w.name.replace(/\{(\w+)\}/g, (_, k) => w[c[k]] || "").replace(/\s+/g, " ").trim()} (${c.code})` : "");

// Two letters for a round badge; signs and emoji in a name are passed over.
export const initials = (name = "") => name.split(/\s+/).map((w) => w.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
// "coach" | "archer" | "" (show the sign-in page). Explicit logout takes precedence over saved credentials and local data.
// Otherwise a signed-in account decides which app opens; device-only coach mode is available only before logout.
export const appRole = (cloud = true) => {
  if (getUi().loggedOut) return "";
  const a = read("racm_auth");
  if (a?.role === "archer") return "archer";
  if (a) return cloud && (a.aal !== "aal2" || a.recovery) ? "" : "coach"; // the sign-in page asks for the authenticator code, then the new password; opening the app first hid both
  if (!cloud && (getUi().local || read("racm_athletes")?.length)) return "coach"; // with a cloud copy there is no skipping the sign-in
  return "";
};

// The colours: light unless chosen otherwise; "phone" follows the phone's own setting, also when it changes at sunset.
export const THEMES = ["light", "dark", "phone"];
export const isDark = (theme, phoneDark) => theme === "dark" || (theme === "phone" && phoneDark);
export const applyTheme = () => document.documentElement.classList.toggle("dark", isDark(getUi().theme, matchMedia("(prefers-color-scheme: dark)").matches));

// A touch screen (phone or tablet): downloaded web files open plain there, so they get the PDF only.
export const PHONE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
