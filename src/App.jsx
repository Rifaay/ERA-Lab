import { I18nProvider } from "react-aria-components";
import { useState, useMemo, useRef, useEffect, Fragment } from "react";
import { configured, signedIn, syncNow } from "./sync";
import { pullArchers, isLinked, linkOf, liveOf } from "./archer";
import OnlineSession from "./OnlineSession";
import { getUi, setUi, openOn } from "./ui";
import useNewDay from "./useNewDay";
import ArcherSelect from "./ArcherSelect";
import LiveBoard from "./screens/Live";
import { getAthletes, getRange, planFor } from "./storage";
import { AppContext } from "./context";
import Icon from "./icons";
import { useEntrance, toTop } from "./entrance";
import Logo from "./Logo";
import { Button } from "@/components/ui/button";
import { Box } from "./components/parts";
import AthleteProfile    from "./screens/AthleteProfile";
import Range             from "./screens/Range";
import Review            from "./screens/Review";
import Compare           from "./screens/Compare";
import SessionLogger     from "./screens/SessionLogger";
import useWide from "./useWide";
import RubricAssessment  from "./screens/RubricAssessment";
import Exercises         from "./screens/Exercises";
import GoalsTracker      from "./screens/GoalsTracker";
import PeriodizationPlanner from "./screens/PeriodizationPlanner";
import Plans             from "./screens/Plans";
import CoachDashboard    from "./screens/CoachDashboard";
import Roster            from "./screens/Roster";
import Team              from "./screens/Team";
import Attendance        from "./screens/Attendance";
import Archer            from "./screens/Archer";
import Report            from "./screens/Report";
import Stats             from "./screens/Stats";
import Form              from "./screens/Form";
import Clips             from "./screens/Clips";
import Settings          from "./screens/Settings";
import EquipmentView from "./EquipmentView";
import Legal             from "./screens/Legal";
import "./index.css";
import "./motion.css";

// The bottom bar: five stages, each holding the screens that belong to it. Range is what a coach does most at the range
// (live scores from archers' phones, plotting for the rest), so it is the raised button in the middle. Everything about
// one archer (progress, sessions, assessment, goals, report) lives in Archers, on that archer's own page.
const STAGES = [
  { key: "today",   icon: "home",     screens: ["dashboard", "team", "attendance", "settings", "legal"] },
  { key: "archers", icon: "archer",   screens: ["roster", "archer", "session", "rubric", "goals", "stats", "report", "profile", "equipment"] },
  { key: "range",   icon: "target",   screens: ["live", "range"] },
  { key: "plan",    icon: "calendar", screens: ["plans", "planner", "exercises"] },
  { key: "review",  icon: "clip",     screens: ["clips", "review", "compare", "form"] },
];
const CENTER = "range";
const HUB = ["archer", "session", "rubric", "goals"]; // one archer's page: one switch between its four views
const stageOf = (screen) => STAGES.find((s) => s.screens.includes(screen));
const SCREENS = STAGES.flatMap((s) => s.screens);
// New cloud data redraws the screen, so it shows what arrived, unless the coach has typed or tapped something on it.
// These three never redraw: they save as work is done (Range, the planner and its day sheets, video review).
const KEEPS_INPUT = ["range", "review", "planner"];
// A new day starts at the dashboard, but never pulls the coach away from these.
const STAYS = [...KEEPS_INPUT, "profile"];
// Screens about one archer. With none chosen they show the list of archers instead of a dead end.
const NEEDS_ARCHER = ["archer", "session", "equipment"]; // the rest work for every archer, or ask for one where it matters
// Screens with no tabs of their own get a way back: screen → where "back" goes.
const UP = { team: "dashboard", attendance: "dashboard", range: "live", profile: "archer", stats: "archer", report: "archer", equipment: "archer", settings: "dashboard", legal: "settings", form: "clips" };

