import { useEffect, useState } from "react";
import Account from "./screens/Account";
import Legal from "./screens/Legal";
import Icon from "./icons";
import Logo from "./Logo";
import { configured, account, signedIn, signOut, role, resetting } from "./sync";
import { turnOff } from "./push";
import { claim, claimStatus, loadLink, myLink, INVITE_RE } from "./archer";
import { getUi, setUi } from "./ui";
import { FindPeople, Requests, UsernameLine } from "./PeopleViews";
import { requestLink, problem } from "./people";
import { Button } from "@/components/ui/button";
import { Box, Field, Input } from "./components/parts";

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
  // The code box waits for the server to say this account has no coach yet: shown while still asking, or after the
  // question failed, it sent linked archers looking for a code until they reopened the app.
  const [answer, setAnswer] = useState(null); // { who, ok } from the last time the server was asked
  const [tries, setTries] = useState(0);
  const link = answer?.who !== account() ? "checking" : answer.ok ? "none" : "failed";
  useEffect(() => {
    if (!signedArcher) return;
    if (myLink()) return finish("archer");
    let live = true;
    const who = account();
    loadLink().then(async (l) => {
      if (!live) return;
      if (l) return finish("archer");
      const st = await claimStatus(); // failing counts as not knowing: an archer awaiting approval isn't asked again
      if (!live) return;
      setAnswer({ who, ok: true });
      if (st.state === "waiting") setWaiting(st.name); else if (INVITE_RE.test(invited)) join(); // came by link: ask to join straight away
    }).catch((e) => {
      if (!live) return;
      setAnswer({ who, ok: false });
      if (!(e instanceof TypeError) && navigator.onLine !== false) import("./errors.js").then((m) => m.recordError(e, "link")).catch(() => {}); // no signal is not a fault
    });
    return () => { live = false; };
  }, [signedArcher, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // asks again by itself
    if (!signedArcher || link !== "failed") return;
    const t = setTimeout(() => setTries((n) => n + 1), 3000);
    return () => clearTimeout(t);
  }, [signedArcher, link, answer]);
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
        <div className="backbar"><Button variant="ghost" className="h-11 px-2" onPress={() => setLegal(false)}><Icon name="prev" size={16} />{tr.sync.back}</Button></div>
        <Legal lang={lang} />
      </div>}
      <div className="welcome-body" id="welcome-content" tabIndex="-1" hidden={legal}>
        {!signedArcher && <>
          <section className="flex items-center gap-5 rounded-xl bg-black p-5 text-white" aria-labelledby="welcome-title">
            <div className="flex-none rounded-lg bg-white p-2" aria-hidden="true"><Logo size={56} /></div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#ffff00]">{w.sub || "Coach and archer workspace"}</p>
              <h1 id="welcome-title" className="mb-1 text-white">{w.title}</h1>
              <p className="max-w-none text-white/80">{w.heroDescription || "Sign in to coach athletes, track progress, plan training, and review every session."}</p>
            </div>
          </section>
          {invited && <p className="font-semibold text-primary">✓ {w.invited}</p>}
          {configured
            ? <Box><Account tr={tr} onChange={changed} invited={Boolean(invited)} onLegal={() => { setLegal(true); scrollTo(0, 0); }} /></Box>
            : <p className="text-muted-foreground">{w.noCloud}</p>}
          {!configured && <Button variant="outline" className="h-12 w-full text-base font-bold" onPress={() => finish("coach", true)}>{w.open}</Button>}
        </>}

        {signedArcher && waiting && <>
          <h1>{w.waitTitle}</h1>
          <Box><p><b>{w.waitFor.replace("{name}", waiting)}</b></p><p className="text-muted-foreground">{w.waitBody}</p></Box>
          <Button variant="outline" className="h-11 self-start px-4" onPress={() => { setWaiting(""); setCode(""); }}>{w.waitTry}</Button>
        </>}
        {signedArcher && !waiting && link !== "none" && <>
          <h1 role="status">{link === "failed" ? w.linkFailed : w.linkCheck}</h1>
          {link === "failed" && <Button className="h-11 w-full text-base font-bold" onPress={() => { setAnswer(null); setTries((n) => n + 1); }}>{w.linkRetry}</Button>}
          <p className="text-sm text-muted-foreground">{tr.sync.signedIn.replace("{email}", account())}</p>
          <Button variant="outline" className="h-11 self-start px-4" onPress={() => turnOff().then(signOut).then(() => setTick((n) => n + 1))}>{w.otherAccount}</Button>
        </>}
        {signedArcher && !waiting && link === "none" && <>
          <h1>{w.codeTitle}</h1>
          <p className="text-muted-foreground">{w.codeIntro}</p>
          <form onSubmit={join}><Box>
            <Field label={w.code}>
              <Input className="text-center text-2xl tracking-widest" dir="ltr" autoCapitalize="characters" autoComplete="off" spellCheck="false" maxLength={8}
                value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
            </Field>
            <Button type="submit" className="h-11 w-full text-base font-bold" isDisabled={busy || code.length !== 8}>{w.join}</Button>
            {err && err !== tr.people.nameFirst && <p className="font-semibold text-destructive" role="alert">{err}</p>}
          </Box></form>
          <Requests tr={tr} mode="archer" onLinked={() => finish("archer")} />
          {err === tr.people.nameFirst && <><p className="font-semibold text-destructive" role="alert">{err}</p><UsernameLine tr={tr} onSaved={() => setErr("")} /></>}
          <FindPeople tr={tr} label={tr.people.findCoach} busy={busy} onPick={async (u) => {
            setBusy(true); setErr("");
            try { await requestLink(u); setAsked(tr.people.sentTo.replace("{name}", u)); } catch (x) { setErr(problem(x, tr.people)); }
            setBusy(false);
          }} />
          {asked && <p className="font-semibold text-primary" role="status">{asked}</p>}
          <Box><p><b>{w.seeTitle}</b></p><p className="text-muted-foreground">{w.seeBody}</p></Box>
          <p className="text-sm text-muted-foreground">{tr.sync.signedIn.replace("{email}", account())}</p>
          <Button variant="outline" className="h-11 self-start px-4" onPress={() => turnOff().then(signOut).then(() => setTick((n) => n + 1))}>{w.otherAccount}</Button>
        </>}
      </div>
    </main>
  );
}
