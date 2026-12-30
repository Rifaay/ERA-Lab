// Who may use the relay, and for how long. A relay carries an online session between two networks that can't reach each
// other directly; each pass costs traffic on our Cloudflare account, so only a coach and archer who are linked get one.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const TTL_S = 4 * 3600; // longer than any session: a pass that ends mid-call ends the call

// Both questions are asked with the caller's own sign-in, so the database's rules decide, not this code.
// chat_allowed (migration 0018) checks the role and the coach's second step, but lets in an archer who has no coach.
const allowed = async (archer, { authorization, apikey, url, fetch }) => {
  const ask = async (path, init = {}) => {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...init, headers: { apikey, Authorization: authorization, "Content-Type": "application/json" } });
    return r.ok ? r.json() : null;
  };
  const [chat, links] = await Promise.all([
    ask("rpc/chat_allowed", { method: "POST", body: JSON.stringify({ channel: `chat:${archer}` }) }),
    ask(`invites?select=claimed_by&claimed_by=eq.${archer}&limit=1`),
  ]);
  return chat === true && links?.[0]?.claimed_by === archer;
};

export async function relay({ archer, authorization, apikey }, { url, keyId, keySecret, fetch = globalThis.fetch }) {
  if (typeof archer !== "string" || !UUID.test(archer)) return { status: 400, body: { message: "bad archer" } };
  if (!authorization || !apikey) return { status: 401, body: { message: "not signed in" } };
  if (!keyId || !keySecret) return { status: 503, body: { message: "relay not set up" } };
  if (!await allowed(archer, { authorization, apikey, url, fetch })) return { status: 403, body: { message: "not linked" } };
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
    method: "POST", headers: { Authorization: `Bearer ${keySecret}`, "Content-Type": "application/json" }, body: JSON.stringify({ ttl: TTL_S }),
  });
  const { iceServers } = r.ok ? await r.json() : {};
  if (!Array.isArray(iceServers)) { console.warn("relay refused", r.status); return { status: 502, body: { message: "relay unavailable" } }; }
  return { status: 200, body: { iceServers } };
}
