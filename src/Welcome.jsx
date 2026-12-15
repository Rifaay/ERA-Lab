import { useEffect, useState } from "react";
import Account from "./screens/Account";
import Legal from "./screens/Legal";
import Icon from "./icons";
import Logo from "./Logo";
import { configured, account, signedIn, signOut, role, resetting } from "./sync";
import { turnOff } from "./push";
import { claim, claimStatus, loadLink, myLink, INVITE_RE } from "./archer";
import { getUi, setUi } from "./ui";
import { FindPeople, Requests } from "./PeopleViews";
import { requestLink, problem } from "./people";

export function WelcomeTop({ tr, lang, setLang }) {
  return (
    <header className="welcome-top">
      <span className="brand"><span className="logo-tile"><Logo size={36} /></span><span className="wordmark">ERA LAB</span></span>
      <button className="lang-toggle" onClick={() => setLang(lang === "en" ? "ar" : "en")} aria-label={tr.shell.language}>{tr.langToggle}</button>
    </header>
  );
}

// The sign-in page on a device nobody is signed in to. Signing in needs no role: the account says whether this is a
// coach or an archer and the right app opens. Creating an account asks which. With a cloud copy configured, everyone signs in or
// creates an account first; only a build with no cloud copy opens straight into the device-only app. An archer also needs the coach's invite code.
export default function Welcome({ tr, lang, setLang, onDone }) {
  const w = tr.welcome;
  const [, setTick] = useState(0);
  const invited = getUi().invite || ""; // from the coach's invite link
  const [code, setCode] = useState(invited);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [legal, setLegal] = useState(false); // reading the policy from the sign-up form, which stays filled in underneath
  const finish = (r, local = false) => { setUi({ role: r, local, invite: "", loggedOut: false }); onDone(); };

  // A signed-in archer still needs their coach's code, unless this account is linked already (a second phone).
  const signedArcher = Boolean(account()) && role() === "archer" && !resetting();
  const [asked, setAsked] = useState(""); // a coach this archer asked by username, until they accept
  useEffect(() => {
    if (!asked) return;
    const t = setInterval(() => loadLink().then((l) => { if (l) finish("archer"); }).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const [waiting, setWaiting] = useState(""); // the archer profile this person has asked to join, until the coach approves
  const join = async (e) => {
    e?.preventDefault(); setBusy(true); setErr("");
    try { const r = await claim(code); setWaiting(r.name); }
    catch (x) { setErr(x.code === "bad_invite" ? w.badCode : /already linked/.test(x.message) ? w.already : navigator.onLine === false || x instanceof TypeError ? tr.sync.offline : x.message); }
    setBusy(false);
  };
  useEffect(() => {
    if (!signedArcher || myLink()) return;
    let live = true;
    loadLink().then(async (l) => {
      if (!live) return;
      if (l) return finish("archer");
      const st = await claimStatus().catch(() => ({}));
      if (!live) return;
      if (st.state === "waiting") setWaiting(st.name); else if (INVITE_RE.test(invited)) join(); // came by link: ask to join straight away
    }).catch(() => {});
    return () => { live = false; };
  }, [signedArcher]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // while waiting, check every few seconds whether the coach has approved
    if (!waiting) return;
    const t = setInterval(() => loadLink().then(async (l) => { if (l) finish("archer"); else if (!(await claimStatus()).state) { setWaiting(""); setCode(""); setErr(w.badCode); } }).catch(() => {}), 5000); // rejected: back to the code box
    return () => clearInterval(t);
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = () => { setTick((n) => n + 1); if (signedIn() && role() === "coach" && !resetting()) finish("coach"); };

  return (
    <main className="welcome" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <a className="skip-link" href="#welcome-content">{lang === "ar" ? "تجاوز إلى المحتوى" : "Skip to main content"}</a>
      <WelcomeTop tr={tr} lang={lang} setLang={setLang} />
      {legal && <div className="welcome-body">
        <div className="backbar"><button className="btn-ghost small" onClick={() => setLegal(false)}><Icon name="prev" size={16} />{tr.sync.back}</button></div>
        <Legal lang={lang} />
      </div>}
      <div className="welcome-body" id="welcome-content" tabIndex="-1" hidden={legal}>
        {!signedArcher && <>
          <section className="welcome-hero" aria-labelledby="welcome-title">
            <div className="welcome-hero-mark" aria-hidden="true"><Logo size={64} /></div>
            <div>
              <p className="welcome-hero-kicker">{w.sub || "Coach and archer workspace"}</p>
              <h1 id="welcome-title">{w.title}</h1>
              <p>{w.heroDescription || "Sign in to coach athletes, track progress, plan training, and review every session."}</p>
            </div>
          </section>
          {invited && <p className="acct-ok">✓ {w.invited}</p>}
          {configured
            ? <div className="card"><Account tr={tr} onChange={changed} invited={Boolean(invited)} onLegal={() => { setLegal(true); scrollTo(0, 0); }} /></div>
            : <p className="muted">{w.noCloud}</p>}
          {!configured && <div className="welcome-local">
            <button className="btn-ghost wide-btn" onClick={() => finish("coach", true)}>{w.open}</button>
          </div>}
        </>}

        {signedArcher && waiting && <>
          <h1>{w.waitTitle}</h1>
          <div className="card"><p><b>{w.waitFor.replace("{name}", waiting)}</b></p><p className="muted">{w.waitBody}</p></div>
          <button className="link-btn" onClick={() => { setWaiting(""); setCode(""); }}>{w.waitTry}</button>
        </>}
        {signedArcher && !waiting && <>
          <h1>{w.codeTitle}</h1>
          <p className="muted">{w.codeIntro}</p>
          <form className="card form" onSubmit={join}>
            <label>{w.code}
              <input className="code-input" dir="ltr" autoCapitalize="characters" autoComplete="off" spellCheck="false" maxLength={8}
                value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
            </label>
            <button className="btn-primary wide-btn" disabled={busy || code.length !== 8}>{w.join}</button>
            {err && <p className="error-msg" role="alert">{err}</p>}
          </form>
          <Requests tr={tr} mode="archer" onLinked={() => finish("archer")} />
          <FindPeople tr={tr} label={tr.people.findCoach} busy={busy} onPick={async (u) => {
            setBusy(true); setErr("");
            try { await requestLink(u); setAsked(tr.people.sentTo.replace("{name}", u)); } catch (x) { setErr(problem(x, tr.people)); }
            setBusy(false);
          }} />
          {asked && <p className="success-msg" role="status">{asked}</p>}
          <div className="card"><p><b>{w.seeTitle}</b></p><p className="muted">{w.seeBody}</p></div>
          <p className="muted">{tr.sync.signedIn.replace("{email}", account())}</p>
          <button className="link-btn" onClick={() => turnOff().then(signOut).then(() => setTick((n) => n + 1))}>{w.otherAccount}</button>
        </>}
      </div>
    </main>
  );
}
