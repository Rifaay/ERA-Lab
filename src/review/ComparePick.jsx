import { useEffect, useState } from "react";
import Sheet, { closeSheet } from "../Sheet";
import { Who } from "../RangePickers";
import { Button } from "@/components/ui/button";
import { listClips } from "../clipStore";
import { getAthletes, getReviews } from "../storage";
import { FAULTS } from "../clips";
import { pickList } from "../compare.js";
import { fill } from "../fill.js";

// "Compare with…" from the Analyse screen: the same archer or another, then one of that archer's clips.
// The sheet closes through Back (it added a history entry), and only then does the next screen open.
export default function ComparePick({ tr, lang, clipId, athleteId, onClosed, onPick, onOpenClip }) {
  const c = tr.cmp, cl = tr.clips;
  const [clips, setClips] = useState(null);
  const [step, setStep] = useState("choose"); // choose | archer | clips
  const [who, setWho] = useState("");
  useEffect(() => { listClips().then(setClips).catch(() => setClips([])); }, []);

  const leave = (then) => {
    const once = () => { window.removeEventListener("popstate", once); then(); };
    window.addEventListener("popstate", once);
    closeSheet();
  };
  const archer = getAthletes().find((a) => a.id === who);
  const reviews = Object.fromEntries(getReviews().map((r) => [r.id, r]));
  const rows = clips && who ? pickList({ clips, reviews, current: clipId, archerId: who }) : [];
  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  const text = (r) => {
    const sh = r.shot, when = new Date(r.recordedAt).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const where = sh ? (sh.whole ? fill(cl.wholeEnd, sh) : fill(cl.endArrow, { end: sh.end, n: sh.arrow })) + (sh.score != null ? ` · ${sh.score}` : "") : c.unlinked;
    const tags = r.verdict === "good" ? cl.good : r.faults.map((f) => tr.quick.faults[FAULTS.indexOf(f)] || f).join(", ");
    return { head: where, sub: `${when}${tags ? ` · ${tags}` : ""}` };
  };

  return (
    <Sheet label={c.title} closeLabel={tr.lab.close} lang={lang} onClosed={onClosed}>
      <div className="flex flex-col gap-4 pt-2">
        <h3 className="mb-0">{c.title}</h3>
        {step === "choose" && (
          <>
            <Button className="h-11" isDisabled={!athleteId} onPress={() => { setWho(athleteId); setStep("clips"); }}>{c.same}</Button>
            {!athleteId && <p className="text-sm text-muted-foreground">{c.noSame}</p>}
            <Button variant="outline" className="h-11" onPress={() => setStep("archer")}>{c.other}</Button>
          </>
        )}
        {step === "archer" && (
          <>
            <Who label={c.pickArcher} selectedId="" onPick={(id) => { setWho(id); setStep("clips"); }} />
            <Button variant="ghost" className="h-11" onPress={() => setStep("choose")}>{c.back}</Button>
          </>
        )}
        {step === "clips" && (
          <>
            <p className="mb-0 text-sm">{fill(c.pickClip, { name: archer?.name || "" })}</p>
            {!clips ? <p className="text-sm text-muted-foreground">{c.loading}</p>
              : !rows.length ? <p className="text-sm text-muted-foreground">{fill(c.noClips, { name: archer?.name || "" })}</p>
              : (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {rows.map((r) => {
                    const t = text(r);
                    return (
                      <li key={r.id}>
                        <Button variant={r.suggested ? "default" : "outline"} className="h-auto min-h-11 w-full flex-col items-start gap-0.5 whitespace-normal py-2 text-start"
                          onPress={() => leave(() => (r.ready ? onPick(r.id) : onOpenClip(r.id)))}>
                          <b>{t.head}</b>
                          <small>{t.sub}</small>
                          {r.suggested && <small>{c.suggested}</small>}
                          {!r.ready && <small>{c.notReady} · {c.openIt}</small>}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            <Button variant="ghost" className="h-11" onPress={() => setStep("choose")}>{c.back}</Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
