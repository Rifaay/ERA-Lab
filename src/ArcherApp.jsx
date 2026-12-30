import { useEffect, useState } from "react";
import { AppContext } from "./context";
import { getAthletes, saveAthlete, getRange, saveRange, getSessions } from "./storage";
import { account } from "./sync";
import { logOut } from "./push";
import { myLink, restoreHistory, uploadSessions, waiting, leaveCoach, coachWatching, endedByCoach, dropUpload } from "./archer";
import Range from "./screens/Range";
import ArcherHome from "./screens/ArcherHome";
import { getUi, setUi, openOn } from "./ui";
import useNewDay from "./useNewDay";
import ArcherResults from "./screens/ArcherResults";
import ArcherPlan from "./screens/ArcherPlan";
import EquipmentView from "./EquipmentView";
import { gearOf, gearLine } from "./gear";
import Notifications from "./screens/Notifications";
import Legal from "./screens/Legal";
import Guide from "./screens/Guide";
import { guide } from "./guide";
import ThemePick from "./ThemePick";
import { openReport } from "./reportEvent";
import { configured, userId } from "./sync";
import OnlineSession from "./OnlineSession";
import Account from "./screens/Account";
import { LockSettings } from "./DeviceLock";
import { hasPin } from "./lock";
import Logo from "./Logo";
import Icon from "./icons";
import { useEntrance, toTop } from "./entrance";
import { useBackLayer, closeSheet } from "./Sheet";
import { Button } from "@/components/ui/button";
import { Box, RowButton } from "./components/parts";

const TABS = [["home", "home"], ["plan", "calendar"], ["range", "target"], ["results", "chart"], ["me", "archer"]];

