import test from "node:test";
import assert from "node:assert/strict";
import { openChat } from "./chat.js";

class FakeWS { constructor(u) { this.url = u; this.sent = []; FakeWS.last = this; setTimeout(() => this.onopen(), 0); } send(m) { this.sent.push(JSON.parse(m)); } close() { this.onclose?.(); } }
// until this socket has asked to join: a fixed wait was too short on a busy computer, and the open chat then hung the run
const tick = async () => { while (!FakeWS.last?.sent.length) await new Promise((r) => setTimeout(r, 5)); };

test("joins the private channel, receives and sends chat messages, refuses a denied join", async () => {
  const got = [], states = [];
  const c = openChat("arch-1", { onMessage: (m) => got.push(m), onState: (s) => states.push(s), WS: FakeWS, getToken: async () => "jwt", url: "https://p.supabase.co", key: "k" });
  await tick();
  const ws = FakeWS.last;
  assert.equal(ws.url, "wss://p.supabase.co/realtime/v1/websocket?apikey=k&vsn=1.0.0");
  const join = ws.sent[0];
  assert.equal(join.topic, "realtime:chat:arch-1");
  assert.equal(join.payload.config.private, true);
  assert.equal(join.payload.access_token, "jwt");
  assert.equal(c.send("coach", "hi"), false); // not joined yet
  ws.onmessage({ data: JSON.stringify({ topic: "realtime:chat:arch-1", event: "phx_reply", payload: { status: "ok" } }) });
  assert.equal(states.at(-1), "open");
  assert.equal(c.send("coach", "x".repeat(400)), true);
  assert.equal(ws.sent.at(-1).payload.payload.text.length, 300);
  assert.equal(c.send("coach", "again"), false); // too fast
  ws.onmessage({ data: JSON.stringify({ topic: "realtime:chat:arch-1", event: "broadcast", payload: { event: "msg", payload: { from: "archer", text: "ok" } } }) });
  assert.deepEqual(got, [{ from: "archer", text: "ok" }]);
  c.close();
  FakeWS.last = null;
  const d = openChat("arch-2", { onMessage() {}, onState: (s) => states.push(s), WS: FakeWS, getToken: async () => "jwt", url: "https://p.supabase.co", key: "k" });
  await tick();
  FakeWS.last.onmessage({ data: JSON.stringify({ topic: "realtime:chat:arch-2", event: "phx_reply", payload: { status: "error" } }) });
  assert.equal(states.at(-1), "denied");
  d.close();
});
