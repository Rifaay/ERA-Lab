import test from "node:test";
import assert from "node:assert/strict";
import { pack, unpack } from "./pack.js";

test("what is packed comes back exactly, at every length of the last character", () => {
  for (let n = 0; n < 40; n++) {
    const text = JSON.stringify([{ name: "Test أميرة 🎯", notes: "ab ".repeat(n) }]);
    assert.equal(unpack(pack(text)), text);
  }
});

test("plain text is left as it is", () => {
  assert.equal(unpack('[{"id":"a"}]'), '[{"id":"a"}]');
});

test("a large list packs small and has no half characters", () => {
  const text = JSON.stringify(Array.from({ length: 3000 }, (_, i) => ({ arrow: i % 6, score: "9", x: (i % 97) / 100 })));
  const packed = pack(text);
  assert.ok(packed.length < text.length / 4);
  assert.doesNotMatch(packed, /[\ud800-\udfff]/);
  assert.equal(unpack(packed), text);
});

test("a cut-off or altered packed value throws instead of returning something else", () => {
  const packed = pack("x".repeat(100) + "y");
  assert.throws(() => unpack(packed.slice(0, -3)));
  assert.throws(() => unpack("\u0001z1:abc"));
});
