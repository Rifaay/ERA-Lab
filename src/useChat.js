import { useEffect, useRef, useState } from "react";
import { openChat, MAX } from "./chat";
import { configured, signedIn, account, role } from "./sync";

const ready = () => configured && (signedIn() || (role() === "archer" && Boolean(account()))); // an archer has one sign-in step, a coach two

// The live chat of one session: the messages live in this state only, so they end with the screen.
export default function useChat(archerId, me, onIncoming) {
  const [msgs, setMsgs] = useState([]), [state, setState] = useState("connecting"), [unread, setUnread] = useState(0), [dbg, setDbg] = useState([]); // dbg: TEMP, last socket events
  const link = useRef(null), incoming = useRef(onIncoming);
  useEffect(() => { incoming.current = onIncoming; });
  useEffect(() => {
    if (!archerId || !ready()) return;
    const add = (from, text) => setMsgs((x) => [...x, { from, text }].slice(-100));
    const c = openChat(archerId, {
      onState: setState,
      onDebug: (t) => setDbg((x) => [...x, t].slice(-8)),
      onMessage: (m) => {
        if (typeof m?.text !== "string" || !m.text.trim() || m.from === me) return;
        add(me === "coach" ? "archer" : "coach", m.text.slice(0, MAX)); setUnread((n) => n + 1); incoming.current?.(m.text.slice(0, MAX));
      },
    });
    link.current = { ...c, add };
    return () => { c.close(); link.current = null; };
  }, [archerId, me]);
  const send = (text) => {
    text = text.trim().slice(0, MAX);
    if (!text || !link.current?.send(me, text)) return false;
    link.current.add(me, text);
    return true;
  };
  return { msgs, state, dbg, topic: archerId || "", unread, send, read: () => setUnread(0), on: Boolean(archerId && ready()) };
}

