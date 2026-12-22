import { useState } from "react";
import { useApp } from "../context";
import { pushSupported, needsHomeScreen, pushState, turnOn, turnOff, setKind, kindsFor, isOn } from "../push";
import { Button } from "@/components/ui/button";
import { Tick } from "../components/parts";

// Settings → Notifications, for the signed-in account on this phone. Each kind can be switched off on its own.
export default function Notifications({ tr }) {
  const n = tr.push, { lang } = useApp();
  const [state, setState] = useState(pushState);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (fn) => {
    setBusy(true); setErr("");
    try { await fn(); } catch (e) { setErr(e.code === "denied" ? n.denied : e.code === "gone" ? n.gone : navigator.onLine === false || e instanceof TypeError ? tr.sync.offline : e.message); }
    setState(pushState()); setBusy(false);
  };

  if (!pushSupported()) return <p className="text-muted-foreground">{needsHomeScreen() ? n.homeScreen : n.unsupported}</p>;
  if (!state) return <>
    <p className="text-muted-foreground">{n.intro}</p>
    {Notification.permission === "denied" ? <p className="text-muted-foreground">{n.denied}</p>
      : <Button className="h-11 self-start px-5" isDisabled={busy} onPress={() => run(() => turnOn(lang))}>{n.turnOn}</Button>}
    {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
  </>;
  return <>
    {kindsFor().map((k) => (
      <Tick key={k} checked={Boolean(isOn(state.prefs, k))} disabled={busy} onChange={(e) => run(() => setKind(k, e.target.checked, lang))}>
        <span>{n.kinds[k]}<br /><small className="text-muted-foreground">{n.about[k]}</small></span>
      </Tick>
    ))}
    <Button variant="outline" className="h-11 self-start px-4" isDisabled={busy} onPress={() => run(turnOff)}>{n.turnOff}</Button>
    {err && <p className="font-semibold text-destructive" role="alert">{err}</p>}
  </>;
}
