import test from "node:test";
import assert from "node:assert/strict";
import { modelBytes } from "./model.js";

const kept = () => { const m = new Map(); return { m, open: async () => ({ match: async (u) => m.get(u)?.clone(), put: async (u, r) => { m.set(u, r); } }) }; };

test("a model is fetched once, then read from this device with no network", async (t) => {
  const store = kept(), seen = [];
  const get = t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-length": "3" } }));
  assert.deepEqual([...await modelBytes("u", (p) => seen.push(p), store)], [1, 2, 3]);
  assert.equal(seen.at(-1), 1);
  get.mock.mockImplementation(async () => { throw new Error("offline"); });
  assert.deepEqual([...await modelBytes("u", null, store)], [1, 2, 3]);
});

test("a failed or cut-short download is not kept", async (t) => {
  const store = kept();
  const get = t.mock.method(globalThis, "fetch", async () => new Response("no", { status: 503 }));
  await assert.rejects(modelBytes("u", null, store), /503/);
  get.mock.mockImplementation(async () => new Response(new Uint8Array([1]), { headers: { "content-length": "3" } }));
  await assert.rejects(modelBytes("u", null, store), /cut short/);
  assert.equal(store.m.size, 0);
  get.mock.mockImplementation(async () => new Response(new Uint8Array([7])));
  assert.deepEqual([...await modelBytes("u", null, { open: async () => { throw new Error("no storage"); } })], [7], "works where nothing can be kept");
});
