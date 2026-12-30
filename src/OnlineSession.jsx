import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./call.css";
import Icon from "./icons";
import { fill } from "./fill.js";
import { pickMime, clipName } from "./clips";
import { getClip } from "./clipStore";
import { saveFilmed } from "./saveFilmed";
import { saveOut } from "./download.js";
import { connect, iceServers, sendClip, clipReceiver, timeLeft, MAX_REC_S } from "./call.js";
import { Button } from "@/components/ui/button";

const back = { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } };
const front = { ...back, facingMode: "user" };
const media = (o) => navigator.mediaDevices.getUserMedia(o);
const sound = { echoCancellation: true, noiseSuppression: true };
// The archer must have a camera. The coach may have a microphone only, or nothing, and still watch.
const openMedia = (coach) => (coach
  ? media({ audio: sound, video: { width: { ideal: 640 } } }).catch(() => media({ audio: sound })).catch(() => new MediaStream())
  : media({ audio: sound, video: back }));

const QUIET_CHECKS = 5; // 2 s apart: 10 s without a voice
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// One online session. The archer's phone films in full quality on the coach's "record" and sends each clip over.
// One camera stream serves both the call and the filming: an iPhone mutes the first when a second is opened.
// No step is added to the browser's history here: that too has muted the camera on iPhones.
export default function OnlineSession({ role, archerId, athlete, name, tr, onOpenClip, onClose }) {
  const c = tr.call, coach = role === "coach";
  const [state, setState] = useState("connecting"), [error, setError] = useState("");
  const [open, setOpen] = useState(false); // the data line is up
  const [rec, setRec] = useState(false), [secs, setSecs] = useState(0), [muted, setMuted] = useState(false), [facing, setFacing] = useState("back"), [small, setSmall] = useState(false);
  const [met, setMet] = useState(false); // connected at least once
  const [noMic, setNoMic] = useState(false), [quiet, setQuiet] = useState({}); // quiet: { mine, theirs }, no voice measured so far
  const [clips, setClips] = useState([]); // { id, at, status: sending | sent | failed | here, p, left (seconds), file }
  const box = useRef(null), far = useRef(null), near = useRef(null), stream = useRef(null), call = useRef(null), line = useRef(null), recorder = useRef(null), queue = useRef([]), sending = useRef(false);
  const alive = useRef(false), heard = useRef({}), who = useRef(athlete);
  const mark = (id, change) => setClips((x) => (x.some((y) => y.id === id) ? x.map((y) => (y.id === id ? { ...y, ...change } : y)) : [{ id, ...change }, ...x]));
  const tell = (m) => { if (line.current?.readyState === "open") line.current.send(JSON.stringify(m)); };

  // ── the archer's phone ──
  const pump = async () => { // one clip at a time; each stays here until the coach's side says it has it
    const ch = line.current, clip = queue.current[0];
    if (sending.current || !clip || ch?.readyState !== "open") return;
    sending.current = true; clip.done = false;
    mark(clip.id, { status: "sending", p: 0, left: null });
    try { await sendClip(ch, clip, { stopped: () => clip.done }); } catch (e) { console.warn("Clip not sent", e); }
    sending.current = false;
    if (ch !== line.current || clip.done) pump(); // the line was replaced meanwhile: start this clip again on the new one
  };
  const settled = (id, ok) => {
    const clip = queue.current.find((x) => x.id === id);
    if (!clip) return;
    clip.done = true; queue.current = queue.current.filter((x) => x !== clip);
    mark(id, { status: ok ? "sent" : "failed" });
    setTimeout(pump, 0);
  };
  const again = (x) => { queue.current.push(x.file); mark(x.id, { status: "sending", p: 0 }); pump(); };
  const film = () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || recorder.current?.state === "recording") return;
    try {
      const mime = pickMime((m) => MediaRecorder.isTypeSupported(m)), parts = [], at = Date.now();
      const m = new MediaRecorder(new MediaStream([track]), { ...(mime && { mimeType: mime }), videoBitsPerSecond: 8_000_000 }); // no sound: what is said in the call isn't recorded
      const limit = setTimeout(() => m.state === "recording" && m.stop(), MAX_REC_S * 1000);
      m.ondataavailable = (e) => e.data.size && parts.push(e.data);
      m.onstop = () => {
        clearTimeout(limit);
        if (!alive.current) return;
        setRec(false); tell({ t: "stopped" });
        const type = m.mimeType || mime || "video/webm", file = { id: crypto.randomUUID(), blob: new Blob(parts, { type }), mime: type, recordedAt: at, durationS: (Date.now() - at) / 1000 };
        if (!file.blob.size) return tell({ t: "nofilm" });
        queue.current.push(file); mark(file.id, { at, status: "sending", p: 0, file }); pump();
      };
      m.start(1000); recorder.current = m;
      setSecs(0); setRec(true); tell({ t: "started" }); navigator.vibrate?.(30);
    } catch (e) { console.warn("Can't film", e); tell({ t: "nofilm" }); }
  };
  const flip = async () => {
    const next = facing === "back" ? "front" : "back";
    stream.current.getVideoTracks().forEach((t) => { t.stop(); stream.current.removeTrack(t); }); // first: phones open one camera at a time
    try {
      const s = await media({ video: next === "front" ? front : back }), track = s.getVideoTracks()[0];
      if (!alive.current) return track.stop();
      stream.current.addTrack(track); near.current.srcObject = stream.current; setFacing(next);
      await call.current?.replaceVideo(track);
    } catch (e) { setError(e.message); }
  };

  // ── the coach's side ──
  const keep = async (clip) => {
    try {
      const a = who.current, saved = clipName(a.name, clip.recordedAt, clip.mime);
      if (!(await getClip(saved))) await saveFilmed(a, clip); // sent twice (the answer got lost): the one here may already be marked
      tell({ t: "got", id: clip.id }); mark(clip.id, { status: "here", saved });
    } catch (e) { console.warn("Clip not kept", e); tell({ t: "failed", id: clip.id }); mark(clip.id, { status: "failed" }); }
  };

  const attach = (ch) => {
    line.current = ch; ch.binaryType = "arraybuffer";
    let id = null, shown = 0, from = 0;
    // Only this side knows what has really arrived, so it tells the archer's phone too.
    const inbox = clipReceiver({ onClip: keep, onProgress: (p) => { if (p - shown > 0.02) { shown = p; const left = timeLeft(p, Date.now() - from); mark(id, { p, left }); tell({ t: "p", id, p, left }); } } });
    ch.onopen = () => { if (ch !== line.current) return; setOpen(true); if (!coach) { tell({ t: recorder.current?.state === "recording" ? "started" : "stopped" }); pump(); } };
    ch.onclose = () => { if (ch === line.current) setOpen(false); };
    ch.onmessage = (e) => {
      if (typeof e.data !== "string") { if (coach) inbox.chunk(e.data); return; }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (coach) {
        if (m.t === "started") { setSecs(0); setRec(true); setError(""); }
        else if (m.t === "stopped") setRec(false);
        else if (m.t === "nofilm") { setRec(false); setError(c.noFilm); }
        else if (m.t === "clip") { id = m.id; shown = 0; from = Date.now(); if (inbox.start(m)) mark(id, { at: m.recordedAt, status: "sending", p: 0, left: null }); else tell({ t: "failed", id }); }
      } else if (m.t === "rec") film();
      else if (m.t === "stop") { if (recorder.current?.state === "recording") recorder.current.stop(); }
      else if (m.t === "p") { if (queue.current.some((x) => x.id === m.id)) mark(m.id, { p: Number(m.p) || 0, left: Number(m.left) || null }); }
      else if (m.t === "got" || m.t === "failed") settled(m.id, m.t === "got");
    };
    if (ch.readyState === "open") ch.onopen();
  };

  useEffect(() => {
    let live = true, awake = null;
    alive.current = true;
    if (!coach) box.current.focus(); // it covers the app
    const stay = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((w) => { if (live) awake = w; else w.release(); }).catch(() => {}); }; // the phone stands on a tripod, untouched
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") { setState("error"); setError(tr.rec.noCamera); return undefined; } // eslint-disable-line react-hooks/set-state-in-effect
    const pass = iceServers(archerId); // asked for at once, so it is mostly here by the time the camera is
    openMedia(coach).then(async (s) => {
      if (!live) return s.getTracks().forEach((t) => t.stop());
      stream.current = s; setNoMic(!s.getAudioTracks().length); if (near.current) near.current.srcObject = s;
      const ice = await pass;
      if (!live) return;
      call.current = connect({ role, archerId, ice, stream: s, tracks: s.getTracks(), onState: (x) => { if (live) { setState(x); if (x === "live") setMet(true); } }, onChannel: attach,
        onStream: (x) => { if (live && far.current && far.current.srcObject !== x) { far.current.srcObject = x; far.current.play().catch(() => {}); } } });
    }).catch((e) => { if (live) { setState("error"); setError(e.name === "NotAllowedError" ? c.denied : `${tr.rec.noCamera} (${e.name})`); } });
    stay(); document.addEventListener("visibilitychange", stay);
    const warn = (e) => { if (queue.current.length || recorder.current?.state === "recording") e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => {
      live = false; alive.current = false;
      document.removeEventListener("visibilitychange", stay); window.removeEventListener("beforeunload", warn);
      awake?.release().catch(() => {}); call.current?.close();
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rec) return undefined;
    const t = setInterval(() => setSecs((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [rec]);

  // A call can be up with one side silent (no microphone, or the wrong one), so say so. Only until a voice has been heard
  // once: after that, silence is just nobody talking.
  useEffect(() => {
    if (state !== "live" || muted) return undefined;
    let n = 0, on = true;
    const t = setInterval(async () => {
      const v = await call.current?.voices().catch(() => null);
      if (!on || !v) return;
      for (const k of ["mine", "theirs"]) if (v[k] !== false) heard.current[k] = true;
      const late = ++n >= QUIET_CHECKS;
      setQuiet({ mine: late && !heard.current.mine, theirs: late && !heard.current.theirs });
    }, 2000);
    return () => { on = false; clearInterval(t); setQuiet({}); };
  }, [state, muted]);

  const mute = () => { stream.current?.getAudioTracks().forEach((t) => { t.enabled = muted; }); setMuted(!muted); };
  const end = () => { if ((!rec && !clips.some((x) => x.status === "sending" || (!coach && x.status === "failed"))) || window.confirm(c.endConfirm)) onClose(); };
  const word = state === "error" ? "" : state === "live" ? c.live : state === "waiting" ? fill(c.waiting, { name }) : state === "denied" ? c.noLink : ["failed", "lost", "offline"].includes(state) ? (met ? c.lost : c.noConnect) : c.connecting;
  const tone = state === "live" ? "on" : ["failed", "lost", "offline", "denied"].includes(state) ? "off" : "";
  const when = (ms) => (ms ? new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");

  const left = (s) => (!s ? "" : s < 60 ? fill(c.leftS, { n: Math.ceil(s / 5) * 5 }) : fill(c.leftM, { n: Math.round(s / 60) }));
  const told = (x) => (x.status === "sending" ? `${coach ? c.receiving : c.sending} ${Math.min(99, Math.floor((x.p || 0) * 100))}%` : x.status === "sent" ? c.sent : x.status === "here" ? c.here : c.failed);
  const settledClip = clips.find((x) => x.status !== "sending"); // read out once; the percentages are not
  const slow = clips.some((x) => x.status === "sending" && x.left > 60);

  const shown = small ? clips.slice(0, 1).filter((x) => !x.seen) : clips;
  const list = shown.length > 0 && (
    <ul className="call-clips">
      {shown.map((x) => (
        <li key={x.id}>
          <span className="call-clip"><b dir="ltr">{when(x.at)}</b> <span>{told(x)}</span>{x.status === "sending" && x.left > 0 && <small>{left(x.left)}</small>}</span>
          {x.status === "here" && <Button variant="outline" className="h-11 px-4" onPress={() => { setSmall(true); mark(x.id, { seen: true }); onOpenClip(x.saved); }}>{tr.clips.analyse}</Button>}
          {!coach && x.status === "failed" && <Button className="h-11 px-4" onPress={() => again(x)}>{c.again}</Button>}
          {!coach && x.status !== "sent" && <Button variant="outline" className="h-11 px-4" onPress={() => saveOut(x.file.blob, clipName(athlete.name, x.at, x.file.mime), x.file.mime)}>{tr.clips.saveOut}</Button>}
        </li>
      ))}
    </ul>
  );

  return createPortal(
    <section ref={box} tabIndex={-1} className={`call ${coach ? "call-coach" : "call-archer"} ${small ? "small" : ""} ${rec ? "filming" : ""}`} aria-label={c.title} dir={document.querySelector(".app")?.dir} lang={document.querySelector(".app")?.lang}>
      <div className="call-stage">
        <video ref={far} className="call-far" autoPlay playsInline />
        <video ref={near} className={`call-near ${facing === "front" || coach ? "mirror" : ""}`} autoPlay muted playsInline />
        <div className="call-top">
          <p className={`call-state ${tone}`} role="status">{word}</p>
          {rec && <div className="rec-time" role="timer"><i />{!coach && <span>{c.filming}</span>}<b dir="ltr">{clock(secs)}{coach && ` / ${clock(MAX_REC_S)}`}</b></div>}
        </div>
      </div>
      <div className="call-side">
      <p className="sr-only" role="status">{settledClip && `${when(settledClip.at)} ${told(settledClip)}`}</p>
      {error && <p className="call-error" role="alert">{error}</p>}
      {(noMic || quiet.mine) && <p className="call-error" role="alert">{fill(noMic ? c.noMic : c.noVoice, { name })}</p>}
      {quiet.theirs && <p className="call-error" role="alert">{fill(c.noHear, { name })}</p>}
      {coach && state === "waiting" && !small && <p className="call-hint">{fill(c.ask, { name })}</p>}
      <div className="call-bar">
        {coach && <Button className={`h-11 px-4 call-rec ${rec ? "on" : ""}`} isDisabled={!open} onPress={() => tell({ t: rec ? "stop" : "rec" })}><i aria-hidden="true" />{rec ? tr.rec.stop : tr.rec.start}</Button>}
        <Button variant="outline" className={small ? "size-11" : "h-11 px-4"} aria-label={muted ? c.unmute : c.mute} onPress={mute}><Icon name={muted ? "micOff" : "mic"} />{!small && (muted ? c.unmute : c.mute)}</Button>
        {coach
          ? <Button variant="outline" className={small ? "size-11" : "h-11 px-4"} aria-label={small ? c.bigger : c.smaller} onPress={() => setSmall(!small)}><Icon name={small ? "grow" : "shrink"} />{!small && c.smaller}</Button>
          : <Button variant="outline" className="size-11" isDisabled={rec} aria-label={tr.rec.flip} onPress={flip}><Icon name="flip" /></Button>}
        {!small && <Button variant="destructive" className="h-11 px-4 call-end" onPress={end}>{c.end}</Button>}
      </div>
      {slow && <p className="call-hint" role="status">{c.slow}</p>}
      {list}
      {!coach && <p className="call-hint">{c.hint}</p>}
      </div>
    </section>,
    document.body,
  );
}