// The archer's own app: plot arrows, see your own results. Every arrow is sent to the coach as it is plotted;
// with no signal it waits on the phone and goes when the connection is back.
export default function ArcherApp({ tr, lang, setLang, onLeft }) {
  const w = tr.welcome, m = tr.me, link = myLink();
  // A new day or a new sign-in starts on Today; a session being shot on Range; otherwise the tab last open.
  const [tab, setTab] = useState(() => openOn(TABS.some(([k]) => k === getUi().archerTab) ? getUi().archerTab : "", { home: "home", live: getRange().live ? "range" : "" }));
  const [me, setMe] = useState(null); // Me: null is the list; otherwise the one screen open
  useBackLayer(me ? "me" : null, () => setMe(null)); // Back and the swipe from the edge return to the Me list
  const [calling, setCalling] = useState(false); // an online session with the coach
  const [left, setLeft] = useState(0); // sessions still to send
  const [, setTick] = useState(0);
  const [watched, setWatched] = useState(false); // the coach has Live scores open
  const [note, setNote] = useState(null); // "the coach ended this session", until tapped away or 20 s have passed
  const [rangeKey, setRangeKey] = useState(0); // a new key reopens Range after the coach ended its session

  // Asks every 20 s; every 5 s while the coach is watching, when they may end the session.
  useEffect(() => {
    let live = true, timer, on = false;
    const ask = async () => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        on = await coachWatching().catch(() => false);
        if (live) setWatched(on);
        const cur = getRange().live; // the coach ended this session from Live scores: close it here too
        if (cur && live && await endedByCoach(cur.session_id).catch(() => false) && getRange().live?.session_id === cur.session_id) {
          saveRange({ ...getRange(), live: null });
          dropUpload(cur.session_id).catch(() => {});
          setRangeKey((k) => k + 1);
          setNote({ id: `end-${cur.session_id}`, ended: true });
        }
      }
      if (live) timer = setTimeout(ask, on ? 5000 : 20000);
    };
    ask();
    return () => { live = false; clearTimeout(timer); };
  }, []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 20000); return () => clearTimeout(t); }, [note]);

  useEffect(() => { setUi({ archerTab: tab }); }, [tab]);
  useNewDay(() => { if (getRange().live) return; if (me) closeSheet(); setTab("home"); });

  // Range and Stats read the archer from storage like the coach's app does: keep one profile, the archer's own.
  useState(() => { if (!getAthletes().some((a) => a.id === link.athlete_id)) saveAthlete({ id: link.athlete_id, name: link.name }); });

  useEffect(() => {
    let timer, busy = false, again = false;
    const count = () => setLeft(waiting(getRange().live, getSessions()));
    const send = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try { if (navigator.onLine !== false) { if (await restoreHistory().catch((e) => { console.warn("Earlier sessions not loaded", e); return 0; })) setTick((n) => n + 1); await uploadSessions(getRange().live, getSessions()); } } catch (e) { console.warn("Upload failed", e); }
      busy = false; count();
      if (again) { again = false; send(); }
    };
    const soon = () => { count(); clearTimeout(timer); timer = setTimeout(send, 1200); }; // one request for a quick run of taps
    const seen = () => document.visibilityState === "visible" && send();
    send();
    window.addEventListener("racm-change", soon);
    window.addEventListener("online", send);
    document.addEventListener("visibilitychange", seen);
    return () => { clearTimeout(timer); window.removeEventListener("racm-change", soon); window.removeEventListener("online", send); document.removeEventListener("visibilitychange", seen); };
  }, []);

  useEntrance(`${tab} ${me}`, tab === "range");

  const ctx = { selectedId: link.athlete_id, setSelectedId: () => {}, lang, setLang, archer: true };
  const leave = async () => {
    if (!window.confirm(w.confirmLeave)) return;
    try { await leaveCoach(); onLeft(); } catch { window.alert(tr.sync.offline); }
  };

  const logout = () => { if (window.confirm(m.logoutConfirm)) logOut(); };

  return (
    <AppContext.Provider value={ctx}>
      <div className="app archer-app" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
        <header className="topbar">
          <span className="brand"><span className="logo-tile"><Logo size={36} /></span><span className="wordmark">ERA LAB</span></span>
          <span className="topbar-spacer" />
          {watched && <span className="watching" role="status" title={tr.live.watchingNow}><Icon name="eye" size={18} label={tr.live.watchingNow} /></span>}
          <span className={`send-state ${left ? "wait" : ""}`} role="status">{left ? w.waiting.replace("{n}", left) : w.sent}</span>
          <button className="lang-toggle" onClick={() => setLang(lang === "en" ? "ar" : "en")} aria-label={tr.shell.language}>{tr.langToggle}</button>
        </header>
        {note && (
          <button key={note.id} className="coach-note" role="status" aria-label={`${tr.live.fromCoach}: ${tr.live.endedByCoach}`} onClick={() => setNote(null)}>
            <small>{tr.live.fromCoach}</small>{tr.live.endedByCoach}
          </button>
        )}
        {calling && <OnlineSession role="archer" archerId={userId()} athlete={link} name={tr.call.coach} tr={tr} onClose={() => setCalling(false)} />}
        <div className="app-body">
          <div className="main-area">
            {tab === "home" && <ArcherHome tr={tr} lang={lang} selectedId={link.athlete_id} onGo={setTab} onCall={() => setCalling(true)} />}
            {tab === "range" && <Range key={rangeKey} tr={tr} lang={lang} selectedId={link.athlete_id} />}
            {tab === "plan" && <ArcherPlan tr={tr} lang={lang} onStart={() => setTab("range")} />}
            {tab === "results" && <ArcherResults tr={tr} lang={lang} selectedId={link.athlete_id} />}
            {tab === "me" && !me && (
              <div className="screen">
                <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
                <h2 className="mb-0">{link.name}</h2>
                <Box><ul className="list-none">
                  {[["help", guide[lang].title, guide[lang].sub], ["coach", w.coachLink, left ? w.waiting.replace("{n}", left) : w.sentLong], ["notify", tr.push.title, m.notifySub],
                    ["gear", tr.equip.title, gearLine(gearOf(link.athlete_id).at(-1), { lb: tr.equip.lb, in: tr.equip.in, mm: tr.equip.mm }) || tr.equip.none], ["lock", tr.lock.title, hasPin() ? m.lockOn : m.lockOff], ["account", w.account, account()], ["legal", tr.settings.legal, m.privacySub],
                    ...(configured ? [["report", tr.settings.reportBtn, tr.settings.reportHint]] : []),
                    ["delete", m.del, m.delSub]].map(([k, name, line]) => (
                    <li key={k} className="border-b border-border last:border-b-0">
                      <RowButton className="min-h-16" onPress={() => (k === "report" ? openReport() : setMe(k))}>
                        <span className="flex min-w-0 flex-col"><b className={k === "delete" ? "text-destructive" : ""}>{name}</b><span className="text-sm text-muted-foreground">{line}</span></span>
                        <Icon name="next" size={18} />
                      </RowButton>
                    </li>
                  ))}
                </ul></Box>
                <ThemePick words={tr.settings.theme} />
                <Button variant="destructive" className="h-11 self-start px-6" onPress={logout}>{m.logout}</Button>
                </div>
              </div>
            )}
            {tab === "me" && me && <>
              <div className="backbar"><Button variant="ghost" className="h-11 px-2" onPress={closeSheet}><Icon name="prev" size={16} />{w.tabs.me}</Button></div>
              {me === "legal" ? <Legal lang={lang} /> : (
                <div className="screen">
                  <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
                  {me === "coach" && <Box title={w.coachLink}>
                    <p>{w.linked}</p>
                    <p className="text-sm text-muted-foreground">{left ? w.waitingLong.replace("{n}", left) : w.sentLong}</p>
                    <Button variant="destructive" className="h-11 self-start px-4" onPress={leave}>{w.leave}</Button>
                  </Box>}
                  {me === "help" && <><h2 className="mb-0">{guide[lang].title}</h2><Guide lang={lang} who="archer" /></>}
                  {me === "gear" && <Box title={tr.equip.title}><EquipmentView tr={tr} lang={lang} athleteId={link.athlete_id} onSaved={() => setTick((n) => n + 1)} /></Box>}
                  {me === "notify" && <Box title={tr.push.title}><Notifications tr={tr} /></Box>}
                  {me === "lock" && <Box title={tr.lock.title}><LockSettings tr={tr} onChange={() => setTick((n) => n + 1)} /></Box>}
                  {(me === "account" || me === "delete") && <Box title={me === "delete" ? m.del : w.account}>
                    {me === "delete" && <p className="text-muted-foreground">{m.delLong}</p>}
                    <Account tr={tr} as="archer" onChange={() => { setTick((n) => n + 1); if (!account()) onLeft(); }} />
                  </Box>}
                  </div>
                </div>
              )}
            </>}
          </div>
          <nav className="stage-nav" aria-label="ERA Lab">
            {TABS.map(([k, icon]) => (
              <button key={k} className={`stage-btn ${k === "range" ? "go" : ""} ${tab === k ? "active" : ""}`} aria-current={tab === k ? "page" : undefined} onClick={() => { if (me) closeSheet(); else if (tab === k) toTop(); setTab(k); }}>
                {k === "range" ? <span className="disc"><Icon name={icon} size={26} /></span> : <Icon name={icon} size={24} />}
                {w.tabs[k]}
              </button>
            ))}
          </nav>
        </div>
      </div>
    </AppContext.Provider>
  );
}
