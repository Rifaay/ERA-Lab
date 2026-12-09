import { useEffect, useRef, useState } from "react";
import { MAX } from "./chat";

export default function ChatSheet({ tr, me, name, chat, presets, onClose }) {
  const l = tr.live, [text, setText] = useState(""), [full, setFull] = useState(false), log = useRef(null);
  useEffect(() => { chat.read(); log.current?.scrollTo(0, log.current.scrollHeight); }, [chat.msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = (t) => { if (chat.send(t)) { setText(""); setFull(false); } else setFull(true); };
  const note = !chat.on ? l.chatSignIn : chat.state === "denied" ? l.chatDenied : chat.state !== "open" ? l.chatOffline : l.chatNote;
  const title = l.chatTitle.replace("{name}", name);
  return (
    <div className="rg-sheet-wrap" onClick={onClose}>
      <div className="rg-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="rg-sheet-head"><h3>{title}</h3><button className="btn-ghost" onClick={onClose}>{l.close}</button></div>
        <p className="muted" role="status">{note}</p>
        <p className="muted" style={{ fontSize: 11, wordBreak: "break-all" }}>{/* TEMP debug */}{me} · {chat.state} · …{chat.topic.slice(-6)} · {chat.dbg.join(" | ")}</p>
        <div className="chat-log" ref={log} aria-live="polite">{chat.msgs.map((m, i) => <p key={i} className={`chat-bub ${m.from === me ? "mine" : ""}`}>{m.text}</p>)}</div>
        <form className="note-box" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <div className="chip-list">{presets.map((p) => <button key={p} type="button" className="chip" onClick={() => send(p)}>{p}</button>)}</div>
          <div className="note-row">
            <input value={text} maxLength={MAX} placeholder={l.chatPlaceholder.replace("{name}", name)} aria-label={l.chatPlaceholder.replace("{name}", name)} onChange={(e) => { setText(e.target.value); setFull(false); }} />
            <button className="btn-primary small" disabled={!text.trim()}>{l.noteSend}</button>
          </div>
          {full && <p className="error-msg" role="alert">{chat.state === "open" ? l.chatSlow : l.chatOffline}</p>}
        </form>
      </div>
    </div>
  );
}
