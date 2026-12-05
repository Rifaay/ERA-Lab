// A clip just filmed: stored on the phone at once, with the short record the rest of the app reads. Returns its id.
// No athlete: a "free" clip, of someone who is not on the roster. Its record never syncs (it may show a child).
import { putClip } from "./clipStore";
import { saveReview } from "./storage";
import { clipName, quickReview } from "./clips";

export async function saveFilmed(athlete, { blob, mime, recordedAt, durationS }) {
  const id = clipName(athlete?.name || "Free", recordedAt, mime);
  await putClip({ id, athleteId: athlete?.id || "", ...(!athlete && { free: true }), blob, mime, size: blob.size, durationS, recordedAt, savedOut: false });
  navigator.storage?.persist?.(); // ask the browser not to clear ERA Lab's storage when the phone runs low
  saveReview(quickReview({ id, athlete, at: recordedAt }));
  return id;
}
