import test from "node:test";
import assert from "node:assert/strict";
import { toArabic, toLatin, SKIP, FIGURES } from "./digits.js";

test("scores and live figures stay Western in Arabic mode; prose and dates convert", () => {
  for (const c of [".row-fig", ".rg-total", ".live-total", ".res-big", ".endstrip", ".stat-num"]) assert.ok(SKIP.split(", ").includes(c), c);
  assert.ok(FIGURES.split(", ").every((c) => SKIP.includes(c)));
  assert.equal(toArabic("رمى ٣ أسهم من 70 متراً"), "رمى ٣ أسهم من ٧٠ متراً");
});

test("Arabic digits for what is read; exact text for what is copied", () => {
  assert.equal(toArabic("129 / 180 · 7.17"), "١٢٩ / ١٨٠ · ٧.١٧");
  assert.equal(toArabic("coach1@club.example"), "coach1@club.example");
  assert.equal(toArabic("2026-11-15_101500_Sam_phone.mp4"), "2026-11-15_101500_Sam_phone.mp4");
  assert.equal(toLatin("١٢٩ / ١٨٠"), "129 / 180");
});
