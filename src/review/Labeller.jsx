/* eslint-disable react-hooks/refs, react-hooks/purity -- the video, canvas and gesture state live in refs on purpose, so nothing in React changes frame by frame. These rules never ran here before: the linter skipped the component while it held a for-await loop. */
import { download, saveOut } from "../download.js";
import { closeSheet, useBackLayer } from "../Sheet.jsx";
import { exportVideo } from "./export";
import { fill } from "../fill.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { getClip, updateClip, putClip, listClips } from "../clipStore";
import { getAthletes, getSessions, getReviews, saveReview, getRange, getExercises, uid } from "../storage";
import { reviewFromLabels, mergeReview, saidIn, catchUp, guessedIn } from "../review";
import { FAULTS, arrowChoices } from "../clips";
import { PHASES, POINTS, BONES, blank, ptAt, pathOf, phaseAt, enforceOrder, mergeTracked, HOLD_MS, SLOP, isSwipeDown, hitPoint, hitShape, moveShape, followBody, arrowsFrom, viewOf, VIEWS, slowOf, fromBody, fromTracked, unsureRelease, UNSURE_RELEASE } from "./labels";
import { getStart, setStart, STARTS, notice } from "./learn";
import { steer, trackedIn, marksOnly } from "./markers";
import { useNotesSheet } from "./useNotesSheet";
import { readMotion } from "./reading";
import { trackPose, toPoints } from "./pose";
import { sampleFrames, drawnRuns, windowsOf, framesOf, fillHalf, readShots, armsSeen, cameDown, overheadRuns, overheadShots } from "./shots";
import { fileRate, commonRate } from "./frames";
import { angleOf } from "./draw";
import { isoDay } from "../stats";
import Icon from "../icons";
import "./labeller.css";
import ComparePick from "./ComparePick";
import VoiceNotes from "./VoiceNotes";
import ShotPanel from "./ShotPanel";
import FormPanel, { figure } from "./FormPanel";
import { formOf, MEASURES } from "./form";
import { arrowsOf, check } from "./habits";
import { grab, cropRound, shotSheet } from "./shotSheet";

const COLORS = ["#ffff00", "#ff3b30", "#00e0c6", "#ffffff"];
const ic = (d) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const TOOLS = [
  ["line", ic(<path d="M5 19L19 5" />)], ["arrow", ic(<><path d="M5 19L19 5" /><path d="M10 5h9v9" /></>)],
  ["circle", ic(<circle cx="12" cy="12" r="7.5" />)], ["angle", ic(<><path d="M19 19H5L15 5" /><path d="M9.5 19a5 5 0 0 0-1.6-4" /></>)],
  ["level", ic(<><path d="M3 12h18" /><circle cx="12" cy="12" r="2.5" /></>)], ["plumb", ic(<><path d="M12 3v18" /><circle cx="12" cy="12" r="2.5" /></>)],
  ["pen", ic(<><path d="M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z" /><path d="M14 7l3 3" /></>)],
];
const DOCK = [
  ["play", ic(<path d="M8 5.5v13l10-6.5z" />)], ["phases", ic(<><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></>)],
  ["points", ic(<><circle cx="7" cy="7" r="2" /><circle cx="17" cy="9" r="2" /><circle cx="10" cy="17" r="2" /><path d="M8.6 8.4l1 6.7M15.1 9.6l-3.4 5.8" /></>)],
  ["draw", ic(<><path d="M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z" /><path d="M14 7l3 3" /></>)],
  ["more", ic(<><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>)],
];
const across = (tool, [x, y]) => (tool === "level" ? [[0, y], [1, y]] : tool === "plumb" ? [[x, 0], [x, 1]] : null);
const ZMAX = 5, LOUPE = 128;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const seekTo = (v, t) => new Promise((r) => { v.addEventListener("seeked", r, { once: true }); v.currentTime = t; });

// Frames per second, from the gaps between the first frames the browser shows. Common rates only.
const measureFps = (v) => new Promise((res) => {
  if (!("requestVideoFrameCallback" in v)) return res(30);
  const times = [], was = v.currentTime; let over = false;
  const finish = (f) => { if (over) return; over = true; v.pause(); v.currentTime = was; res(f); };
  const cb = (now, m) => {
    if (over) return;
    times.push(m.mediaTime);
    if (times.length < 8) { v.requestVideoFrameCallback(cb); return; }
    const d = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b)[3], f = d > 0 ? 1 / d : 30;
    finish(commonRate(f));
  };
  v.requestVideoFrameCallback(cb); v.playbackRate = 1; v.play().catch(() => finish(30));
  setTimeout(() => finish(30), 3000);
});

// Lines, arrows, circles, angles and freehand, in 0–1 of the picture, drawn at w × h; s keeps strokes the same on screen.
function paintShapes(c, shapes, w, h, ar, s) {
  for (const sh of shapes) {
    const P = sh.p.map(([x, y]) => [x * w, y * h]);
    c.strokeStyle = c.fillStyle = sh.c; c.lineWidth = 3 * s; c.lineCap = c.lineJoin = "round";
    c.beginPath();
    if (sh.t === "circle" && P[1]) c.arc(P[0][0], P[0][1], Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), 0, 7);
    else P.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
    if (sh.t === "arrow" && P[1]) {
      const [a, b] = P, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = 16 * s;
      c.beginPath(); c.moveTo(b[0], b[1]);
      c.lineTo(b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45));
      c.lineTo(b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45)); c.closePath(); c.fill();
    }
    if (sh.t === "angle") {
      for (const [x, y] of P) { c.beginPath(); c.arc(x, y, 4 * s, 0, 7); c.fill(); }
      if (sh.p.length === 3) {
        const label = `${angleOf(sh.p[0], sh.p[1], sh.p[2], ar).toFixed(0)}°`, tx = P[1][0] + 10 * s, ty = P[1][1] - 10 * s;
        c.font = `700 ${18 * s}px system-ui, sans-serif`;
        const tw = c.measureText(label).width;
        c.fillStyle = "rgba(0,0,0,.75)"; c.fillRect(tx - 4 * s, ty - 18 * s, tw + 8 * s, 24 * s);
        c.fillStyle = sh.c; c.fillText(label, tx, ty);
      }
    }
  }
}

