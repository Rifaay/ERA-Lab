import { PHONE } from "../ui.js";
import { TYPES } from "../range.js";
import { shotIn } from "../range";
import { TuningVerdict } from "../TuningViews";
import { useState } from "react";
import { getAthletes, getSessions, deleteSession } from "../storage";
import Icon from "../icons";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import Scorecard from "./Scorecard";
import { scorecardFile, saveHtmlFile } from "../scorecardFile";
import { OverviewScreen, makePdf } from "../SessionOverview";
import useWide from "../useWide";
import { Button } from "@/components/ui/button";
import { Actions, Item, Box, Figure } from "../components/parts";
import EndVideo from "../EndVideo";
import { localize } from "../digits";
import { configured, signedIn } from "../sync";
import { forgetArcherSession } from "../archer";
import SwipeRow from "../SwipeRow";
import { counted } from "../fill";

// By the day shot, not the order saved: a session can arrive late from an archer's phone or another device.
const newest = (id) => getSessions().filter((x) => x.athleteId === id).reverse().sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 12);

export default function SessionLogger({ lang, tr, selectedId }) {
  const s = tr.session;
  const athletes = getAthletes();
  const athlete = athletes.find((a) => a.id === selectedId) || null;
  const wide = useWide();
  const [sessions, setSessions] = useState(() => newest(selectedId));

  // Sessions recorded on the Range screen: the same scorecard web file the Range screen saves when the session ends.
  const sheetOf = (r) => {
    const host = document.createElement("div"), root = createRoot(host);
    flushSync(() => root.render(<Scorecard s={r} tr={tr} lang={lang} />));
    localize(host, lang);
    const html = host.innerHTML;
    root.unmount();
    return html;
  };
  const downloadScorecard = (r) => saveHtmlFile(`Scorecard ${r.session_id}.html`, scorecardFile(sheetOf(r), { lang, title: `Scorecard ${r.session_id}` }));
  const [viewing, setViewing] = useState(null); // the range session whose overview is open
  const [videos, setVideos] = useState(null); // the session whose ends are being linked to clips

  const handleDelete = async (id) => {
    const x = getSessions().find((q) => q.id === id);
    if (x?.fromArcher && shotIn(x)?.session_id && configured && signedIn()) {
      try { await forgetArcherSession(shotIn(x).session_id); } catch { window.alert(tr.sync.offline); return; } // kept here, or it would come back
    }
    deleteSession(id);
    setSessions(newest(selectedId));
  };

  if (!athlete) return (
    <div className="screen">
      <div className="no-athlete">
        <div className="no-athlete-icon"><Icon name="target" size={56} /></div>
        <div className="no-athlete-text">{s.noAthlete}</div>
      </div>
    </div>
  );

  if (viewing && !wide) return <OverviewScreen s={viewing} tr={tr} lang={lang} onClosed={() => setViewing(null)} />;
  const list = (
    <div className="screen">
      <div className="flex flex-col gap-6 !max-w-[1280px]">
      <div><h2 className="mb-0">{s.title}</h2><p className="text-muted-foreground">{athlete.name}</p></div>

      {sessions.length === 0 && <Box><p className="text-muted-foreground">{s.noSessions}</p></Box>}
      {sessions.length > 0 && (
        <>
          <h3 className="mb-0 text-muted-foreground">{s.history}</h3>
          <div className="flex flex-col gap-4">
          {sessions.map((sess) => (
            <SwipeRow key={sess.id} className="swipe-card" label={tr.results.del} onDelete={async () => { if (!window.confirm(s.confirmDel)) return false; await handleDelete(sess.id); }}>
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4">
              <div className="flex items-center gap-2">
                <Button variant="ghost" className="h-auto min-h-12 flex-1 justify-between gap-3 whitespace-normal px-2 py-1 text-start" isDisabled={!sess.range} onPress={() => sess.range && setViewing(sess.range)}>
                  <span className="flex min-w-0 flex-col">
                    <b className="text-base">{sess.date}</b>
                    <small className="text-muted-foreground">{[s.types[TYPES.indexOf(sess.type)] ?? sess.type, sess.duration && `${sess.duration} ${tr.common.min}`, sess.arrows && counted(`${sess.arrows} ${tr.range.arrowsWord}`)].filter(Boolean).join(" · ")}{sess.ramadan && <Icon name="moon" size={13} />}</small>
                  </span>
                  <span className="flex items-center gap-2">
                    {sess.score && <Figure className="text-2xl">{sess.score}{sess.outOf ? <small className="text-sm font-semibold text-muted-foreground">/{sess.outOf}</small> : null}</Figure>}
                    {sess.range && <Icon name="next" size={18} />}
                  </span>
                </Button>
                <Actions label={tr.range.ov.more}>
                  {sess.range && <Item onAction={() => setVideos(videos === sess.id ? null : sess.id)}><Icon name="clip" size={18} />{tr.clips.endVideo}</Item>}
                  {sess.range && <Item onAction={() => makePdf(sess.range, tr, lang)}><Icon name="download" size={18} />{tr.range.pdf}</Item>}
                  {sess.range && !PHONE && <Item onAction={() => downloadScorecard(sess.range)}><Icon name="file" size={18} />{tr.range.file}</Item>}
                  <Item danger onAction={() => handleDelete(sess.id)}><Icon name="trash" size={18} />{tr.results.del}</Item>
                </Actions>
              </div>
              {sess.test && <TuningVerdict tr={tr} s={sess.test} />}
              {sess.notes && <p className="text-sm text-muted-foreground">{sess.notes}</p>}
              {videos === sess.id && sess.range.ends.filter((e) => e.arrows.length).map((e) => <EndVideo key={e.end} tr={tr} athlete={athlete} sessionId={sess.range.session_id} end={e.end} />)}
            </div>
            </SwipeRow>
          ))}
          </div>
        </>
      )}
      </div>
    </div>
  );
  return wide && viewing
    ? <div className="sess-split">{list}<div className="sess-pane"><OverviewScreen key={viewing.session_id} s={viewing} tr={tr} lang={lang} onClosed={() => setViewing(null)} /></div></div>
    : list;
}
