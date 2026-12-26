import { useEffect, useRef, useState } from "react";
import Sheet, { closeSheet } from "./Sheet";
import { MAX } from "./chat";
import { Button } from "@/components/ui/button";
import { Input } from "./components/parts";

// inline: the same chat as a column beside the page instead of a box over it.
export default function ChatSheet({ tr, me, name, chat, presets, onClose, inline, lang }) {
  const l = tr.live, [text, setText] = useState(""), [full, setFull] = useState(false), log = useRef(null);
  useEffect(() => { chat.read(); log.current?.scrollTo(0, log.current.scrollHeight); }, [chat.msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = (t) => { if (chat.send(t)) { setText(""); setFull(false); } else setFull(true); };
  const note = !chat.on ? l.chatSignIn : chat.state === "denied" ? l.chatDenied : chat.state !== "open" ? l.chatOffline : l.chatNote;
  const title = l.chatTitle.replace("{name}", name);
  const head = <div className="rg-sheet-head"><h3>{title}</h3>{!inline && <Button variant="outline" className="h-11 px-4" onPress={closeSheet}>{l.close}</Button>}</div>;
  const body = (<>
        {head}
        <p className="text-sm text-muted-foreground" role="status">{note}</p>
        <div className="chat-log" ref={log} aria-live="polite">{chat.msgs.map((m, i) => <p key={i} className={`chat-bub ${m.from === me ? "mine" : ""}`}>{m.text}</p>)}</div>
        <form className="note-box" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <div className="flex flex-wrap gap-2">{presets.map((p) => <Button key={p} variant="outline" className="h-11 rounded-full px-4" onPress={() => send(p)}>{p}</Button>)}</div>
          <div className="note-row">
            <Input className="min-w-0 flex-1" value={text} maxLength={MAX} placeholder={l.chatPlaceholder.replace("{name}", name)} aria-label={l.chatPlaceholder.replace("{name}", name)} onChange={(e) => { setText(e.target.value); setFull(false); }} />
            <Button type="submit" className="h-11 px-5" isDisabled={!text.trim()}>{l.noteSend}</Button>
          </div>
          {full && <p className="font-semibold text-destructive" role="alert">{chat.state === "open" ? l.chatSlow : l.chatOffline}</p>}
        </form>
  </>);
  if (inline) return <aside className="chat-dock" aria-label={title}>{body}</aside>;
  return <Sheet label={title} closeLabel={l.close} lang={lang} onClosed={onClose}>{body}</Sheet>;
}
