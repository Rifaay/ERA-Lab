import { useEffect, useRef, useState } from "react";
import { putClip, deleteClip, listVoice } from "../clipStore";
import { uid } from "../storage";
import { useBackLayer } from "../Sheet";
import { recordError } from "../errors";
import { fill } from "../fill.js";

const LONGEST_S = 120; // a voice note is a remark; this also bounds what one tap can put in storage

// The coach's spoken notes on one clip. They stay on this device with the clip: never synced, never in a backup,
// and deleted with the clip or the archer. Back stops a recording and keeps it.
export default function VoiceNotes({ tr, clipId, athleteId }) {
  const v = tr.lab.voice;
  const [notes, setNotes] = useState([]); // [{ id, url, durationS }]
  const [recording, setRecording] = useState(false);
  const [msg, setMsg] = useState("");
  const [tick, setTick] = useState(0); // a note was added or removed
  const rec = useRef(null), alive = useRef(true), asking = useRef(false);

  useEffect(() => {
    let on = true, urls = [];
    listVoice(clipId).then((all) => {
      if (!on) return;
      urls = all.map((n) => URL.createObjectURL(n.blob));
      setNotes(all.map((n, i) => ({ id: n.id, url: urls[i], durationS: n.durationS })));
    }).catch(() => {});
    return () => { on = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [clipId, tick]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; rec.current?.stop(); }; }, []);

  const stop = () => rec.current?.stop();
  useBackLayer(recording ? "voice" : null, stop);

  const start = async () => {
    if (asking.current || recording) return;
    asking.current = true; setMsg("");
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { setMsg(e.name === "NotAllowedError" ? v.denied : v.failed); asking.current = false; return; }
    asking.current = false;
    const off = () => stream.getTracks().forEach((t) => t.stop());
    if (!alive.current) { off(); return; }
    try {
      const mime = ["audio/mp4", "audio/webm"].find((m) => MediaRecorder.isTypeSupported(m));
      const m = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
      const parts = [], from = Date.now(), limit = setTimeout(() => m.state === "recording" && m.stop(), LONGEST_S * 1000);
      m.ondataavailable = (e) => e.data.size && parts.push(e.data);
      m.onstop = async () => {
        clearTimeout(limit); off(); rec.current = null;
        if (history.state?.layer === "voice") history.back(); // stopped by the button: give the Back step up
        if (alive.current) setRecording(false);
        const blob = new Blob(parts, { type: m.mimeType || mime });
        if (!blob.size) return;
        try {
          await putClip({ id: "voice-" + uid(), kind: "voice", athleteId: athleteId || "", clipId, blob, mime: blob.type, size: blob.size, durationS: (Date.now() - from) / 1000, takenAt: from });
          if (alive.current) setTick((n) => n + 1);
        } catch (e) { recordError(e, "voice"); if (alive.current) setMsg(v.full); }
      };
      m.start(1000); rec.current = m; setRecording(true);
    } catch (e) { off(); recordError(e, "voice"); setMsg(v.failed); }
  };
  const remove = async (id) => { if (window.confirm(v.confirm)) { await deleteClip(id); setTick((n) => n + 1); } };

  return (
    <div className="lb-voice">
      <b>{v.title}</b>
      {notes.map((n) => (
        <div key={n.id}>
          <audio controls preload="metadata" src={n.url} aria-label={fill(v.note, { s: Math.round(n.durationS) })} />
          <button className="lb-b" onClick={() => remove(n.id)}>{v.delete}</button>
        </div>
      ))}
      <button className={`lb-b ${recording ? "y" : ""}`} aria-pressed={recording} onClick={recording ? stop : start}>{recording ? v.stop : v.record}</button>
      {msg && <p role="alert">{msg}</p>}
      <p className="lb-hint">{v.kept}</p>
    </div>
  );
}
