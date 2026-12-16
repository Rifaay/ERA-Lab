import { points } from "../match";
import { MatchResult } from "../MatchViews";
import FaceRings from "../FaceRings";
import { placeAt, shotCount, shotIn } from "../range";
import { TuningVerdict } from "../TuningViews";
import { useEffect, useRef, useState } from "react";
import { getAthletes, getSessions, deleteSession } from "../storage";
import { signedIn, configured } from "../sync";
import { linkOf, isExpired, isLinked, canInvite, createInvite, unlink, refreshInvites, liveOf, finishedOf, pullArchers, inviteUrl, whatsappUrl, mailUrl, watching, endArcherSession, removeArcherSession } from "../archer";
import { qrImage } from "../qr";
import { summary, scoreValue } from "../range";
import EndStrip from "../EndStrip";
import EndVideo from "../EndVideo";
import SessionOverview, { PdfButton } from "../SessionOverview";
import Icon from "../icons";
import ChatSheet from "../ChatSheet";
import useChat from "../useChat";
import useWide from "../useWide";
import { FindPeople, SentRequest } from "../PeopleViews";
import { requestLink, problem } from "../people";

// A score that changes counts up to its new value (300 ms) instead of jumping; under "reduce motion" it just changes.
const still = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function CountUp({ value }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || still()) return;
    let raf, t0;
    const step = (t) => { t0 ??= t; const p = Math.min(1, (t - t0) / 300); setShown(Math.round(start + (value - start) * (1 - (1 - p) ** 3))); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return still() ? value : shown;
}

function Face({ s: all }) {
  const s = placeAt(all); // the distance and face being shot now
  const ends = s.ends, last = ends.length - 1;
  return (
    <svg className="live-face" viewBox="-104 -104 208 208" aria-hidden="true">
      <FaceRings face={s.context.face} />
      {ends.flatMap((e, k) => e.arrows.filter((a) => a.x != null).map((a) => (
        <circle key={`${k}-${a.arrow}`} className={k === last ? "live-new" : undefined} cx={a.x * 100} cy={-a.y * 100} r={k === last ? 5 : 3.2} {...(a.kind === "bare" ? BARE_DOT : { fill: k === last ? "#00e0c6" : "#fff", fillOpacity: k === last ? 1 : 0.55, stroke: "#000", strokeWidth: k === last ? 1.4 : 0.7 })} />
      )))}
    </svg>
  );
}

const ago = (ms, l) => { const sec = Math.max(0, Math.round((Date.now() - ms) / 1000)); return sec < 60 ? l.secAgo.replace("{n}", sec) : l.minAgo.replace("{n}", Math.round(sec / 60)); };

const BARE_DOT = { fill: "#fff", fillOpacity: 0.2, stroke: "#e0007a", strokeWidth: 2.2 }; // a bare shaft: a ring, not a dot
const endTotal = (e) => e.arrows.reduce((t, a) => t + scoreValue(a.score), 0);

