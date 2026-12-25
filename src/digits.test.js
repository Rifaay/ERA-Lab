import test from "node:test";
import assert from "node:assert/strict";
import { toArabic, toLatin, SKIP } from "./digits.js";

test("every figure shown converts; only what is typed or copied stays as written", () => {
  assert.equal(SKIP, "input, textarea, code, script, style, .invite-code, .code-input, .acct-qr");
  assert.equal(toArabic("رمى ٣ أسهم من 70 متراً"), "رمى ٣ أسهم من ٧٠ متراً");
});

test("English wording keeps its own digits, the text around it does not", () => {
  assert.equal(toArabic("Hoyt Formula Xi 25in"), "Hoyt Formula Xi 25in");
  assert.equal(toArabic("Hoyt Formula Xi 25in · 68 بوصة"), "Hoyt Formula Xi 25in · ٦٨ بوصة");
  assert.equal(toArabic("Easton X10 500: 12"), "Easton X10 500: ١٢");
  assert.equal(toArabic("X+10"), "X+١٠");
  assert.equal(toArabic("ملاحظات ERA Lab (3)"), "ملاحظات ERA Lab (٣)");
});

test("Arabic digits for what is read; exact text for what is copied", () => {
  assert.equal(toArabic("129 / 180 · 7.17"), "١٢٩ / ١٨٠ · ٧.١٧");
  assert.equal(toArabic("coach1@club.example"), "coach1@club.example");
  assert.equal(toArabic("2026-11-15_101500_Sam_phone.mp4"), "2026-11-15_101500_Sam_phone.mp4");
  assert.equal(toLatin("١٢٩ / ١٨٠"), "129 / 180");
});
