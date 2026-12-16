import test from "node:test";
import assert from "node:assert/strict";
import { t } from "./i18n.js";

// A string filed under the wrong section shows as a blank in that language only.
const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? keys(v, `${p}${k}.`) : [p + k]));

test("English and Arabic have the same strings", () => {
  assert.deepEqual(keys(t.ar).sort(), keys(t.en).sort());
});
