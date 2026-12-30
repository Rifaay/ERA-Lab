// A practice copy of ERA Lab: the real app and the real database rules (supabase/migrations) on an in-memory Postgres,
// filled with made-up archers. Nothing leaves this computer, and closing it throws everything away.
// Run: npm run demo          (this computer only)
//      npm run demo -- --lan (also phones on the same Wi-Fi; there is no HTTPS there, so no camera, app lock or offline use;
//      an https tunnel to this port has all three)
// Online sessions use the real relay if .env.relay.local (not in git) holds TURN_KEY_ID and TURN_KEY_API_TOKEN.
import http from "node:http";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { build } from "vite";
import { relay } from "../supabase/functions/relay/relay.js";
import { seed, COACH, ARCHER, NEW_ARCHER, PASSWORD, CODE } from "./demo-data.mjs";

const PORT = Number(process.env.PORT) || 5190, LAN = process.argv.includes("--lan");
const PLACE = "http://era-demo.invalid"; // written into the build, swapped for the address in use when a file is served
const root = fileURLToPath(new URL("..", import.meta.url)), dist = join(root, "node_modules", ".demo");

if (existsSync(join(root, ".env.relay.local"))) process.loadEnvFile(join(root, ".env.relay.local"));
if (!process.argv.includes("--no-build")) {
  process.env.VITE_SUPABASE_URL = PLACE; process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "demo"; // both win over any .env file
  await build({ root, logLevel: "warn", build: { outDir: dist, emptyOutDir: true } });
}

// ── The database: what Supabase provides, in small, then the app's own migrations ──
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  grant usage on schema public to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb, email text);
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  create schema extensions; create function extensions.gen_random_bytes(int) returns bytea language sql as $$ select decode(repeat('ab', $1), 'hex') $$;
  create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
  create function vault.create_secret(s text, n text, d text) returns uuid language sql as $$ insert into vault.decrypted_secrets values (n, s); select gen_random_uuid() $$;
  create schema net; create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ select 1::bigint $$;
  create schema cron; create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ select 1::bigint $$;
