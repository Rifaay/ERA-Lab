// Body tracking off the screen's thread, so the Labeller stays smooth while it runs. One frame in, 33 points out
// (MediaPipe's numbering, x and y as fractions of the picture, s the confidence).
// Engines: "mediapipe" (Google's Pose Landmarker, heavy model), "fast" (its full model) or "rtm" (OpenMMLab's RTMPose-m,
// sharper on joints). MediaPipe runs in video mode, where it follows the body from frame to frame itself; RTMPose has no
// such mode, so each of its frames is cropped round where the archer was in the last one.
import { boxFrom, wholeBox, toTensor, decodeSimcc, sane, COCO_TO_MP, IN_W, IN_H } from "./crop.js";
import { modelBytes } from "./model.js";

const mpModel = (size) => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${size}/float16/1/pose_landmarker_${size}.task`;
let run = null, last = null; // the engine's frame → points function; the points of the last frame

async function mediapipe(base, size, fps) {
  const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks(`${base}vendor/mediapipe`, true); // the module build: workers like this one can't importScripts
  const bytes = await modelBytes(mpModel(size), (share) => self.postMessage({ type: "loading", share }));
  const make = (delegate) => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: bytes, delegate }, runningMode: "VIDEO", numPoses: 1,
    canvas: delegate === "GPU" ? new OffscreenCanvas(1, 1) : undefined,
    minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
  });
  const model = await make("GPU").catch(() => make("CPU"));
  // video mode smooths by time, so each frame carries the time it has in the clip. They may only go up: when the reading
  // jumps back (a quick look through the clip, then each shot in full), everything after is moved on.
  let shift = 0, latest = -1;
  return async (bmp, f) => {
    let t = Math.round((f * 1000) / fps) + shift;
    if (t <= latest) { shift += latest + 1000 - t; t = latest + 1000; }
    latest = t;
    return model.detectForVideo(bmp, t).landmarks?.[0]?.map((p) => ({ x: p.x, y: p.y, s: p.visibility ?? 1 })) || null;
  };
}

async function rtm(base) {
  const ort = await import("onnxruntime-web/webgpu");
  ort.env.wasm.wasmPaths = `${base}vendor/ort/`;
  ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which GitHub Pages can't give
  const opts = (ep) => ({ executionProviders: [ep], graphOptimizationLevel: "all" });
  const url = `${base}models/rtmpose-m-body7.onnx`;
  const session = await ort.InferenceSession.create(url, opts("webgpu"))
    .catch((gpu) => ort.InferenceSession.create(url, opts("wasm")).catch((cpu) => { throw new Error(`RTMPose could not start (graphics: ${gpu.message}; processor: ${cpu.message})`); }));
  const cv = new OffscreenCanvas(IN_W, IN_H), cx = cv.getContext("2d", { willReadFrequently: true });
  const once = async (bmp, box) => {
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = "#000"; cx.fillRect(0, 0, IN_W, IN_H);
    cx.setTransform(IN_W / box.w, 0, 0, IN_H / box.h, -box.x * IN_W / box.w, -box.y * IN_H / box.h);
    cx.drawImage(bmp, 0, 0);
    const input = new ort.Tensor("float32", toTensor(cx.getImageData(0, 0, IN_W, IN_H).data), [1, 3, IN_H, IN_W]);
    const r = await session.run({ input });
    return decodeSimcc(r.simcc_x.data, r.simcc_y.data, 17, box, bmp.width, bmp.height);
  };
  return async (bmp) => {
    const W = bmp.width, H = bmp.height;
    let box = boxFrom(last, W, H), pts = box && (await once(bmp, box));
    // No detector: from the whole picture, the rough points place a closer crop; twice is enough to settle.
    if (!sane(pts, last, 6)) { box = null; for (let i = 0; i < 3; i++) { pts = await once(bmp, box || wholeBox(W, H)); box = boxFrom(pts, W, H); if (!box) break; } }
    if (!pts || pts.filter((p) => p.s >= 0.3).length < 4) return null;
    const full = Array.from({ length: 33 }, () => ({ x: 0, y: 0, s: 0 }));
    pts.forEach((p, i) => { full[COCO_TO_MP[i]] = p; });
    return full;
  };
}

let queue = Promise.resolve(); // one message at a time: a model can't run two frames at once, and each crop needs the last frame
self.onmessage = ({ data }) => { queue = queue.then(() => handle(data)); };
async function handle(m) {
  try {
    if (m.type === "init") {
      last = null;
      run = await (m.engine === "rtm" ? rtm(m.base) : mediapipe(m.base, m.engine === "fast" ? "full" : "heavy", m.fps));
      self.postMessage({ type: "ready" });
    } else if (m.type === "frame") {
      const pts = await run(m.bmp, m.f);
      m.bmp.close();
      last = pts;
      self.postMessage({ type: "pose", f: m.f, pts });
    }
  } catch (e) {
    m.bmp?.close?.();
    self.postMessage({ type: "error", message: String(e?.message || e) });
  }
}