// Coach → Range → Live: every linked archer who is shooting right now, refreshed every few seconds, as small cards
// so many archers fit on one screen. Tapping a card opens that archer's target, every end, and the video links.
export default function LiveBoard({ tr, lang, onCopied, onPlot }) {
  const l = tr.live;
  const split = useWide(1280); // board, the archer opened and their chat side by side
  const [rows, setRows] = useState([]);
  const [state, setState] = useState("loading"); // loading | ok | offline
  const [open, setOpen] = useState(null); // session_id of the card opened
  const [, setNow] = useState(0);
  const on = configured && signedIn();

  useEffect(() => {
    if (!on) return;
    let live = true, busy = false, told = 0;
    const pull = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      if (Date.now() - told > 15000) { told = Date.now(); watching().catch(() => {}); } // the archers' apps show "coach is watching"
      try { const r = await pullArchers(); if (live) { setRows(r.rows); setState("ok"); if (r.copied) onCopied?.(r.copied); } }
      catch { if (live) setState("offline"); }
      busy = false;
    };
    pull();
    const t = setInterval(pull, 5000), tick = setInterval(() => setNow((n) => n + 1), 1000);
    document.addEventListener("visibilitychange", pull);
    return () => { live = false; clearInterval(t); clearInterval(tick); document.removeEventListener("visibilitychange", pull); };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps

  // Range home: plotting for an archer comes first, then who is shooting on their own phone.
  const plot = <button className="btn-primary wide-btn range-plot" onClick={onPlot}><Icon name="target" size={22} />{l.plot}</button>;
  if (!on) return (
    <div className="screen">
      <div className="live-home">
        <h2>{l.home}</h2>
        {plot}
        <h3 className="live-sub">{l.title}</h3>
        <div className="card"><p>{configured ? l.signIn : l.noCloud}</p></div>
      </div>
    </div>
  );
  const athletes = getAthletes(), linked = athletes.filter((a) => isLinked(a.id)), shooting = liveOf(rows, athletes), finished = finishedOf(rows, athletes);
  const opened = [...shooting, ...finished].find((x) => x.session.session_id === open);
  const gone = (id) => { setRows((rs) => rs.filter((r) => r.session_id !== id)); setOpen(null); };
  const detail = opened && <LiveDetail key={open} tr={tr} lang={lang} item={opened} live={!opened.session.end_ms} split={split} onBack={() => setOpen(null)} onGone={gone} />;
  if (opened && !split) return detail;

  const mini = ({ athlete, session: s, updated }) => {
    const sum = summary(s), cur = s.ends[s.ends.length - 1], done = !!s.end_ms;
    return (
      <button key={s.session_id} type="button" className={`card live-mini ${done ? "done" : ""} ${s.session_id === open ? "current" : ""}`} onClick={() => setOpen(s.session_id)} aria-label={`${athlete.name}: ${sum.total} / ${sum.outOf}`}>
        <span className="live-mini-head"><b>{athlete.name}</b>{!done && <span className="live-dot" />}</span>
        <span className="live-mini-total" dir="ltr"><CountUp value={sum.total} /><small> / {sum.outOf}</small></span>
        <span className="muted">{done ? l.finishedAt.replace("{t}", new Date(s.end_ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })) : `${l.end.replace("{n}", cur.end)}${cur.warmup ? ` · ${tr.range.warm}` : ""} · ${ago(updated, l)}`}</span>
        {s.tuning && <span className="tn-tag">{tr.tuning.title}</span>}
        {s.match && <span className="tn-tag" dir="ltr">{tr.match.match} {points(s).me}–{points(s).them}</span>}
        {!done && <EndStrip scores={cur.arrows.map((a) => a.score)} />}
      </button>
    );
  };
  const board = (
    <div className="screen">
      <div className="live-home">
        <h2>{l.home}</h2>
        {plot}
        <h3 className="live-sub">{shooting.length ? l.shootingN.replace("{n}", shooting.length) : l.title}</h3>
        {state === "offline" && <p className="error-msg" role="status">{l.offline}</p>}
        {!linked.length && <div className="card"><p>{l.none}</p><p className="muted">{l.how}</p></div>}
        {linked.length > 0 && !shooting.length && state !== "loading" && <div className="card"><p>{l.quiet.replace("{n}", linked.length)}</p><p className="muted">{l.quietSub}</p></div>}
        {shooting.length > 0 && <div className="live-grid">{shooting.map(mini)}</div>}
        {finished.length > 0 && <><h3 className="live-sub">{l.finished}</h3><div className="live-grid">{finished.map(mini)}</div></>}
      </div>
    </div>
  );
  if (!split) return board;
  return (
    <div className="split">
      <div className="split-list">{board}</div>
      <div className="split-main">{detail || <div className="screen"><div className="no-athlete"><div className="no-athlete-icon"><Icon name="archer" size={56} /></div><div className="no-athlete-text">{tr.shell.pickFirst}</div></div></div>}</div>
    </div>
  );
}

