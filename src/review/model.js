// A body model, downloaded once and kept on this device: 30 MB is too much to fetch at every visit, and a range often
// has no signal. The address carries the model's version, so a kept copy never goes out of date.
// The offline worker (public/sw.js) spares this cache when it clears the ones of old releases.
export const MODELS = "racm-models";

// onProgress(share) while it downloads, 0 to 1. store: the browser's CacheStorage, passed in by the test.
export async function modelBytes(url, onProgress, store = globalThis.caches) {
  const box = await store?.open(MODELS).catch(() => null), hit = await box?.match(url).catch(() => null);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The body model could not be fetched (${res.status})`);
  const size = +res.headers.get("content-length") || 0, parts = [];
  let got = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (size) onProgress?.(Math.min(1, got / size));
  }
  if (size && got < size) throw new Error("The body model's download was cut short");
  const all = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  await box?.put(url, new Response(all)).catch(() => {}); // no room: it is fetched again next time
  return all;
}