// Video analysis of one clip from this device: phases, body points, drawings, verdict and notes. Built for a phone in
// one hand: the picture takes the screen, one tray of tools at a time, and anything on the picture is moved by
// pressing and holding it and removed by flicking it down. Every change is kept on this device as it is made.
// Speed: playing only moves the playhead and redraws one overlay; nothing in React changes frame by frame.
export default function Labeller({ clipId, tr, lang, selectedId, onBack, onCompare, onOpenClip, onForm }) {
  const l = tr.lab;
  const vid = useRef(null), viewer = useRef(null), stage = useRef(null), cv = useRef(null), tlBox = useRef(null), tlc = useRef(null);
  const head = useRef(null), hud = useRef(null), zoomLbl = useRef(null), wristLbl = useRef(null), loupe = useRef(null);
  const L = useRef(null), fps = useRef(30), size = useRef({ w: 1, h: 1 }), Z = useRef({ k: 1, x: 0, y: 0 });
  const G = useRef(null), fingers = useRef(new Map()), pinch = useRef(null), fall = useRef(null), angleDraft = useRef(null);
  const marks = useRef([]), stopRun = useRef(null), saveTimer = useRef(0), msgTimer = useRef(0), wheelTimer = useRef(0), S = useRef({});
  const held = useRef(false); // leaving was held back once, for a save that failed
  const unsaved = useRef(false), leaving = useRef(false), gone = useRef(false); // gone: this screen has closed, so its own message can't be seen
  const opened = useRef(null); // what the coach had said when the labels were last read or saved
  const [clip, setClip] = useState(null);
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  const [, setVer] = useState(0);
  const [tray, setTray] = useState("play");
  const [tool, setTool] = useState("line");
  const [color, setColor] = useState(COLORS[0]);
  const [selPt, setSelPt] = useState(0);
  const [path, setPath] = useState(false); // draw where the chosen point travelled
  const trail = useRef(null); // that point's key; a ref, as playing redraws without React
  const [selPhase, setSelPhase] = useState(0);
  const sheet = useNotesSheet();
  const [picking, setPicking] = useState(false); // the "Compare with…" sheet
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(null); // "analyse" | "track" | "ai" | "export", with { d, t } progress in msg
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.25);
  const [snap, setSnap] = useState(null);
  const [out, setOut] = useState(null); // a made video, waiting to be saved: { blob, url, name }
  useBackLayer(out ? "export" : null, () => setOut(null));
  useBackLayer(snap ? "snap" : null, () => { URL.revokeObjectURL(snap?.url); setSnap(null); });
  useEffect(() => () => { if (out) URL.revokeObjectURL(out.url); }, [out]);
  const [engine, setEngine] = useState(() => { try { return localStorage.getItem("racm_ai_engine") || "mediapipe"; } catch { return "mediapipe"; } });
  const [start, setStartS] = useState(() => getStart(clipId));
  const [missed, setMissed] = useState(false); // Find phases saw no shot, and the sharper tracker hasn't tried
  const [ask, setAsk] = useState(null); // { guess }: the camera view waiting for the coach's yes
  const chips = useRef(null);
  useEffect(() => { S.current = { tray, tool, color, selPt }; });

  const athleteId = clip?.free ? "" : clip?.athleteId || selectedId; // a free clip stays no one's until the coach gives it to an archer
  const athlete = getAthletes().find((a) => a.id === athleteId);
  const frameNow = () => Math.round((vid.current?.currentTime || 0) * fps.current);
  const gap = () => Math.max(2, Math.round(fps.current / 4)); // fill a hole between two marks only if it lasts a quarter second or less
  const say = (t) => { setMsg(t); clearTimeout(msgTimer.current); msgTimer.current = setTimeout(() => setMsg(""), Math.max(2600, 70 * t.length)); };

  // Leaving the screen or the app within that moment must not lose the edit.
  const latest = useRef(null);
  const flush = useCallback(() => { if (!saveTimer.current) return; clearTimeout(saveTimer.current); saveTimer.current = 0; latest.current(); }, []);
  useEffect(() => {
    addEventListener("pagehide", flush); document.addEventListener("visibilitychange", flush);
    return () => { removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", flush); };
  }, [flush]);

  // Reviews saved before guesses were told apart: read which are guesses off the clip's own labels, once.
  useEffect(() => {
    listClips().then((clips) => {
      for (const r of getReviews()) {
        const phases = !r.guessed && r.phases && clips.find((c) => c.id === r.id)?.labels?.phases;
        if (phases) saveReview({ ...r, guessed: guessedIn(phases) });
      }
    }).catch(() => {}); // no clip store: they stay as they were
  }, []);

  // ---- the clip ----
  useEffect(() => {
    let alive = true, u = null;
    gone.current = false;
    getClip(clipId).then((c) => {
      if (!alive) return;
      if (!c) { setErr(l.missing); return; }
      u = URL.createObjectURL(c.blob); setClip(c); setUrl(u);
    }).catch(() => alive && setErr(l.missing));
    return () => { alive = false; if (u) URL.revokeObjectURL(u); gone.current = true; flush(); stopRun.current?.(); };
  }, [clipId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMeta = async () => {
    const v = vid.current;
    if (!v.videoWidth) { setErr(l.wontPlay); return; }
    if (!Number.isFinite(v.duration)) { await seekTo(v, 1e7); await seekTo(v, 0); } // recorded in a browser: its length is known once the end has been read
    // Saved points are numbered by the rate first read, so that one stays. A new clip: what its file says, else the screen.
    const rate0 = clip.labels?.playback_fps || (await fileRate(clip.blob));
    fps.current = clip.labels?.playback_fps || (rate0 ? commonRate(rate0) : await measureFps(v));
    const base = blank(clipId, fps.current, +v.duration.toFixed(3)), saved = clip.labels;
    const x = saved ? { ...base, ...saved, hints: { ...base.hints, ...saved.hints } } : base;
    if (!x.drawings?.length) { try { x.drawings = JSON.parse(localStorage.getItem("racm_drawings"))?.[clipId] || []; } catch { x.drawings = []; } } // drawings from before they moved into the labels
    const rv = getReviews().find((r) => r.id === clipId);
    if (rv) {
      // The short record is saved with every change here, and by the quick tags and the range between visits: it is never
      // the older of the two, so what it says stands, blanks included.
      x.verdict = rv.verdict ?? null; x.faults = [...(rv.faults || [])]; x.notes = rv.notes || "";
      if (rv.shot) x.shot = { ...rv.shot }; else delete x.shot;
    }
    opened.current = saidIn(x);
    x.aspect = v.videoWidth / v.videoHeight; x.athlete = athlete?.name || x.athlete; x.date ||= isoDay(new Date(clip.recordedAt || Date.now()));
    if (x.arrows) x.arrows[x.arrow_i] = x.phases; // saved as two copies; make them one again
    x.tracked ||= trackedIn(x.points);
    x.points = steer(x.points, x.tracked, fps.current);
    L.current = x;
    setSelPhase(Math.max(0, x.phases.findIndex((p) => p.start_s == null)));
    v.playbackRate = rate;
    v.currentTime = 0.001; // a seek makes an iPhone paint the first picture
    layout(); setReady(true); setVer((n) => n + 1);
  };

  // Every edit is kept on this device a moment later: the full labels on the clip, the short review for the rest of the app.
  const keep = async () => {
    const x = L.current;
    if (!x) return true;
    x.labelled_at = new Date().toISOString(); x.clip = clipId; x.playback_fps = fps.current;
    unsaved.current = false;
    let kept = true; // two stores, each with its own room: one being full must not cost the other
    try {
      const record = getReviews().find((r) => r.id === clipId), said = catchUp(x, record, opened.current);
      if (JSON.stringify(said) !== JSON.stringify(saidIn(x))) { Object.assign(x, said); if (!said.shot) delete x.shot; setVer((n) => n + 1); } // another device added something: show it too
      if (record) opened.current = saidIn(record); // taken in now, even if the write below fails
      const next = reviewFromLabels(x, { sessions: getSessions(), athletes: getAthletes(), selectedId: athleteId, clipStart: getStart(clipId), aspect: size.current.w / size.current.h /* the stage keeps the video's shape, and outlives the video on leaving */ });
      saveReview(mergeReview(record, next));
      opened.current = said;
    } catch { kept = false; }
    await updateClip(clipId, { labels: JSON.parse(JSON.stringify(x)) }).catch(() => {
      kept = false;
      if (gone.current) window.alert(l.saveFail); // left by the phone's Back or a tab, which can't wait; the record's own failure already alerts
    });
    if (!kept) { unsaved.current = true; say(l.saveFail); }
    return kept;
  };
  useEffect(() => { latest.current = keep; });
  const edited = () => {
    unsaved.current = true;
    setVer((n) => n + 1); drawTimeline(); paint();
    clearTimeout(saveTimer.current); saveTimer.current = setTimeout(() => { saveTimer.current = 0; keep(); }, 700);
  };

  // ---- layout, overlay, timeline ----
  const sizeCanvas = () => {
    const c = cv.current, { w, h } = size.current, r = (devicePixelRatio || 1) * Math.min(3, Z.current.k);
    c.width = Math.round(w * r); c.height = Math.round(h * r);
  };
  const layout = () => {
    const v = vid.current, box = viewer.current;
    if (!v?.videoWidth || !box) return;
    const W = box.clientWidth, H = box.clientHeight, k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
    Object.assign(stage.current.style, { width: w + "px", height: h + "px", left: (W - w) / 2 + "px", top: (H - h) / 2 + "px" });
    size.current = { w, h };
    applyZoom(); sizeCanvas(); paint(); drawTimeline();
  };
  useEffect(() => {
    if (!ready) return;
    let f = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(f); f = requestAnimationFrame(layout); });
    ro.observe(viewer.current); ro.observe(tlBox.current);
    return () => { ro.disconnect(); cancelAnimationFrame(f); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // A tracker's points on a close-up land in the wrong places, so there only the coach's own show (the rest are kept).
  const shown = (x) => (x.camera_angle === "close" ? marksOnly(x.points) : x.points);

  // Points, bones and drawings for frame f onto a context of w × h; s scales strokes and dots.
  const drawScene = (c, w, h, s, f, withShapes = true) => {
    const x = L.current, pts = shown(x), g = G.current, P = {}, ar = (vid.current.videoWidth || 16) / (vid.current.videoHeight || 9);
    for (const p of POINTS) {
      if (fall.current?.kind === "pt" && fall.current.k === p.k) continue;
      if (g?.mode === "lift" && g.hit.kind === "pt" && g.hit.k === p.k) { P[p.k] = [...g.pos, "m"]; continue; }
      const q = ptAt(pts, p.k, f, gap()); if (q) P[p.k] = q;
    }
    c.lineCap = "round";
    if (trail.current) {
      c.strokeStyle = POINTS.find((p) => p.k === trail.current).c; c.lineWidth = 2 * s;
      for (const run of pathOf(pts, trail.current, Math.round((vid.current.duration || 0) * fps.current), gap())) {
        c.beginPath(); run.forEach(([px, py], i) => (i ? c.lineTo(px * w, py * h) : c.moveTo(px * w, py * h))); c.stroke();
      }
    }
    c.strokeStyle = "rgba(100,150,255,.9)"; c.lineWidth = 2.5 * s;
    for (const [a, b] of BONES) if (P[a] && P[b]) { c.beginPath(); c.moveTo(P[a][0] * w, P[a][1] * h); c.lineTo(P[b][0] * w, P[b][1] * h); c.stroke(); }
    for (const p of POINTS) {
      const q = P[p.k]; if (!q) continue;
      const px = q[0] * w, py = q[1] * h, lifted = g?.mode === "lift" && g.hit.kind === "pt" && g.hit.k === p.k;
      c.globalAlpha = q[2] === "i" ? 0.55 : 1;
      c.beginPath(); c.arc(px, py, (q[2] === "m" ? 7 : 5.5) * s, 0, 7); c.fillStyle = p.c; c.fill();
      c.lineWidth = 1.5 * s; c.strokeStyle = "#000"; c.stroke(); c.globalAlpha = 1;
      if (lifted) { c.strokeStyle = "#fff"; c.lineWidth = 2 * s; c.beginPath(); c.arc(px, py, 15 * s, 0, 7); c.stroke(); }
    }
    let shapes = x.drawings.map((d, i) => (g?.mode === "lift" && g.hit.kind === "shape" && g.hit.i === i ? g.shape : d));
    if (fall.current?.kind === "shape") shapes = shapes.filter((d) => d !== fall.current.shape);
    if (g?.mode === "draw") shapes = [...shapes, g.shape];
    if (angleDraft.current) shapes = [...shapes, angleDraft.current];
    if (withShapes) paintShapes(c, shapes, w, h, ar, s);
    return P;
  };
  // A removed point or drawing drops and fades for 220 ms (just fades with reduced motion), so the coach sees what went.
  const drawFall = (c, w, h, s) => {
    const fl = fall.current; if (!fl) return;
    const u = Math.min(1, (performance.now() - fl.t0) / 220), ar = (vid.current.videoWidth || 16) / (vid.current.videoHeight || 9);
    c.save(); c.globalAlpha = 1 - u; if (!reduced()) c.translate(0, u * u * 48 * s);
    if (fl.kind === "pt") { c.beginPath(); c.arc(fl.pos[0] * w, fl.pos[1] * h, 7 * s, 0, 7); c.fillStyle = fl.c; c.fill(); }
    else paintShapes(c, [fl.shape], w, h, ar, s);
    c.restore();
    if (u < 1) requestAnimationFrame(paint); else fall.current = null;
  };
  const paint = () => {
    const c = cv.current, x = L.current;
    if (!c || !x) return;
    const { w, h } = size.current, r = c.width / w, ctx = c.getContext("2d");
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, w, h);
    const P = drawScene(ctx, w, h, 1 / Z.current.k, frameNow());
    drawFall(ctx, w, h, 1 / Z.current.k);
    const sideOn = !x.camera_angle || x.camera_angle === "side"; // an angle only reads true side on
    const a = sideOn && P.draw_elbow && P.draw_wrist && P.draw_hand ? angleOf(P.draw_elbow, P.draw_wrist, P.draw_hand, (vid.current.videoWidth || 16) / (vid.current.videoHeight || 9)) : null;
    if (wristLbl.current) { wristLbl.current.hidden = a == null; if (a != null) wristLbl.current.textContent = fill(l.wrist, { a: a.toFixed(0) }); }
  };
  const showPath = (on, i) => { setPath(on); trail.current = on ? POINTS[i].k : null; paint(); };
  const tick = () => {
    const v = vid.current, x = L.current;
    if (!v || !x) return;
    const t = v.currentTime, d = v.duration || 1, f = frameNow(), k = phaseAt(x.phases, t);
    if (head.current) head.current.style.transform = `translateX(${(t / d) * (tlBox.current?.clientWidth || 0)}px)`;
    const rel = x.phases.find((p) => p.key === "release")?.start_s, off = rel == null ? null : (t - rel) / slowOf(x); // real seconds from the release
    if (hud.current) hud.current.textContent = `${off == null ? fill(l.sec, { n: t.toFixed(2) }) : fill(l.fromRelease, { n: `${off > 0.005 ? "+" : ""}${off.toFixed(2)}` })} · ${l.frame} ${f}${k >= 0 ? " · " + l.phases[PHASES[k].key] : ""}`;
    paint();
    for (const b of chips.current?.children || []) {
      const on = +b.dataset.i === k;
      if (on && !b.classList.contains("on")) { // the row only: scrollIntoView can move the whole page on iPhone
        const row = chips.current.getBoundingClientRect(), r = b.getBoundingClientRect();
        chips.current.scrollLeft += r.left < row.left ? r.left - row.left : Math.max(0, r.right - row.right);
      }
      b.classList.toggle("on", on);
    }
  };
  const drawTimeline = () => {
    const c = tlc.current, box = tlBox.current, x = L.current, v = vid.current;
    if (!c || !box || !x || !v?.duration) return;
    const W = box.clientWidth, H = box.clientHeight, dpr = devicePixelRatio || 1;
    c.width = W * dpr; c.height = H * dpr;
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const D = v.duration, X = (t) => (t / D) * W;
    const set = x.phases.map((p, i) => ({ ...p, i })).filter((p) => p.start_s != null).sort((a, b) => a.start_s - b.start_s);
    g.fillStyle = "#222"; g.fillRect(0, H - 14, W, 8);
    set.forEach((p, j) => { const x0 = X(p.start_s), x1 = j + 1 < set.length ? X(set[j + 1].start_s) : W; g.fillStyle = PHASES[p.i].c; g.fillRect(x0, H - 14, x1 - x0, 8); });
    if (x.motion) {
      const m = x.motion.values, top = 4, hh = H - 22;
      g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1; g.beginPath();
      m.forEach((y, i) => { const px = X(i / x.motion.fps), py = top + hh - y * hh; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
    }
    set.forEach((p) => {
      const px = X(p.start_s); g.fillStyle = PHASES[p.i].c; g.fillRect(px - 1, 0, 2, H - 6);
      g.beginPath(); g.arc(px, 8, 6, 0, 7); g.fill();
      g.fillStyle = "#000"; g.font = "700 9px system-ui"; g.textAlign = "center"; g.fillText(String(p.i + 1), px, 11);
    });
    tick();
  };

  // ---- playing ----
  useEffect(() => {
    const v = vid.current;
    if (!v || !ready) return;
    let alive = true;
    const loop = () => { if (!alive) return; tick(); if (!v.paused) ("requestVideoFrameCallback" in v ? v.requestVideoFrameCallback(loop) : requestAnimationFrame(loop)); };
    const play = () => { setPlaying(true); loop(); }, pause = () => { setPlaying(false); tick(); };
    v.addEventListener("play", play); v.addEventListener("pause", pause); v.addEventListener("seeked", tick);
    return () => { alive = false; v.removeEventListener("play", play); v.removeEventListener("pause", pause); v.removeEventListener("seeked", tick); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (n) => { const v = vid.current; v.pause(); v.currentTime = Math.min(v.duration, Math.max(0, (frameNow() + n) / fps.current + 1e-4)); };
  const toggle = () => { const v = vid.current; if (v.paused) v.play().catch(() => {}); else v.pause(); };
  const setSpeed = (r) => { setRate(r); vid.current.playbackRate = r; };

  // ---- zoom: the picture and its overlay move together, so nothing is redrawn while pinching ----
  const applyZoom = () => {
    const z = Z.current, { w, h } = size.current;
    z.k = Math.min(ZMAX, Math.max(1, z.k)); z.x = Math.min(0, Math.max(w * (1 - z.k), z.x)); z.y = Math.min(0, Math.max(h * (1 - z.k), z.y));
    stage.current.style.transform = z.k === 1 ? "" : `translate(${z.x}px,${z.y}px) scale(${z.k})`;
    if (zoomLbl.current) { zoomLbl.current.textContent = z.k.toFixed(1).replace(/\.0$/, "") + "×"; zoomLbl.current.hidden = z.k === 1; }
  };
  const zoomAt = (k, cx, cy) => { // cx, cy: a spot on screen that stays under the finger
    const r = stage.current.getBoundingClientRect(), z = Z.current, px = cx - r.left + z.x, py = cy - r.top + z.y; // in the stage's own, unzoomed box
    k = Math.min(ZMAX, Math.max(1, k)); z.x = px - (px - z.x) * k / z.k; z.y = py - (py - z.y) * k / z.k; z.k = k; applyZoom();
  };
  const zoomDone = () => { sizeCanvas(); paint(); };
  const resetZoom = () => { Z.current = { k: 1, x: 0, y: 0 }; applyZoom(); zoomDone(); };

  // ---- the finger on the picture ----
  const pic = (cx, cy) => { const r = stage.current.getBoundingClientRect(); return [(cx - r.left) / r.width, (cy - r.top) / r.height]; };
  const hitAt = (cx, cy, rad) => {
    const x = L.current, r = stage.current.getBoundingClientRect(), f = frameNow();
    const sh = hitShape(x.drawings, cx - r.left, cy - r.top, rad, r.width, r.height);
    if (sh >= 0) return { kind: "shape", i: sh };
    const P = {};
    const pts = shown(x);
    for (const p of POINTS) { const q = ptAt(pts, p.k, f, gap()); if (q) P[p.k] = [r.left + q[0] * r.width, r.top + q[1] * r.height]; }
    const k = hitPoint(P, cx, cy, rad);
    return k ? { kind: "pt", k } : null;
  };
  const drawLoupe = (cx, cy, pos) => {
    const c = loupe.current, v = vid.current, box = viewer.current.getBoundingClientRect();
    if (!c) return;
    c.hidden = false;
    const ly = cy - box.top - LOUPE - 40 < 0 ? cy - box.top + 40 : cy - box.top - LOUPE - 40; // above the finger, below it near the top
    c.style.transform = `translate(${Math.min(box.width - LOUPE, Math.max(0, cx - box.left - LOUPE / 2))}px,${ly}px)`;
    const g = c.getContext("2d"), span = (v.videoWidth / size.current.w) * (LOUPE / 2.5) / Z.current.k; // 2.5× what the screen shows
    g.drawImage(v, pos[0] * v.videoWidth - span / 2, pos[1] * v.videoHeight - span / 2, span, span, 0, 0, LOUPE, LOUPE);
    g.strokeStyle = "#ffff00"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(LOUPE / 2, 0); g.lineTo(LOUPE / 2, LOUPE); g.moveTo(0, LOUPE / 2); g.lineTo(LOUPE, LOUPE / 2); g.stroke();
  };
  const hideLoupe = () => { if (loupe.current) loupe.current.hidden = true; };
  const lift = () => {
    const g = G.current;
    if (!g || g.mode !== "press") return;
    g.mode = "lift"; vid.current.pause(); navigator.vibrate?.(12);
    const at = pic(g.x0, g.y0);
    if (g.hit.kind === "pt") { const q = ptAt(shown(L.current), g.hit.k, frameNow(), gap()); g.pos = [q[0], q[1]]; g.off = [at[0] - q[0], at[1] - q[1]]; drawLoupe(g.x0, g.y0, g.pos); }
    else { g.orig = L.current.drawings[g.hit.i]; g.shape = g.orig; g.at = at; }
    paint();
  };
  // What is on screen is always the tracker's path with the coach's marks laid over it.
  const resteer = () => { const x = L.current; x.points = steer(x.points, x.tracked, fps.current); };
  const correct = (k, f, at) => { (L.current.points[k] ||= {})[f] = [+at[0].toFixed(5), +at[1].toFixed(5), "m"]; resteer(); };
  const remove = (hit) => {
    const x = L.current, f = frameNow();
    if (hit.kind === "shape") { const shape = x.drawings[hit.i]; fall.current = { kind: "shape", shape, t0: performance.now() }; x.drawings = x.drawings.filter((_, i) => i !== hit.i); say(l.removed); }
    else {
      const m = x.points[hit.k], pts = shown(x), q = ptAt(pts, hit.k, f, gap());
      if (!pts[hit.k]?.[f]) { say(l.betweenMarks); return; }
      if (m[f][2] !== "m") delete x.tracked[hit.k]?.[f]; // else steering would put it straight back
      delete m[f]; resteer(); fall.current = { kind: "pt", k: hit.k, pos: q, c: POINTS.find((p) => p.k === hit.k).c, t0: performance.now() }; say(l.removedFrame);
    }
    navigator.vibrate?.(8); edited();
  };
  const tap = (g) => {
    const s = S.current, x = L.current, f = frameNow(), at = pic(g.x0, g.y0);
    if (g.hit?.kind === "pt" && s.tray !== "play") { setSelPt(POINTS.findIndex((p) => p.k === g.hit.k)); say(l.pts[g.hit.k]); return; }
    if (at[0] < 0 || at[0] > 1 || at[1] < 0 || at[1] > 1) return;
    if (s.tray === "points") {
      const k = POINTS[s.selPt].k;
      vid.current.pause();
      correct(k, f, at);
      const next = POINTS.findIndex((p, i) => i > s.selPt && !shown(x)[p.k]?.[f]);
      s.selPt = next >= 0 ? next : Math.min(POINTS.length - 1, s.selPt + 1); // a second tap before the screen redraws goes to the next point too
      setSelPt(s.selPt); edited();
    } else if (s.tray === "play") {
      toggle(); // as any video does
    } else if (s.tray === "draw" && across(s.tool, at)) {
      x.drawings = [...x.drawings, { t: "line", c: s.color, p: across(s.tool, at.map((v) => +v.toFixed(4))) }]; edited();
    } else if (s.tray === "draw" && s.tool === "angle") {
      const d = angleDraft.current || { t: "angle", c: s.color, p: [] };
      d.p = [...d.p, [+at[0].toFixed(4), +at[1].toFixed(4)]];
      if (d.p.length === 3) { angleDraft.current = null; x.drawings = [...x.drawings, d]; edited(); } else { angleDraft.current = d; paint(); }
    }
  };
  const down = (e) => {
    if (!L.current || busy) return;
    const fs = fingers.current;
    fs.set(e.pointerId, [e.clientX, e.clientY]);
    try { viewer.current.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer knows */ }
    if (fs.size === 2) {
      if (G.current) { clearTimeout(G.current.timer); G.current = null; hideLoupe(); paint(); }
      const [a, b] = [...fs.values()];
      pinch.current = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k: Z.current.k };
      return;
    }
    if (fs.size > 2) return;
    const hit = hitAt(e.clientX, e.clientY, e.pointerType === "mouse" ? 14 : 26);
    G.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), hit, mode: "press", timer: hit ? setTimeout(lift, HOLD_MS) : 0 };
  };
  const move = (e) => {
    const fs = fingers.current;
    if (!fs.has(e.pointerId)) return;
    fs.set(e.pointerId, [e.clientX, e.clientY]);
    const p = pinch.current;
    if (p && fs.size >= 2) {
      const [a, b] = [...fs.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      Z.current.x += m[0] - p.m[0]; Z.current.y += m[1] - p.m[1]; p.m = m;
      zoomAt(p.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / p.d, m[0], m[1]);
      return;
    }
    const g = G.current;
    if (!g || g.id !== e.pointerId) return;
    const s = S.current, far = Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > SLOP;
    if (g.mode === "press" && far) {
      clearTimeout(g.timer);
      // a sideways slide moves through the clip, on a point too: they cover the archer. Points and Draw keep the finger.
      const scrubs = s.tray !== "points" && s.tray !== "draw" && Z.current.k === 1 && g.x0 > 24 && g.x0 < innerWidth - 24 && Math.abs(e.clientX - g.x0) > Math.abs(e.clientY - g.y0);
      if (scrubs) { g.mode = "scrub"; vid.current.pause(); g.t = vid.current.currentTime; g.px = e.clientX; }
      else if (g.hit) g.mode = "flick";
      else if (s.tray === "draw" && s.tool !== "angle") { g.mode = "draw"; vid.current.pause(); const a = pic(g.x0, g.y0).map((v) => +v.toFixed(4)); g.shape = across(s.tool, a) ? { t: "line", c: s.color, p: across(s.tool, a) } : { t: s.tool, c: s.color, p: [a, a] }; g.tool = s.tool; }
      else if (Z.current.k > 1) { g.mode = "pan"; g.px = g.x0; g.py = g.y0; }
      else g.mode = "none";
    }
    if (g.mode === "scrub") {
      const v = vid.current, reach = Math.min(v.duration, 3 * slowOf(L.current)); // the width of the picture is 3 s of real time
      v.currentTime = Math.min(v.duration, Math.max(0, g.t + ((e.clientX - g.px) / viewer.current.clientWidth) * reach));
    } else if (g.mode === "lift") {
      const at = pic(e.clientX, e.clientY);
      if (g.hit.kind === "pt") { g.pos = [Math.min(1, Math.max(0, at[0] - g.off[0])), Math.min(1, Math.max(0, at[1] - g.off[1]))]; drawLoupe(e.clientX, e.clientY, g.pos); }
      else g.shape = moveShape(g.orig, at[0] - g.at[0], at[1] - g.at[1]);
      paint();
    } else if (g.mode === "draw") {
      const a = pic(e.clientX, e.clientY).map((v) => +v.toFixed(4));
      g.shape = { ...g.shape, p: across(g.tool, a) || (g.shape.t === "pen" ? [...g.shape.p, a] : [g.shape.p[0], a]) }; paint();
    } else if (g.mode === "pan") {
      Z.current.x += e.clientX - g.px; Z.current.y += e.clientY - g.py; g.px = e.clientX; g.py = e.clientY; applyZoom();
    }
  };
  const up = (e) => {
    const fs = fingers.current;
    fs.delete(e.pointerId);
    if (pinch.current && fs.size < 2) { pinch.current = null; zoomDone(); }
    const g = G.current;
    if (!g || g.id !== e.pointerId) return;
    clearTimeout(g.timer); G.current = null; hideLoupe();
    const x = L.current, dx = e.clientX - g.x0, dy = e.clientY - g.y0, ms = performance.now() - g.t0;
    if (e.type === "pointercancel") { paint(); return; }
    if (g.mode === "press") tap(g);
    else if (g.mode === "flick") { if (isSwipeDown({ dx, dy, ms })) remove(g.hit); }
    else if (g.mode === "lift") {
      if (g.hit.kind === "pt") { correct(g.hit.k, frameNow(), g.pos); edited(); }
      else { x.drawings = x.drawings.map((d, i) => (i === g.hit.i ? g.shape : d)); edited(); }
    } else if (g.mode === "draw") {
      const sh = g.shape, [a, b] = [sh.p[0], sh.p[sh.p.length - 1]];
      if (sh.t === "pen" ? sh.p.length > 2 : Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01) { x.drawings = [...x.drawings, sh]; edited(); }
    }
    paint();
  };
  const wheel = (e) => { if (!ready) return; e.preventDefault(); zoomAt(Z.current.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); clearTimeout(wheelTimer.current); wheelTimer.current = setTimeout(zoomDone, 150); };
  useEffect(() => {
    const el = viewer.current;
    if (!el) return;
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  // ---- timeline: drag a phase marker, or scrub ----
  const tlDrag = useRef(null);
  const tlTime = (cx) => { const r = tlBox.current.getBoundingClientRect(), v = vid.current; return Math.max(0, Math.min(v.duration, ((cx - r.left) / r.width) * v.duration)); };
  const tlDown = (e) => {
    const x = L.current, v = vid.current;
    if (!x || !v.duration) return;
    try { tlBox.current.setPointerCapture(e.pointerId); } catch { /* as above */ }
    const r = tlBox.current.getBoundingClientRect(), px = e.clientX - r.left;
    let hit = -1, hd = e.pointerType === "mouse" ? 8 : 18;
    x.phases.forEach((p, i) => { if (p.start_s == null) return; const d = Math.abs((p.start_s / v.duration) * r.width - px); if (d < hd) { hd = d; hit = i; } });
    v.pause();
    if (hit >= 0 && e.clientY - r.top < r.height * 0.6) { tlDrag.current = hit; setSelPhase(hit); } else { tlDrag.current = "scrub"; v.currentTime = tlTime(e.clientX); }
  };
  const tlMove = (e) => {
    const d = tlDrag.current, x = L.current, v = vid.current;
    if (d == null) return;
    const t = tlTime(e.clientX);
    if (d === "scrub") { v.currentTime = t; return; }
    const p = x.phases[d], fr = Math.round(t * fps.current);
    Object.assign(p, { start_frame: fr, start_s: +(fr / fps.current).toFixed(4), source: "drag", confidence: 1 });
    if (p.key === "release") x.release_s = p.start_s;
    v.currentTime = p.start_s; drawTimeline();
  };
  const tlUp = () => { const d = tlDrag.current; tlDrag.current = null; if (d != null && d !== "scrub") { enforceOrder(L.current.phases, fps.current); if (d === 6) refine(); edited(); } };

  // ---- phases ----
  const mark = () => {
    const x = L.current, k = selPhase, p = x.phases[k], fr = frameNow();
    Object.assign(p, { start_frame: fr, start_s: +(fr / fps.current).toFixed(4), source: "coach", confidence: 1 });
    if (p.key === "release") x.release_s = p.start_s;
    marks.current.push(k); enforceOrder(x.phases, fps.current);
    if (p.key === "release") refine(); // the draw, anchor, hold and follow-through are read from it
    const next = x.phases.findIndex((q, i) => i > k && q.start_s == null);
    setSelPhase(next >= 0 ? next : Math.min(PHASES.length - 1, k + 1)); edited();
  };
  const undoMark = () => {
    const k = marks.current.pop();
    if (k == null) return;
    Object.assign(L.current.phases[k], { start_s: null, start_frame: null, source: null, confidence: null });
    setSelPhase(k); edited();
  };
  const confirmMarks = () => {
    for (const p of L.current.phases) if (p.source === "auto") Object.assign(p, { source: "coach", confidence: 1 });
    refine(); navigator.vibrate?.(8); edited(); say(l.confirmed);
  };
  const analyse = async () => {
    const v = vid.current;
    setBusy("analyse"); clearTimeout(msgTimer.current); setMsg(l.finding);
    const ctl = { onProgress: (p) => setMsg(`${l.finding} ${Math.round(100 * p)}%`) };
    stopRun.current = () => { ctl.stopped = true; };
    const m = await readMotion(v, fps.current, ctl, clip.blob);
    stopRun.current = null; setBusy(null);
    if (!m) { say(l.stopped); return null; }
    L.current.motion = m; L.current.hints.motion_analysed = true; edited();
    return m;
  };
  const loadingModel = (share) => setMsg(fill(l.aiLoading, { p: Math.round(100 * share) }));
  // Looks through the clip for full draws, then reads the body in full round each one. Returns { shots, parts, points },
  // null when stopped, or false when there is no tracker here (offline the first time).
  const readBody = async (use) => {
    const v = vid.current, x = L.current, n = Math.round(v.duration * fps.current), life = fps.current * slowOf(x), ar = v.videoWidth / v.videoHeight;
    const at = sampleFrames(n, life);
    let runs = [], above = [], parts = [], arms = true, stopped = false;
    const run = trackPose({ vid: v, blob: clip.blob, fps: fps.current, frames: n, only: at, engine: use, onLoad: loadingModel, onReady: () => setMsg(l.findingShots), onLook: (d, t) => setMsg(`${l.findingShots} ${Math.round((100 * d) / t)}%`),
      then: (looked) => { runs = drawnRuns(at, looked, life, ar); above = overheadRuns(at, looked, life, ar); arms = armsSeen(looked); parts = windowsOf(runs, life, n); return framesOf(parts, runs, life); },
      onProgress: (d, t) => setMsg(fill(l.readingShots, { p: Math.round((100 * d) / t) })) });
    stopRun.current = () => { stopped = true; run.stop(); };
    v.pause(); setBusy("ai"); setMsg(l.aiStarting);
    const read = await run.done.catch((e) => { if (!stopped) import("../errors.js").then((m) => m.recordError(e, "shots")).catch(() => {}); return false; });
    const poses = read && fillHalf(read);
    stopRun.current = null; setBusy(null); setMsg("");
    if (stopped || !poses) return stopped ? null : false;
    const { shots, drew, cut } = readShots(poses, runs, life, ar, ["anchor", "hold"].includes(getStart(clipId)));
    return { use, shots, drew, cut, above, arms, down: cameDown(poses, drew, life, ar), parts, points: () => toPoints(poses, fps.current) };
  };
  // side on, the body also says when the draw, anchor, hold and follow-through began
  const refine = () => {
    const x = L.current, v = vid.current;
    if (x.camera_angle === "side") for (const ph of x.arrows || [x.phases]) fromBody(ph, x.points, v.videoWidth / v.videoHeight, fps.current, fps.current * slowOf(x));
  };
  const showArrow = (i) => {
    const x = L.current;
    x.arrow_i = i; x.phases = x.arrows[i]; x.release_s = x.phases[6].start_s;
    marks.current = []; setSelPhase(Math.max(0, x.phases.findIndex((p) => p.start_s == null)));
    if (x.release_s != null) { vid.current.pause(); vid.current.currentTime = x.release_s; }
    edited();
  };
  const pickRelease = () => { if (L.current.phases[6].start_s == null) setSelPhase(6); }; // so Mark means the release
  // Takes the app's own marks off again, on every arrow; the coach's stay.
  const clearFound = (keep = () => false) => {
    const x = L.current, sets = x.arrows || [x.phases];
    if (!sets.some((ph) => ph.some((p) => p.source === "auto" && !keep(p)))) return;
    for (const ph of sets) for (const p of ph) if (p.source === "auto" && !keep(p)) Object.assign(p, { start_s: null, start_frame: null, source: null, confidence: null, body: false });
    const left = sets.filter((ph) => ph.some((p) => p.start_s != null));
    if (left.length > 1) { x.arrows = left; x.arrow_i = 0; } else { delete x.arrows; delete x.arrow_i; }
    x.phases = left[0] || sets[0]; x.release_s = x.phases[6].start_s; x.hints.suggested = false;
    marks.current = []; edited();
  };
  // Every mark comes off the body, or from the coach. When the body shows no shot, nothing is marked and the reason is said.
  const findPhases = async (use = engine) => {
    const x = L.current, none = (why, clear = true) => { if (clear) clearFound(); setMissed(use !== "rtm"); pickRelease(); say(why); };
    setMissed(false);
    if (x.camera_angle === "close") { clearFound(fromTracked); pickRelease(); say(l.closeByHand); return; } // the tracker misreads a close-up
    const body = await readBody(use);
    if (L.current !== x) return;
    if (body === null) { say(l.stopped); return; }
    if (!body) { say(location.protocol === "file:" ? l.aiOffline : l.aiFail); return; }
    if (body.shots.length) { fromShots(body); return; }
    // filmed from above, once the coach has said so: the arm says where each arrow is, the movement when it left
    if (x.camera_angle === "other" && body.above.length) {
      const m = x.motion?.change ? x.motion : await analyse(); // motion read before this kept no change
      if (!m || L.current !== x) return;
      const shots = overheadShots(m.values, body.above, m.fps * slowOf(x));
      if (shots.length) fromShots({ shots }); else { clearFound(); pickRelease(); say(l.fromAbove); }
      return;
    }
    // another tracker found this shot before: one that misses it doesn't undo that
    if (use !== x.engine && (x.arrows || [x.phases]).some((ph) => ph[6].body)) { say(l.keptMarks); return; }
    if (body.cut) none(l.startsDrawn);
    else if (body.down) none(l.letDown);
    else if (!body.arms && !body.drew.length) none(l.armsHidden, false);
    else none((body.drew.length ? l.noRelease : l.noShot) + (body.above.length ? ` ${l.ifAbove}` : ""));
  };
  // The arrows the body showed: their points, phases and times all come with the one run. A release the hand wasn't seen
  // making, or timed by movement (filmed from above, no points), is marked to be checked.
  const fromShots = ({ use, shots, parts, points }) => {
    const x = L.current, v = vid.current;
    if (points) { mergeTracked(x.tracked, points(), x.engine === use ? parts : undefined); x.engine = use; resteer(); }
    const arrows = arrowsFrom(x.arrows || [x.phases], shots.map(({ release, sure }) => ({ sugg: { release }, conf: { release: sure ? 0.9 : UNSURE_RELEASE } })), fps.current);
    for (const ph of arrows) if (ph[6].source === "auto") ph[6].body = !unsureRelease(ph);
    if (arrows.length > 1) x.arrows = arrows; else { delete x.arrows; delete x.arrow_i; x.phases = arrows[0]; }
    if (!x.camera_angle) setAsk({ guess: guessView(x.points, shots[0].release, v.videoWidth / v.videoHeight) });
    refine();
    x.hints.suggested = true;
    if (x.arrows) showArrow(0);
    else { x.release_s = x.phases[6].start_s; v.currentTime = x.release_s; edited(); }
    say(arrows.length > 1 ? fill(l.foundArrows, { n: arrows.length }) : foundMsg());
  };
  const foundMsg = () => (unsureRelease(L.current.phases) ? l.foundUnsure : L.current.camera_angle === "side" ? l.found : l.foundRelease);
  // whether the bow arm was followed on most frames round a release
  const armSeen = (rel) => {
    const { bow_elbow: e = {}, bow_wrist: w = {} } = L.current.tracked, life = fps.current * slowOf(L.current), a = Math.max(0, Math.round(rel - life)), z = Math.round(rel + life / 3);
    let have = 0;
    for (let k = a; k < z; k++) if (e[k] && w[k]) have++;
    return have >= 0.5 * (z - a);
  };

  // ---- camera view: read from the frames just before the release, then the coach says whether it is right ----
  const guessView = (points, release, ar) => viewOf(points, ar, Math.max(0, release - 12), release);
  const dropAsk = () => setAsk(null);
  const setView = (k) => { L.current.camera_angle = k; refine(); dropAsk(); edited(); if (k === "close") say(l.closeView); else if (k === "side" && L.current.hints.suggested) say(foundMsg()); };

  // ---- following points ----
  const followPoints = async () => {
    const x = L.current, f0 = frameNow();
    if (x.camera_angle === "close") { say(l.closeView); return; }
    const keys = POINTS.map((p) => p.k).filter((k) => x.points[k]?.[f0]);
    if (!keys.length) { say(l.placeFirst); return; }
    const v = vid.current, L0 = L.current, n = Math.round(v.duration * fps.current), ctl = {};
    const progress = (d) => setMsg(fill(l.tracking, { d: Math.max(0, d - f0), t: n - f0 }));
    const had = Object.keys(L0.tracked).length > 0, use = (had && L0.engine) || engine; // one clip, one tracker: two of them read the same arm degrees apart
    v.pause(); setBusy("track"); setMsg(l.aiStarting);
    const run = trackPose({ vid: v, blob: clip.blob, fps: fps.current, frames: n, from: Math.max(0, f0 - Math.round(fps.current)) /* a tracker starting cold misreads its first half second */, engine: use, onLoad: loadingModel, onReady: () => setMsg(l.aiRunning), onProgress: progress });
    stopRun.current = () => { ctl.stopped = true; run.stop(); };
    const out = await run.done.catch((e) => { if (!ctl.stopped) import("../errors.js").then((m) => m.recordError(e, "follow")).catch(() => {}); return null; });
    stopRun.current = null; setBusy(null);
    if (L.current !== L0) return; // another clip was opened meanwhile
    // No AI, no guesses: matching the picture around a point instead wandered hundreds of pixels off
    if (!out || ctl.stopped) { say(ctl.stopped ? l.stopped : location.protocol === "file:" ? l.aiOffline : l.aiFail); return; }
    const { paths, missed } = followBody(x.points, out, keys, f0);
    for (const [k, path] of Object.entries(paths)) {
      const q = x.points[k][f0];
      x.points[k][f0] = [q[0], q[1], "m"]; // what the coach followed from holds, like any point they placed
      for (const f in x.points[k]) if (+f > f0 && x.points[k][f][2] !== "m") delete x.points[k][f];
      x.tracked[k] = { ...Object.fromEntries(Object.entries(x.tracked[k] || {}).filter(([f]) => +f < f0)), ...path };
    }
    if (!had) x.engine = use; // older points of an unknown tracker stay unknown
    resteer(); edited(); say(missed.length ? fill(l.notSeen, { n: missed.length }) : l.followed);
  };
  const aiTrack = async () => {
    const v = vid.current, L0 = L.current, n = Math.round(v.duration * fps.current), ctl = {};
    if (L0.camera_angle === "close") { say(l.closeView); return; }
    try { localStorage.setItem("racm_ai_engine", engine); } catch { /* storage full */ }
    v.pause(); setBusy("ai"); setMsg(l.aiStarting);
    const run = trackPose({ vid: v, blob: clip.blob, fps: fps.current, frames: n, engine, onLoad: loadingModel, onReady: () => setMsg(l.aiRunning), onProgress: (d, t) => setMsg(fill(l.tracking, { d, t })) });
    stopRun.current = () => { ctl.stopped = true; run.stop(); };
    try {
      const out = await run.done;
      if (L.current === L0 && !ctl.stopped) { // stopped part way: half a run must not replace the points already there
        mergeTracked(L0.tracked, out); L0.engine = engine;
        resteer();
        if (!L0.camera_angle) setAsk({ guess: L0.release_s == null ? null : guessView(L0.points, Math.round(L0.release_s * fps.current), v.videoWidth / v.videoHeight) });
        refine(); edited(); say(l.aiDone);
      }
    } catch { if (!ctl.stopped) say(location.protocol === "file:" ? l.aiOffline : l.aiFail); }
    if (ctl.stopped) say(l.stopped);
    stopRun.current = null; setBusy(null);
  };

  // ---- more ----
  const snapshot = () => {
    const v = vid.current, W = v.videoWidth, H = v.videoHeight, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d"); g.drawImage(v, 0, 0, W, H); drawScene(g, W, H, W / 640, frameNow()); v.pause();
    c.toBlob((b) => b && setSnap({ blob: b, url: URL.createObjectURL(b), at: v.currentTime }), "image/jpeg", 0.88);
  };
  const snapToReport = async () => {
    try { await putClip({ id: "snap-" + uid(), kind: "snap", athleteId: athleteId || "", clipId, blob: snap.blob, mime: "image/jpeg", size: snap.blob.size, takenAt: Date.now(), inReport: true }); closeSheet(); say(l.snapAdded); }
    catch { say(l.snapFull); }
  };
  const base = clipId.replace(/\.[^.]+$/, "");
  const exported = (made, name) => {
    if (!made) return say(l.stopped);
    if (made.error?.message === "unsupported") return say(l.exportUnsupported);
    if (made.error) { say(l.exportFail); import("../errors.js").then((m) => m.recordError(made.error, "export")).catch(() => {}); return; }
    setOut({ blob: made.blob, url: URL.createObjectURL(made.blob), name, noSound: made.noSound }); setMsg("");
  };
  // Two copies to keep: the clip with every mark on it, or the skeleton moving on black. Neither is stored in the app:
  // it is made, shown, and saved off the phone only if the coach says so.
  const makeVideo = async (skeleton) => {
    vid.current.pause(); angleDraft.current = null;
    const ctl = {};
    stopRun.current = () => { ctl.stopped = true; ctl.stop?.(); }; // stop is the encoder's own cancel, there once it has started
    setBusy("export"); setMsg(fill(l.exporting, { p: 0 }));
    const made = await exportVideo({ blob: clip.blob, fps: fps.current, skeleton, ctl,
      draw: (c, w, h, f) => drawScene(c, w, h, w / 640, f, !skeleton),
      onProgress: (p) => setMsg(fill(l.exporting, { p })) }).catch((error) => ({ error }));
    exported(made, `${base}_${skeleton ? "skeleton" : "analysis"}.mp4`);
    stopRun.current = null; setBusy(null);
  };

  if (err) return <div className="lb"><header className="lb-hd"><button className="lb-back" onClick={onBack}><Icon name="prev" size={20} />{l.back}</button></header><p className="lb-err" role="alert">{err}</p></div>;
  const x = L.current, f = ready ? frameNow() : 0;
  const hasPoints = !!x && Object.values(shown(x)).some((m) => Object.keys(m).length);
  const nextPhase = x?.phases[selPhase] ? l.phases[x.phases[selPhase].key] : "";
  const shot = x?.shot;
  const sessions = getSessions(), live = getRange().live;
  const liveHere = live?.athlete_id === athleteId ? [{ athleteId, date: isoDay(new Date()), range: live }] : [];
  const choices = clip ? [...arrowChoices(sessions, athleteId, clip.recordedAt), ...arrowChoices(liveHere, athleteId, clip.recordedAt)] : [];
  const keyOf = (a) => `${a.session_id}/${a.end}/${a.arrow}`;
  const at = x ? Object.fromEntries(x.phases.filter((p) => p.start_s != null).map((p) => [p.key, p.start_s])) : null;
  const seen = x && athleteId ? notice(getReviews(), athleteId, at, clipId, slowOf(x)) : null;
  const set = (k, v) => { x[k] = v; edited(); };
  const ar = vid.current?.videoWidth ? vid.current.videoWidth / vid.current.videoHeight : null;
  const form = x && ar ? formOf({ phases: x.phases, points: x.points, fps: fps.current, ar, slow: slowOf(x), view: x.camera_angle }) : null;
  // the standard tracker lost the arms round this arrow, or never saw the hands come apart: the sharper one often does better
  const weak = !!x && !busy && at?.release != null && x.engine === "mediapipe" && x.camera_angle !== "close" && (!armSeen(at.release * fps.current) || (x.camera_angle === "side" && at.draw == null));
  // Where a phase's time comes from, or why there is none. Two trackers agree on the release to a frame or two; on the
  // draw, anchor and hold they can be a second apart, so those are called estimates.
  const tagOf = (p) => (p.start_s != null ? (!fromTracked(p) ? l.checkTag : ["release", "follow"].includes(p.key) ? l.measuredTag : l.guessTag) : ["stance", "hook", "raise"].includes(p.key) ? l.byHandTag : x.camera_angle === "side" ? l.unseenTag : l.sideTag);
  const sharper = <button className="lb-b y wide" onClick={() => findPhases("rtm")}>{l.trySharper}</button>;
  const others = form && athleteId ? arrowsOf(getReviews(), athleteId).filter((a) => a.id !== clipId && a.engine === (x.engine || "")) : [];
  const drills = [...new Set(getExercises().filter((e) => !e.athleteId || e.athleteId === athleteId).map((e) => e.name))];
  // Leaving this screen drops an edit still waiting for its save, so keep everything first.
  // A save that failed holds the coach here once, so it is seen; a second tap leaves all the same.
  const leave = async (then) => {
    if (leaving.current) return; // a double tap leaves once
    leaving.current = true;
    clearTimeout(saveTimer.current); saveTimer.current = 0;
    const kept = await keep(), warned = held.current;
    held.current = !kept; leaving.current = false;
    if (kept || warned) then();
  };
  const back = () => (unsaved.current || leaving.current ? leave(onBack) : onBack()); // a clip only looked at gets no review
  const openCompare = () => leave(() => setPicking(true));
  // One picture for the archer: full draw, release and follow-through with the body drawn on, the numbers, note and drill.
  const makeSheet = () => {
    if (at?.release == null) { say(tr.form.sheetNeeds); return; }
    vid.current.pause(); setBusy("export"); setMsg(tr.form.sheetMaking);
    let off = false;
    stopRun.current = () => { off = true; };
    drawSheet().then((blob) => { if (off) { say(l.stopped); return; } setSnap({ blob, url: URL.createObjectURL(blob), at: at.release, sheet: true }); setMsg(""); })
      .catch((e) => { say(tr.form.sheetFail); import("../errors.js").then((m) => m.recordError(e, "sheet")).catch(() => {}); })
      .then(() => { stopRun.current = null; setBusy(null); });
  };
  const drawSheet = async () => {
    const v = vid.current, life = slowOf(x), rel = at.release;
    const f0 = Math.round(rel * fps.current), near = POINTS.map((p) => ptAt(shown(x), p.k, f0, gap())).filter((q, i) => q && !/knee|ankle/.test(POINTS[i].k));
    const box = cropRound(near, ar), wanted = [[-0.3, tr.form.full], [0, l.phases.release], [0.3, l.phases.follow]].map(([d, label]) => ({ t: Math.max(0, Math.min(v.duration - 0.05, rel + d * life)), label })), frames = [];
    await grab(url, wanted.map((q) => q.t), (pic) => {
      const c = document.createElement("canvas"), W = pic.videoWidth, H = pic.videoHeight, cw = box.shape > 1 ? 984 : 480, ch = Math.round(cw / box.shape), k = cw / (box.w * W);
      c.width = cw; c.height = ch;
      const g = c.getContext("2d");
      g.drawImage(pic, box.x * W, box.y * H, box.w * W, box.h * H, 0, 0, cw, ch);
      g.translate(-box.x * W * k, -box.y * H * k); drawScene(g, W * k, H * k, cw / 330, Math.round(wanted[frames.length].t * fps.current), false);
      frames.push({ canvas: c, label: wanted[frames.length].label });
    });
    const rows = form ? MEASURES.filter((m) => form[m.key] != null).map((m) => { const c = check(m.key, form[m.key], others, athlete?.formRanges?.[m.key]); return { name: tr.form.names[m.key], value: figure(m.key, form[m.key], tr.form), tag: c && c.at !== "in" ? tr.form[c.at] : "", off: !!c && c.at !== "in" }; }) : [];
    const faults = x.faults.map((t) => tr.quick.faults[FAULTS.indexOf(t)] || t).join(lang === "ar" ? "، " : ", ");
    return shotSheet({ lang, title: tr.form.sheetTitle, name: athlete?.name || l.archer, frames, rows,
      line: [new Date(x.date + "T12:00").toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "long", year: "numeric" }), shot && fill(l.endArrow, { end: shot.end, n: shot.arrow }), x.verdict === "good" && l.good].filter(Boolean).join(" · "),
      parts: [{ title: l.faults, text: faults }, { title: tr.form.noteTitle, text: x.notes }, { title: tr.form.drill, text: x.drill }], foot: rows.length ? tr.form.note : "" });
  };

  const notes = x && (
    <div className="lb-notes">
      <ShotPanel phases={x.phases} points={x.points} fps={fps.current} slow={slowOf(x)} ar={vid.current.videoWidth / vid.current.videoHeight} view={x.camera_angle}
        src={url} video={vid.current} onSeek={(t) => { vid.current.pause(); vid.current.currentTime = Math.max(0, Math.min(vid.current.duration, t)); }}
        onTrack={() => aiTrack()} tracking={busy ? msg || l.working : null} l={l} />
      <FormPanel form={form} others={others} ranges={athlete?.formRanges} view={x.camera_angle} tracked={hasPoints} released={at?.release != null && !unsureRelease(x.phases)} busy={busy ? msg || l.working : null} onTrack={() => aiTrack()} onSharper={weak ? () => findPhases("rtm") : null}
        onAll={athleteId ? () => leave(onForm) : null} l={l} fm={tr.form} />
      {slowOf(x) === 1 && at?.release - at?.anchor > 10 && at.anchor != null && <p className="lb-hint" role="status">{l.slowAsk}</p>}
      <h3>{l.phasesTitle}</h3>
      <ol className="lb-phases">
        {x.phases.map((p, i) => (
          <li key={p.key}><button className={i === selPhase ? "on" : ""} onClick={() => { setSelPhase(i); if (p.start_s != null) { vid.current.pause(); vid.current.currentTime = p.start_s; } }}>
            <i style={{ background: PHASES[i].c }} /><span>{l.phases[p.key]}{i === selPhase && p.start_s == null ? ` · ${l.nextToMark}` : ""}{(p.source === "auto" || (x.hints.suggested && p.start_s == null)) && <em>{tagOf(p)}</em>}</span>
            <b>{p.start_s == null ? "—" : fill(l.sec, { n: p.start_s.toFixed(2) })}</b>
          </button></li>
        ))}
      </ol>
      <h3>{l.verdict}</h3>
      <div className="lb-chips">
        {["good", "fault"].map((k) => <button key={k} className={x.verdict === k ? "on" : ""} aria-pressed={x.verdict === k} onClick={() => set("verdict", x.verdict === k ? null : k)}>{l[k]}</button>)}
      </div>
      <h3>{l.faults}</h3>
      <div className="lb-chips">
        {FAULTS.map((t, i) => { const on = x.faults.includes(t); return <button key={t} className={on ? "on" : ""} aria-pressed={on} onClick={() => { x.faults = on ? x.faults.filter((y) => y !== t) : [...x.faults, t]; if (x.faults.length) x.verdict = "fault"; else if (x.verdict === "fault") x.verdict = null; edited(); }}>{tr.quick.faults[i] || t}</button>; })}
      </div>
      <label className="lb-field">{fill(l.noteTo, { name: athlete?.name?.split(" ")[0] || l.archer })}
        <textarea rows={3} value={x.notes} placeholder={l.notesPh} onChange={(e) => set("notes", e.target.value)} />
      </label>
      <label className="lb-field">{tr.form.drill}
        <input list="lb-drills" value={x.drill || ""} placeholder={tr.form.drillPh} onChange={(e) => set("drill", e.target.value)} />
        <datalist id="lb-drills">{drills.map((d) => <option key={d} value={d} />)}</datalist>
      </label>
      <button className="lb-b y" onClick={makeSheet} disabled={!!busy}>{tr.form.sheet}</button>
      <VoiceNotes tr={tr} clipId={clipId} athleteId={athleteId} />
      <label className="lb-field">{l.arrowLink}
        <select value={shot ? keyOf(shot) : ""} onChange={(e) => { const a = choices.find((c) => keyOf(c) === e.target.value); if (a) x.shot = { session_id: a.session_id, end: a.end, arrow: a.arrow, score: a.score }; else delete x.shot; edited(); }}>
          <option value="">{l.noArrow}</option>
          {shot && !choices.some((a) => keyOf(a) === keyOf(shot)) && <option value={keyOf(shot)}>{fill(l.endArrow, { end: shot.end, n: shot.arrow })}</option>}
          {choices.map((a) => <option key={keyOf(a)} value={keyOf(a)}>{a.date} · {fill(l.endArrow, { end: a.end, n: a.arrow })} ({a.score})</option>)}
        </select>
      </label>
      <p className="lb-kept">{l.kept}</p>
    </div>
  );

  return (
    <div className={`lb ${sheet.at === "closed" ? "" : `sheet-open sheet-${sheet.at}`}`}>
      <header className="lb-hd">
        <button className="lb-back" onClick={back}><Icon name="prev" size={20} />{l.back}</button>
        <span className="lb-title">{athlete?.name || ""}{shot ? ` · ${fill(l.endArrow, { end: shot.end, n: shot.arrow })}` : ""}</span>
        <button className="lb-link lb-cmp" onClick={openCompare} disabled={!ready}>{tr.cmp.open}</button>
        <button className="lb-link" onClick={sheet.open} aria-expanded={sheet.at !== "closed"}>{l.notesBtn}</button>
      </header>
      <div className="lb-body">
        <div className="lb-main">
          <div className="lb-viewer" ref={viewer} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <div className="lb-stage" ref={stage}>
              {url && <video ref={vid} src={url} playsInline muted preload="auto" onLoadedMetadata={onMeta} onError={() => setErr(l.wontPlay)} />}
              <canvas ref={cv} />
            </div>
            <canvas className="lb-loupe" ref={loupe} width={LOUPE} height={LOUPE} hidden />
            <span className="lb-hud" ref={hud} aria-live="off" />
            <span className="lb-wrist" ref={wristLbl} hidden />
            <button className="lb-zoom" ref={zoomLbl} hidden onClick={resetZoom} aria-label={l.zoomReset} />
            {!ready && !err && <span className="lb-loading">{l.loading}</span>}
            {msg && !busy && <span className="lb-msg" role="status">{msg}</span>}
          </div>
          <div className="lb-tl" ref={tlBox} dir="ltr" onPointerDown={tlDown} onPointerMove={tlMove} onPointerUp={tlUp} onPointerCancel={tlUp} aria-label={l.timeline}>
            <canvas ref={tlc} />
            <i className="lb-head" ref={head} />
          </div>

          <div className="lb-tray" key={tray}>
            {busy ? <>
              <span className="lb-busy">{msg || l.working}</span>
              <button className="lb-b y" onClick={() => stopRun.current?.()}>{l.stop}</button>
            </> : ask ? <>
              <p className="lb-hint" role="status">{ask.guess ? fill(l.viewGuess, { v: l.views[ask.guess] }) : l.viewPick}</p>
              {VIEWS.map((k) => <button key={k} className={`lb-b ${ask.guess === k ? "y" : ""}`} onClick={() => setView(k)}>{l.views[k]}</button>)}
            </> : <>
              {tray === "play" && <>
                {ready && x.phases.every((p) => p.start_s == null) && <button className="lb-b y lb-find" onClick={() => findPhases()}>{l.findShot}</button>}
                {ready && x.phases.some((p) => p.start_s != null) && <div className="lb-jump" ref={chips} role="group" aria-label={l.jump}>{x.phases.map((p, i) => p.start_s != null && <button key={p.key} data-i={i} onClick={() => { const v = vid.current; v.pause(); v.currentTime = p.start_s + 1e-4; }}><i style={{ background: PHASES[i].c }} />{l.phases[p.key]}</button>)}</div>}
                {missed && x.phases[6].start_s == null && sharper}
                <button className="lb-b ico" onClick={() => step(-1)} aria-label={l.stepBack} disabled={!ready}><Icon name="prev" size={20} /></button>
                <button className="lb-b y wide" onClick={toggle} disabled={!ready}>{playing ? l.pause : l.play}</button>
                <button className="lb-b ico" onClick={() => step(1)} aria-label={l.stepFwd} disabled={!ready}><Icon name="next" size={20} /></button>
                <span className="lb-seg">{[0.125, 0.25, 0.5, 1].map((r) => <button key={r} className={rate === r ? "on" : ""} aria-pressed={rate === r} onClick={() => setSpeed(r)}>{{ 0.125: "⅛×", 0.25: "¼×", 0.5: "½×", 1: "1×" }[r]}</button>)}</span>
              </>}
              {tray === "phases" && <>
                {x?.arrows && <div className="lb-seg" role="group" aria-label={l.arrowsLabel}>{x.arrows.map((_, i) => <button key={i} className={i === x.arrow_i ? "on" : ""} aria-pressed={i === x.arrow_i} onClick={() => showArrow(i)}>{fill(l.arrowN, { n: i + 1 })}</button>)}</div>}
                <button className="lb-b y wide" onClick={mark} disabled={!ready}>{fill(l.markNext, { phase: nextPhase })}</button>
                <button className="lb-b" onClick={() => findPhases()} disabled={!ready}>{l.findPhases}</button>
                {missed && x.phases[6].start_s == null && sharper}
                {x?.phases.some((p) => p.source === "auto") && <button className="lb-b" onClick={confirmMarks}>{l.confirm}</button>}
                <button className="lb-b" onClick={undoMark} disabled={!marks.current.length}>{l.undo}</button>
              </>}
              {tray === "points" && <>
                <label className="lb-pick"><span>{l.nextPoint}</span>
                  <select className="lb-next" value={selPt} onChange={(e) => { setSelPt(+e.target.value); showPath(path, +e.target.value); }}>{POINTS.map((p, i) => <option key={p.k} value={i}>{l.pts[p.k]}{x && shown(x)[p.k]?.[f] ? " ●" : ""}</option>)}</select>
                </label>
                <button className={`lb-b ${path ? "y" : ""}`} aria-pressed={path} onClick={() => showPath(!path, selPt)} disabled={!ready}>{l.path}</button>
                <button className="lb-b" onClick={followPoints} disabled={!ready}>{l.follow}</button>
                <button className="lb-b" onClick={() => aiTrack()} disabled={!ready}>{l.ai}</button>
                {weak && <><p className="lb-hint" role="status">{l.weakArm}</p>{sharper}</>}
                <p className="lb-hint">{l.gestures}</p>
              </>}
              {tray === "draw" && <>
                <span className="lb-tools" role="toolbar" aria-label={l.tools}>{TOOLS.map(([t, icon]) => <button key={t} className={tool === t ? "on" : ""} aria-pressed={tool === t} aria-label={l[t]} title={l[t]} onClick={() => { angleDraft.current = null; setTool(t); }}>{icon}</button>)}</span>
                <span className="lb-colors">{COLORS.map((c) => <button key={c} className={color === c ? "on" : ""} style={{ background: c }} aria-label={l.colour} aria-pressed={color === c} onClick={() => setColor(c)} />)}</span>
                <button className="lb-b" disabled={!x?.drawings.length} onClick={() => { x.drawings = x.drawings.slice(0, -1); edited(); }}>{l.undo}</button>
                <p className="lb-hint">{["angle", "level", "plumb"].includes(tool) ? l.hints[tool] : l.drawGestures}</p>
              </>}
              {tray === "more" && <>
                <button className="lb-b y" onClick={makeSheet} disabled={!ready}>{tr.form.sheet}</button>
                <button className="lb-b" onClick={snapshot} disabled={!ready}>{l.snapshot}</button>
                <button className="lb-b" onClick={() => makeVideo(false)} disabled={!ready}>{l.exportVideo}</button>
                <button className="lb-b" onClick={() => makeVideo(true)} disabled={!ready || !hasPoints}>{l.exportSkeleton}</button>
                {ready && !hasPoints && <p className="lb-hint">{l.exportNeedsPoints}</p>}
                <button className="lb-b" onClick={() => x && download(new Blob([JSON.stringify(x, null, 2)], { type: "application/json" }), `${base}.labels.json`)} disabled={!ready}>{l.downloadLabels}</button>
                <label className="lb-pick"><span>{l.engine}</span>
                  <select value={engine} onChange={(e) => setEngine(e.target.value)}><option value="mediapipe">{l.engines.mediapipe}</option><option value="fast">{l.engines.fast}</option><option value="rtm">{l.engines.rtm}</option></select>
                </label>
                <label className="lb-pick"><span>{l.viewLabel}</span>
                  <select value={x?.camera_angle || ""} onChange={(e) => setView(e.target.value)}><option value="">{l.viewUnset}</option>{VIEWS.map((k) => <option key={k} value={k}>{l.views[k]}</option>)}</select>
                </label>
                <label className="lb-pick"><span>{l.slowLabel}</span>
                  <select value={x ? slowOf(x) : 1} onChange={(e) => { const k = +e.target.value; x.capture_fps = k > 1 ? fps.current * k : null; refine(); edited(); }}>{[1, 2, 4, 8].map((k) => <option key={k} value={k}>{k === 1 ? l.slowOff : fill(l.slowBy, { n: k })}</option>)}</select>
                </label>
                <label className="lb-pick"><span>{l.startsAt}</span>
                  <select value={start} onChange={(e) => { setStartS(e.target.value); setStart(clipId, e.target.value); }}>{STARTS.map((k) => <option key={k} value={k}>{l.starts[k]}</option>)}</select>
                </label>
                {seen && seen.n >= 3 && <div className="lb-seen">
                  <b>{fill(l.notices, { n: seen.faults.length + seen.similar.length })}</b>
                  {seen.hold != null && seen.usualHold != null && <p>{fill(l.holdVs, { now: seen.hold.toFixed(2), usual: seen.usualHold.toFixed(2) })}</p>}
                  {seen.faults.map((q) => <p key={q.fault}>{fill(l.faultHint, { fault: tr.quick.faults[FAULTS.indexOf(q.fault)] || q.fault, times: q.times, of: q.of })}</p>)}
                  {!seen.faults.length && !seen.similar.length && <p>{l.nothing}</p>}
                </div>}
              </>}
            </>}
          </div>
          <nav className="lb-dock" aria-label={l.tools}>
            {DOCK.map(([k, icon]) => <button key={k} className={tray === k ? "on" : ""} aria-pressed={tray === k} onClick={() => { angleDraft.current = null; dropAsk(); setTray(k); paint(); }}>{icon}<span>{l.dock[k]}</span></button>)}
          </nav>
        </div>
        <aside className="lb-side" ref={sheet.ref} aria-label={l.notesBtn}>
          <button type="button" className="lb-grip" onClick={sheet.grow} aria-label={l.notesSize} aria-expanded={sheet.at === "full"} />
          {notes}
        </aside>
      </div>
      {picking && <ComparePick tr={tr} lang={lang} clipId={clipId} athleteId={athleteId} onClosed={() => setPicking(false)} onPick={(id) => onCompare(clipId, id)} onOpenClip={onOpenClip} />}
      {out && (
        <div className="lb-snap" role="dialog" aria-label={l.videoReady}>
          <video src={out.url} controls playsInline />
          {out.noSound && <p role="status">{l.exportNoSound}</p>}
          <div className="lb-row">
            <button className="lb-b y" onClick={() => saveOut(out.blob, out.name, "video/mp4")}>{l.saveVideo}</button>
            <button className="lb-b" onClick={closeSheet}>{l.close}</button>
          </div>
        </div>
      )}
      {snap && (
        <div className="lb-snap" role="dialog" aria-label={snap.sheet ? tr.form.sheet : l.snapshot}>
          <img src={snap.url} alt="" />
          <div className="lb-row">
            <button className="lb-b y" onClick={() => (snap.sheet ? saveOut(snap.blob, `${base}_sheet.jpg`, "image/jpeg") : download(snap.blob, `${base}_${snap.at.toFixed(2)}s.jpg`))}>{snap.sheet ? tr.form.share : l.download}</button>
            <button className="lb-b" onClick={snapToReport} disabled={!athleteId}>{l.toReport}</button>
            <button className="lb-b" onClick={closeSheet}>{l.close}</button>
          </div>
        </div>
      )}
    </div>
  );
}
