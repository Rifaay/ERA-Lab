// Clips analysed before the app measured form: their points are still on this device, so they are measured once, here.
import { listClips } from "../clipStore";
import { getReviews, saveReview } from "../storage";
import { formOf } from "./form.js";
import { slowOf } from "./labels.js";

const shapeOf = (blob) => new Promise((res) => {
  const v = document.createElement("video"), url = URL.createObjectURL(blob);
  const done = (ar) => { clearTimeout(wait); URL.revokeObjectURL(url); v.removeAttribute("src"); res(ar); }, wait = setTimeout(() => done(null), 5000);
  v.preload = "metadata"; v.onloadedmetadata = () => done(v.videoWidth / v.videoHeight || null); v.onerror = () => done(null); v.src = url;
});

// Returns the ids of this device's clips and how many records gained their measures.
export async function remeasure(athleteId) {
  const clips = await listClips();
  let gained = 0;
  for (const c of clips) {
    const r = getReviews().find((x) => x.id === c.id), x = c.labels;
    if (!r || r.athleteId !== athleteId || r.forms || x?.camera_angle !== "side" || !Object.keys(x.points || {}).length) continue;
    const ar = x.aspect || (await shapeOf(c.blob));
    const forms = ar && (x.arrows || [x.phases]).map((phases) => formOf({ phases, points: x.points, fps: x.playback_fps, ar, slow: slowOf(x), view: "side" })).filter(Boolean);
    if (!forms?.length) continue;
    // read again: the record may have changed while the clip's shape was read
    saveReview({ ...getReviews().find((y) => y.id === c.id), forms, engine: x.engine || "" });
    gained++;
  }
  return { here: new Set(clips.map((c) => c.id)), gained };
}