export default function App({ tr, lang, setLang, open }) {
  // A new day or a new sign-in starts at the dashboard; a session being shot at the range. Otherwise the coach comes
  // back to where they were: same screen, same archer.
  const [screen, setScreen] = useState(() => open || openOn(SCREENS.includes(getUi().screen) ? getUi().screen : "", { home: "dashboard", live: getRange().live ? "range" : "" }));
  const [selectedId, setSelectedId] = useState(() => getRange().live?.athlete_id || getUi().selectedId || "");
  const lastIn = useRef({}); // the screen last open in each stage: tapping a stage returns there
  const [planId, setPlanId] = useState(() => getUi().planId || null); // the plan open in the planner
  const [draft, setDraft] = useState(null); // a new archer half filled in on the profile screen
  const [athletesTick, setAthletesTick] = useState(0); // bump to re-read after a save

  const athletes = useMemo(() => getAthletes(), [athletesTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = athletes.find((a) => a.id === selectedId) || null;
  const stage = stageOf(screen);
  const wide = useWide();
  const split = wide && (screen === "roster" || HUB.includes(screen)); // keep the archer list beside the selected archer's workspace
  // Not where arrows are plotted or video is marked (work in progress stays still), nor the report that gets printed.
  useEntrance(screen, ["range", "review", "report"].includes(screen));
  const go = (next) => {
    if (next === screen) return;
    history.pushState({ screen: next }, ""); // the phone's Back button steps through screens instead of closing the app
    setScreen(next);
  };
  const goStage = (s) => {
    const to = stage.key === s.key ? s.screens[0] : lastIn.current[s.key] || s.screens[0];
    if (to === screen) return toTop();
    if (to === "range") history.pushState({ screen: "live" }, ""); // a session opens from its tab: Back goes to the Range home, not past it
    go(to);
  };
  useEffect(() => {
    lastIn.current[stageOf(screen).key] = screen;
    setUi({ screen, selectedId });
  }, [screen, selectedId]);
  const touched = useRef(false); // something typed or tapped on the screen now open
  useEffect(() => { touched.current = false; }, [screen, selectedId]);
  const touch = () => { touched.current = true; };
  const screenRef = useRef(screen);
  useEffect(() => { screenRef.current = screen; }, [screen]);
  useEffect(() => {
    history.replaceState({ screen: screenRef.current }, "");
    const back = (e) => {
      const to = SCREENS.includes(e.state?.screen) ? e.state.screen : "dashboard";
      setScreen(to);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  useNewDay(() => { if (!STAYS.includes(screen) && !getRange().live && !history.state?.layer) go("dashboard"); });
  const openArcher = (id) => { setSelectedId(id); go("archer"); };
  const openPlan = (id) => { setPlanId(id); setUi({ planId: id }); go(id ? "planner" : "plans"); };
  const newArcher = () => { setSelectedId(""); go("profile"); };
  const handleAthleteSaved = () => {
    setAthletesTick((n) => n + 1);
    const latest = getAthletes();
    if (latest.length && !selectedId) setSelectedId(latest[latest.length - 1].id); // a new archer becomes the current one
  };

  // Cloud copy: sync when the app opens or comes back into view, when the connection returns, and 5 s after a change.
  // Data received from another device re-opens the current screen, except Range and Review, which hold work in progress.
  const [dataTick, setDataTick] = useState(0);
  const [, setLinkTick] = useState(0); // an archer joined or left: draw again, the Range screen may change
  const [liveRows, setLiveRows] = useState([]); // linked archers' sessions, for "shooting now" on Today and Archers
  useEffect(() => {
    if (!configured) return;
    let timer;
    // Sessions that linked archers finished on their own phones are copied in first, then everything syncs.
    const sync = () => {
      clearTimeout(timer);
      if (!signedIn() || !navigator.onLine) return;
      pullArchers().then((r) => { setLinkTick((n) => n + 1); setLiveRows(r.rows); if (r.copied) setAthletesTick((n) => n + 1); }).catch((e) => console.warn("Archer check failed", e))
        .finally(() => syncNow().catch((e) => console.warn("Sync failed", e)));
    };
    const later = (e) => { if (e.detail?.cloud === false) return; clearTimeout(timer); timer = setTimeout(sync, 5000); }; // a plotted arrow changes nothing the cloud copy holds
    const seen = () => document.visibilityState === "visible" && sync();
    const received = () => { setAthletesTick((n) => n + 1); if (!KEEPS_INPUT.includes(screenRef.current) && !touched.current) setDataTick((n) => n + 1); }; // the planner re-reads its plan itself, so its open sheet stays open
    sync();
    window.addEventListener("racm-change", later);
    window.addEventListener("online", sync);
    window.addEventListener("racm-synced", received);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("racm-change", later);
      window.removeEventListener("online", sync);
      window.removeEventListener("racm-synced", received);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);

  // An online session stays open over every screen, so a clip can be analysed while the archer is still on the line.
  const [call, setCall] = useState(null); // { archerId, athlete }
  const [clipTick, setClipTick] = useState(0); // a clip opened from the call replaces the one being analysed
  const openClip = (id) => { setUi({ labClip: id }); setSelectedId(call.athlete.id); setClipTick((n) => n + 1); go("review"); };
  const startCall = () => setCall({ archerId: linkOf(selectedId).claimed_by, athlete: selected });

  const ctx = { selectedId, setSelectedId, lang, setLang };
  const subs = ["today", "archers", "range", "review"].includes(stage.key) || screen === "planner" ? [] : stage.screens.filter((s) => s !== "planner"); // Range, Video and an open plan lead to their own next step, no tabs
  const hub = HUB.includes(screen) && selected;
  const live = liveOf(liveRows, athletes);
  const linked = isLinked(selectedId); // read each time: an archer may have joined since the last screen
  const pickFirst = NEEDS_ARCHER.includes(screen) && !selected && !split;
  const up = UP[screen] && (screen !== "profile" || selected ? UP[screen] : "roster");
  const activeHub = split && screen === "roster" ? "archer" : screen;
  const hubNav = (hub || (split && selected)) && (
    <nav className="hub-nav grid gap-1 rounded-xl bg-muted p-1" aria-label={selected.name}>
      {HUB.map((s) => <Button key={s} variant="ghost" aria-current={activeHub === s ? "page" : undefined} onPress={() => go(s)}
        className={`h-11 min-w-0 px-1 ${activeHub === s ? "bg-foreground text-background hover:bg-foreground hover:text-background" : ""}`}>{tr.shell.hub[s]}</Button>)}
    </nav>
  );

  return (
    <I18nProvider locale={lang === "ar" ? "ar-EG" : "en-GB"}>{/* React Aria parts follow the app's language, not the browser's */}
    <AppContext.Provider value={ctx}>
      <div className="app" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
        <a className="skip-link" href="#main-content">{lang === "ar" ? "تجاوز إلى المحتوى" : "Skip to main content"}</a>
        <header className="topbar">
          <span className="brand"><span className="logo-tile"><Logo size={36} /></span><span className="wordmark">ERA LAB</span></span>
          <span className="topbar-spacer" />
          <button className="lang-toggle" onClick={() => setLang(lang === "en" ? "ar" : "en")} aria-label={tr.shell.language}>{tr.langToggle}</button>
          <button className="icon-btn" onClick={() => go("settings")} aria-label={tr.shell.settings}><Icon name="cog" /></button>
        </header>

        <div className="app-body">
          <main className="main-area" id="main-content" tabIndex="-1" onClickCapture={touch} onInputCapture={touch} onChangeCapture={touch}>
            {subs.length > 1 && (
              <nav className="subnav" aria-label={tr.stages[stage.key]}>
                {subs.map((s) => <Button key={s} variant={screen === s ? "default" : "outline"} className={`h-11 rounded-full px-4 ${screen === s ? "!bg-foreground !text-background" : ""}`} aria-current={screen === s ? "page" : undefined} onPress={() => go(s)}>{tr.nav[s]}</Button>)}
              </nav>
            )}
            {hub && (
              <>
                {!wide && <div className="backbar"><Button variant="ghost" className="h-11 px-2" onPress={() => go("roster")}><Icon name="prev" size={16} />{tr.shell.backTo.roster}</Button></div>}
                {!split && hubNav}
              </>
            )}
            {up && (
              <div className="backbar"><Button variant="ghost" className="h-11 px-2" onPress={() => go(up)}><Icon name="prev" size={16} />{tr.shell.backTo[up]}</Button></div>
            )}
            <Fragment key={dataTick}>
            {pickFirst && (
              <div className="screen">
                <h2>{tr.nav[screen] || tr.stages[stage.key]}</h2>
                <ArcherSelect tr={tr} athletes={athletes} selectedId="" onPick={setSelectedId} prompt={tr.shell.pickFirst} />
                <button className="btn-ghost" onClick={newArcher}><Icon name="plus" size={18} />{tr.shell.newArcher}</button>
              </div>
            )}
            {screen === "live"      && <LiveBoard tr={tr} lang={lang} onCopied={() => setAthletesTick((n) => n + 1)} onPlot={() => go("range")} />}
            {screen === "range" && selected && linked && (
              <div className="screen">
                <h2>{selected.name}</h2>
                <div className="card"><p>{tr.live.ownPhone.replace("{name}", selected.name)}</p>
                  <div className="btn-row" style={{ marginTop: 12 }}><button className="btn-primary" onClick={() => go("live")}>{tr.live.watch}</button></div></div>
              </div>
            )}
            {screen === "dashboard" && <CoachDashboard   tr={tr} lang={lang} tick={athletesTick} live={live} onOpen={openArcher} onPlan={openPlan} onPlans={() => go("plans")} onNew={newArcher} onLive={() => go("live")} onTeam={() => go("team")} onAttendance={() => go("attendance")} onClaimsChange={() => setAthletesTick((n) => n + 1)} />}
            {screen === "attendance" && <Attendance tr={tr} lang={lang} />}
            {screen === "team"      && <Team tr={tr} lang={lang} tick={athletesTick} onOpen={openArcher} onGo={(id, to) => { setSelectedId(id); go(to); }} />}
            {split && (
              <div className="split">
                <div className="split-list"><Roster tr={tr} lang={lang} tick={athletesTick} live={live} onOpen={openArcher} onNew={newArcher} activeId={selected ? selectedId : ""} /></div>
                <div className="split-main">
                  {hubNav}
                  {selected
                    ? screen === "session"
                      ? <SessionLogger key={selectedId} lang={lang} tr={tr} selectedId={selectedId} />
                      : screen === "rubric"
                        ? <RubricAssessment key={selectedId} tr={tr} selectedId={selectedId} />
                        : screen === "goals"
                          ? <GoalsTracker lang={lang} tr={tr} selectedId={selectedId} />
                          : <Archer key={selectedId} onCall={linked && !call && signedIn() ? startCall : null} tr={tr} lang={lang} selectedId={selectedId} onGo={(to) => (to === "planner" ? openPlan(planFor(selectedId, new Date().getFullYear())?.id) : go(to))} onLink={() => setLinkTick((n) => n + 1)} />
                    : <div className="screen"><div className="no-athlete"><div className="no-athlete-icon"><Icon name="archer" size={56} /></div><div className="no-athlete-text">{tr.shell.pickFirst}</div></div></div>}
                </div>
              </div>
            )}
            {!split && screen === "roster"    && <Roster tr={tr} lang={lang} tick={athletesTick} live={live} onOpen={openArcher} onNew={newArcher} />}
            {!split && screen === "archer"    && selected && <Archer onCall={linked && !call && signedIn() ? startCall : null} tr={tr} lang={lang} selectedId={selectedId} onGo={(to) => (to === "planner" ? openPlan(planFor(selectedId, new Date().getFullYear())?.id) : go(to))} onLink={() => setLinkTick((n) => n + 1)} />}
            {screen === "profile"   && <AthleteProfile    lang={lang} tr={tr} selectedId={selectedId} onSelect={setSelectedId} onSaved={handleAthleteSaved} draft={draft} onDraft={setDraft} />}
            {screen === "range"     && (!selected || !linked) && <Range key={selectedId} tr={tr} lang={lang} selectedId={selectedId} />}
            {screen === "clips"     && <Clips key={selectedId} tr={tr} lang={lang} selectedId={selectedId} onGo={go} />}
            {screen === "review"    && <Review key={clipTick} selectedId={selectedId} tr={tr} lang={lang} onBack={() => go("clips")} onGo={go} />}
            {screen === "form"      && <Form key={selectedId} tr={tr} lang={lang} selectedId={selectedId} onGo={go} />}
            {screen === "compare"   && <Compare tr={tr} lang={lang} onBack={() => go("review")} />}
            {!split && screen === "session" && selected && <SessionLogger key={selectedId} lang={lang} tr={tr} selectedId={selectedId} />}
            {!split && screen === "rubric"    && <RubricAssessment key={selectedId} tr={tr} selectedId={selectedId} />}
            {screen === "exercises" && <Exercises lang={lang} tr={tr} />}
            {!split && screen === "goals"     && <GoalsTracker      lang={lang} tr={tr} selectedId={selectedId} />}
            {screen === "plans"     && <Plans tr={tr} onOpen={openPlan} />}
            {screen === "planner"   && <PeriodizationPlanner key={planId || "none"} lang={lang} tr={tr} planId={planId} onBack={() => go("plans")} />}
            {screen === "stats"     && <Stats key={selectedId} tr={tr} lang={lang} selectedId={selectedId} onGo={go} />}
            {screen === "report"    && <Report key={selectedId} tr={tr} lang={lang} selectedId={selectedId} />}
            {screen === "equipment" && selected && <div className="screen"><div className="flex flex-col gap-6"><h2 className="mb-0">{tr.equip.title}</h2><Box className="mx-auto w-full max-w-3xl"><EquipmentView key={selectedId} tr={tr} lang={lang} athleteId={selectedId} onSaved={() => setAthletesTick((n) => n + 1)} /></Box></div></div>}
            {screen === "settings"  && <Settings          lang={lang} tr={tr} onDataCleared={() => { setSelectedId(""); setDraft(null); setAthletesTick((n) => n + 1); }} onGo={go} />}
            {screen === "legal"     && <Legal lang={lang} />}
            </Fragment>
          </main>

          {call && <OnlineSession role="coach" archerId={call.archerId} athlete={call.athlete} name={call.athlete.name} tr={tr} onOpenClip={openClip} onClose={() => setCall(null)} />}
          <nav className="stage-nav" aria-label="ERA Lab">
            {STAGES.map((s) => (
              <button key={s.key} className={`stage-btn ${s.key === CENTER ? "go" : ""} ${stage.key === s.key ? "active" : ""}`}
                aria-current={stage.key === s.key ? "page" : undefined} onClick={() => goStage(s)}>
                {s.key === CENTER ? <span className="disc"><Icon name={s.icon} size={26} />{live.length > 0 && <b className="badge" aria-hidden="true">{live.length}</b>}</span> : <Icon name={s.icon} size={24} />}
                <span className="lbl">{tr.stages[s.key]}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>
    </AppContext.Provider>
    </I18nProvider>
  );
}
