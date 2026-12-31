// SwipeRow wraps Buttons whose press handling stops pointer events from bubbling (React Aria's usePress calls
// stopPropagation on pointerdown). Only capture-phase handlers on the row see a swipe start; bubbling ones never do.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const code = readFileSync(new URL("./SwipeRow.jsx", import.meta.url), "utf8");

test("SwipeRow follows the finger in the capture phase", () => {
  for (const ev of ["PointerDown", "PointerMove", "PointerUp", "PointerCancel"]) {
    assert.match(code, new RegExp(`on${ev}Capture=\\{`), `on${ev}Capture missing`);
    assert.doesNotMatch(code, new RegExp(`on${ev}=\\{`), `on${ev} (bubbling) is stopped by a Button inside the row`);
  }
});
