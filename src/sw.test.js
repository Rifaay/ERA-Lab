// The offline helper (public/sw.js), run against a fake network and cache. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const code = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const run = async ({ network, saved = {}, wait = 3000, mode = "no-cors", url = "https://x.test/app.js" }) => {
  const on = {}, cache = new Map(Object.entries(saved));
  const caches = { match: async (r) => cache.get(r.url ?? r), open: async () => ({ put: async (r, v) => cache.set(r.url ?? r, v), match: async (r) => cache.get(r.url ?? r), delete: async (r) => cache.delete(r),
    addAll: async (files) => { for (const f of files) cache.set(f, await network(f)); } }) };
  new Function("self", "caches", "fetch", "location", "setTimeout", code)(
    { addEventListener: (k, f) => (on[k] = f) }, caches, network, { origin: "https://x.test" }, (f, ms) => setTimeout(f, ms * (wait / 3000)));
  let answer, after;
  on.fetch({ request: { url, method: "GET", mode }, respondWith: (p) => (answer = p), waitUntil: (p) => (after = p) });
  return { answer: await answer, after, cache };
};
const res = (body, ok = true) => ({ ok, body, clone() { return this; } });
const later = (v, ms) => () => new Promise((r) => setTimeout(() => r(v), ms));

test("a quick answer is used and saved", async () => {
  const r = await run({ network: async () => res("new"), saved: { "https://x.test/app.js": res("old") } });
  assert.equal(r.answer.body, "new");
  assert.equal(r.cache.get("https://x.test/app.js").body, "new");
});

test("a slow network gives the saved copy, then refreshes it", async () => {
  const r = await run({ network: later(res("new"), 40), saved: { "https://x.test/app.js": res("old") }, wait: 5 });
  assert.equal(r.answer.body, "old");
  await r.after;
  assert.equal(r.cache.get("https://x.test/app.js").body, "new");
});

test("with nothing saved, a slow network is waited for", async () => {
  assert.equal((await run({ network: later(res("new"), 30), wait: 5 })).answer.body, "new");
});

test("an error answer or no connection falls back to the saved copy", async () => {
  const saved = { "https://x.test/app.js": res("old") };
  assert.equal((await run({ network: async () => res("gone", false), saved })).answer.body, "old");
  assert.equal((await run({ network: async () => { throw new TypeError("offline"); }, saved })).answer.body, "old");
  assert.equal((await run({ network: async () => res("gone", false) })).answer.body, "gone");
});

const html = () => ({ ok: true, body: "page", clone() { return this; }, text: async () => '<script src="./assets/new.js"></script>' });

test("a page is saved only with the files it names", async () => {
  const good = await run({ mode: "navigate", network: async (u) => (String(u).startsWith("https") ? html() : res("script")) });
  await good.after;
  assert.deepEqual([good.cache.get("./assets/new.js").body, good.cache.get("https://x.test/app.js").body], ["script", "page"]);
  const old = { "https://x.test/app.js": res("old page") };
  const bad = await run({ mode: "navigate", saved: old, network: async (u) => { if (String(u).startsWith("https")) return html(); throw new TypeError("signal lost"); } });
  await bad.after;
  assert.equal(bad.cache.get("https://x.test/app.js").body, "old page");
});

test("a new release keeps the old files until the release after it, and on-demand files for good", async () => {
  const page = (js) => ({ ok: true, body: js, clone() { return this; }, text: async () => `<script src="./assets/${js}"></script>` });
  let saved = { "./": page("index-1.js"), "./assets/index-1.js": res("one"), "./assets/jspdf-1.js": res("lazy") };
  const release = async (js) => {
    const r = await run({ mode: "navigate", url: "https://x.test/", saved, network: async (u) => (String(u).startsWith("https") ? page(js) : res("new")) });
    await r.after;
    saved = Object.fromEntries(r.cache);
    return ["index-1.js", "index-2.js", "index-3.js", "jspdf-1.js"].filter((f) => r.cache.has("./assets/" + f));
  };
  assert.deepEqual(await release("index-2.js"), ["index-1.js", "index-2.js", "jspdf-1.js"]);
  assert.deepEqual(await release("index-2.js"), ["index-1.js", "index-2.js", "jspdf-1.js"]);
  assert.deepEqual(await release("index-3.js"), ["index-2.js", "index-3.js", "jspdf-1.js"]);
});