`);
const migrations = join(root, "supabase", "migrations");
for (const f of readdirSync(migrations).filter((x) => x.endsWith(".sql")).sort())
  await db.exec(readFileSync(join(migrations, f), "utf8").replace(/^create extension .*$/gm, ""));

// Runs one statement as the visitor, under the same row rules as the live project.
const as = (claims, sql, params) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : ""]);
  await tx.exec(`set local role ${claims ? "authenticated" : "anon"}`);
  return (await tx.query(sql, params)).rows;
});

// ── Sign-in ──
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const people = new Map(), refreshes = new Map(), secret = randomBytes(32); // people: email → {id, email, password, meta, confirmed, factors}
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const mac = (x) => createHmac("sha256", secret).update(x).digest("base64url");
const claimsOf = (jwt) => {
  const [h, p, s] = (jwt || "").split(".");
  if (!s || mac(`${h}.${p}`) !== s) return null;
  const c = JSON.parse(Buffer.from(p, "base64url"));
  return c.exp * 1000 > Date.now() ? c : null;
};
const userOf = (p) => ({ id: p.id, email: p.email, user_metadata: p.meta, factors: p.factors, identities: [{ id: p.id }] });
const session = (p, aal = "aal1") => {
  const refresh_token = randomUUID(), body = `${b64({ alg: "HS256" })}.${b64({ sub: p.id, email: p.email, aal, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  refreshes.set(refresh_token, { p, aal });
  return { access_token: `${body}.${mac(body)}`, refresh_token, expires_in: 3600, token_type: "bearer", user: userOf(p) };
};
const addPerson = async (email, password, meta, confirmed = false, factors = []) => {
  const p = { id: randomUUID(), email, password, meta, confirmed, factors };
  await db.query("insert into auth.users (id, raw_user_meta_data, email) values ($1, $2, $3)", [p.id, meta, email]);
  people.set(email, p);
  return p;
};
const auth = async (path, q, method, body, me) => {
  const email = body?.email?.trim().toLowerCase(), p = email ? people.get(email) : [...people.values()].find((x) => x.id === me?.sub);
  if (path === "signup") return p ? { identities: [] } : userOf(await addPerson(email, body.password, body.data));
  if (path === "resend" || path === "recover") return {};
  if (path === "verify") {
    if (!p || body.token !== CODE) throw fail(403, "otp_expired", "Token has expired or is invalid");
    p.confirmed = true; return session(p);
  }
  if (path === "token" && q.get("grant_type") === "refresh_token") {
    const r = refreshes.get(body.refresh_token);
    if (!r || !people.has(r.p.email)) throw fail(400, "refresh_token_not_found", "Invalid Refresh Token");
    refreshes.delete(body.refresh_token); return session(r.p, r.aal);
  }
  if (path === "token") {
    if (!p || p.password !== body.password) throw fail(400, "invalid_credentials", "Invalid login credentials");
    if (!p.confirmed) throw fail(400, "email_not_confirmed", "Email not confirmed");
    return session(p);
  }
  if (!me || !p) throw fail(401, "session_not_found", "Not signed in");
  if (path === "logout") { for (const [k, r] of refreshes) if (r.p === p) refreshes.delete(k); return null; }
  if (path === "user") { if (method === "PUT") p.password = body.password; return userOf(p); }
  const [, id, step] = path.split("/");
  if (!id) {
    const f = { id: randomUUID(), factor_type: "totp", status: "unverified", friendly_name: body.friendly_name };
    p.factors.push(f);
    return { ...f, totp: { secret: "DEMODEMODEMODEMO", uri: `otpauth://totp/ERA%20Lab%20demo?secret=DEMODEMODEMODEMO&issuer=Demo` } };
  }
  if (method === "DELETE") { p.factors = p.factors.filter((f) => f.id !== id); return {}; }
  if (step === "challenge") return { id: randomUUID() };
  if (body.code !== CODE) throw fail(400, "mfa_verification_failed", "Invalid TOTP code entered");
  p.factors.find((f) => f.id === id).status = "verified";
  return session(p, "aal2");
};

// ── The tables, spoken to the way the app does (the few PostgREST forms src/ uses) ──
const word = (x) => { if (!/^[a-z_0-9]+$/.test(x)) throw fail(400, "bad_name", `Not a name: ${x}`); return `"${x}"`; };
const names = (x) => x.split(",").map(word).join(", ");
const rest = async (path, q, method, body, me, prefer = "") => {
  if (path.startsWith("rpc/")) {
    const fn = path.slice(4), args = Object.entries(body || {}), call = `public.${word(fn)}(${args.map(([k], i) => `${word(k)} => $${i + 1}`).join(", ")})`;
    const kind = (await db.query("select proretset from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace", [fn])).rows[0];
    if (!kind) throw fail(404, "PGRST202", `No function ${fn}`);
    const rows = await as(me, kind.proretset ? `select coalesce(json_agg(t), '[]') as r from ${call} t` : `select to_json(${call}) as r`, args.map(([, v]) => v));
    if (fn === "delete_my_account" && rows[0].r) for (const [k, p] of people) if (p.id === me.sub) people.delete(k);
    return rows[0].r === "" ? null : rows[0].r;
  }
  const table = `public.${word(path)}`, params = [], where = [];
  for (const [k, v] of q) {
    if (["select", "order", "limit", "offset", "on_conflict"].includes(k)) continue;
    const [, not, op, val] = v.match(/^(not\.)?(eq|neq|gt|is|in)\.(.*)$/s) || [], [name, key] = k.split("->>"), col = key ? `${word(name)} ->> '${word(key).slice(1, -1)}'` : word(name);
    if (!op || (op === "is" && val !== "null")) throw fail(400, "PGRST100", `Filter not known to the demo: ${k}=${v}`);
    if (op === "is") where.push(`${col} is ${not ? "not " : ""}null`);
    else if (op === "in") { params.push(JSON.parse(`[${val.slice(1, -1)}]`)); where.push(`${col} = any($${params.length}::text[])`); }
    else { params.push(val); where.push(`${col} ${{ eq: "=", neq: "<>", gt: ">" }[op]} $${params.length}`); }
  }
  const cond = where.length ? ` where ${where.join(" and ")}` : "";
  if (method === "GET") {
    const order = q.get("order")?.split(",").map((o) => `${word(o.replace(/\.(asc|desc)$/, ""))}${o.endsWith(".desc") ? " desc" : ""}`).join(", ");
    return (await as(me, `select coalesce(json_agg(t), '[]') as r from (select ${names(q.get("select"))} from ${table}${cond}${order ? ` order by ${order}` : ""} limit ${Number(q.get("limit")) || 1000} offset ${Number(q.get("offset")) || 0}) t`, params))[0].r;
  }
  if (method === "DELETE") { await as(me, `delete from ${table}${cond}`, params); return null; }
  const list = [body].flat(), keys = Object.keys(list[0]), cols = keys.map(word), on = q.get("on_conflict");
  const clash = !on ? "" : ` on conflict (${names(on)}) ${prefer.includes("merge-duplicates") ? `do update set ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}` : "do nothing"}`;
  await as(me, `insert into ${table} (${cols.join(", ")}) select ${cols.join(", ")} from jsonb_populate_recordset(null::${table}, $1::jsonb)${clash}`, [JSON.stringify(list)]);
  return null;
};

// ── Files and requests ──
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm", ".woff2": "font/woff2" };
const sendFile = (req, res, path) => {
  const file = normalize(join(dist, path === "/" ? "index.html" : decodeURIComponent(path)));
  if (!file.startsWith(dist + sep) || !existsSync(file) || !extname(file)) { res.writeHead(404).end(); return; }
  const type = TYPES[extname(file)] || "application/octet-stream", raw = readFileSync(file), s = req.headers["x-forwarded-proto"] === "https" ? "s" : "";
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(/html|javascript/.test(type) ? raw.toString().replaceAll(PLACE, `http${s}://${req.headers.host}`).replaceAll(PLACE.replace("http", "ws"), `ws${s}://${req.headers.host}`) : raw);
};
const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, "http://demo");
    const [, area, , ...more] = url.pathname.split("/");
    if (!["auth", "rest", "functions"].includes(area)) return sendFile(req, res, url.pathname);
    let text = ""; for await (const c of req) text += c;
    const me = claimsOf(req.headers.authorization?.replace("Bearer ", "")), args = [more.join("/"), url.searchParams, req.method, text ? JSON.parse(text) : undefined, me];
    if (req.headers.authorization && !me) throw fail(401, "PGRST301", "JWT expired");
    if (url.pathname === "/functions/v1/relay" && process.env.TURN_KEY_ID) {
      const { status, body } = await relay({ archer: args[3]?.archer, authorization: req.headers.authorization, apikey: req.headers.apikey },
        { url: `http://localhost:${PORT}`, keyId: process.env.TURN_KEY_ID, keySecret: process.env.TURN_KEY_API_TOKEN });
      return res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    }
    if (area === "functions") throw fail(404, "not_found", "Phone notifications are not part of the demo, and the relay needs its key");
    const out = await (area === "auth" ? auth(...args) : rest(...args, req.headers.prefer));
    res.writeHead(out == null ? 204 : 200, { "Content-Type": "application/json" }).end(out == null ? "" : JSON.stringify(out));
  } catch (e) {
    const status = e.status || { 42501: me403(req), 23505: 409 }[e.code] || 400;
    if (!e.status) console.log(`${req.method} ${url?.pathname}: ${e.message}`);
    res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify({ code: e.code, error_code: e.code, message: e.message }));
  }
});
const me403 = (req) => (req.headers.authorization ? 403 : 401);

