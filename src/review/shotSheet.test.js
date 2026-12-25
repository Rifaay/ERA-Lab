import test from "node:test";
import assert from "node:assert/strict";
import { cropRound } from "./shotSheet.js";

test("the crop is 3 by 4, holds the archer and never leaves the picture", () => {
  for (const ar of [16 / 9, 9 / 16, 1]) for (const pts of [[], [[0.4, 0.3], [0.6, 0.7]], [[0, 0], [0.1, 0.2]], [[0, 0], [1, 1]]]) {
    const c = cropRound(pts, ar);
    assert.ok(Math.abs((c.w * ar) / c.h - 0.75) < 1e-9, `shape ${ar} ${pts}`);
    assert.ok(c.x >= -1e-9 && c.y >= -1e-9 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9, `inside ${ar} ${pts}`);
  }
  const c = cropRound([[0.4, 0.3], [0.6, 0.7]], 16 / 9);
  assert.ok(c.x <= 0.4 && c.x + c.w >= 0.6 && c.y <= 0.3 && c.y + c.h >= 0.7);
});
