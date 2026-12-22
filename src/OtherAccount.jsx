import { useState } from "react";
import { account, signOut, takeOver } from "./sync";
import { exportBackup } from "./storage";
import { WelcomeTop } from "./Welcome";
import { turnOff } from "./push";
import { Button } from "@/components/ui/button";

// Signed in on a device that holds another account's records: nothing syncs until the choice is made here. The backup
// comes first; erasing is offered only after it, and asks once more.
export default function OtherAccount({ tr, lang, setLang, onDone }) {
  const t = tr.sync.other;
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const erase = async () => {
    if (!window.confirm(t.confirm)) return;
    setBusy(true); await turnOff(); await takeOver(); onDone(); // the other account's notifications stop on this phone too
  };
  return (
    <main className="welcome" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <WelcomeTop tr={tr} lang={lang} setLang={setLang} />
      <div className="welcome-body">
        <h1>{t.title}</h1>
        <p>{t.body.replace("{email}", account())}</p>
        <div className="flex flex-col gap-4">
          <Button className="h-11 w-full text-base font-bold" onPress={() => { exportBackup(); setSaved(true); }}>{t.backup}</Button>
          <Button variant="destructive" className="h-11 w-full text-base font-bold" isDisabled={!saved || busy} onPress={erase}>{t.erase}</Button>
          <Button variant="ghost" className="h-11 text-primary" onPress={() => signOut(false).then(onDone)}>{t.cancel}</Button>
        </div>
      </div>
    </main>
  );
}
