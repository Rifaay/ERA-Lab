import { useEffect, useState } from "react";
import {
  deleteAccount, account, signedIn, resetting, role, loadRole, passwordProblem, signIn, signUp, resendSignup, sendReset, setPassword, verifyEmailCode,
  factors, enrollApp, verifyApp, verifyAny, signOut, syncNow, deleteCloudCopy, lastSync, conflicts, paused, resumeSync,
} from "../sync";
import { digits } from "../lock";
import { turnOff } from "../push";
import { setUi } from "../ui";
import { UsernameLine } from "../PeopleViews";
import { Button } from "@/components/ui/button";
import { Field, Input } from "../components/parts";

// The sign-in form. Inside the coach's or the archer's app it is fixed to that role (`as`). On the welcome page `as` is
// left out: signing in needs no role (the account knows it), and creating an account asks coach or archer.
// Coach: email + password, then a code from an authenticator app; until both are done the database answers nothing
// (migrations/0003) and the app doesn't sync. Archer: email + password only; an archer's account can reach nothing
// but the sessions their own phone uploads (migrations/0004).
export default function Account({ tr, as, onChange, invited = false, onLegal }) {
  const s = tr.sync;
  const [pick, setPick] = useState(invited ? "archer" : "coach"); // creating an account on the welcome page
  const coach = (as || (account() ? role() : pick)) === "coach";
  const [, setTick] = useState(0);
  const refresh = () => { setTick((n) => n + 1); onChange?.(); };
  const [mode, setMode] = useState(invited ? "up" : "in"); // signed out: in | up | reset, then signup | recovery while waiting for the emailed code
  const [email, setEmail] = useState(account);
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [wait, setWait] = useState(0); // seconds before the emailed code can be sent again
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);
  const [code, setCode] = useState("");
  const [app, setApp] = useState(null); // step 2: { id, qr?, secret? }
  const [backup, setBackup] = useState(null); // signed in, adding a second authenticator: { id, qr, secret }
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [agree, setAgree] = useState(false); // sign-up: privacy policy and terms
  const [adult, setAdult] = useState(false); // sign-up: 18 or older
  const [miss, setMiss] = useState(0); // wrong email codes: each one shakes the field
  useEffect(() => { // the session was ended from another device
    const gone = () => { setApp(null); setTick((n) => n + 1); onChange?.(); };
    window.addEventListener("racm-signed-out", gone);
    return () => window.removeEventListener("racm-signed-out", gone);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const done = coach ? signedIn() : Boolean(account());
  const stage = !account() ? "out" : !done ? "step2" : resetting() ? "newpw" : "in";

  const why = (e) => {
    if (e.status === 429) return s.tooMany;
    if (navigator.onLine === false || e instanceof TypeError) return s.offline;
    return { invalid_credentials: s.badLogin, email_not_confirmed: s.notConfirmed, weak_password: s.weak, mfa_verification_failed: s.badCode, otp_expired: s.oldCode, signup_disabled: s.signupOff, user_banned: s.banned }[e.code]
      || (stage === "step2" && /totp|code/i.test(e.message) ? s.badCode : e.message);
  };
  const run = async (fn) => {
    setBusy(true); setErr(""); setMsg("");
    try { await fn(); } catch (e) { setErr(e.shown || why(e)); }
    setBusy(false);
  };
  const weak = (p) => ({ short: s.short, email: s.emailInPw, common: s.common })[passwordProblem(p, email)] || "";
  const report = (r) => setMsg(r.paused ? s.paused : s.done.replace("{sent}", r.sent).replace("{received}", r.received));
  // An archer's account can't be used as a coach's, or the other way round: the two apps keep different data. Signed in
  // from the wrong app (an archer who tapped "continue without an account" lands in the coach's), this device switches
  // to the account's own app, still signed in; it used to sign out and leave the archer stuck in the coach's app.
  const sameRole = async () => {
    const r = await loadRole();
    if (!as || r === as) return;
    setUi({ role: r, local: false });
    location.reload();
    throw Object.assign(new Error("role"), { shown: coach ? s.isArcher : s.isCoach }); // stops here while the page reloads
  };

  // Step 2: find the coach's authenticator, or start setting one up.
  useEffect(() => {
    if (stage !== "step2" || app) return;
    let live = true;
    factors()
      .then(async (list) => { const ok = list.find((x) => x.status === "verified"); const next = ok ? { id: ok.id } : await enrollApp(); if (live) setApp(next); })
      .catch((e) => live && setErr(why(e)));
    return () => { live = false; };
  }, [stage, app]); // eslint-disable-line react-hooks/exhaustive-deps

  const out = async (everywhere) => {
    // "Everywhere" goes first: if the server isn't reached it fails with this phone still signed in and still notified.
    if (everywhere) { await signOut(true); await turnOff(); } else await signOut(false, turnOff);
    setApp(null); setBackup(null); setCode(""); setPw(""); setChanging(false); refresh();
  };
  const msgs = <>
    {msg && <p className="font-semibold text-primary" role="status">{msg}</p>}
    {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
  </>;
  const pwField = (label, auto) => (
    <Field label={label}>
      <span className="flex gap-2">
        <Input className="min-w-0 flex-1" type={showPw ? "text" : "password"} autoComplete={auto} value={pw} onChange={(e) => setPw(e.target.value)} />
        <Button type="button" variant="outline" className="h-11 px-3" onPress={() => setShowPw(!showPw)}>{showPw ? s.hide : s.show}</Button>
      </span>
    </Field>
  );
  const resend = () => run(async () => {
    await (mode === "signup" ? resendSignup(email.trim().toLowerCase()) : sendReset(email.trim().toLowerCase()));
    setMsg(s.resent); setWait(60); // Supabase sends one email a minute to the same address
  });
  const codeField = (
    <Field label={s.code}>
      <Input inputMode="numeric" autoComplete="one-time-code" dir="ltr" value={code} onChange={(e) => setCode(digits(e.target.value, 6))} />
    </Field>
  );
  const qr = (x) => (
    <div className="flex flex-col items-center gap-2">
      <img src={x.qr} alt="" width="180" height="180" />
      <p className="text-sm text-muted-foreground">{s.secret} <code dir="ltr">{x.secret}</code></p>
    </div>
  );
  // Where the coach is in signing in. Archers have one step, so they get no stepper.
  const steps = coach && stage !== "in" && (as || account() || mode === "up" || mode === "signup") && (
    <ol className="grid list-none grid-cols-2 gap-2" aria-label={s.stepsLabel}>
      {[s.stepAccount, s.stepApp].map((label, i) => {
        const at = stage === "out" ? 0 : 1;
        return <li key={label} className={`flex items-center justify-center gap-2 rounded-lg px-2 py-3 text-sm font-semibold ${i < at ? "bg-muted" : i === at ? "bg-foreground text-background" : "border border-border text-muted-foreground"}`} aria-current={i === at ? "step" : undefined}><b>{i < at ? "✓" : i + 1}</b>{label}</li>;
      })}
    </ol>
  );

  const emailed = mode === "signup" || mode === "recovery";
  if (stage === "out" && emailed) return (
    <div className="flex flex-col gap-4">
      {steps}
      <p className="text-lg font-bold">{s.checkEmail}</p>
      <p className="text-sm text-muted-foreground">{(mode === "signup" ? s.confirmSent : s.resetSent)} <b dir="ltr">{email.trim().toLowerCase()}</b></p>
      <form className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        run(async () => { await verifyEmailCode(email.trim().toLowerCase(), code, mode).catch((e) => { setMiss((n) => n + 1); throw e; }); setCode(""); if (mode === "signup") await sameRole(); refresh(); });
      }}>
        <Field label={s.emailCode}>
          <span key={miss} className={miss ? "shake" : undefined}><Input className="text-center text-2xl tracking-widest" inputMode="numeric" autoComplete="one-time-code" dir="ltr" autoFocus value={code} onChange={(e) => setCode(digits(e.target.value, 8))} /></span>
        </Field>
        <Button type="submit" className="h-11 w-full text-base font-bold" isDisabled={busy || code.length < 6}>{s.useCode}</Button>
        <p className="text-sm text-muted-foreground">{s.noEmail}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" className="h-11 px-4" isDisabled={busy || wait > 0} onPress={resend}>{wait > 0 ? s.resendIn.replace("{n}", wait) : s.resend}</Button>
          <Button type="button" variant="outline" className="h-11 px-4" onPress={() => { setMode(mode === "signup" ? "up" : "reset"); setCode(""); setErr(""); setMsg(""); }}>{s.changeEmail}</Button>
        </div>
        {msgs}
      </form>
    </div>
  );

  if (stage === "out") return (
    <div className="flex flex-col gap-4">
      {steps}
      {mode !== "reset" && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1.5" role="group">
          {[["in", s.signIn], ["up", s.signUp]].map(([k, label]) => (
            <Button key={k} variant="ghost" className={`h-11 font-semibold ${mode === k ? "!bg-foreground !text-background" : ""}`} aria-pressed={mode === k} onPress={() => { setMode(k); setErr(""); setMsg(""); }}>{label}</Button>
          ))}
        </div>
      )}
      {mode === "up" && !as && !invited && (
        <fieldset className="flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1 text-[15px] font-semibold">{s.iam}</legend>
          {[["coach", s.roleCoach, s.roleCoachSub], ["archer", s.roleArcher, s.roleArcherSub]].map(([k, label, sub]) => (
            <label key={k} className="flex min-h-11 cursor-pointer flex-col rounded-lg border border-border p-3 text-foreground has-checked:border-foreground has-checked:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
              <input type="radio" name="role" value={k} className="sr-only" checked={pick === k} onChange={() => setPick(k)} />
              <b>{label}</b><small className="text-muted-foreground">{sub}</small>
            </label>
          ))}
        </fieldset>
      )}
      <p className="text-sm text-muted-foreground">{mode === "reset" ? s.resetIntro : mode === "up" ? (coach ? s.upIntroCoach : s.upIntroArcher) : !as ? s.introAny : (coach ? s.intro : s.introArcher)}</p>
      <form className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        const em = email.trim().toLowerCase();
        if (mode === "reset") return run(async () => { await sendReset(em); setMode("recovery"); setWait(60); });
        if (mode === "up") {
          const w = weak(pw); if (w) return setErr(w);
          return run(async () => {
            const r = await signUp(em, pw, as || pick);
            if (r === "exists") { setMode("in"); setPw(""); setErr(s.exists); }
            else if (r) { setMode("signup"); setPw(""); setWait(60); }
            else { await sameRole(); refresh(); }
          });
        }
        run(async () => {
          try { await signIn(em, pw); } catch (e) {
            if (e.code !== "email_not_confirmed") throw e;
            // left sign-up before typing the emailed code: send a fresh one and go back to that step
            await resendSignup(em).catch((x) => { if (x.status !== 429) throw x; }); // 429: one went out under a minute ago
            setPw(""); setMode("signup"); setWait(60); return;
          }
          setPw(""); await sameRole(); refresh();
        });
      }}>
        <Field label={s.email}>
          <Input type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck="false" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        {mode !== "reset" && pwField(mode === "up" ? s.newPassword : s.password, mode === "up" ? "new-password" : "current-password")}
        {mode === "up" && <>
          <label className="flex min-h-11 flex-row items-start gap-3 text-base font-normal text-foreground"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-foreground" checked={agree} onChange={(e) => setAgree(e.target.checked)} required /><span>{s.agree}{onLegal && <> <Button type="button" variant="ghost" className="h-11 px-2 text-primary" onPress={onLegal}>{s.readPolicy}</Button></>}</span></label>
          <label className="flex min-h-11 flex-row items-start gap-3 text-base font-normal text-foreground"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-foreground" checked={adult} onChange={(e) => setAdult(e.target.checked)} required /><span>{s.adult}</span></label>
        </>}
        <Button type="submit" className="h-11 w-full text-base font-bold" isDisabled={busy || !email.includes("@") || (mode !== "reset" && !pw) || (mode === "up" && !(agree && adult))}>
          {mode === "in" ? s.signIn : mode === "up" ? s.signUp : s.sendReset}
        </Button>
        {mode === "in" && <Button type="button" variant="ghost" className="h-11 px-2 text-primary" onPress={() => { setMode("reset"); setErr(""); }}>{s.forgot}</Button>}
        {mode === "reset" && <Button type="button" variant="ghost" className="h-11 px-2 text-primary" onPress={() => { setMode("in"); setErr(""); }}>{s.back}</Button>}
        {msgs}
      </form>
    </div>
  );

  if (stage === "step2") return (
    <div className="flex flex-col gap-4">
      {steps}
      <p className="text-lg font-bold">{app?.qr ? s.setup : s.step2}</p>
      <p className="text-sm text-muted-foreground">{app?.qr ? s.setupIntro : s.step2Intro}</p>
      {app?.qr && qr(app)}
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); run(async () => { await (app.qr ? verifyApp(app.id, code) : verifyAny(code)); setCode(""); await sameRole(); refresh(); report(await syncNow()); }); }}>
        {codeField}
        <Button type="submit" className="h-11 w-full text-base font-bold" isDisabled={busy || !app || code.length !== 6}>{s.verify}</Button>
        <Button type="button" variant="ghost" className="h-11 px-2 text-primary" onPress={() => run(() => out(false))}>{s.back}</Button>
        {!app?.qr && <p className="text-sm text-muted-foreground">{s.lostApp}</p>}
        {msgs}
      </form>
    </div>
  );

  const newPw = (title, intro) => (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      const w = weak(pw); if (w) return setErr(w);
      run(async () => { await setPassword(pw); setPw(""); setChanging(false); setMsg(s.pwChanged); refresh(); });
    }}>
      <p className="text-lg font-bold">{title}</p>
      {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
      {pwField(s.newPassword, "new-password")}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="h-11 px-5" isDisabled={busy || !pw}>{s.changePw}</Button>
        {changing && <Button type="button" variant="outline" className="h-11 px-4" onPress={() => { setChanging(false); setPw(""); setErr(""); }}>{tr.lock.cancel}</Button>}
      </div>
    </form>
  );

  if (stage === "newpw") return <div className="flex flex-col gap-4">{newPw(s.setNew, s.setNewIntro)}{msgs}</div>;

  const kept = conflicts().length;
  return (
    <div className="flex flex-col gap-4">
      <p><b>{s.signedIn.replace("{email}", account())}</b></p>
      {(!coach || signedIn()) && <UsernameLine tr={tr} />}
      {coach && <>
        <p className="font-semibold text-primary">✓ {s.twoStep}</p>
        <p className="text-sm text-muted-foreground">{lastSync() ? s.last.replace("{when}", new Date(lastSync()).toLocaleString()) : s.never}</p>
        <p className="text-sm text-muted-foreground">{s.minors}</p>
        {paused() && <p className="font-semibold text-destructive" role="status">{paused() === "empty" ? s.pausedEmpty : s.paused} <Button type="button" variant="ghost" className="h-11 px-2 text-primary" isDisabled={busy} onPress={() => run(async () => { resumeSync(); report(await syncNow()); refresh(); })}>{s.resume}</Button></p>}
        {kept > 0 && <p className="text-sm text-muted-foreground">{s.conflicts.replace("{n}", kept)}</p>}
      </>}
      <div className="flex flex-wrap gap-3">
        {coach && <Button type="submit" className="h-11 px-5" isDisabled={busy} onPress={() => run(async () => report(await syncNow()))}>{busy ? s.syncing : s.syncNow}</Button>}
        {!changing && <Button type="submit" variant="outline" className="h-11 px-4" isDisabled={busy} onPress={() => { setChanging(true); setMsg(""); }}>{s.changePw}</Button>}
        {coach && !backup && <Button type="submit" variant="outline" className="h-11 px-4" isDisabled={busy} onPress={() => run(async () => { setCode(""); setBackup(await enrollApp()); })}>{s.addBackup}</Button>}
        <Button type="submit" variant="outline" className="h-11 px-4" isDisabled={busy} onPress={() => run(() => out(false))}>{s.signOut}</Button>
        <Button type="submit" variant="outline" className="h-11 px-4" isDisabled={busy} onPress={() => window.confirm(s.confirmAll) && run(() => out(true))}>{s.signOutAll}</Button>
      </div>
      {changing && newPw(s.changePw)}
      {backup && (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); run(async () => { await verifyApp(backup.id, code); setBackup(null); setCode(""); setMsg(s.backupAdded); }); }}>
          <p className="text-lg font-bold">{s.addBackup}</p>
          <p className="text-sm text-muted-foreground">{s.backupIntro}</p>
          {qr(backup)}
          {codeField}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" className="h-11 px-5" isDisabled={busy || code.length !== 6}>{s.verify}</Button>
            <Button type="button" variant="outline" className="h-11 px-4" onPress={() => { setBackup(null); setCode(""); setErr(""); }}>{tr.lock.cancel}</Button>
          </div>
        </form>
      )}
      {msgs}
      <div className="flex flex-wrap gap-3 border-t border-border pt-4">
        {coach && <Button type="submit" variant="destructive" className="h-11 px-4" isDisabled={busy}
          onPress={() => window.confirm(s.confirmDelete) && run(async () => { await deleteCloudCopy(); await out(false); setMsg(s.deleted); })}>{s.deleteCloud}</Button>}
        <Button type="submit" variant="destructive" className="h-11 px-4" isDisabled={busy}
          onPress={() => window.confirm(coach ? s.confirmDeleteAccount : s.confirmDeleteAccountArcher) && run(async () => { await turnOff(); await deleteAccount(); setApp(null); setBackup(null); setCode(""); setPw(""); setChanging(false); refresh(); setMsg(s.accountDeleted); })}>{s.deleteAccount}</Button>
      </div>
    </div>
  );
}
