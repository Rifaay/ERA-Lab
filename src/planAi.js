// Plan With AI, the app's side: ask the plan-ai function (supabase/functions/plan-ai) for a draft, and turn an approved
// draft into the plan's own weeks and targets. The draft has already been cleaned by the function; nothing here trusts
// it further than the plan already trusts the coach's own typing, and nothing reaches an archer until the coach sends the plan.
import { project, token, configured, signedIn, role } from "./sync.js";
import { rulesOf } from "./plan.js";

export const available = () => configured && signedIn() && role() === "coach";

// The function answers { draft } or { error }. Offline, or a blocked network, is a TypeError: code "offline".
export async function requestDraft(body, f = fetch) {
  let res;
  try {
    res = await f(`${project.url}/functions/v1/plan-ai`, {
      method: "POST", headers: { apikey: project.key, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout?.(170_000),
    });
  } catch (e) { throw Object.assign(new Error("offline"), { code: e instanceof TypeError || e.name === "TimeoutError" ? "offline" : "other" }); }
  let j = {}; try { j = (await res.json()) ?? {}; } catch { /* not JSON: a proxy or outage page */ }
  if (!res.ok || !j.draft) throw Object.assign(new Error(j.error || `HTTP ${res.status}`), { code: j.error || (res.status === 401 ? "second_step" : "other") });
  return j.draft;
}

// Consecutive weeks with the same phase, as one line each: [{ from, to, phase, min, max }].
export const groupWeeks = (weeks) => {
  const out = [];
  for (const w of [...weeks].sort((a, b) => a.week - b.week)) {
    const last = out.at(-1);
    if (last && last.to === w.week - 1 && last.phase === w.phase) { last.to = w.week; last.min = Math.min(last.min, w.arrows); last.max = Math.max(last.max, w.arrows); }
    else out.push({ from: w.week, to: w.week, phase: w.phase, min: w.arrows, max: w.arrows });
  }
  return out;
};

// The plan with the draft's weeks in it. Weeks the draft does not name stay as they were; a week it names gets the draft's
// phase and arrows and the rules' usual mix for that phase, keeping the coach's exercises, goals and note on it. Every week
// it touches counts as edited, so building the season again never paints over it. The old weeks are kept for one undo.
// shortcut: one level of undo; applying a second draft replaces the first one's undo.
export function applyDraft(plan, draft, now = new Date().toISOString()) {
  const rules = rulesOf(plan), weeks = { ...plan.weeks }, targets = { ...plan.targets }, edited = new Set((plan.edited || []).map(Number));
  for (const w of draft.weeks) {
    const old = plan.targets?.[w.week];
    weeks[w.week] = w.phase;
    targets[w.week] = { arrows: w.arrows, mix: { ...rules.mix[w.phase] }, physical: rules.physical[w.phase] ?? 1, mental: rules.mental[w.phase] ?? 1, exercises: old?.exercises || [], goals: old?.goals || [], note: old?.note || "" };
    edited.add(w.week);
  }
  return {
    ...plan, weeks, targets, edited: [...edited],
    aiUndo: { weeks: plan.weeks || {}, targets: plan.targets || {}, edited: plan.edited || [], at: now },
    ai: { at: now, summary: draft.summary, decisions: draft.decisions.map((d) => ({ text: d.text, level: d.evidence.level, archery: d.evidence.archery })) },
  };
}
export const undoDraft = (plan) => {
  if (!plan.aiUndo) return plan;
  const { aiUndo, ai, ...rest } = plan; // eslint-disable-line no-unused-vars
  return { ...rest, weeks: aiUndo.weeks, targets: aiUndo.targets, edited: aiUndo.edited };
};
