import { useState } from "react";
import { fill } from "../fill.js";
import Icon from "../icons";
import Account from "./Account";
import Guide from "./Guide";
import { guide } from "../guide";
import Notifications from "./Notifications";
import { LockSettings } from "../DeviceLock";
import { hasPin } from "../lock";
import { configured, signedIn, forgetBase } from "../sync";
import { getErrors, clearErrors, downloadErrors } from "../errors";
import { openReport } from "../reportEvent";
import { initials } from "../ui";
import { getSettings, saveSettings, exportBackup, importBackup, storageUsageKB, clearAllData, mergeEdit } from "../storage";
import { leaveDevice, logOut } from "../push";
import { useBackLayer, closeSheet } from "../Sheet";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Box, Badge, Field, Input, RowButton, Saved } from "../components/parts";
import ThemePick from "../ThemePick";

export default function Settings({ tr, lang, onDataCleared, onGo }) {
  const s = { ...tr.settings, help: guide[lang].title };
  const [settings, setSettings] = useState(getSettings);
  const [opened, setOpened] = useState(getSettings); // as read: only what is changed here is written over newer data
  const [saved, setSaved] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState("");
  const [usageKB, setUsageKB] = useState(storageUsageKB);
  const [confirmText, setConfirmText] = useState("");
  const [errorCount, setErrorCount] = useState(() => getErrors().length);
  const daysSinceBackup = () => { const t = localStorage.getItem("racm_last_backup"); return t ? Math.floor((Date.now() - new Date(t)) / 864e5) : null; };
  const [backupDays, setBackupDays] = useState(daysSinceBackup);
  const [open, setOpen] = useState(() => (Object.hasOwn(s, history.state?.layer) ? history.state.layer : null)); // null: the list of settings; otherwise the one screen open (the same one after Back from another tab)
  useBackLayer(open, () => setOpen(null));

  const [, setTick] = useState(0); // the status chips re-read the lock and sign-in after a change below
  const changed = () => setTick((n) => n + 1);
  const set = (k, v) => setSettings((x) => ({ ...x, [k]: v }));

  const handleSave = () => {
    const next = mergeEdit(getSettings(), opened, settings);
    saveSettings(next); setSettings(next); setOpened(next);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleRestore = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try { importBackup(ev.target.result); forgetBase(); setSettings(getSettings()); setOpened(getSettings()); setRestoreMsg(s.restoreSuccess); setUsageKB(storageUsageKB()); onDataCleared && onDataCleared(); }
      catch { setRestoreMsg(s.restoreError); }
      setTimeout(() => setRestoreMsg(""), 3000);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleClearAll = async () => {
    if (confirmText !== s.confirmWord) return;
    await leaveDevice();
    await clearAllData();
    setConfirmText("");
    setUsageKB(0);
    onDataCleared && onDataCleared();
  };

  const handleLogout = () => { if (window.confirm(s.logoutConfirm)) logOut(); };

  const pct = Math.min(100, Math.round(usageKB / 50)); // ~5MB quota

  return (
    <div className="screen">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {open && <Button variant="ghost" className="h-11 self-start px-2" onPress={closeSheet}><Icon name="prev" size={16} />{s.title}</Button>}
      <h2 className="mb-0">{open ? s[open] : s.title}</h2>

      {!open && <>
      <Box>
        <div className="flex items-center gap-4">
          <span className="grid size-14 flex-none place-items-center rounded-full bg-black text-xl font-bold text-[#ffff00]" aria-hidden="true">{initials(settings.coachName) || "?"}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <b className="text-lg">{settings.coachName || s.noName}</b>
            {settings.club && <span className="text-muted-foreground">{settings.club}</span>}
            <div className="flex flex-wrap gap-2">
              <Badge tone={hasPin() ? "teal" : "amber"}>{hasPin() ? s.lockOn : s.lockOff}</Badge>
              {configured && <Badge tone={signedIn() ? "teal" : "gray"}>{signedIn() ? s.cloudOn : s.cloudOff}</Badge>}
            </div>
          </div>
        </div>
        {signedIn() && <Button variant="destructive" className="h-11 self-start px-4" onPress={handleLogout}>{s.logout}</Button>}
      </Box>
      <Box>
        <ul className="list-none">
        {[["help", guide[lang].sub], ["profile", settings.coachName ? [settings.coachName, settings.club].filter(Boolean).join(" · ") : s.noName],
          ["security", [hasPin() ? s.lockOn : s.lockOff, configured && (signedIn() ? s.cloudOn : s.cloudOff)].filter(Boolean).join(" · ")],
          ["backup", backupDays == null ? s.noBackupShort : fill(s.lastBackup, { days: backupDays })],
          ["errors", errorCount ? s.errorsSome.replace("{n}", errorCount) : s.errorsNone],
          ["legal", s.legalOpen], ["storage", `${usageKB} ${s.kb} ${s.storageUsed}`], ["danger", s.dangerSub]].map(([k, line]) => (
          <li key={k} className="border-b border-border last:border-b-0">
            <RowButton className="min-h-16" onPress={() => (k === "legal" ? onGo("legal") : setOpen(k))}>
              <span className="flex min-w-0 flex-col"><b>{s[k]}</b><span className="text-sm text-muted-foreground">{line}</span></span>
              <Icon name="next" size={18} />
            </RowButton>
          </li>
        ))}
        </ul>
      </Box>
      <ThemePick words={s.theme} />
      </>}

      {open === "help" && <Guide lang={lang} who="coach" />}
      {open === "profile" && <Box>
        <Field label={s.coachName}><Input value={settings.coachName || ""} autoComplete="name" onChange={(e) => set("coachName", e.target.value)} /></Field>
        <Field label={s.club}><Input value={settings.club || ""} autoComplete="organization" onChange={(e) => set("club", e.target.value)} /></Field>
        <Button className="h-11 self-start px-6" onPress={handleSave}>{s.save}</Button>
        {saved && <Saved>{s.saved}</Saved>}
      </Box>}

      {open === "security" && <>
        <Box title={tr.lock.title}><LockSettings tr={tr} onChange={changed} /></Box>
        {configured && <>
          <Box title={tr.sync.title}><Account tr={tr} as="coach" onChange={changed} /></Box>
          {signedIn() && <Box title={tr.push.title}><Notifications tr={tr} /></Box>}
        </>}
      </>}

      {open === "backup" && <Box>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" className="h-11 px-4" onPress={() => { exportBackup(); setBackupDays(daysSinceBackup()); }}>{s.backupBtn}</Button>
          <label className="relative inline-flex h-11 cursor-pointer items-center justify-center rounded-lg border border-border px-4 text-[15px] font-medium has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            {s.restoreBtn}
            <input type="file" accept=".json" className="sr-only" onChange={handleRestore} />
          </label>
        </div>
        {restoreMsg && <p className="font-semibold text-primary" role="status">{restoreMsg}</p>}
        <p className="text-muted-foreground">{s.backupNote}</p>
        <p className={backupDays == null || backupDays > 7 ? "font-semibold text-destructive" : "text-muted-foreground"}>
          {backupDays == null ? s.noBackup : fill(s.lastBackup, { days: backupDays })}
        </p>
      </Box>}

      {/* Problems: the device's own error log, no outside service */}
      {open === "errors" && <Box>
        <p className="text-muted-foreground">{errorCount ? s.errorsSome.replace("{n}", errorCount) : s.errorsNone}</p>
        {configured && <><Button className="h-11 self-start px-4" onPress={openReport}>{s.reportBtn}</Button>
          <p className="text-muted-foreground">{s.reportHint}</p></>}
        {errorCount > 0 && <div className="flex flex-wrap gap-3">
          <Button variant="outline" className="h-11 px-4" onPress={downloadErrors}>{s.errorsDownload}</Button>
          <Button variant="outline" className="h-11 px-4" onPress={() => { clearErrors(); setErrorCount(0); }}>{s.errorsClear}</Button>
        </div>}
      </Box>}

      {open === "storage" && <Box>
        <div className="flex flex-wrap justify-between gap-2"><span>{usageKB} {s.kb} {s.storageUsed}</span><span className="text-muted-foreground">{s.storageOf.replace("{pct}", pct)}</span></div>
        <Progress aria-label={s.storageUsed} value={pct} />
      </Box>}

      {open === "danger" && <Box className="!border-destructive">
        <p className="text-muted-foreground">{s.confirmClear}</p>
        <div className="flex flex-wrap items-end gap-3">
          <Input className="min-w-0 flex-1 !border-destructive" aria-label={s.confirmWord} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={s.confirmWord} />
          <Button variant="destructive" className="h-11 px-5" isDisabled={confirmText !== s.confirmWord} onPress={handleClearAll}>{s.clearAll}</Button>
        </div>
        {configured && <p className="text-muted-foreground">{s.deleteAccountWhere}</p>}
      </Box>}
      </div>
    </div>
  );
}
