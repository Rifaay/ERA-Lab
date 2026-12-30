import test from "node:test";
import assert from "node:assert/strict";
import { relay, TTL_S } from "./relay.js";

const archer = "00000000-0000-0000-0000-0000000000c1", me = { archer, authorization: "Bearer me", apikey: "pub" };
const ice = [{ urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" }];
// chat, links: what the database answers this caller; cf: what Cloudflare answers.
const world = ({ chat = true, links = [{ claimed_by: archer }], cf = Response.json({ iceServers: ice }, { status: 201 }), ...more } = {}) => {
  const calls = [];
  return { calls, url: "https://db", keyId: "id", keySecret: "SECRET", ...more, fetch: async (u, o) => {
    calls.push({ u, o });
    if (u.includes("cloudflare")) return cf;
    const a = u.includes("chat_allowed") ? chat : links;
    return a instanceof Response ? a : Response.json(a);
  } };
};
const asked = (w) => w.calls.some((c) => c.u.includes("cloudflare"));

test("a linked pair gets a pass, checked with the caller's own sign-in", async () => {
  const w = world(), out = await relay(me, w);
  assert.deepEqual(out, { status: 200, body: { iceServers: ice } });
  for (const c of w.calls.filter((x) => x.u.startsWith("https://db"))) assert.equal(c.o.headers.Authorization, "Bearer me");
  assert.deepEqual(JSON.parse(w.calls.at(-1).o.body), { ttl: TTL_S });
});

test("anyone else is refused before Cloudflare is asked", async () => {
  for (const no of [{ chat: false }, { links: [] }, { chat: new Response("{}", { status: 401 }) }, { links: new Response("{}", { status: 500 }) }]) {
    const w = world(no);
    assert.equal((await relay(me, w)).status, 403); assert.equal(asked(w), false);
  }
  for (const [who, status] of [[{ ...me, archer: `${archer}&or=(1)` }, 400], [{ ...me, archer: undefined }, 400], [{ ...me, authorization: null }, 401]]) {
    const w = world();
    assert.equal((await relay(who, w)).status, status); assert.equal(w.calls.length, 0);
  }
});

test("no key, or a refusal from Cloudflare, is a plain error that gives nothing away", async () => {
  assert.equal((await relay(me, world({ keySecret: undefined }))).status, 503);
  const out = await relay(me, world({ cf: new Response("bad key SECRET", { status: 401 }) }));
  assert.equal(out.status, 502); assert.doesNotMatch(JSON.stringify(out), /SECRET/);
});
