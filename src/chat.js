// Live chat between a coach and their archer: Supabase Realtime Broadcast on the private channel "chat:<archer id>".
// A small Phoenix-protocol client instead of a library. Messages go socket to socket and are stored nowhere
// (the access rule is chat_allowed in migration 0017). Closed with the screen, the chat is gone.
import { project, token } from "./sync.js";

export const MAX = 300;
const HEARTBEAT = 25000, RETRY = 3000, GAP = 400;

export function openChat(archerId, { onMessage, onState, onDebug = () => {}, WS = globalThis.WebSocket, getToken = token, url = project.url, key = project.key }) {
  const topic = `realtime:chat:${archerId}`;
  let ws, beat, retry, ref = 0, ready = false, closed = false, lastSent = 0;
  const raw = (t, event, payload) => (console.log("[chat] out", t, event), event !== "heartbeat" && onDebug(`out ${event}`), ws.send(JSON.stringify({ topic: t, event, payload, ref: String(++ref) })));
  const later = () => { if (!closed) retry = setTimeout(connect, RETRY); };
  async function connect() {
    onState("connecting");
    let jwt;
    try { jwt = await getToken(); } catch { onState("offline"); return later(); }
    if (closed) return;
    ws = new WS(`${url.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${key}&vsn=1.0.0`);
    ws.onopen = () => {
      raw(topic, "phx_join", { config: { broadcast: { self: false, ack: false }, presence: { key: "" }, private: true }, access_token: jwt });
      beat = setInterval(() => raw("phoenix", "heartbeat", {}), HEARTBEAT);
    };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      console.log("[chat] in", m.topic, m.event, JSON.stringify(m.payload)); m.topic !== "phoenix" && onDebug(`in ${m.event}${m.payload?.status ? " " + m.payload.status : ""}${m.payload?.response?.reason ? " " + m.payload.response.reason : ""}`); // TEMP debug: remove once chat is confirmed
      if (m.topic !== topic) return;
      if (m.event === "phx_reply") { ready = m.payload?.status === "ok"; onState(ready ? "open" : "denied"); if (!ready) close(); }
      else if (m.event === "broadcast" && m.payload?.event === "msg") onMessage(m.payload.payload);
    };
    ws.onclose = () => { clearInterval(beat); ready = false; if (!closed) { onState("offline"); later(); } };
  }
  function close() { closed = true; clearTimeout(retry); clearInterval(beat); try { ws?.close(); } catch { /* already closed */ } }
  connect();
  return {
    close,
    // false when not connected, or when sent faster than a few a second: the sheet then keeps the text in the box
    send(from, text) {
      const now = Date.now();
      if (!ready || now - lastSent < GAP) return false;
      lastSent = now;
      raw(topic, "broadcast", { type: "broadcast", event: "msg", payload: { from, text: text.slice(0, MAX) } });
      return true;
    },
  };
}
