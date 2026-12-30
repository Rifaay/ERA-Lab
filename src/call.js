// An online session between a coach and a linked archer: live video and sound, plus a data line that carries "record" to
// the archer's phone and the full-quality clip back. It goes device to device (WebRTC) where the two networks allow it,
// otherwise through Cloudflare's relay, which passes it on encrypted. The private chat channel
// only introduces the two, under the same access rule as the chat (migration 0018).
import { openChat } from "./chat.js";
import { api, token } from "./sync.js";

export const MAX_REC_S = 60, MAX_BYTES = 150e6;
const CHUNK = 16384, FULL = 1e6, GATHER_MS = 3000, RELAY_MS = 10000, PASS_MS = 6000;
// Finds each device's public address, so a phone on mobile data can be reached.
const STUN = [{ urls: "stun:stun.cloudflare.com:3478" }];
// The same plus a pass to the relay, for networks that can't reach each other. Without one the call still tries directly.
export const iceServers = async (archerId) => {
  let t;
  try {
    const late = new Promise((_, no) => { t = setTimeout(() => no(new Error("timed out")), PASS_MS); });
    const ask = async () => (await api("/functions/v1/relay", { method: "POST", token: await token(), body: { archer: archerId } })).iceServers;
    return await Promise.race([ask(), late]);
  } catch (e) { console.warn("No relay for this session", e); return STUN; } finally { clearTimeout(t); }
};

// ── The clip, cut up and put back together ──
export async function sendClip(ch, { id, blob, mime, recordedAt, durationS }, { stopped = () => false } = {}) {
  ch.send(JSON.stringify({ t: "clip", id, mime, size: blob.size, recordedAt, durationS }));
  ch.bufferedAmountLowThreshold = FULL / 4;
  for (let at = 0; at < blob.size; at += CHUNK) {
    if (stopped()) return;
    if (ch.bufferedAmount > FULL) await new Promise((ok) => { // also woken by a close: nothing drains then
      const go = () => { ch.removeEventListener("bufferedamountlow", go); ch.removeEventListener("close", go); ok(); };
      ch.addEventListener("bufferedamountlow", go); ch.addEventListener("close", go);
    });
    if (stopped() || ch.readyState !== "open") return;
    ch.send(await blob.slice(at, at + CHUNK).arrayBuffer());
  }
}

// Seconds until a clip is all here, from the share that came in the first `ms`. null while it is too early to say.
export const timeLeft = (p, ms) => (p > 0 && ms > 3000 ? Math.ceil((ms * (1 - p)) / p / 1000) : null);

const num = (x) => typeof x === "number" && Number.isFinite(x);
export const goodHeader = (h) => typeof h?.id === "string" && h.id.length <= 64 && /^video\/(mp4|webm)\b/.test(h.mime) && Number.isInteger(h.size) && h.size > 0 && h.size <= MAX_BYTES
  && num(h.recordedAt) && Math.abs(h.recordedAt) < 8e15 && num(h.durationS) && h.durationS >= 0;

// Feed it every message of the data line; onClip gets each whole clip, onProgress how much of it is here (0 to 1).
export function clipReceiver({ onClip, onProgress = () => {} }) {
  let head = null, parts = [], got = 0;
  return {
    start(h) { head = goodHeader(h) ? h : null; parts = []; got = 0; return Boolean(head); },
    chunk(buf) {
      if (!head) return;
      parts.push(buf); got += buf.byteLength;
      if (got < head.size) return onProgress(got / head.size);
      const h = head, blob = new Blob(parts, { type: h.mime }), whole = got === h.size;
      head = null; parts = [];
      if (whole) onClip({ id: h.id, mime: h.mime, recordedAt: h.recordedAt, durationS: h.durationS, blob });
    },
  };
}

// Has a voice been measured yet: from this side's microphone (mine) and from the other side (theirs)? null: this browser
// doesn't say. LOUD is above the hiss of a silent microphone; a spoken word passes it at once.
const LOUD = 1e-4;
export function voices(stats) {
  let mine = null, theirs = false; // no incoming sound at all: the other side has no microphone
  stats.forEach((r) => {
    if (r.kind !== "audio" || (r.type !== "media-source" && r.type !== "inbound-rtp")) return;
    const heard = num(r.totalAudioEnergy) ? r.totalAudioEnergy > LOUD : null;
    if (r.type === "media-source") mine = heard; else theirs = theirs || heard;
  });
  return { mine, theirs };
}

