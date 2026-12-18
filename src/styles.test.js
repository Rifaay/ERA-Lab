// Utility classes are built only from the files ui.css lists. A screen left out gets no error, just broken layout.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const css = readFileSync(new URL("./ui.css", import.meta.url), "utf8");
const listed = [...css.matchAll(/@source "\.\/([^"]+)";/g)].map((m) => m[1]);

test("every screen built with the component kit is listed in ui.css", () => {
  const missing = readdirSync(new URL(".", import.meta.url), { recursive: true })
    .map((f) => f.replace(/\\/g, "/"))
    .filter((f) => f.endsWith(".jsx") && /components\/(ui\/|parts|charts)/.test(readFileSync(new URL(`./${f}`, import.meta.url), "utf8")))
    .filter((f) => !listed.some((l) => f === l || f.startsWith(`${l}/`)));
  assert.deepEqual(missing, [], `add @source "./…" lines to src/ui.css for: ${missing.join(", ")}`);
});
