import { points } from "../match";
import { fill } from "../fill.js";
import { MatchResult } from "../MatchViews";
import FaceRings from "../FaceRings";
import { placeAt, rings, RING_FILL, shotCount, shotIn } from "../range";
import { dispersion } from "../overview";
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
import { Button } from "@/components/ui/button";
import { Box, Figure } from "../components/parts";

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

// The card's small target, kept plain: the last 3 ends and the oval around their group, which glides as arrows come in.
function MiniFace({ s: all }) {
  const place = placeAt(all), ends = place.ends.filter((e) => e.arrows.length).slice(-3);
  const s = { ...place, ends }, { arrows, groups } = dispersion(s), last = ends.at(-1)?.end;
  if (!arrows.length) return null; // scores typed on the pad have no place on a target
  // Zoomed to the widest arrow, in steps so the face does not creep with every shot.
  const reach = Math.max(...arrows.map((a) => Math.hypot(a.x, a.y))) * 100 + 8, zoom = 108 / ([45, 65, 85].find((h) => h >= reach) ?? 108);
  const n = rings(s.context.face);
  return (
    <svg className="mini-face size-[clamp(72px,calc(100vw-290px),96px)]" viewBox="-108 -108 216 216" dir="ltr" aria-hidden="true">
      <g className="mini-zoom" style={{ transform: `scale(${zoom})` }}>
        {Array.from({ length: n }, (_, i) => <circle key={i} r={(100 * (n - i)) / n} fill={RING_FILL[10 - n + i]} />)}
        {groups.map((g) => g.sdX != null && (
          <g key={g.kind || "all"} className={`mini-group ${g.kind || ""}`} style={{ transform: `translate(${g.cx * 100}px, ${-g.cy * 100}px) scale(${Math.max(g.sdX * 200, 7)}, ${Math.max(g.sdY * 200, 7)})` }}>
            <circle r="1" /><circle r="1" />
          </g>
        ))}
        {arrows.map((a, i) => (
          <circle key={`${a.end}-${a.arrow}`} className="mini-dot" cx={a.x * 100} cy={-a.y * 100} r={(a.end === last ? 5.5 : 4) / zoom} style={{ animationDelay: `${(i % 12) * 35}ms` }}
            {...(a.kind === "bare" ? BARE_DOT : { fill: "#111", stroke: "#fff", strokeWidth: 1.6 / zoom, opacity: a.end === last ? 1 : 0.55 })} />
        ))}
      </g>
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
  const plot = <Button className="h-12 w-full gap-2 text-base font-bold" onPress={onPlot}><Icon name="target" size={22} />{l.plot}</Button>;
  if (!on) return (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
        <h2 className="mb-0">{l.home}</h2>
        {plot}
        <h3 className="mb-0">{l.title}</h3>
        <Box><p>{configured ? l.signIn : l.noCloud}</p></Box>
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
      <Button key={s.session_id} variant="outline" className={`h-auto w-full flex-col items-start gap-1.5 whitespace-normal rounded-xl p-4 text-start ${done ? "opacity-75" : ""} ${s.session_id === open ? "!border-primary bg-accent" : ""}`} onPress={() => setOpen(s.session_id)} aria-label={`${athlete.name}: ${sum.total} / ${sum.outOf}`}>
        <span className="flex w-full items-center gap-2"><b className="min-w-0 flex-1 truncate text-lg">{athlete.name}</b>{!done && <span className="live-dot" />}</span>
        <span className="flex w-full items-center gap-3">
          <span className="mini-text flex min-w-0 flex-1 flex-col items-start gap-1.5">
            <Figure className="text-4xl leading-none"><CountUp value={sum.total} /><small className="text-xl font-semibold text-muted-foreground"> / {sum.outOf}</small></Figure>
            <span className="text-xs text-muted-foreground">{done ? l.finishedAt.replace("{t}", new Date(s.end_ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })) : `${l.end.replace("{n}", cur.end)}${cur.warmup ? ` · ${tr.range.warm}` : ""} · ${ago(updated, l)}`}</span>
            {s.tuning && <span className="tn-tag">{tr.tuning.title}</span>}
            {s.match && <span className="tn-tag">{tr.match.match} {points(s).me}–{points(s).them}</span>}
          </span>
          {!done && <MiniFace s={s} />}
        </span>
        {/* one row under the score and target: a place for each arrow of the end, so cells keep their size as they land */}
        {!done && <span className="mini-row w-full" style={{ "--n": Math.min(12, Math.max(s.context.arrows_per_end, cur.arrows.length)) }}><EndStrip scores={cur.arrows.map((a) => a.score)} /></span>}
      </Button>
    );
  };
  const grid = (list) => <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))" }}>{list.map(mini)}</div>;
  const board = (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
        <h2 className="mb-0">{l.home}</h2>
        {plot}
        <h3 className="mb-0">{shooting.length ? l.shootingN.replace("{n}", shooting.length) : l.title}</h3>
        {state === "offline" && <p className="font-semibold text-destructive" role="status">{l.offline}</p>}
        {!linked.length && <Box><p>{l.none}</p><p className="text-sm text-muted-foreground">{l.how}</p></Box>}
        {linked.length > 0 && !shooting.length && state !== "loading" && <Box><p>{l.quiet.replace("{n}", linked.length)}</p><p className="text-sm text-muted-foreground">{l.quietSub}</p></Box>}
        {shooting.length > 0 && grid(shooting)}
        {finished.length > 0 && <><h3 className="mb-0">{l.finished}</h3>{grid(finished)}</>}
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
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      <div className="flex flex-wrap items-center gap-3">{!split && <Button variant="ghost" className="h-11 px-2" onPress={onBack}><Icon name="prev" size={16} />{l.back}</Button>}{!live && <PdfButton s={s} tr={tr} lang={lang} />}{live && !dock && <Button variant="outline" className="h-11 px-4" onPress={() => setChatOpen(true)}><Icon name="message" size={16} />{l.chat}{chat.unread > 0 && <b className="badge-dot">{chat.unread}</b>}</Button>}</div>
      {!live && <SessionOverview s={s} tr={tr} lang={lang} />}
      {live && <article className="live-card flex flex-col gap-4 rounded-xl border border-border bg-background p-5">
        <header><b>{athlete.name}</b>{live && <span className="live-dot" />}{live ? ago(updated, l) : l.finishedShort}</header>
        <div className="live-body">
          <Face s={s} />
          <div>
            <div className="live-total"><CountUp value={sum.total} /><small> / {sum.outOf}</small></div>
            <div className="muted">{fill(l.line, { avg: sum.avg == null ? "–" : sum.avg.toFixed(2), arrows: sum.arrows, dist: placeAt(s).context.distance_m })}</div>
          </div>
        </div>
      </article>}
      {live && s.tuning && <Box><TuningVerdict tr={tr} s={s} /></Box>}
      {live && s.match && <MatchResult tr={tr} s={s} />}
      {(live || !s.tuning) && (all ? ends : ends.slice(0, 4)).map((e, i) => (
        <div key={e.end} className="live-end-card rounded-xl border border-border bg-background px-4 py-2">
          <div className={`live-end ${i ? "past" : ""}`}><span>{l.end.replace("{n}", e.end)}{e.warmup && ` · ${tr.range.warm}`}</span>{e.warmup !== "bale" && <EndStrip scores={e.arrows.map((a) => a.score)} />}<b>{e.warmup ? shotCount(e) : endTotal(e)}</b></div>
          {!s.tuning && <EndVideo tr={tr} athlete={athlete} sessionId={s.session_id} end={e.end} />}
        </div>
      ))}
      {ends.length > 4 && <Button variant="ghost" className="h-11 self-center px-4 text-primary" onPress={() => setAll(!all)}>{all ? l.showFewer : l.showAll.replace("{n}", ends.length)}</Button>}
      <Button variant="destructive" className="h-11 self-start px-4" isDisabled={busy} onPress={stop}>{live ? l.endSession : l.removeSession}</Button>
      {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
      {chatOpen && !dock && <ChatSheet lang={lang} tr={tr} me="coach" name={athlete.name} chat={chat} presets={l.notePresets} onClose={() => setChatOpen(false)} />}
      </div>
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
  const sm = "text-sm text-muted-foreground";
  const mini = "inline-flex h-11 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium";
  return (
    <Box title={l.linkTitle}>
      {!on ? <p className={sm}>{l.signIn}</p>
        : !canInvite(athlete) ? <p className={sm}>{l.minor}</p>
        : link?.claimed_by ? <>
            <p className="font-semibold text-primary">✓ {l.linked.replace("{name}", athlete.name)}</p>
            <Button variant="destructive" className="h-11 self-start px-4" isDisabled={busy} onPress={() => window.confirm(l.confirmUnlink.replace("{name}", athlete.name)) && run(() => unlink(athlete.id))}>{l.unlink}</Button>
          </>
        : link && !expired ? <>
            <p className={sm}>{l.codeIntro.replace("{name}", athlete.name)}</p>
            <img className="invite-qr" src={qrImage(inviteUrl(link.code))} alt={l.qrAlt} width="200" height="200" />
            <Button className="h-11" isDisabled={busy} onPress={() => share(link.code)}>{l.share}</Button>
            <div className="flex flex-wrap gap-3">
              <a className={mini} href={whatsappUrl(message)} target="_blank" rel="noopener noreferrer">{l.whatsapp}</a>
              <a className={mini} href={mailUrl(l.mailSubject, message)}>{l.email}</a>
            </div>
            {msg && <p className="font-semibold text-primary" role="status">{msg}</p>}
            <p className={sm}>{l.orCode}</p>
            <p className="invite-code" dir="ltr">{link.code.slice(0, 4)} {link.code.slice(4)}</p>
            <p className={sm}>{l.expires.replace("{date}", new Date(link.expires_at).toLocaleDateString())}</p>
            <Button variant="outline" className="h-11 self-start px-4" isDisabled={busy} onPress={() => run(() => createInvite(athlete))}>{l.newCode}</Button>
          </>
        : <>
            <p className={sm}>{l.inviteIntro.replace("{name}", athlete.name)}</p>
            <Button className="h-11 self-start px-4" isDisabled={busy} onPress={() => run(() => createInvite(athlete))}>{l.invite}</Button>
          </>}
      {on && canInvite(athlete) && !link?.claimed_by && <>
        <FindPeople tr={tr} label={tr.people.findArcher} busy={busy} onPick={async (u) => {
          setBusy(true); setErr("");
          try { await requestLink(u, athlete.id, athlete.name); setAsked(tr.people.sentTo.replace("{name}", u)); } catch (x) { setErr(problem(x, tr.people)); }
          setBusy(false);
        }} />
        {asked && <p className="font-semibold text-primary" role="status">{asked}</p>}
        <SentRequest tr={tr} athleteId={athlete.id} tick={asked} />
      </>}
      {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
    </Box>
  );
}