// ── The connection ──
// The coach always makes the offer. Each side says "ready" on joining and whenever its channel comes back; the archer
// answers a coach's "ready" with one of its own, so it doesn't matter who joins first.
// tracks: this side's own camera and microphone, maybe none.
export function connect({ role, archerId, tracks, stream, onState, onStream, onChannel, ice = STUN, chat = openChat, Peer = globalThis.RTCPeerConnection }) {
  const me = crypto.randomUUID(), coach = role === "coach";
  let pc = null, other = null, offerId = null, closed = false, link = null;
  const say = (m) => link?.signal({ ...m, from: role, peer: me });
  const drop = () => { if (pc) { pc.onconnectionstatechange = pc.ontrack = pc.ondatachannel = null; pc.close(); pc = null; } };

  const fresh = () => {
    drop();
    const p = pc = new Peer({ iceServers: ice });
    p.ontrack = (e) => onStream(e.streams[0]);
    p.onconnectionstatechange = () => {
      if (p !== pc) return;
      onState(p.connectionState === "connected" ? "live" : p.connectionState === "new" ? "connecting" : p.connectionState === "failed" ? "failed" : p.connectionState === "disconnected" ? "lost" : "connecting");
      if (p.connectionState === "failed") { if (coach) offer().catch(fail); else say({ k: "ready" }); }
    };
    return p;
  };
  const fail = (e) => { console.warn("Online session", e); if (!closed) onState("failed"); };
  // One message with every address in it, instead of one message for each. On a network that blocks most routes the relay's
  // address comes last and is the only one that works, so it is given longer.
  const relayed = ice.some((s) => [s.urls].flat().some((u) => /^turns?:/.test(u)));
  const gathered = (p) => new Promise((ok) => {
    let late = false, soon, end;
    const look = () => {
      if (p.iceGatheringState !== "complete" && !(late && (!relayed || p.localDescription.sdp.includes(" typ relay")))) return;
      clearTimeout(soon); clearTimeout(end); ok();
    };
    soon = setTimeout(() => { late = true; look(); }, GATHER_MS); end = setTimeout(ok, RELAY_MS);
    p.onicegatheringstatechange = p.onicecandidate = look;
    look();
  });

  let tries = 0;
  async function offer() {
    if (closed || tries++ > 20) return;
    const p = fresh(), id = offerId = crypto.randomUUID();
    onState("connecting");
    onChannel(p.createDataChannel("era"));
    for (const kind of ["audio", "video"]) {
      const track = tracks.find((t) => t.kind === kind);
      p.addTransceiver(track || kind, { direction: track ? "sendrecv" : "recvonly", streams: track ? [stream] : [] });
    }
    await p.setLocalDescription(await p.createOffer());
    await gathered(p);
    if (p === pc) say({ k: "offer", id, sdp: p.localDescription.sdp });
  }
  async function answer(m) {
    const p = fresh();
    onState("connecting");
    p.ondatachannel = (e) => onChannel(e.channel);
    await p.setRemoteDescription({ type: "offer", sdp: m.sdp });
    tracks.forEach((t) => p.addTrack(t, stream));
    await p.setLocalDescription(await p.createAnswer());
    // The live picture is only for watching: kept light, so the clip and the phone's own recording get the room.
    const s = p.getSenders().find((x) => x.track?.kind === "video"), set = s?.getParameters();
    if (set?.encodings?.length) { Object.assign(set.encodings[0], { maxBitrate: 1_500_000, scaleResolutionDownBy: 2 }); await s.setParameters(set).catch(() => {}); }
    await gathered(p);
    if (p === pc) say({ k: "answer", id: m.id, sdp: p.localDescription.sdp });
  }

  const got = async (m) => {
    if (closed || !m || m.from === role) return;
    if (m.k === "bye" && m.peer === other) { other = null; drop(); onState("waiting"); }
    else if (m.k === "ready" && coach) {
      if (m.peer === other && ["connected", "connecting"].includes(pc?.connectionState)) return; // only their channel came back
      if (m.peer !== other) tries = 0;
      other = m.peer; await offer();
    }
    else if (m.k === "ready") say({ k: "ready" });
    else if (m.k === "offer" && !coach && typeof m.sdp === "string") { other = m.peer; await answer(m); }
    else if (m.k === "answer" && coach && m.id === offerId && pc?.signalingState === "have-local-offer") await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
  };
  link = chat(archerId, {
    onMessage: () => {}, onSignal: (m) => got(m).catch(fail),
    onState: (s) => { if (closed) return; if (s === "open") say({ k: "ready" }); if (!pc || s === "denied") onState(s === "open" ? "waiting" : s); },
  });
  return {
    voices: async () => (pc?.connectionState === "connected" ? voices(await pc.getStats()) : null),
    replaceVideo: (track) => { tracks = [...tracks.filter((t) => t.kind !== "video"), track]; return pc?.getSenders().find((x) => x.track?.kind === "video")?.replaceTrack(track); },
    close() { closed = true; say({ k: "bye" }); drop(); link.close(); },
  };
}
