import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
const { openOn, seenToday, isNewDay, isDark } = await import("./ui.js");

test("light unless chosen; \"match phone\" follows the phone", () => {
  assert.deepEqual([[undefined, true], ["light", true], ["dark", false], ["phone", true], ["phone", false]].map((a) => !!isDark(...a)), [false, false, true, true, false]);
});

test("the app starts at home on a new day, keeps your place the same day, and an open session wins", () => {
  const at = (day, live = "") => openOn("plan", { home: "home", live, day });
  assert.equal(at("Mon"), "home"); // never opened
  seenToday("Mon");
  assert.equal(at("Mon"), "plan");
  assert.equal(at("Tue"), "home");
  assert.equal(at("Tue", "range"), "range");
  assert.equal(openOn("", { home: "home", day: "Mon" }), "home");
  assert.equal(isNewDay("Tue"), true);
});
