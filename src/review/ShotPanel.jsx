import { fromTracked } from "./labels.js";
import { useEffect, useRef, useState } from "react";
import { fill } from "../fill.js";
import { timings, jointSeries } from "./series.js";

const STRIP = [-0.2, -0.1, 0, 0.1, 0.3]; // real seconds either side of the release
const W = 300, H = 72, PAD = 8;

// The pictures round the release, read from a hidden copy of the clip so the one on screen doesn't jump.
function Filmstrip({ src, at, slow, l, onSeek, seen }) {
  const [shots, setShots] = useState([]);
  useEffect(() => {
    if (!seen || at == null) return;
    let alive = true;
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = src;
    (async () => {
      await new Promise((res, rej) => { v.addEventListener("loadeddata", res, { once: true }); v.addEventListener("error", rej, { once: true }); });
      const c = document.createElement("canvas");
      c.height = 160; c.width = Math.round((160 * v.videoWidth) / v.videoHeight);
      const out = [];
      for (const d of STRIP) {
        const t = at + d * slow;
        if (!alive || t < 0 || t > v.duration) continue;
        // a seek that never answers must not hang the rest
        await new Promise((res) => { const done = () => { clearTimeout(wait); v.removeEventListener("seeked", done); res(); }; const wait = setTimeout(done, 1500); v.addEventListener("seeked", done); v.currentTime = t + 0.001; });
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        out.push({ d, t, url: c.toDataURL("image/jpeg", 0.8) });
        if (alive) setShots([...out]);
      }
    })().catch(() => {}); // a clip that can't be read again just has no strip
    return () => { alive = false; v.removeAttribute("src"); v.load(); };
  }, [src, at, slow, seen]);
  const strip = useRef(null);
  // wide pictures don't all fit: open on the release
  useEffect(() => {
    const s = strip.current, b = s?.querySelector("[data-rel]");
    if (!b) return;
    const a = s.getBoundingClientRect(), r = b.getBoundingClientRect();
    s.scrollLeft += r.left + r.width / 2 - (a.left + a.width / 2);
  }, [shots.length]);
  if (at == null || !shots.length) return null;
  return (
    <>
      <h3>{l.strip}</h3>
      <div className="lb-strip" dir="ltr" ref={strip}>
        {shots.map((s) => (
          <button key={s.d} data-rel={s.d === 0 ? "" : undefined} onClick={() => onSeek(s.t)}>
            <img src={s.url} alt="" />
            <span>{s.d === 0 ? l.phases.release : fill(l.sec, { n: `${s.d > 0 ? "+" : ""}${s.d}` })}</span>
          </button>
        ))}
      </div>
    </>
  );
}

// One joint angle through the shot. Press or slide to move the clip; the line follows the clip.
function Chart({ title, values, from, fps, video, marks, onSeek, l }) {
  const cursor = useRef(null), read = useRef(null), box = useRef(null), down = useRef(false);
  const have = values.filter((v) => v != null);
  const lo = Math.min(...have), hi = Math.max(...have), mid = (lo + hi) / 2, half = Math.max(10, (hi - lo) / 2); // never magnify jitter
  const x = (i) => PAD + (i / Math.max(1, values.length - 1)) * (W - 2 * PAD);
  const y = (v) => H / 2 - ((v - mid) / half) * (H / 2 - PAD);
  let d = "", pen = false;
  values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
  useEffect(() => {
    if (!video) return;
    const show = () => {
      const i = Math.round(video.currentTime * fps) - from, v = values[i];
      cursor.current?.setAttribute("transform", `translate(${x(Math.max(0, Math.min(values.length - 1, i)))} 0)`);
      if (read.current) read.current.textContent = v == null ? "—" : `${Math.round(v)}°`;
    };
    show();
    video.addEventListener("timeupdate", show); video.addEventListener("seeked", show);
    return () => { video.removeEventListener("timeupdate", show); video.removeEventListener("seeked", show); };
  });
  const seek = (e) => {
    const r = box.current.getBoundingClientRect(), u = Math.max(0, Math.min(1, (((e.clientX - r.left) / r.width) * W - PAD) / (W - 2 * PAD)));
    onSeek((from + Math.round(u * (values.length - 1))) / fps);
  };
  const step = (e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k && video) { e.preventDefault(); onSeek(video.currentTime + k / fps); } };
  if (have.length < 2) return null;
  return (
    <figure className="lb-chart">
      <figcaption><span>{title}</span><b ref={read} dir="ltr">—</b></figcaption>
      <svg ref={box} dir="ltr" viewBox={`0 0 ${W} ${H}`} role="slider" tabIndex={0} aria-label={`${title}. ${fill(l.range, { a: Math.round(lo), b: Math.round(hi) })}`}
        aria-valuemin={Math.round(lo)} aria-valuemax={Math.round(hi)} aria-valuenow={Math.round(mid)} onKeyDown={step}
        onPointerDown={(e) => { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); seek(e); }}
        onPointerMove={(e) => down.current && seek(e)} onPointerUp={() => { down.current = false; }} onPointerCancel={() => { down.current = false; }}>
        {marks.map((m) => m.i >= 0 && m.i < values.length && <line key={m.key} className={m.key === "release" ? "rel" : "mark"} x1={x(m.i)} x2={x(m.i)} y1="0" y2={H} />)}
        <path d={d} />
        <line ref={cursor} className="now" x1="0" x2="0" y1="0" y2={H} />
      </svg>
      <span className="lb-chart-range" dir="ltr">{Math.round(lo)}° – {Math.round(hi)}°</span>
    </figure>
  );
}

