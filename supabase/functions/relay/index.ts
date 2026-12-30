// Gives a linked coach and archer a short-lived pass to Cloudflare's relay for their online session. The key that makes
// the passes stays here, in the secrets TURN_KEY_ID and TURN_KEY_API_TOKEN.
// Deploy: npx supabase functions deploy relay --no-verify-jwt (the database checks the sign-in, see relay.js)
import { relay } from "./relay.js";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  let out: { status: number; body: unknown };
  try {
    const { archer } = await req.json().catch(() => ({}));
    out = await relay({ archer, authorization: req.headers.get("authorization"), apikey: req.headers.get("apikey") },
      { url: Deno.env.get("SUPABASE_URL")!, keyId: Deno.env.get("TURN_KEY_ID"), keySecret: Deno.env.get("TURN_KEY_API_TOKEN") });
  } catch (e) { console.warn("relay failed", (e as Error).message); out = { status: 502, body: { message: "relay unavailable" } }; }
  return new Response(JSON.stringify(out.body), { status: out.status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
});
