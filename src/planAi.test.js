// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";

const store = { racm_auth: JSON.stringify({ email: "c@x", token: "tok", refresh: "r", expires: Date.now() + 3600_000, aal: "aal2", uid: "u1", role: "coach" }) };
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const { requestDraft, applyDraft, undoDraft, groupWeeks } = await import("./planAi.js");
const { planForArcher } = await import("./archer.js");

const plan = () => ({
  id: "p1", name: "2027", year: 2027, archers: ["a1"], comps: [{ id: "c1", name: "Nationals", date: "2027-06-12", priority: "A" }],
  weeks: { 10: "gpp", 11: "gpp" }, edited: [10],
  targets: { 10: { arrows: 400, mix: { tech: 1, dist: 1, score: 1, sim: 1 }, physical: 3, mental: 1, exercises: ["e1"], goals: ["g1"], note: "coach's note" } },
});
const draft = () => ({
  summary: "A 12 week build.", questions: [], alternatives: [],
  weeks: [{ week: 10, phase: "spp", arrows: 600 }, { week: 11, phase: "spp", arrows: 620 }, { week: 12, phase: "taper", arrows: 300 }],
  decisions: [{ text: "Taper two weeks", sources: ["bosquet2007"], evidence: { level: "strong", archery: false }, refs: [] }, { text: "My idea", sources: [], evidence: { level: "none", archery: false }, refs: [] }],
});

test("consecutive weeks with one phase become one line, with the arrow range", () => {
  assert.deepEqual(groupWeeks([{ week: 12, phase: "spp", arrows: 640 }, { week: 10, phase: "spp", arrows: 600 }, { week: 11, phase: "spp", arrows: 620 }, { week: 14, phase: "spp", arrows: 500 }, { week: 13, phase: "taper", arrows: 300 }]),
    [{ from: 10, to: 12, phase: "spp", min: 600, max: 640 }, { from: 13, to: 13, phase: "taper", min: 300, max: 300 }, { from: 14, to: 14, phase: "spp", min: 500, max: 500 }]);
});

test("an approved draft sets phase and arrows, keeps the coach's exercises, goals and note, and marks every week edited", () => {
  const p = applyDraft(plan(), draft(), "2026-12-18T00:00:00Z");
  assert.deepEqual([p.weeks[10], p.weeks[11], p.weeks[12]], ["spp", "spp", "taper"]);
  assert.equal(p.targets[10].arrows, 600);
  assert.deepEqual([p.targets[10].exercises, p.targets[10].goals, p.targets[10].note], [["e1"], ["g1"], "coach's note"]);
  assert.deepEqual(p.targets[12].mix, { tech: 25, dist: 15, score: 30, sim: 30 }); // the rules' usual mix for a taper
  assert.deepEqual([...p.edited].sort(), [10, 11, 12]);
  assert.deepEqual(p.comps, plan().comps); // the coach's competitions are never changed
  assert.equal(p.ai.decisions[1].level, "none");
});

test("undo puts the weeks, targets and edited list back exactly, and a plan with nothing to undo is left alone", () => {
  const before = plan(), after = applyDraft(before, draft());
  assert.deepEqual(undoDraft(after), before);
  assert.equal(undoDraft(before), before);
});

test("the archer never receives the AI's notes or the undo copy", () => {
  const sent = JSON.stringify(planForArcher(applyDraft(plan(), draft())));
  assert.ok(!/aiUndo|summary|Taper two weeks|coach's note/.test(sent));
});

test("a draft comes back, and each failure has a code the screen can word", async () => {
  const say = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
  assert.deepEqual(await requestDraft({}, say(200, { draft: { weeks: [] } })), { weeks: [] });
  await assert.rejects(requestDraft({}, say(503, { error: "not_configured" })), { code: "not_configured" });
  await assert.rejects(requestDraft({}, say(403, { error: "second_step" })), { code: "second_step" });
  await assert.rejects(requestDraft({}, say(401, {})), { code: "second_step" });
  await assert.rejects(requestDraft({}, say(502, null)), { code: "other" });
  await assert.rejects(requestDraft({}, async () => { throw new TypeError("Failed to fetch"); }), { code: "offline" });
});

test("the request carries the coach's sign-in and the project's key", async () => {
  let seen;
  await requestDraft({ text: "hi" }, async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ draft: {} }) }; });
  assert.match(seen.url, /\/functions\/v1\/plan-ai$/);
  assert.equal(seen.init.headers.Authorization, "Bearer tok");
  assert.equal(JSON.parse(seen.init.body).text, "hi");
});