// One archer, opened from the board: the target with every arrow, each end, and a video link for each end.
function LiveDetail({ tr, lang, item: { athlete, archer, session: s, updated }, live, split, onBack, onGone }) {
  const l = tr.live, sum = summary(s), ends = s.ends.filter((e) => e.arrows.length || e.shot).reverse(); // newest end first
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [chatOpen, setChatOpen] = useState(false), [all, setAll] = useState(false);
  const chat = useChat(live ? archer : null, "coach");
  // Live: ended on the archer's phone too. Finished: removed from the board and from the coach's records.
  const stop = async () => {
    if (!window.confirm((live ? l.confirmEnd : l.confirmRemove).replace("{name}", athlete.name))) return;
    setBusy(true); setErr("");
    try {
      if (live) await endArcherSession(archer, s.session_id);
      else {
        await removeArcherSession(archer, s.session_id);
        const copy = getSessions().find((x) => shotIn(x)?.session_id === s.session_id);
        if (copy) deleteSession(copy.id);
      }
      onGone(s.session_id);
    } catch (e) { setErr(navigator.onLine === false || e instanceof TypeError ? tr.sync.offline : e.message); setBusy(false); }
  };
  const dock = split && live; // chat stays open beside the target
  return (
    <div className={`screen ${dock ? "live-dock" : ""}`}>
      <div className="live-main">
      <div className="backbar">{!split && <button className="btn-ghost small" onClick={onBack}><Icon name="prev" size={16} />{l.back}</button>}{!live && <PdfButton s={s} tr={tr} lang={lang} className="btn-primary small" />}{live && !dock && <button className="btn-ghost small" onClick={() => setChatOpen(true)}><Icon name="message" size={16} />{l.chat}{chat.unread > 0 && <b className="badge-dot">{chat.unread}</b>}</button>}</div>
      {!live && <SessionOverview s={s} tr={tr} lang={lang} />}
      {live && <article className="card live-card">
        <header><b>{athlete.name}</b>{live && <span className="live-dot" />}{live ? ago(updated, l) : l.finishedShort}</header>
        <div className="live-body">
          <Face s={s} />
          <div>
            <div className="live-total" dir="ltr"><CountUp value={sum.total} /><small> / {sum.outOf}</small></div>
            <div className="muted">{l.line.replace("{avg}", sum.avg == null ? "–" : sum.avg.toFixed(2)).replace("{arrows}", sum.arrows).replace("{dist}", placeAt(s).context.distance_m)}</div>
          </div>
        </div>
      </article>}
      {live && s.tuning && <div className="card"><TuningVerdict tr={tr} s={s} /></div>}
      {live && s.match && <MatchResult tr={tr} s={s} />}
      {(live || !s.tuning) && (all ? ends : ends.slice(0, 4)).map((e, i) => (
        <div key={e.end} className="card live-end-card">
          <div className={`live-end ${i ? "past" : ""}`}><span>{l.end.replace("{n}", e.end)}{e.warmup && ` · ${tr.range.warm}`}</span>{e.warmup !== "bale" && <EndStrip scores={e.arrows.map((a) => a.score)} />}<b dir="ltr">{e.warmup ? shotCount(e) : endTotal(e)}</b></div>
          {!s.tuning && <EndVideo tr={tr} athlete={athlete} sessionId={s.session_id} end={e.end} />}
        </div>
      ))}
      {ends.length > 4 && <button className="link-btn live-all" onClick={() => setAll(!all)}>{all ? l.showFewer : l.showAll.replace("{n}", ends.length)}</button>}
      <button className="link-btn live-stop" disabled={busy} onClick={stop}>{live ? l.endSession : l.removeSession}</button>
      {err && <p className="error-msg" role="alert">{err}</p>}
      {chatOpen && !dock && <ChatSheet lang={lang} tr={tr} me="coach" name={athlete.name} chat={chat} presets={l.notePresets} onClose={() => setChatOpen(false)} />}
      </div>
      {dock && <ChatSheet inline tr={tr} me="coach" name={athlete.name} chat={chat} presets={l.notePresets} />}
    </div>
  );
}