// This shot at a glance: its times, the release frame by frame, and how the arms moved.
export default function ShotPanel({ phases, points, fps, slow, ar, view, src, video, onSeek, onTrack, tracking, l }) {
  const node = useRef(null);
  const [seen, setSeen] = useState(false); // nothing is read from the clip until the panel is on screen
  useEffect(() => {
    if (!node.current || !("IntersectionObserver" in window)) { setSeen(true); return; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setSeen(true); io.disconnect(); } });
    io.observe(node.current);
    return () => io.disconnect();
  }, []);
  const at = Object.fromEntries(phases.map((p) => [p.key, p]));
  const release = at.release?.start_s ?? null, t = timings(phases, slow);
  const guessed = (a, b) => [a, b].some((k) => at[k]?.source === "auto");
  const tiles = [["draw", t.draw, guessed("draw", "anchor")], ["hold", t.hold, guessed("anchor", "release")], ["total", t.total, guessed("draw", "release")]];
  // a time held back because only motion placed its marks: say what would earn it
  const held = release != null && (t.draw == null || t.hold == null) && ["draw", "anchor"].some((k) => at[k]?.source === "auto" && !fromTracked(at[k]));
  // from just before the draw to just after the release: the arms hanging at rest would squash the part that matters
  const rate = fps * slow, rel = at.release?.start_frame ?? null, drawn = at.draw?.start_frame ?? (rel == null ? null : rel - 2 * rate);
  const from = rel == null ? null : Math.max(0, Math.round(Math.min(drawn, rel - rate) - 0.3 * rate)), to = rel == null ? null : Math.round(rel + 0.4 * rate);
  const series = from != null && to > from && view !== "close" && view !== "line" ? jointSeries(points, fps, ar, from, to) : null;
  const charted = series && [series.bow, series.elbow].some((s) => s.filter((v) => v != null).length > 1);
  const marks = ["draw", "anchor", "release"].map((key) => ({ key, i: (at[key]?.start_frame ?? -1e9) - (from || 0) }));
  return (
    <div ref={node}>
      <h3>{l.shot}</h3>
      <dl className="lb-tiles">
        {tiles.map(([k, v, g]) => <div key={k}><dt>{l.times[k]}</dt><dd><bdi dir="ltr">{v == null ? "—" : fill(l.sec, { n: v.toFixed(2) })}</bdi></dd>{v != null && g && <small>{l.guessTag}</small>}</div>)}
      </dl>
      {held && (
        <>
          <p className="lb-hint" role="status">{tracking || l.timesNeed}</p>
          {tracking == null && view !== "close" && view !== "line" && !Object.keys(points.draw_wrist || {}).length && <button className="lb-b y" onClick={onTrack}>{l.ai}</button>}
        </>
      )}
      <Filmstrip src={src} at={release} slow={slow} l={l} onSeek={onSeek} seen={seen} />
      {/* folded away until asked for: the verdict and faults below are what a coach comes here for */}
      <details className="lb-arms">
      <summary>{l.angles}</summary>
      {charted ? (
        <>
          <Chart title={l.bowArm} values={series.bow} from={from} fps={fps} video={video} marks={marks} onSeek={onSeek} l={l} />
          <Chart title={l.elbowHeight} values={series.elbow} from={from} fps={fps} video={video} marks={marks} onSeek={onSeek} l={l} />
          <p className="lb-hint">{l.anglesNote}</p>
        </>
      ) : view === "close" || view === "line" ? <p className="lb-hint">{l.anglesView}</p> : (
        <>
          <p className="lb-hint" role="status">{tracking || l.anglesNeed}</p>
          {tracking == null && <button className="lb-b y" onClick={onTrack}>{l.ai}</button>}
        </>
      )}
      </details>
    </div>
  );
}
