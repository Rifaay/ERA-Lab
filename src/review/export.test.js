import test from "node:test";
import assert from "node:assert/strict";
import { frameSize, exportVideo } from "./export.js";

test("a video is written with even sides, no longer than 1920, keeping its shape", () => {
  assert.deepEqual(frameSize(1080, 1920), { width: 1080, height: 1920 });
  assert.deepEqual(frameSize(2160, 3840), { width: 1080, height: 1920 });
  assert.deepEqual(frameSize(641, 359), { width: 642, height: 360 });
});

test("a browser with no video encoder says so", async () => {
  await assert.rejects(exportVideo({ blob: null, fps: 30, ctl: {} }), /unsupported/);
});
