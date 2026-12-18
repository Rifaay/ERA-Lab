// Offline support for the hosted app. It only ever serves the app's own files; athlete data never passes through here
// (that lives in the browser's storage on the device).
const CACHE = "racm-v2";

// Cache the app as it installs, so it opens offline even if this first visit is the only one with a connection.
// The script and stylesheet names change with every release, so they are read from the page itself.
// A page is saved only after the files it names: a saved page without its script would open blank with no signal.
// The build names the separately loaded screens in the page too (<link rel="offline">, see vite.config.js).
// When a release replaces a saved page, the files only the old one named go. Files loaded on demand (the PDF maker, the
// body tracker) aren't named in the page and are left alone.
// shortcut: those on-demand files of old releases stay cached; list them at build time if the storage ever matters.
const named = (html) => [...new Set([...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => "./" + m[1]))]; // a Set: the icon is linked twice and the cache refuses duplicates
const savePage = async (key, page) => {
  const files = named(await page.clone().text());
  const cache = await caches.open(CACHE);
  const old = await cache.match(key), was = old ? named(await old.text()) : [];
  // a built file's name changes with its contents, so one already saved is not fetched again
  const missing = [];
  for (const f of files) if (!f.startsWith("./assets/") || !(await cache.match(f))) missing.push(f);
  await cache.addAll(missing);
  await cache.put(key, page);
  for (const f of was) if (!files.includes(f) && f.startsWith("./assets/")) await cache.delete(f);
};

self.addEventListener("install", (e) => e.waitUntil((async () => {
  await savePage("./", await fetch("./", { cache: "no-cache" }));
  self.skipWaiting();
})()));
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

const WAIT_MS = 3000; // weak signal: after this long the saved copy opens, if there is one

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // fonts and anything else: the browser handles it
  // Built files (assets/name-hash.js) never change under the same name: the saved one is used without asking.
  if (url.pathname.includes("/assets/")) {
    e.respondWith(caches.match(e.request).then(async (hit) => {
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {})); }
      return res;
    }));
    return;
  }
  // Network first for the page and everything else, so a new release shows up as soon as there is a connection; the saved copy is the fallback when the
  // network fails, answers with an error, or takes too long. With nothing saved, the network is waited for.
  // The page itself is always revalidated: otherwise the browser's own cache can keep serving an old release.
  const page = e.request.mode === "navigate";
  const saved = () => caches.match(e.request).then((hit) => hit || (page ? caches.match("./") : undefined));
  const net = page ? fetch(url.href, { cache: "no-cache" }) : fetch(e.request);
  // a slow answer still arrives after the saved copy was used, and refreshes it for next time
  e.waitUntil(net.then((res) => {
    if (!res.ok) return;
    const copy = res.clone();
    return page ? savePage(e.request, copy) : caches.open(CACHE).then((c) => c.put(e.request, copy));
  }).catch(() => {}));
  const answer = net.then(async (res) => (res.ok ? res : (await saved()) || res), async (err) => { const hit = await saved(); if (hit) return hit; throw err; });
  const slow = new Promise((done) => setTimeout(done, WAIT_MS)).then(saved).then((hit) => hit || answer);
  e.respondWith(Promise.race([answer, slow]));
});

// Notifications from the ERA Lab server (supabase/functions/notify). Tapping one opens the app, or brings it forward.
self.addEventListener("push", (e) => {
  let m;
  try { m = e.data?.json() || {}; } catch { m = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || "ERA Lab", { body: m.body || "", tag: m.tag, lang: /[؀-ۿ]/.test(m.title || "") ? "ar" : "en" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow("./"))));
});