// Coach → an archer's page: give this archer their own app, or take it back.
export function ArcherLink({ tr, athlete, onChange }) {
  const l = tr.live;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [asked, setAsked] = useState(""); // the request just sent
  const [, setTick] = useState(0);
  const on = configured && signedIn();
  useEffect(() => { if (on) refreshInvites().then(() => { setTick((n) => n + 1); onChange?.(); }).catch(() => {}); }, [on, athlete.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!configured) return null;

  const link = linkOf(athlete.id), expired = isExpired(link);
  // The phone's share sheet (WhatsApp, Messages…); without one, the message is copied to paste anywhere.
  const share = async (code) => {
    const url = inviteUrl(code), text = l.shareText.replace("{name}", athlete.name).replace("{code}", code);
    try {
      if (navigator.share) await navigator.share({ title: "ERA Lab", text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); setMsg(l.copied); }
    } catch (e) { if (e.name !== "AbortError") setErr(e.message); }
  };
  const message = link && `${l.shareText.replace("{name}", athlete.name).replace("{code}", link.code)}\n${inviteUrl(link.code)}`;
  const run = async (fn) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(navigator.onLine === false || e instanceof TypeError ? tr.sync.offline : e.message); } setBusy(false); setTick((n) => n + 1); onChange?.(); };
  return (
    <div className="card link-card">
      <div className="card-title">{l.linkTitle}</div>
      {!on ? <p className="muted">{l.signIn}</p>
        : !canInvite(athlete) ? <p className="muted">{l.minor}</p>
        : link?.claimed_by ? <>
            <p className="acct-ok">✓ {l.linked.replace("{name}", athlete.name)}</p>
            <button className="btn-ghost small danger" disabled={busy} onClick={() => window.confirm(l.confirmUnlink.replace("{name}", athlete.name)) && run(() => unlink(athlete.id))}>{l.unlink}</button>
          </>
        : link && !expired ? <>
            <p className="muted">{l.codeIntro.replace("{name}", athlete.name)}</p>
            <img className="invite-qr" src={qrImage(inviteUrl(link.code))} alt={l.qrAlt} width="200" height="200" />
            <button className="btn-primary" disabled={busy} onClick={() => share(link.code)}>{l.share}</button>
            <div className="btn-row">
              <a className="btn-ghost small" href={whatsappUrl(message)} target="_blank" rel="noopener noreferrer">{l.whatsapp}</a>
              <a className="btn-ghost small" href={mailUrl(l.mailSubject, message)}>{l.email}</a>
            </div>
            {msg && <p className="success-msg" role="status">{msg}</p>}
            <p className="muted">{l.orCode}</p>
            <p className="invite-code" dir="ltr">{link.code.slice(0, 4)} {link.code.slice(4)}</p>
            <p className="muted">{l.expires.replace("{date}", new Date(link.expires_at).toLocaleDateString())}</p>
            <button className="btn-ghost small" disabled={busy} onClick={() => run(() => createInvite(athlete))}>{l.newCode}</button>
          </>
        : <>
            <p className="muted">{l.inviteIntro.replace("{name}", athlete.name)}</p>
            <button className="btn-primary small" disabled={busy} onClick={() => run(() => createInvite(athlete))}>{l.invite}</button>
          </>}
      {on && canInvite(athlete) && !link?.claimed_by && <>
        <FindPeople tr={tr} label={tr.people.findArcher} busy={busy} onPick={async (u) => {
          setBusy(true); setErr("");
          try { await requestLink(u, athlete.id, athlete.name); setAsked(tr.people.sentTo.replace("{name}", u)); } catch (x) { setErr(problem(x, tr.people)); }
          setBusy(false);
        }} />
        {asked && <p className="success-msg" role="status">{asked}</p>}
        <SentRequest tr={tr} athleteId={athlete.id} tick={asked} />
      </>}
      {err && <p className="error-msg" role="alert">{err}</p>}
    </div>
  );
}
