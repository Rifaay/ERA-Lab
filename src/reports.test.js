import test from "node:test";
import assert from "node:assert/strict";
import { scrub, frames, describe } from "./reports.js";

test("quoted data is cut from error messages, code names stay", () => {
  assert.equal(scrub(`Unexpected token 'A', "Ali Hassan, 2010" is not valid JSON`), `Unexpected token 'A', "…" is not valid JSON`);
  assert.equal(scrub("Cannot read properties of undefined (reading 'name')"), "Cannot read properties of undefined (reading 'name')");
  assert.equal(scrub("no athlete 'Ali Hassan'"), "no athlete '…'");
});

test("a stack keeps only its frames, not the message line", () => {
  assert.equal(frames("Error: Ali\n    at save (app.js:1:2)\nrender@app.js:3:4"), "    at save (app.js:1:2)\nrender@app.js:3:4");
});

test("a pointed element gives its path, and its text only if the app wrote it", () => {
  const el = (tag, cls, textContent, parentElement = null) => ({ tagName: tag, textContent, parentElement, getAttribute: () => cls });
  const box = el("DIV", "screen", "");
  assert.equal(describe(el("BUTTON", "btn-primary [x]:y", "Ali Hassan", box)), "div.screen > button.btn-primary");
  assert.equal(describe(el("SPAN", "", "Recurve with sight")), '"Recurve with sight" span');
  assert.equal(describe(el("INPUT", "", "")), "input"); // the strings hold an empty one: it must not be quoted
});