// ── The live chat: one small text-only WebSocket channel, joined under the same rule as the live project ──
const rooms = new Map(); // topic → Set of sockets
const frame = (text, op = 1) => {
  const b = Buffer.from(text), n = b.length;
  return Buffer.concat([n < 126 ? Buffer.from([128 | op, n]) : Buffer.from([128 | op, 126, n >> 8, n & 255]), b]); // chat messages stay far below 64 KB
};
server.on("upgrade", (req, sock) => {
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64")}\r\n\r\n`);
  let buf = Buffer.alloc(0);
  const reply = (m, status) => sock.write(frame(JSON.stringify({ topic: m.topic, event: "phx_reply", payload: { status }, ref: m.ref })));
  const got = async (m) => {
    if (m.event === "heartbeat") return reply(m, "ok");
    if (m.event === "phx_join") {
      const me = claimsOf(m.payload.access_token), ok = me && (await as(me, "select public.chat_allowed($1) as ok", [m.topic.replace("realtime:", "")]))[0].ok;
      if (ok) rooms.set(m.topic, (rooms.get(m.topic) || new Set()).add(sock));
      return reply(m, ok ? "ok" : "error");
    }
    if (m.event === "broadcast" && rooms.get(m.topic)?.has(sock)) for (const s of rooms.get(m.topic)) if (s !== sock) s.write(frame(JSON.stringify({ topic: m.topic, event: "broadcast", payload: m.payload, ref: null })));
  };
  sock.on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 6) {
      const long = (buf[1] & 127) === 126, n = long ? buf.readUInt16BE(2) : buf[1] & 127, at = long ? 8 : 6;
      if (buf.length < at + n) return;
      const key = buf.subarray(at - 4, at), text = Buffer.from(buf.subarray(at, at + n)).map((x, i) => x ^ key[i % 4]).toString(), op = buf[0] & 15;
      buf = buf.subarray(at + n);
      if (op === 8) return sock.end(frame("", 8));
      if (op === 1) got(JSON.parse(text)).catch((e) => console.log(`chat: ${e.message}`));
    }
  });
  const gone = () => { for (const r of rooms.values()) r.delete(sock); };
  sock.on("close", gone); sock.on("error", gone);
});

const totp = [{ id: randomUUID(), factor_type: "totp", status: "verified", friendly_name: "Demo" }];
const coach = await addPerson(COACH, PASSWORD, { role: "coach" }, true, totp);
const archer = await addPerson(ARCHER, PASSWORD, { role: "archer" }, true);
await addPerson(NEW_ARCHER, PASSWORD, { role: "archer" }, true);
await seed(db, coach.id, archer.id);

server.listen(PORT, LAN ? "0.0.0.0" : "127.0.0.1", () => {
  const lan = LAN ? Object.values(networkInterfaces()).flat().filter((x) => x.family === "IPv4" && !x.internal).map((x) => `http://${x.address}:${PORT}/`) : [];
  console.log(`\nERA Lab demo: ${[`http://localhost:${PORT}/`, ...lan].join("  ")}

  Coach        ${COACH}
  Archer       ${ARCHER} (linked to the coach)
  New archer   ${NEW_ARCHER} (invite code DEMQCQDE)
  Password     ${PASSWORD}
  Every code   ${CODE} (authenticator app and emails)

Made-up data, kept in memory: stopping this (Ctrl+C) resets it.\n`);
});
