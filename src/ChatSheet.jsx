import { useEffect, useRef, useState } from "react";
import Grip from "./Grip";
import { createPortal } from "react-dom";
import { MAX } from "./chat";

// inline: the same chat as a column beside the page instead of a box over it.
export default function ChatSheet({ tr, me, name, chat, presets, onClose, inline, lang }) {
  const l = tr.live, [text, setText] = useState(""), [full, setFull] = useState(false), log = useRef(null);
  useEffect(() => { chat.read(); log.current?.scrollTo(0, log.current.scrollHeight); }, [chat.msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = (t) => { if (chat.send(t)) { setText(""); setFull(false); } else setFull(true); };
  const note = !chat.on ? l.chatSignIn : chat.state === "denied" ? l.chatDenied : chat.state !== "open" ? l.chatOffline : l.chatNote;
  const title = l.chatTitle.replace("{name}", name);
  const head = <div className="rg-sheet-head"><h3>{title}</h3>{!inline && <button className="btn-ghost" onClick={onClose}>{l.close}</button>}</div>;
  const dir = lang === "ar" ? "rtl" : "ltr";
  const body = (<>
        {head}
        <p className="muted" role="status">{note}</p>
        <div className="chat-log" ref={log} aria-live="polite">{chat.msgs.map((m, i) => <p key={i} className={`chat-bub ${m.from === me ? "mine" : ""}`}>{m.text}</p>)}</div>
        <form className="note-box" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <div className="chip-list">{presets.map((p) => <button key={p} type="button" className="chip" onClick={() => send(p)}>{p}</button>)}</div>
          <div className="note-row">
            <input value={text} maxLength={MAX} placeholder={l.chatPlaceholder.replace("{name}", name)} aria-label={l.chatPlaceholder.replace("{name}", name)} onChange={(e) => { setText(e.target.value); setFull(false); }} />
            <button className="btn-primary small" disabled={!text.trim()}>{l.noteSend}</button>
          </div>
          {full && <p className="error-msg" role="alert">{chat.state === "open" ? l.chatSlow : l.chatOffline}</p>}
        </form>
  </>);
  if (inline) return <aside className="chat-dock" aria-label={title}>{body}</aside>;
  // In the body, not in the screen: a screen's own fade makes a stacking context that left the sheet under the tab bar.
  return createPortal(
    <div className="rg-sheet-wrap" dir={dir} lang={lang} onClick={onClose}>
      <div className="rg-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}><Grip onClose={onClose} />{body}</div>
    </div>, document.body);
}