test("the app's page opens from the saved copy without waiting, whatever its query, and the new one is saved", async () => {
  const page = (body) => ({ ok: true, body, clone() { return this; }, text: async () => "" });
  const r = await run({ mode: "navigate", url: "https://x.test/?invite=abc", saved: { "./": page("old") }, network: later(page("new"), 40) });
  assert.equal(r.answer.body, "old");
  await r.after;
  assert.deepEqual([r.cache.get("./").body, r.cache.has("https://x.test/?invite=abc")], ["new", false]);
});

test("a saved built file is used without asking the network, a new one is fetched and saved", async () => {
  const url = "https://x.test/assets/index-a.js";
  const hit = await run({ url, saved: { [url]: res("saved") }, network: async () => { throw new Error("asked the network"); } });
  assert.equal(hit.answer.body, "saved");
  const miss = await run({ url, network: async () => res("new") });
  await miss.after;
  assert.deepEqual([miss.answer.body, miss.cache.get(url).body], ["new", "new"]);
});

test("a new release fetches only the built files it does not have", async () => {
  const page = (files) => ({ ok: true, body: "page", clone() { return this; }, text: async () => files.map((f) => `<link rel="offline" href="./assets/${f}">`).join("") });
  const asked = [];
  const r = await run({ mode: "navigate", saved: { "https://x.test/app.js": page(["a.js", "old.js"]), "./assets/a.js": res("a"), "./assets/old.js": res("old") },
    network: async (u) => { if (String(u).startsWith("https")) return page(["a.js", "b.js"]); asked.push(u); return res("b"); } });
  await r.after;
  assert.deepEqual([asked, r.cache.has("./assets/old.js"), r.cache.has("./assets/a.js")], [["./assets/b.js"], true, true]);
});

// install, then activate, on a phone whose helper before this one was `was` (null: none); returns the open pages it reloaded
const upgrade = async (was, urls) => {
  const Response = function () { return page("yes"); };
  const on = {}, moved = [], page = (body) => ({ ok: true, clone() { return this; }, text: async () => body });
  const cache = new Map(was === "new" ? [["./updates-itself", page("yes")]] : []);
  const caches = { match: async (k) => cache.get(k), keys: async () => [], open: async () => ({ match: async (k) => cache.get(k), put: async (k, v) => cache.set(k, v), addAll: async () => {} }) };
  const clients = { claim: async () => {}, matchAll: async () => urls.map((url) => ({ url, navigate: async (u) => { moved.push(u); } })) };
  new Function("self", "caches", "fetch", "location", "Response", code)({ registration: { active: was && {} }, addEventListener: (k, f) => (on[k] = f), skipWaiting() {}, clients }, caches, async () => page('<script src="./assets/new.js"></script>'), { origin: "https://x.test" }, Response);
  for (const k of ["install", "activate"]) { let p; on[k]({ waitUntil: (x) => (p = x) }); await p; }
  let told, p; on.message({ data: "check", waitUntil: (x) => (p = x), source: { postMessage: (m) => (told = m) } }); await p;
  return { moved, told };
};
test("a page from before self-updating is reloaded once; a new one, a first visit and a sign-in link are left alone", async () => {
  const urls = ["https://x.test/", "https://x.test/?invite=abc", "https://x.test/#token"];
  assert.deepEqual((await upgrade("old", urls)).moved, ["https://x.test/"]);
  assert.deepEqual((await upgrade("new", urls)).moved, []);
  assert.deepEqual((await upgrade(null, urls)).moved, []);
});
test("the app is told which files the newest page names", async () => {
  assert.deepEqual((await upgrade("old", [])).told, { files: ["./assets/new.js"] });
});
