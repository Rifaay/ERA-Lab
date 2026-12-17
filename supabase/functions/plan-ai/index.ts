// Drafts a season plan from a coach's plain-language request (Arabic or English), grounded in the source library.
// Only a signed-in coach with both sign-in steps may call it. The key stays here: `supabase secrets set ANTHROPIC_API_KEY=...`.
// Deploy WITH the JWT check (the default): npx supabase functions deploy plan-ai
import Anthropic from "npm:@anthropic-ai/sdk";
import { SCHEMA, cleanDraft, validateInput, systemPrompt, userPrompt } from "./draft.js";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MODEL = "claude-opus-5-5";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const claims = (jwt: string) => { try { return JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return {}; } };
const rpc = async (name: string, key: string, bearer: string, body: unknown) => {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json();
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  // Who is asking: the gateway has checked the token's signature; here we require a coach who did both sign-in steps.
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer /i, ""), c = claims(jwt);
  if (!c.sub || c.aal !== "aal2") return json({ error: "second_step" }, 403);
  let role: string;
  try { role = await rpc("my_role", ANON, jwt, {}); } catch { return json({ error: "auth" }, 401); }
  if (role !== "coach") return json({ error: "coach_only" }, 403);

  const raw = await req.text();
  if (raw.length > 20_000) return json({ error: "too_long" }, 413);
  let body; try { body = JSON.parse(raw); } catch { return json({ error: "bad_json" }, 400); }
  const v = validateInput(body);
  if (v.error) return json({ error: v.error }, 400);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "not_configured" }, 503);

  let msg;
  try {
    msg = await new Anthropic({ apiKey: key }).beta.messages.stream({
      model: MODEL, max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      system: systemPrompt(), messages: [{ role: "user", content: userPrompt(v.value) }],
      output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
    }).finalMessage();
  } catch (e) { console.warn("plan-ai call failed", (e as Error).message); return json({ error: "ai_unavailable" }, 502); }

  if (msg.stop_reason === "refusal") return json({ error: "refused" }, 422);
  if (msg.stop_reason === "max_tokens") return json({ error: "too_long_answer" }, 502);
  const block = msg.content.find((b) => b.type === "text"), text = block && "text" in block ? block.text : "";
  let draft; try { draft = cleanDraft(JSON.parse(text)); } catch { return json({ error: "bad_answer" }, 502); }

  // Counted after a good answer; no limit is enforced yet (migration 0022). A counting failure never loses the draft.
  rpc("ai_usage_add", SERVICE, SERVICE, { coach: c.sub, in_tokens: msg.usage?.input_tokens ?? 0, out_tokens: msg.usage?.output_tokens ?? 0 }).catch((e) => console.warn("usage", e.message));
  return json({ draft, model: MODEL });
});
