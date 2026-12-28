import test from "node:test";
import assert from "node:assert/strict";
import { sendClip, clipReceiver, goodHeader, connect, MAX_BYTES } from "./call.js";

const head = { id: "c1", mime: "video/mp4", recordedAt: 1766900000000, durationS: 9.5 };

test("a clip arrives byte for byte, waiting whenever the line is full", async () => {
  const bytes = new Uint8Array(1_700_001).map((_, i) => i * 31), clips = [], seen = [];
  const r = clipReceiver({ onClip: (c) => clips.push(c), onProgress: (p) => seen.push(p) });
  const ch = new EventTarget();
  let waits = 0;
  Object.assign(ch, { bufferedAmount: 0, readyState: "open", send(d) {
    if (typeof d === "string") return assert.equal(r.start(JSON.parse(d)), true);
    r.chunk(d); this.bufferedAmount += d.byteLength;
    if (this.bufferedAmount > 1e6) setTimeout(() => { waits++; this.bufferedAmount = 0; this.dispatchEvent(new Event("bufferedamountlow")); }, 0);
  } });
  await sendClip(ch, { ...head, blob: new Blob([bytes]) });
  assert.equal(clips.length, 1);
  assert.deepEqual(new Uint8Array(await clips[0].blob.arrayBuffer()), bytes);
  assert.equal(clips[0].mime, "video/mp4");
  assert.ok(waits > 0 && seen.length > 0);
});

test("a header that isn't a sensible video is refused, and its bytes ignored", () => {
  const ok = { ...head, size: 10 };
  assert.equal(goodHeader(ok), true);
  for (const bad of [null, { ...ok, mime: "text/html" }, { ...ok, size: MAX_BYTES + 1 }, { ...ok, size: 0 }, { ...ok, recordedAt: "now" }, { ...ok, durationS: null }]) assert.equal(goodHeader(bad), false);
  const r = clipReceiver({ onClip: () => assert.fail("no clip") });
  r.start({ ...ok, mime: "text/html" }); r.chunk(new ArrayBuffer(10));
  r.start(ok); r.chunk(new ArrayBuffer(11)); // more than it said
});

test("the two sides meet whoever joins first, and a channel that comes back doesn't restart the call", async () => {
  for (const order of [["coach", "archer"], ["archer", "coach"]]) {
    const room = [], offers = [];
    const chat = (_, h) => {
      const me = { h, on: false }; room.push(me);
      setTimeout(() => { me.on = true; h.onState("open"); }, 0);
      return { close() {}, signal: (m) => { if (m.k === "offer") offers.push(m); room.filter((x) => x !== me && x.on).forEach((x) => setTimeout(() => x.h.onSignal(m), 0)); } };
    };
    class Peer {
      connectionState = "new"; iceGatheringState = "complete"; signalingState = "stable";
      createDataChannel() { return {}; } addTransceiver() {} addTrack() {} getSenders() { return []; } close() {}
      async createOffer() { return { type: "offer", sdp: "o" }; } async createAnswer() { return { type: "answer", sdp: "a" }; }
      async setLocalDescription(d) { this.localDescription = d; this.signalingState = d.type === "offer" ? "have-local-offer" : "stable"; if (d.type === "answer") this.up(); }
      async setRemoteDescription(d) { if (d.type === "answer") { this.signalingState = "stable"; this.up(); } }
      up() { this.connectionState = "connected"; this.onconnectionstatechange?.(); }
    }
    const state = {}, until = async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); };
    for (const role of order) { connect({ role, archerId: "a", tracks: [], chat, Peer, onState: (s) => { state[role] = s; }, onStream() {}, onChannel() {} }); await until(() => state[role] === "waiting"); }
    await until(() => state.coach === "live" && state.archer === "live");
    assert.deepEqual(state, { coach: "live", archer: "live" });
    const n = offers.length;
    room[order.indexOf("archer")].h.onState("open"); await new Promise((r) => setTimeout(r, 150));
    assert.equal(offers.length, n);
  }
});
