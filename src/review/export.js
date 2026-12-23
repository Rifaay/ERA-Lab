// A clip written out again as an MP4 on this device: the picture with the coach's marks on it, or the skeleton alone.
import { frameOfTime } from "./frames.js";

// H.264 needs even sides. shortcut: the long side is capped at 1920 so a 4K clip still encodes on a phone; lift it if coaches ask for 4K.
export const frameSize = (w, h) => {
  const k = Math.min(1, 1920 / Math.max(w, h));
  return { width: 2 * Math.round((w * k) / 2), height: 2 * Math.round((h * k) / 2) };
};

// draw(context, width, height, frame) paints the marks of one frame. ctl.stop is set here; calling it ends the run.
// Returns { blob, noSound }, or null when stopped. Throws "unsupported" where this browser can't write H.264.
export async function exportVideo({ blob, fps, skeleton, draw, onProgress, ctl }) {
  if (typeof VideoEncoder !== "function") throw new Error("unsupported");
  const { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, ALL_FORMATS, canEncodeVideo, canEncodeAudio } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    const size = frameSize(await track.getDisplayWidth(), await track.getDisplayHeight());
    if (!(await canEncodeVideo("avc", size))) throw new Error("unsupported");
    // The screen numbers a frame by its own time. The converter may shift times to zero (it does when the sound is left out),
    // so each frame's time is rebuilt from the first one.
    const first = Math.max(0, await track.getFirstTimestamp());
    let t0 = null;
    const cv = new OffscreenCanvas(size.width, size.height), cx = cv.getContext("2d");
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const conversion = await Conversion.init({
      input, output, showWarnings: false,
      video: {
        codec: "avc", forceTranscode: true, allowTransformationMetadata: false, processedWidth: size.width, processedHeight: size.height,
        process: (s) => {
          t0 ??= s.timestamp;
          cx.save();
          if (skeleton) { cx.fillStyle = "#000"; cx.fillRect(0, 0, size.width, size.height); }
          else s.draw(cx, 0, 0, size.width, size.height);
          draw(cx, size.width, size.height, frameOfTime(s.timestamp - t0 + first, fps));
          cx.restore();
          return cv;
        },
      },
      // AAC plays in every phone gallery; where it can't be written the sound is kept as it is.
      audio: skeleton ? { discard: true } : (await canEncodeAudio("aac")) ? { codec: "aac" } : {},
    });
    const lost = (type) => conversion.discardedTracks.some((d) => d.track.type === type && d.reason !== "discarded_by_user");
    if (!conversion.isValid || lost("video")) throw new Error("unsupported");
    if (ctl.stopped) return null;
    ctl.stop = () => { ctl.stopped = true; conversion.cancel(); };
    conversion.onProgress = (p) => onProgress?.(Math.round(p * 100));
    await conversion.execute();
    if (ctl.stopped) return null;
    return { blob: new Blob([output.target.buffer], { type: "video/mp4" }), noSound: lost("audio") };
  } catch (e) {
    if (ctl.stopped) return null;
    throw e;
  } finally { input.dispose(); }
}
