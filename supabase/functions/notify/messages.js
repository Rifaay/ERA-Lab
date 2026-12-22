// What each notification says, in the reader's language, and which archers get a training reminder this hour.
// Plain JS so the tests run it in Node; the Edge Function (index.ts) imports it in Deno.
export const KINDS = { coach: ["joined", "started", "finished", "checkin"], archer: ["plan", "reminder", "answer"] };
// Added after phones had already signed up: on unless switched off. The others are written out when a phone signs up.
export const isOn = (prefs, kind) => prefs?.[kind] ?? (kind === "checkin" || kind === "answer");
export const REMINDER_HOUR = 7; // local time on the archer's phone

const T = {
  en: {
    joined: ["Archer joined", "{name} joined with your invite"],
    started: ["{name} is shooting", "Started a session at {dist} m. Range → Live shows it as it happens"],
    finished: ["{name} finished", "{total} / {outOf} from {arrows} arrows at {dist} m"],
    plan: ["New season plan", "Your coach sent your {year} plan. Open Plan to see it"],
    reminder: ["Training today", "{what}"],
    checkin: ["{name} is here", "Checked in at {time}. Approve it in ERA Lab"],
    answer: ["Attendance confirmed", "Your coach confirmed your {time} check-in"],
    refused: ["Attendance not confirmed", "Your coach did not confirm your {time} check-in"],
    arrows: "{n} arrows", planned: "Your coach planned training for today", how: "How: {t}", doing: "Do: {t}", more: "+{n} more",
  },
  ar: {
    joined: ["انضم رامٍ", "انضم {name} عبر دعوتك"],
    started: ["{name} يرمي الآن", "بدأ جلسة على مسافة {dist} م. تابعها مباشرة من الميدان ← مباشر"],
    finished: ["أنهى {name} الجلسة", "{total} / {outOf} من {arrows} سهمًا على مسافة {dist} م"],
    plan: ["خطة موسم جديدة", "أرسل مدربك خطة {year}. افتح الخطة لرؤيتها"],
    reminder: ["تدريب اليوم", "{what}"],
    checkin: ["{name} وصل", "سجّل حضوره الساعة {time}. وافق عليه في ERA Lab"],
    answer: ["تم تأكيد الحضور", "أكد مدربك حضورك الساعة {time}"],
    refused: ["لم يُؤكَّد الحضور", "لم يؤكد مدربك حضورك الساعة {time}"],
    arrows: "{n} سهمًا", planned: "خطط مدربك لتدريب اليوم", how: "كيف: {t}", doing: "التمارين: {t}", more: "و{n} أخرى",
  },
};
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? "–"));
const clip = (s, n) => String(s ?? "").slice(0, n);

// The clock time on the reader's phone, in their language.
const clock = (at, lang, tz) => {
  if (!at) return "–";
  const opt = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, locale = lang === "ar" ? "ar-EG" : "en-GB";
  try { return new Date(at).toLocaleTimeString(locale, { ...opt, timeZone: tz || "UTC" }); } catch { return new Date(at).toLocaleTimeString(locale, { ...opt, timeZone: "UTC" }); }
};

export const message = (kind, args = {}, lang = "en", tz) => {
  const t = T[lang] || T.en, [title, body] = t[kind === "answer" && !args.ok ? "refused" : kind];
  const v = { ...args, name: clip(args.name, 60) || "–", outOf: (Number(args.arrows) || 0) * 10, time: clock(args.at, lang, tz) };
  return { title: fill(title, v), body: fill(body, v), tag: `era-${kind}-${v.name}` }; // one per archer and kind: a newer one replaces the older
};

const dayFilled = (d) => Boolean(d && (d.focus || d.arrows || d.note || d.materials || d.exercises?.length));
// The archer's local date and hour, from the time zone their phone reported.
export const localNow = (tz, now = new Date()) => {
  let p;
  try { p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value])); }
  catch { return null; } // an unknown time zone: no reminder rather than one at the wrong hour
  return { iso: `${p.year}-${p.month}-${p.day}`, year: +p.year, hour: +p.hour };
};

// subs: push_subs rows with reminders on; plans: shared_plans rows. One reminder per subscription whose archer has
// something planned today and for whom it is REMINDER_HOUR now.
export const dueReminders = (subs, plans, now = new Date()) => subs.flatMap((s) => {
  const at = localNow(s.tz, now);
  if (!at || at.hour !== REMINDER_HOUR) return [];
  const d = plans.find((p) => p.archer_id === s.user_id && p.year === at.year)?.data?.days?.[at.iso];
  if (!dayFilled(d)) return [];
  const t = T[s.lang] || T.en;
  // What (focus and arrows), how (the coach's note on the day) and which exercises: one short line each, so the phone's
  // notification shows them without opening the app. A long note is cut, and only the first three exercises are named.
  const one = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const ex = (d.exercises || []).map((x) => one(x, 40)).filter(Boolean);
  const lines = [
    [one(d.focus, 80), d.arrows ? fill(t.arrows, { n: d.arrows }) : ""].filter(Boolean).join(" · "),
    d.note ? fill(t.how, { t: one(d.note, 120) }) : "",
    ex.length ? fill(t.doing, { t: ex.slice(0, 3).join(", ") + (ex.length > 3 ? ` ${fill(t.more, { n: ex.length - 3 })}` : "") }) : "",
  ].filter(Boolean);
  const what = lines.join("\n") || t.planned;
  return [{ sub: s, msg: message("reminder", { what }, s.lang) }];
});
