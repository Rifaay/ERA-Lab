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
import { MenuProvider, MenuButton, Menu, MenuItem } from "@ariakit/react";
import EndVideo from "../EndVideo";
import { localize } from "../digits";
import { configured, signedIn } from "../sync";
import { forgetArcherSession } from "../archer";
import SwipeRow from "../SwipeRow";

const PHONE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches; // phones get the PDF only: the web file opens plain there

const TYPES = ["Technical", "Physical", "Mental", "Competition", "Mixed"];

export default function SessionLogger({ lang, tr, selectedId }) {
  const s = tr.session;
  const athletes = getAthletes();
  const athlete = athletes.find((a) => a.id === selectedId) || null;
  const wide = useWide();
  const [sessions, setSessions] = useState(() => getSessions().filter((x) => x.athleteId === selectedId).reverse().slice(0, 12));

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
    setSessions(getSessions().filter((x) => x.athleteId === selectedId).reverse().slice(0, 12));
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
      <h2>{s.title}</h2>

      {sessions.length === 0 && <div className="card"><p className="muted">{s.noSessions}</p></div>}
      {sessions.length > 0 && (
        <>
          <h3 style={{ color: "var(--txm)", marginBottom: 8, marginTop: 4 }}>{s.history}</h3>
          {sessions.map((sess) => (
            <SwipeRow key={sess.id} className="swipe-card" label={tr.results.del} onDelete={async () => { if (!window.confirm(s.confirmDel)) return false; await handleDelete(sess.id); }}>
            <div className="card sess-card">
              <div className="sess-row">
                <button type="button" className="sess-open" disabled={!sess.range} onClick={() => sess.range && setViewing(sess.range)}>
                  <span className="sess-main">
                    <b>{sess.date}</b>
                    <small>{[s.types[TYPES.indexOf(sess.type)] ?? sess.type, sess.duration && `${sess.duration} ${tr.common.min}`, sess.arrows && `${sess.arrows} ${tr.range.arrowsWord}`].filter(Boolean).join(" · ")}{sess.ramadan && <Icon name="moon" size={13} label={tr.session.ramadan} />}</small>
                  </span>
                  {sess.score && <span className="sess-score" dir="ltr">{sess.score}{sess.outOf ? <small>/{sess.outOf}</small> : null}</span>}
                  {sess.range && <Icon name={lang === "ar" ? "prev" : "next"} size={18} />}
                </button>
                <MenuProvider placement={lang === "ar" ? "bottom-start" : "bottom-end"}>
                  <MenuButton className="sess-more" aria-label={tr.range.ov.more}><Icon name="more" size={20} /></MenuButton>
                  <Menu className="menu" gutter={4} portal>
                    {sess.range && <MenuItem className="menu-item" hideOnClick onClick={() => setVideos(videos === sess.id ? null : sess.id)}><Icon name="clip" size={18} />{tr.clips.endVideo}</MenuItem>}
                    {sess.range && <MenuItem className="menu-item" hideOnClick onClick={() => makePdf(sess.range, tr, lang)}><Icon name="download" size={18} />{tr.range.pdf}</MenuItem>}
                    {sess.range && !PHONE && <MenuItem className="menu-item" hideOnClick onClick={() => downloadScorecard(sess.range)}><Icon name="file" size={18} />{tr.range.file}</MenuItem>}
                    <MenuItem className="menu-item danger" hideOnClick onClick={() => handleDelete(sess.id)}><Icon name="trash" size={18} />{tr.results.del}</MenuItem>
                  </Menu>
                </MenuProvider>
              </div>
              {sess.test && <TuningVerdict tr={tr} s={sess.test} />}
              {sess.notes && <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>{sess.notes}</p>}
              {videos === sess.id && sess.range.ends.filter((e) => e.arrows.length).map((e) => <EndVideo key={e.end} tr={tr} athlete={athlete} sessionId={sess.range.session_id} end={e.end} />)}
            </div>
            </SwipeRow>
          ))}
        </>
      )}
    </div>
  );
  return wide && viewing
    ? <div className="sess-split">{list}<div className="sess-pane"><OverviewScreen key={viewing.session_id} s={viewing} tr={tr} lang={lang} onClosed={() => setViewing(null)} /></div></div>
    : list;
}
