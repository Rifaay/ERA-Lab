// Exact frames of a clip. With the clip's file, they are decoded one after another (several times faster than seeking);
// without it, or where that fails (an old browser, a file the decoder can't read, no signal to fetch the decoder), each
// frame is sought and copied from the <video>, carrying on after the last frame already given.
export const frameOfTime = (mediaTime, fps) => Math.round(mediaTime * fps);

// The clip's frame rate as its file says it, or null where the file can't be read here.
export async function fileRate(blob) {
  try {
    const { Input, BlobSource, ALL_FORMATS } = await import("mediabunny");
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      return (track && (await track.computePacketStats(120)).averagePacketRate) || null;
    } finally { input.dispose(); }
  } catch { return null; }
}
export const commonRate = (f) => [24, 25, 29.97, 30, 50, 59.94, 60, 120, 240].reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a));

export async function* frames(vid, fps, from, to, ctl = {}, blob) {
  let last = from - 1;
  if (blob && typeof VideoDecoder === "function") {
    try {
      for await (const x of decoded(blob, fps, from, to, ctl)) { last = x.f; yield x; }
      if (ctl.stopped || last >= to - 2) return; // the last frame or two of the estimated length may not exist
    } catch (e) {
      // Before the first frame, this file or browser just can't be decoded here, which seeking covers: nothing to report.
      // Failing part way is a fault worth knowing about.
      if (last >= from) import("../errors.js").then((m) => m.recordError(e, "decode")).catch(() => {});
    }
  }
  if (last + 1 < to) yield* sought(vid, fps, last + 1, to, ctl);
}

// Just these frames (rising numbers), decoded in one pass: a seek to each would decode from the last key frame every time.
export async function* framesAt(vid, fps, list, ctl = {}, blob) {
  let k = 0;
  if (blob && typeof VideoDecoder === "function") {
    try { for await (const x of decodedAt(blob, fps, list, ctl)) { k++; if (x) yield x; } } catch { /* can't be decoded here: the rest is sought */ }
  }
  for (; k < list.length && !ctl.stopped; k++) yield* sought(vid, fps, list[k], list[k] + 1, ctl);
}
async function* decodedAt(blob, fps, list, ctl) {
  const { Input, BlobSource, VideoSampleSink, ALL_FORMATS } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error("This clip's video can't be decoded here");
    let cv = null, cx = null, k = 0;
    for await (const s of new VideoSampleSink(track).samplesAtTimestamps(list.map((f) => (f + 0.5) / fps))) {
      const f = list[k++];
      if (!s) { yield null; continue; }
      try {
        if (ctl.stopped) return;
        if (!cv) { cv = new OffscreenCanvas(s.displayWidth, s.displayHeight); cx = cv.getContext("2d"); }
        s.draw(cx, 0, 0, cv.width, cv.height);
      } finally { s.close(); }
      yield { f, bmp: cv.transferToImageBitmap() };
    }
  } finally { input.dispose(); }
}

// Frames straight from the file, numbered by their own time as the screen numbers them.
async function* decoded(blob, fps, from, to, ctl) {
  const { Input, BlobSource, VideoSampleSink, ALL_FORMATS } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error("This clip's video can't be decoded here");
    let cv = null, cx = null, last = from - 1;
    for await (const s of new VideoSampleSink(track).samples(from / fps)) {
      const f = frameOfTime(s.timestamp, fps); // the clip's own time, as the screen numbers it: not counted from the first picture
      try {
        if (ctl.stopped || f >= to) return;
        if (f <= last) continue;
        if (!cv) { cv = new OffscreenCanvas(s.displayWidth, s.displayHeight); cx = cv.getContext("2d"); }
        s.draw(cx, 0, 0, cv.width, cv.height); // draw, not the raw frame: it applies the phone's rotation
      } finally { s.close(); }
      last = f;
      yield { f, bmp: cv.transferToImageBitmap() };
    }
  } finally { input.dispose(); }
}

// Seek to the middle of each frame and copy it. The next seek starts while the caller is
// still working on this frame, so reading and tracking overlap. ctl.stopped ends it early.
// A phone records with a frame rate that varies, so a seek can land on the frame before or after the one asked for.
// Where the browser says which frame it showed (requestVideoFrameCallback), each frame is numbered by its own time,
// the way the Labeller numbers what is on screen, and a frame shown twice is read once.
async function* sought(vid, fps, from, to, ctl) {
  let told = "requestVideoFrameCallback" in vid, heard = false, quiet = 0, shownLast = -1; // told: the browser can say which frame it showed
  const seek = (f) => new Promise((r) => {
    let shown = null, seeked = false, wait = 0;
    const done = (same) => { clearTimeout(wait); const at = same ? shownLast : shown == null ? f : frameOfTime(shown, fps); shownLast = at; r(at); };
    if (told) vid.requestVideoFrameCallback((now, m) => { heard = true; shown = m.mediaTime; if (seeked) done(); });
    vid.addEventListener("seeked", () => {
      seeked = true;
      if (!told || shown != null) return done();
      // Silence: after earlier callbacks, the seek stayed on the frame already shown. Silent three times from the start
      // (the first seek often stays on the first frame): this browser doesn't call back while paused, so frames are
      // numbered as asked from then on.
      wait = setTimeout(() => { if (heard) done(true); else { if (++quiet >= 3) told = false; done(); } }, 150);
    }, { once: true });
    vid.currentTime = (f + 0.5) / fps;
  });
  vid.pause();
  let at = await seek(from), last = -1;
  for (let f = from; f < to && !ctl.stopped; f++) {
    const fresh = at > last && at < to; // a frame already read (the seek fell short) is not read again
    const bmp = fresh ? await createImageBitmap(vid) : null;
    const next = f + 1 < to ? seek(f + 1) : null;
    if (fresh) { last = at; yield { f: at, bmp }; }
    if (next) at = await next;
  }
}
