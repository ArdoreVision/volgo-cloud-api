// Room One: landing page, accounts, payment and the members' platform, in one Cloudflare Worker with a D1 database.

const TZ = "Europe/Amsterdam";
const COOKIE = "ro_s";
/** €99 a month; from PRICE_UP_FROM new members pay €149. A subscription keeps the price it started at. */
let PRICE_CENTS = 9900, EUR = "€99";
const priceUp = (env) => isDate(env.PRICE_UP_FROM) && today() >= env.PRICE_UP_FROM;
const priceUpSoon = (env) => isDate(env.PRICE_UP_FROM) && !priceUp(env);
function upDay(env) { const a = env.PRICE_UP_FROM.split("-").map(Number); return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(Date.UTC(a[0], a[1] - 1, a[2]))); }
/** The December offer: join before PROMO_UNTIL and your first month is €30. After that the monthly price. */
const PROMO_CENTS = 3000;
const SESSION_DAYS = 30;
const COMPANY = "Hanssens Cornerstone Capital";
const COMPANY_LINE = "Room One is a service by Hanssens Cornerstone Capital, Vlissingen, the Netherlands, KvK 98133438";
const CONTACT = "hanssenscornerstone@outlook.com";
const SUB_OK = ["active", "trialing", "past_due"];
const TOPICS = ["General", "Ecom", "Brand", "Cold calling", "Closing", "Affiliate", "Content", "Freelance", "Developer", "Crypto"];
const TOPIC_NAMES = { General: "Everyone", Ecom: "Dropshipping", Brand: "Branded store", "Cold calling": "Cold calling", Closing: "Closing", Freelance: "Freelance", Developer: "Webshops", Crypto: "Crypto work", Affiliate: "Affiliate", Content: "Content" };
/** The doors: the first choice on the tasks page. Each door shows the general tasks and its own. */
const DOORS = {
  dropship: { name: "Dropshipping", line: "Sell a product online without keeping stock.", topics: ["General", "Ecom"] },
  brand: { name: "Branded store", line: "Your own brand and store, with products from a supplier.", topics: ["General", "Brand"] },
  coldcall: { name: "Cold calling", line: "Call businesses and book appointments for them.", topics: ["General", "Cold calling"] },
  closing: { name: "Closing", line: "Close sales calls for a business, for a share of each sale.", topics: ["General", "Closing"] },
  affiliate: { name: "Affiliate", line: "Earn a share of each sale you bring in with your own link.", topics: ["General", "Affiliate"] },
  content: { name: "Content", line: "Make videos and posts, for your own page or paid by brands.", topics: ["General", "Content"] },
  freelance: { name: "Freelance", line: "Sell one skill: design, video, writing or social media.", topics: ["General", "Freelance"] },
  developer: { name: "Webshops", line: "Build webshops and websites for businesses.", topics: ["General", "Developer"] },
  crypto: { name: "Crypto work", line: "Paid work for crypto projects. No trading, no investing.", topics: ["General", "Crypto"] },
  other: { name: "Something else", line: "Your own idea. Start with the basics and ask the room.", topics: ["General"] },
};
/** Where a task is done. The task's button takes the member there. */
const TASK_GO = ["chat", "photo", "todo", "day", "profile", "people", "help", "none"];
/** The level a member needs for each room: 0 the thirty days, 1 Room One, 2 Restricted. */
const ROOM_LEVEL = { start: 0, roomone: 1, wins: 1, restricted: 2 };
/** Names of the levels. A member is only ever sent the names up to Room One, unless they were invited further. */
const LEVEL_NAMES = ["The Big 30", "Room One", "Restricted"];
/** Rooms above Room One: their name and text reach the browser only for members who are in them. */
const TOP_ROOMS = { restricted: { slug: "restricted", min: 2, sub: "By invitation.", hello: "Welcome to Restricted." } };
const GM_ROOMS = ["start", "roomone"];
const GM_EARLY = 180, GM_LATE = 15; // minutes before and after the wake-up time that still count as on time
const USERNAME = /^[a-z0-9_]{3,20}$/;
/** Labels a message in a room can carry, so members can filter for what they need. */
// Post kinds in Room One: something that needs doing, something you can do, something done. Older kinds still show.
/** Bump on every change to the files in /static, so phones fetch the new ones at once. */
const V = "20261231a";
const TAGS = ["Need", "Offer", "Done", "Bounty", "Question", "Deal", "Job", "Win"];
let ORIGIN = "";

/* ---------- small helpers ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => new Uint8Array(s.match(/.{2}/g).map((h) => parseInt(h, 16)));
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const no = (id) => "No. " + String(id).padStart(3, "0");

const HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; img-src 'self' data: blob:; connect-src 'self'; form-action 'self' https://checkout.stripe.com https://billing.stripe.com; frame-ancestors 'none'; base-uri 'none'",
};
const html = (body, status = 200, extra = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", ...HEADERS, ...extra } });
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...HEADERS } });
const redirect = (to, extra = {}) => new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", ...extra } });

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function dayNumber(start, td) {
  if (!start) return 0;
  const a = start.split("-").map(Number), b = td.split("-").map(Number);
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000) + 1;
}
/** Adds days to a YYYY-MM-DD date. */
function addDays(date, n) {
  const a = date.split("-").map(Number);
  return new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)).toISOString().slice(0, 10);
}
const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && addDays(v, 0) === v;
/** A number field that may be left empty: null, or a number inside the range, or NaN when it is wrong. */
function optNum(v, min, max) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
}
/** The member's level as the platform uses it: the owner is always at the top. */
const rank = (m) => (m.admin ? 2 : Math.max(0, Math.min(2, m.level || 0)));
/** The time in Room One's zone as HH:MM. */
function clockNow() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
}
const minutes = (hm) => { const a = String(hm || "").split(":").map(Number); return a.length === 2 && a.every(Number.isFinite) ? a[0] * 60 + a[1] : null; };
/** A GM counts as on time from three hours before the wake-up time until fifteen minutes after it. */
function gmOnTime(hm, wake) {
  const t = minutes(hm), w = minutes(wake);
  return t !== null && w !== null && t >= Math.max(0, w - GM_EARLY) && t <= w + GM_LATE;
}
function cookie(req, name) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}
const isAdmin = (env, email) => (env.ADMIN_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).includes(String(email).toLowerCase());
const subOk = (m) => SUB_OK.includes(m.sub_status);
/** Room One is free until the day FREE_UNTIL (a YYYY-MM-DD date in Room One's zone); FREE_NOW "1" keeps it free without an end. */
const freeNow = (env) => env.FREE_NOW === "1" || (isDate(env.FREE_UNTIL) && today() < env.FREE_UNTIL);
const dateOf = (ts) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
/** Whoever signed up while it was free keeps a free account, also when they confirm their email later. */
const joinedFree = (env, m) => freeNow(env) || (isDate(env.FREE_UNTIL) && Number.isFinite(m.created) && dateOf(m.created) < env.FREE_UNTIL);
/** The end of the free period as "1 January 2027", or "" when there is none. */
function freeUntilText(env) {
  if (!isDate(env.FREE_UNTIL)) return "";
  const a = env.FREE_UNTIL.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(Date.UTC(a[0], a[1] - 1, a[2])));
}

/* ---------- passwords and sessions ---------- */
async function pbkdf2(pass, salt, iter) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}
async function hashPassword(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `p1$100000$${hex(salt)}$${hex(await pbkdf2(pass, salt, 100000))}`;
}
async function checkPassword(pass, stored) {
  const p = String(stored).split("$");
  if (p.length !== 4 || p[0] !== "p1") return false;
  const got = await pbkdf2(pass, unhex(p[2]), Number(p[1])), want = unhex(p[3]);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}
async function startSession(env, memberId) {
  const token = randomHex(32);
  await env.DB.prepare("INSERT INTO sessions (token, member, expires) VALUES (?, ?, ?)")
    .bind(await sha256(token), memberId, Date.now() + SESSION_DAYS * 86400000).run();
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
async function currentMember(req, env) {
  const token = cookie(req, COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const m = await env.DB.prepare("SELECT m.* FROM sessions s JOIN members m ON m.id = s.member WHERE s.token = ? AND s.expires > ?")
    .bind(await sha256(token), Date.now()).first();
  if (!m || m.status === "closed") return null;
  m.admin = isAdmin(env, m.email) && !!m.verified;
  if (m.stripe_sub && env.STRIPE_SECRET_KEY && Date.now() - m.sub_checked > 6 * 3600000) await refreshSub(env, m);
  return m;
}
/** What stands between this member and the platform: nothing ("ok"), their email ("verify") or a membership ("pay"). */
function gate(m, env) {
  if (!m.verified) return "verify";
  if (m.admin || m.free || subOk(m) || freeNow(env)) return "ok";
  return "pay";
}
async function makeToken(env, memberId, kind, hours) {
  const token = randomHex(24);
  await env.DB.prepare("INSERT INTO tokens (token, member, kind, expires) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), memberId, kind, Date.now() + hours * 3600000).run();
  return token;
}
async function useToken(env, token, kind) {
  if (!/^[a-f0-9]{48}$/.test(token || "")) return null;
  const h = await sha256(token);
  const row = await env.DB.prepare("SELECT member FROM tokens WHERE token = ? AND kind = ? AND expires > ?").bind(h, kind, Date.now()).first();
  return row ? { member: row.member, hash: h } : null;
}

/* ---------- mail and Stripe ---------- */
async function sendMail(env, to, subject, text) {
  if (env.DEV === "1") console.log("[mail-dev]", to, "|", subject, "|", text.replace(/\n/g, " / "));
  if (!env.RESEND_API_KEY) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM || "Room One <hallo@thevolgo.app>", to: [to], subject, text, reply_to: env.MAIL_REPLY_TO || CONTACT }),
    });
    if (!r.ok) console.error("[mail]", r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) {
    console.error("[mail]", e);
    return false;
  }
}
/* ---------- a mail when something happens while you are away ---------- */
const AWAY_MS = 3 * 60000, MAIL_GAP_MS = 30 * 60000;
/**
 * Mails one member about one thing (kind: one chat, one task or follows) when they are not in the app right now.
 * One mail per kind until they come back, and never two within half an hour. Members can turn it off in Account.
 */
async function notify(env, to, kind, subject, lines) {
  try {
    const r = await env.DB.prepare("SELECT email, name, notify, active_at, verified, status FROM members WHERE id = ?").bind(to).first();
    if (!r || !r.notify || !r.verified || r.status !== "active") return;
    const now = Date.now();
    if (r.active_at && now - r.active_at < AWAY_MS) return;
    const log = await env.DB.prepare("SELECT ts FROM mail_log WHERE member = ? AND kind = ?").bind(to, kind).first();
    if (log && (log.ts > (r.active_at || 0) || now - log.ts < MAIL_GAP_MS)) return;
    await env.DB.prepare("INSERT INTO mail_log (member, kind, ts) VALUES (?, ?, ?) ON CONFLICT(member, kind) DO UPDATE SET ts = excluded.ts").bind(to, kind, now).run();
    const first = String(r.name || "").split(" ")[0];
    if (!kind.startsWith("dm:")) WAIT(pushNote(env, [to], "dm", { title: subject.replace(/ in Room One$/, ""), body: short(lines.filter(Boolean).slice(1, 2).join(" ") || lines[0], 160), url: "/app", tag: kind }));
    await sendMail(env, r.email, subject, [`Hi ${first},`, "", ...lines, "", "You get this mail because you were not in Room One when it happened. Turn these mails off in Account.", "", "Room One"].join("\n"));
  } catch (e) { console.error("[notify]", e); }
}
/* ---------- push notifications on your phone (Web Push, no payload: the phone fetches the note itself) ---------- */
let WAIT = (p) => p;
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const utf8 = (t) => new TextEncoder().encode(t);
/** The app's own VAPID key pair, made once and kept in the database. */
async function vapidKeys(env) {
  let r = await env.DB.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first();
  if (!r) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const v = { priv: await crypto.subtle.exportKey("jwk", kp.privateKey), pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)) };
    await env.DB.prepare("INSERT OR IGNORE INTO app_keys (name, value) VALUES ('vapid', ?)").bind(JSON.stringify(v)).run();
    r = await env.DB.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first();
  }
  return JSON.parse(r.value);
}
async function vapidAuth(env, endpoint) {
  const k = await vapidKeys(env), aud = new URL(endpoint).origin;
  const head = b64u(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(utf8(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:" + CONTACT })));
  const key = await crypto.subtle.importKey("jwk", k.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(head + "." + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${k.pub}`;
}
/**
 * Push one note to members: kind is dm, jobs or team (each member can turn each off), skipping who is in the app now.
 * The note waits in push_notes; the phone wakes up and fetches it, so nothing private travels through the push service.
 */
async function pushNote(env, ids, kind, note) {
  ids = [...new Set(ids.filter(Boolean))];
  if (!ids.length) return;
  const col = { dm: "push_dm", jobs: "push_jobs", team: "push_team" }[kind];
  const ph = ids.map(() => "?").join(","), now = Date.now();
  const who = (await env.DB.prepare(`SELECT s.member, s.endpoint FROM push_subs s JOIN members mm ON mm.id = s.member
      WHERE s.member IN (${ph}) AND mm.${col} = 1 AND mm.status = 'active' AND (mm.active_at IS NULL OR mm.active_at < ?)`).bind(...ids, now - 45000).all()).results;
  if (!who.length) return;
  const members = [...new Set(who.map((w) => w.member))];
  await env.DB.batch(members.map((id) => env.DB.prepare("INSERT INTO push_notes (member, title, body, url, tag, ts) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, String(note.title).slice(0, 80), String(note.body || "").slice(0, 180), note.url || "/app", note.tag || null, now)));
  for (const w of who) {
    try {
      const r = await fetch(w.endpoint, { method: "POST", headers: { TTL: "86400", Urgency: "high", "Content-Length": "0", Authorization: await vapidAuth(env, w.endpoint) } });
      if (r.status === 404 || r.status === 410) await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(w.endpoint).run();
    } catch (e) { console.error("[push]", e); }
  }
}
const short = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
/** A post in Room One that needs doing goes out as a job alert; a team message goes to the team. */
async function pushRoom(env, m, roomId, text, tag, id) {
  if (roomId === "roomone" && (tag === "Need" || tag === "Job" || tag === "Bounty")) {
    const all = (await env.DB.prepare("SELECT DISTINCT s.member FROM push_subs s WHERE s.member != ?1 AND s.member NOT IN (SELECT blocker FROM blocks WHERE blocked = ?1) LIMIT 2000").bind(m.id).all()).results.map((r) => r.member);
    await pushNote(env, all, "jobs", { title: tag === "Bounty" ? `Mission from ${m.name}` : `Job: ${m.name} needs this done`, body: short(text, 160), url: "/app", tag: `job:${id}` });
  }
  const t = /^team:(\d+)$/.exec(roomId);
  if (t) {
    const team = await env.DB.prepare("SELECT name FROM teams WHERE id = ?").bind(Number(t[1])).first();
    const ids = (await env.DB.prepare("SELECT member FROM team_members WHERE team = ? AND member != ?").bind(Number(t[1]), m.id).all()).results.map((r) => r.member);
    await pushNote(env, ids, "team", { title: team ? team.name : "Your team", body: `${m.name}: ${short(text, 150)}`, url: `/app#g/${t[1]}`, tag: roomId });
  }
}
/** IBAN check: country, length and the mod-97 sum. */
function ibanOk(raw) {
  const v = String(raw || "").toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) return "";
  const r = (v.slice(4) + v.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let mod = 0; for (const ch of r) mod = (mod * 10 + Number(ch)) % 97;
  return mod === 1 ? v : "";
}
const ibanMask = (v) => v ? v.slice(0, 4) + " •••• " + v.slice(-4) : "";
const CASH_MIN = 1000;
let syncAt = new Map();
/** Your money from the affiliate job: today, in total, paid, asked for, and what you can take out now. */
async function cashOf(env, m) {
  const DB = env.DB, start = Date.parse(today() + "T00:00:00+01:00");
  if (env.STRIPE_SECRET_KEY && Date.now() - (syncAt.get(m.id) || 0) > 10 * 60000) { syncAt.set(m.id, Date.now()); WAIT(syncReferrals(env, m.id)); }
  const r = await DB.prepare(`SELECT
      (SELECT COALESCE(SUM(commission), 0) FROM referral_payments WHERE referrer = ?1) AS total,
      (SELECT COALESCE(SUM(commission), 0) FROM referral_payments WHERE referrer = ?1 AND ts >= ?2) AS day,
      (SELECT COALESCE(SUM(cents), 0) FROM payouts WHERE referrer = ?1) AS paid,
      (SELECT COALESCE(SUM(cents), 0) FROM cashouts WHERE member = ?1 AND paid IS NULL) AS asked`).bind(m.id, start).first();
  const left = Math.max(0, r.total - r.paid - r.asked);
  return { today: r.day, total: r.total, paid: r.paid, asked: r.asked, left, min: CASH_MIN, iban: ibanMask(m.payout_iban || ""), name: m.payout_name || "" };
}
/** Something happened for a member: it goes in their Activity. */
function logAct(env, member, kind, actor, text, link) {
  if (!member || member === actor) return Promise.resolve();
  return env.DB.prepare("INSERT INTO activity (member, kind, actor, text, link, ts) VALUES (?, ?, ?, ?, ?, ?)").bind(member, kind, actor || null, String(text).slice(0, 300), link || null, Date.now()).run().catch((e) => console.error("[act]", e));
}
const clip = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
/** Whether one of two members blocked the other. */
async function blockedBetween(env, a, b) {
  return !!(await env.DB.prepare("SELECT 1 AS y FROM blocks WHERE (blocker = ?1 AND blocked = ?2) OR (blocker = ?2 AND blocked = ?1)").bind(a, b).first());
}
const dmOther = (roomId, me) => { const x = /^dm:(\d+):(\d+)$/.exec(roomId); return x ? (Number(x[1]) === me ? Number(x[2]) : Number(x[1])) : 0; };
const dealRow = (d) => ({ id: d.id, room: d.room, maker: d.maker, client: d.client, worker: d.worker, title: d.title, cents: d.cents, due: d.due || "", status: d.status, created: d.created, updated: d.updated, msg: d.msg || 0 });
/** A direct message: tell the other person. */
async function notifyDm(env, m, roomId, text, photo) {
  const x = /^dm:(\d+):(\d+)$/.exec(roomId);
  if (!x) return;
  const to = Number(x[1]) === m.id ? Number(x[2]) : Number(x[1]);
  const said = String(text || "").trim();
  const quote = said ? `"${said.length > 280 ? said.slice(0, 277) + "..." : said}"` : (photo ? "(a photo)" : "");
  WAIT(pushNote(env, [to], "dm", { title: m.name, body: said ? short(said, 160) : "Sent you a photo", url: `/app#dm/${m.id}`, tag: roomId }));
  await notify(env, to, roomId, `${m.name} sent you a message in Room One`, [`${m.name} wrote to you:`, "", quote, "", `Answer here: ${ORIGIN}/app#dm/${m.id}`]);
}
async function stripe(env, path, params) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: params ? "POST" : "GET",
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: params || undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Stripe ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j;
}
/** A date like 2027-01-01 as "1 January". */
function promoDay(d) {
  if (!isDate(d)) return "";
  const a = d.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(Date.UTC(a[0], a[1] - 1, a[2])));
}
/** The Big 30 runs from BIG30_FROM (2027-01-01). Before that day it is out of sight, and everyone's thirty days start on it. */
const big30On = (env) => env.BIG30 === "1"; // The Big 30 is gone; BIG30 "1" would bring it back.
const runStart = (env, m) => (isDate(env.BIG30_FROM) && (!m.start || m.start < env.BIG30_FROM) ? env.BIG30_FROM : m.start);
const promoOn = (env) => !freeNow(env) && isDate(env.PROMO_UNTIL) && today() < env.PROMO_UNTIL;
function promoText(env) {
  if (!isDate(env.PROMO_UNTIL)) return "";
  const a = env.PROMO_UNTIL.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(Date.UTC(a[0], a[1] - 1, a[2])));
}
/** The Stripe coupon for the offer: €70 off the first payment, usable until the offer ends. Made once, then reused. */
async function promoCoupon(env) {
  const id = "roomone_first_month_30_" + env.PROMO_UNTIL.replace(/-/g, "");
  try { await stripe(env, "coupons/" + id); return id; } catch (e) { /* not there yet */ }
  await stripe(env, "coupons", new URLSearchParams({ id, amount_off: String(PRICE_CENTS - PROMO_CENTS), currency: "eur", duration: "once",
    name: "First month €30", redeem_by: String(Math.floor(Date.parse(env.PROMO_UNTIL + "T00:00:00+01:00") / 1000)), "metadata[app]": "roomone" }));
  return id;
}
/** The day the affiliate commission starts: AFFILIATE_FROM, or else the day the free months end. */
const affiliateFrom = (env) => (isDate(env.AFFILIATE_FROM) ? env.AFFILIATE_FROM : (isDate(env.FREE_UNTIL) ? env.FREE_UNTIL : "2027-01-01"));
/** Every member has an affiliate link. Commission comes from real payments, which start when the free period ends. */
const affiliateOpen = (env, m) => !!m;
/** The affiliate share of each payment, in percent. Set AFFILIATE_PERCENT to change it. */
const affDate = (env) => new Date(affiliateFrom(env) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const affiliatePercent = (env) => { const n = Number(env.AFFILIATE_PERCENT); return Number.isFinite(n) && n >= 0 && n <= 90 ? n : 20; };
/**
 * Records every paid Stripe invoice of members who joined through someone's link, once per invoice,
 * with the commission at the share that applies when it is first seen. One level only: nobody earns on
 * the people their referrals bring.
 */
async function syncReferrals(env, referrer) {
  if (!env.STRIPE_SECRET_KEY) return;
  const q = referrer
    ? env.DB.prepare("SELECT id, referred_by, stripe_customer FROM members WHERE referred_by = ? AND stripe_customer IS NOT NULL AND stripe_customer != '' LIMIT 200").bind(referrer)
    : env.DB.prepare("SELECT id, referred_by, stripe_customer FROM members WHERE referred_by IS NOT NULL AND stripe_customer IS NOT NULL AND stripe_customer != '' LIMIT 500");
  const pct = affiliatePercent(env), now = Date.now();
  for (const r of (await q.all()).results) {
    try {
      const list = await stripe(env, `invoices?customer=${encodeURIComponent(r.stripe_customer)}&status=paid&limit=100`);
      const ops = (list.data || []).filter((i) => i.amount_paid > 0).map((i) =>
        env.DB.prepare("INSERT OR IGNORE INTO referral_payments (invoice, member, referrer, cents, commission, ts) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(String(i.id), r.id, r.referred_by, i.amount_paid, Math.floor((i.amount_paid * pct) / 100), (i.status_transitions && i.status_transitions.paid_at ? i.status_transitions.paid_at * 1000 : now)));
      if (ops.length) await env.DB.batch(ops);
    } catch (e) {
      console.error("[referrals]", e);
    }
  }
}
async function refreshSub(env, m) {
  try {
    const s = await stripe(env, `subscriptions/${encodeURIComponent(m.stripe_sub)}`);
    m.sub_status = s.status;
    m.sub_checked = Date.now();
    const status = SUB_OK.includes(s.status) || m.free ? "active" : "pending";
    await env.DB.prepare("UPDATE members SET sub_status = ?, sub_checked = ?, status = ? WHERE id = ? AND status != 'closed'")
      .bind(s.status, m.sub_checked, status, m.id).run();
  } catch (e) {
    console.error("[sub check]", e);
  }
}
async function portalConfig(env, origin) {
  const list = await stripe(env, "billing_portal/configurations?active=true&limit=20");
  const own = (list.data || []).find((c) => c.metadata && c.metadata.app === "roomone");
  if (own) return own.id;
  const b = new URLSearchParams();
  b.set("business_profile[headline]", "Room One: manage your membership");
  b.set("business_profile[privacy_policy_url]", `${origin}/privacy`);
  b.set("business_profile[terms_of_service_url]", `${origin}/terms`);
  b.set("features[invoice_history][enabled]", "true");
  b.set("features[payment_method_update][enabled]", "true");
  b.set("features[subscription_cancel][enabled]", "true");
  b.set("features[subscription_cancel][mode]", "at_period_end");
  b.set("metadata[app]", "roomone");
  return (await stripe(env, "billing_portal/configurations", b)).id;
}

/* ---------- pages ---------- */
function layout(title, body, opts = {}) {
  return `<!DOCTYPE html>
<html lang="en"${opts.app ? ' class="in"' : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<title>${esc(title)}</title>
<meta name="description" content="Room One.">
<meta name="theme-color" content="#000000">
<meta property="og:type" content="website">
<meta property="og:title" content="Room One">
<meta property="og:image" content="${esc(ORIGIN)}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${opts.noindex ? '<meta name="robots" content="noindex">' : ""}
<link rel="preload" href="/static/fonts/geist-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/static/fonts/unbounded-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/static/icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="Room One">
<meta name="theme-color" content="#000000">
<link rel="stylesheet" href="/static/style.css?v=${V}">
</head>
<body${opts.video ? ' class="onvideo"' : ""}>
${opts.video ? `<div class="bg" aria-hidden="true"><video autoplay muted loop playsinline preload="auto" poster="/static/room.jpg"><source src="/static/room.mp4" type="video/mp4"></video></div>` : ""}
${body}
</body>
</html>`;
}
const topBar = () => `<div class="lp-nav lp-nav-in"><a class="lp-logo" href="/">${LOGO}<span>Room One</span></a></div>`;
const footer = () => `<footer class="lp-foot">
  <div class="lp-foot-in">
    <a class="lp-logo" href="/">${LOGO}<span>Room One</span></a>
    <nav aria-label="Links"><a href="/what">What is Room One</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="mailto:${CONTACT}">Contact</a></nav>
  </div>
</footer>`;

/** The mark: a room with one side open, and a one inside it. */
const LOGO = '<svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><path class="logo-room" pathLength="100" d="M38 13H23a10 10 0 0 0-10 10v18a10 10 0 0 0 10 10h18a10 10 0 0 0 10-10V26"/><path class="logo-one" pathLength="100" d="M26 28.5l6-5V41"/></svg>';
const ICONS = {
  dash: '<rect x="2" y="2" width="5" height="5" rx="1.4"/><rect x="9" y="2" width="5" height="5" rx="1.4"/><rect x="2" y="9" width="5" height="5" rx="1.4"/><rect x="9" y="9" width="5" height="5" rx="1.4"/>',
  work: '<rect x="2" y="2" width="12" height="12" rx="3.2"/><path d="M5.3 8.3l1.9 1.9 3.5-4"/>',
  hash: '<path d="M6.3 2.5L5 13.5M11.2 2.5L9.9 13.5M2.8 6h11M2.2 10h11"/>',
  pen: '<path d="M10.6 2.9l2.5 2.5-7.6 7.6-3.2.7.7-3.2z"/><path d="M9.2 4.3l2.5 2.5"/>',
  bolt: '<path d="M9 1.8L3.6 9h4l-.8 5.2L12.4 7h-4z"/>',
  home: '<path d="M2.5 7.3L8 2.8l5.5 4.5V13a.8.8 0 0 1-.8.8H9.8V10H6.2v3.8H3.3a.8.8 0 0 1-.8-.8z"/>',
  search: '<circle cx="7.2" cy="7.2" r="4.6"/><path d="M10.6 10.6L14 14"/>',
  sport: '<path d="M1.5 8.2h2.8l1.9-4.7 3.1 9 2-4.3h3.2"/>',
  sleep: '<path d="M13.4 9.7A5.7 5.7 0 0 1 6.3 2.6a5.7 5.7 0 1 0 7.1 7.1z"/>',
  money: '<path d="M3 13.2V9.4M8 13.2V2.8M13 13.2V6.4"/>',
  link: '<path d="M6.6 9.4a2.8 2.8 0 0 0 4 0l2.3-2.3a2.8 2.8 0 0 0-4-4L8 4M9.4 6.6a2.8 2.8 0 0 0-4 0L3.1 8.9a2.8 2.8 0 0 0 4 4L8 12"/>',
  board: '<path d="M2.5 4h11M2.5 8h7.6M2.5 12h4.4"/>',
  book: '<path d="M8 4.3C6.5 3.2 4.6 2.9 2.5 3.2v8.7c2.1-.3 4 0 5.5 1.1 1.5-1.1 3.4-1.4 5.5-1.1V3.2c-2.1-.3-4 0-5.5 1.1zm0 0v8.7"/>',
  code: '<path d="M8 1.8l5 1.9v3.9c0 3-2 5.3-5 6.6-3-1.3-5-3.6-5-6.6V3.7z"/>',
  people: '<circle cx="6" cy="5.4" r="2.3"/><path d="M1.8 13c.4-2.3 2-3.6 4.2-3.6s3.8 1.3 4.2 3.6M10.7 3.3a2.3 2.3 0 0 1 0 4.3M12.1 9.7c1.2.5 1.9 1.6 2.2 3.3"/>',
  chat: '<path d="M3.2 3h9.6A1.7 1.7 0 0 1 14.5 4.7v5.1a1.7 1.7 0 0 1-1.7 1.7H8.2l-3.3 2.4v-2.4H3.2a1.7 1.7 0 0 1-1.7-1.7V4.7A1.7 1.7 0 0 1 3.2 3z"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  search: '<circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4l3.6 3.6"/>',
  turn: '<path d="M2.6 8a5.4 5.4 0 0 1 9.4-3.6M13.4 8A5.4 5.4 0 0 1 4 11.6M12.3 1.9v2.8H9.5M3.7 14.1v-2.8h2.8"/>',
  user: '<circle cx="8" cy="5.3" r="2.8"/><path d="M2.6 14c.5-2.9 2.6-4.5 5.4-4.5s4.9 1.6 5.4 4.5"/>',
  deal: '<circle cx="8" cy="8" r="6.2"/><path d="M10.5 5.5a3 3 0 1 0 0 5M4.6 7.2h4.2M4.6 8.8h4.2"/>',
  target: '<circle cx="8" cy="8" r="6.2"/><circle cx="8" cy="8" r="3.2"/><circle cx="8" cy="8" r=".7"/>',
  spark: '<path d="M8 1.8v3M8 11.2v3M1.8 8h3M11.2 8h3M3.6 3.6l2 2M10.4 10.4l2 2M12.4 3.6l-2 2M5.6 10.4l-2 2"/>',
  gift: '<rect x="2.2" y="6.2" width="11.6" height="7.4" rx="1.4"/><path d="M1.6 4.2h12.8v2H1.6zM8 4.2v9.4M8 4.2C7 2.2 4.6 2.2 4.6 3.4S7 4.2 8 4.2zm0 0c1-2 3.4-2 3.4-.8S9 4.2 8 4.2z"/>',
  help: '<circle cx="8" cy="8" r="6.2"/><path d="M6.2 6.3a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.6M8 11.5v.2"/>',
  photo: '<rect x="1.8" y="3" width="12.4" height="10" rx="2.2"/><circle cx="5.7" cy="6.6" r="1.2"/><path d="M14.2 10.4l-3.4-3.3-6.2 5.9"/>',
};
const icon = (name) => `<svg class="ic" viewBox="0 0 16 16" aria-hidden="true">${ICONS[name]}</svg>`;

/** The sales page: what Room One is, who it is for, what you get, one price, and the questions people ask. */
/** The price block: the offer while it runs, otherwise the one price. */
function offer(env) {
  if (freeNow(env)) return `<p class="lp-amount"><b>€0</b><s>${EUR}</s><span>for good</span></p>
    <p class="lp-offer">${freeUntilText(env) ? `Join before ${promoDay(env.FREE_UNTIL)} and you never pay. From then on new members pay ${EUR} a month.` : "Free for now."}</p>`;
  if (!promoOn(env)) return `<p class="lp-amount"><b>${EUR}</b><span>a month</span></p>${priceUpSoon(env) ? `
    <p class="lp-offer">Join before ${upDay(env)} and you keep ${EUR} a month. From ${upDay(env)} new members pay €149.</p>` : ""}`;
  return `<p class="lp-amount"><b>€30</b><s>${EUR}</s><span>your first month</span></p>
    <p class="lp-offer">Join before ${promoText(env)}: your first month is €30. After that ${EUR} a month.</p>`;
}
function landingPage(m, ref, members, env) {
  const join = m ? "/app" : ref ? `/join?ref=${encodeURIComponent(ref)}` : "/join";
  const live = `<span class="lp-live" role="status"><i aria-hidden="true"></i><b data-live>${members.toLocaleString("en-GB")}</b> <span>${members === 1 ? "winner who is" : "winners who are"} in Room One now</span></span>`;
  const cta = (label = "Join Room One") => `<div class="lp-cta"><a class="btn lp-btn" href="${join}">${m ? "Enter Room One" : label}</a>${live}</div>`;
  const check = (t) => `<li><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l2.9 2.9 6-6.3"/></svg><span>${t}</span></li>`;
  const systems = Object.entries(DOORS).filter(([k]) => k !== "other");
  return layout("Room One | One room. Everything gets done.", `<div class="opening" id="opening" aria-hidden="true">
  <div class="op-glow"></div>
  <div class="op-grid"></div>
  <div class="op-stage">
    <p class="op-scene op-s1"><small>01</small>Make your account.</p>
    <p class="op-scene op-s2"><small>02</small>Step into the room.</p>
    <p class="op-scene op-s3"><small>03</small>Team up with people who build.</p>
    <p class="op-scene op-s4"><small>04</small>Get it done. Get paid. Level up.</p>
    <div class="op-final">
      <div class="op-mark">${LOGO}</div>
      <p class="op-name">Room One</p>
      <div class="op-load"><i></i></div>
      <p class="op-enter">Entering</p>
    </div>
  </div>
  <p class="op-skip">Tap to skip</p>
</div>
<script src="/static/intro.js?v=${V}"></script>
<header class="lp-nav">
  <a class="lp-logo" href="/">${LOGO}<span>Room One</span></a>
  <nav aria-label="Page"><a href="#get">What you get</a><a href="#systems">Systems</a><a href="#how">How it works</a><a href="#price">Price</a><a href="#faq">FAQ</a></nav>
  <div class="lp-nav-acts">${m ? "" : '<a class="lp-login" href="/login">Log in</a>'}<a class="btn small lp-btn" href="${join}">${m ? "Enter" : "Join"}</a></div>
</header>
<main class="lp">
  <section class="lp-hero">
    <div class="lp-hero-bg" aria-hidden="true"><video autoplay muted loop playsinline preload="metadata" poster="/static/room.jpg"><source src="/static/room.mp4" type="video/mp4"></video></div>
    <div class="lp-hero-in">
      ${freeNow(env) && freeUntilText(env) ? `<a class="lp-deal" href="#price"><b>Free for good</b> if you join before ${promoDay(env.FREE_UNTIL)}.</a>` : promoOn(env) ? `<a class="lp-deal" href="#price"><b>€30</b> your first month. Only until ${promoText(env)}.</a>` : ""}
      <h1>One room.<br>Everything gets done.</h1>
      <p class="lp-sub">Make your account and step in. Here you team up with people who build, hand off the work you need done, pick up jobs, get paid and level up. All of it in one place.</p>
      ${cta()}
      <ul class="lp-claims">
        ${check("Your whole network in one room")}
        ${check("Jobs, chats and payments in one place")}
        ${check("Level up with every job you finish")}
      </ul>
    </div>
  </section>

  <section class="lp-sec lp-narrow">
    <h2>Building alone is slow</h2>
    <p>You know what you want to build. But you do everything yourself, you lose days on things someone else does in an hour, and the groups online are full of talk.</p>
    <p>In Room One you post <b>one message</b>: what you need, who you need, what you pay. A member who does that work picks it up. You do the same for others, and you get paid for it.</p>
    <p class="lp-punch">Fewer people talking. More people doing.</p>
  </section>

  <section class="lp-sec lp-narrow">
    <h2>Is this you?</h2>
    <ul class="lp-you">
      <li>You want to <b>start or grow a business</b> online</li>
      <li>You are <b>stuck doing everything alone</b></li>
      <li>You need a <b>website, video, closer or caller</b> and don't know who</li>
      <li>You have a <b>skill people pay for</b>, but no clients yet</li>
      <li>You want a <b>plan for every day</b>, not more videos to watch</li>
      <li>You want to be around <b>people who finish what they start</b></li>
    </ul>
    <p>Then Room One is built for you.</p>
    ${cta()}
  </section>

  <section class="lp-stats" aria-label="Room One in numbers">
    <div><b>1</b><span>network</span></div>
    <div><b>9</b><span>systems to pick from</span></div>
    ${big30On(env) ? '<div><b>30</b><span>day challenge</span></div>' : '<div><b>1</b><span>message to get it done</span></div>'}
    <div><b>100</b><span>levels to climb</span></div>
  </section>

  <section class="lp-sec" id="get">
    <h2>What you get</h2>
    <div class="lp-feat">
      <div class="lp-feat-txt">
        <h3>The network</h3>
        <p>The room-one chat, wins, teams and direct messages from day one. Everyone has a card with their skills and their work. Follow people, build your circle.</p>
        <ul class="lp-list">${check("Post what you need with one template")}${check("Find people by skill")}${check("Teams for bigger jobs")}</ul>
      </div>
      <div class="lp-feat-pic" aria-hidden="true"><div class="lp-mock"><span class="lp-mock-h"># room-one</span><p><b>Anna</b> I'm looking for a video editor who understands TikTok ads and can do it for €40 a video.</p><p><b>Bram</b> I can. Here is my work. Sent you a DM.</p><p><b>Anna</b> Done. Thank you.</p></div></div>
    </div>
    <div class="lp-feat flip">
      <div class="lp-feat-txt">
        <h3>Work, both ways</h3>
        <p>Turn any task into a job: how many people, what you pay. People who follow you ask to join, you accept. Or pick up jobs from others and get paid for your skill.</p>
        <ul class="lp-list">${check("You set the price")}${check("You choose who joins")}${check("Every job done counts for your level")}</ul>
      </div>
      <div class="lp-feat-pic" aria-hidden="true"><div class="lp-mock"><span class="lp-mock-h">#Job</span><p><b>Build a landing page</b></p><p>2 spots. €250 each.</p><p class="lp-mock-tag">1 of 2 taken</p></div></div>
    </div>
    <div class="lp-feat">
      <div class="lp-feat-txt">
        <h3>Your own system</h3>
        <p>Pick what you do, write your plan in one line, set your day. Your tasks come back at your times. Your goals for the week, month and year. You tick them off. Your level grows.</p>
        <ul class="lp-list">${check("Daily tasks with times")}${check("Goals for week, month and year")}${check("Points and levels for real work")}</ul>
      </div>
      <div class="lp-feat-pic" aria-hidden="true"><div class="lp-mock"><span class="lp-mock-h">Today</span><p>07:00 Say GM ✓</p><p>10:00 Post one video ✓</p><p>13:00 Answer every message</p><p class="lp-mock-tag">Level 4</p></div></div>
    </div>
  </section>

  <section class="lp-sec" id="systems">
    <h2>Pick your system</h2>
    <p class="lp-lead">One click on what you do. You get a plan, daily tasks and the people who do the same.</p>
    <div class="lp-grid">${systems.map(([, d]) => `<div class="lp-card"><h3>${esc(d.name)}</h3><p>${esc(d.line)}</p></div>`).join("")}</div>
  </section>

  <section class="lp-sec lp-narrow">
    <h2>You get access to</h2>
    <div class="lp-access">
      <div><h3>The network</h3><ul class="lp-list">${check("room-one, wins and teams")}${check("Direct messages")}${check("Your business card and QR code")}</ul></div>
      <div><h3>The work</h3><ul class="lp-list">${check("Post jobs at your price")}${check("Pick up jobs from others")}${check("Your own link: 20% of every payment it brings")}</ul></div>
      <div><h3>The system</h3><ul class="lp-list">${check("Your plan and your day")}${big30On(env) ? check("The Big 30 challenge") : check("Your daily GM and your streak")}${check("Levels, and the top room at level 100")}</ul></div>
    </div>
  </section>

  <section class="lp-sec" id="how">
    <h2>How it works</h2>
    <ol class="lp-steps">
      <li><h3>Join</h3><p>Email, name, password. Then your membership. One minute.</p></li>
      <li><h3>Say who you are</h3><p>A few quick questions: what you do, what you build, what you offer, what you need.</p></li>
      <li><h3>You're in</h3><p>Straight into Room One. Say hi, post what you need, work with the people inside.</p></li>
    </ol>
  </section>

  <section class="lp-sec" id="price">
    <h2>One price</h2>
    <div class="lp-price">
      <div class="lp-price-card">
        <span class="lp-price-tag">Room One membership</span>
        ${offer(env)}
        <ul class="lp-list">${check("Get things done with one message, instead of doing it all yourself")}${check("Find the right person for every job you can't or won't do")}${check("Turn your skill into jobs that people pay you for")}${check("Know exactly what to do every day, and finish it")}${check("Earn 20% of every payment from the people you bring in")}${check("Stop any month. No contract.")}</ul>
        <a class="btn lp-btn lp-wide" href="${join}">${m ? "Enter Room One" : "Join Room One"}</a>
      </div>
      <div class="lp-or">
        <h3>Or stay where you are</h3>
        <p>Do it all alone. Look for people in groups where nobody answers. Watch another video. Start again next month.</p>
      </div>
    </div>
  </section>

  <section class="lp-sec lp-narrow" id="faq">
    <h2>Questions</h2>
    <div class="lp-faq">
      <details><summary>What is Room One?</summary><p>A paid network for people who build. You post what you need and a member who does that work picks it up. You get your own system for every day, and you can pick up paid work from others.</p></details>
      <details><summary>Is it for beginners?</summary><p>Yes. Inside you pick your system with one click, and your first steps are laid out one by one. You don't need experience. You need to show up.</p></details>
      <details><summary>What does it cost?</summary><p>${freeNow(env) && freeUntilText(env) ? `Nothing if you join before ${promoDay(env.FREE_UNTIL)}: your account stays free for good. From then on new members pay ${EUR} a month through Stripe. ` : `${EUR} a month, paid through Stripe. ${priceUpSoon(env) ? `Join before ${upDay(env)} and you keep ${EUR}; from then on new members pay €149. ` : ""}`}${promoOn(env) ? `Join before ${promoText(env)} and your first month is €30. ` : ""}${freeNow(env) ? "" : "You can cancel any month from your account."}</p></details>
      <details><summary>What happens after I join?</summary><p>You confirm your email, start your membership, pick your system and set your day. Then you say GM, post in room-one and get to work.</p></details>
      <details><summary>Will I make money?</summary><p>Nobody can promise that, and we don't. Room One gives you a system and people. The work is yours.</p></details>
      <details><summary>How does the link work?</summary><p>Every member gets a link and a QR code. When someone joins through it and pays, you get 20% of their payment, every month they stay. One level only.</p></details>
    </div>
    <p class="lp-note">Still a question? Mail <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
  </section>

  <section class="lp-end">
    <h2>One message.<br>It gets done.</h2>
    ${cta()}
  </section>
</main>
<footer class="lp-foot">
  <div class="lp-foot-in">
    <a class="lp-logo" href="/">${LOGO}<span>Room One</span></a>
    <nav aria-label="Links"><a href="/what">What is Room One</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="mailto:${CONTACT}">Contact</a></nav>
  </div>
  <p>Room One does not promise income and nothing here is financial advice. What you earn depends on your own work.</p>
</footer>
<script src="/static/live.js?v=${V}" defer></script>`);
}
/** What Room One is: who it is for, why it exists, what you get, and the thirty-day test that comes first. */
function whatPage(m, free, until, ref, env) {
  return layout("What is Room One | Room One", `<header class="wrap">${topBar()}</header>
<main class="prose how">
  <h1>What is Room One?</h1>
  <p class="how-lead">Room One is the place where one message gets things done, because the people in here do the work.</p>

  <h2>Why it exists</h2>
  <p>Building alone is slow, and most groups online are full of talk. In Room One you post what you need, and someone who does that work picks it up. You do business here, you find people here, and you get paid for your own work here.</p>

  <h2>Who it is for</h2>
  <p>For people who build: ecommerce, sales, content, freelance, webshops and more. You have a business, or you are starting one, and you finish what you start.</p>

  <h2>What you get on day one</h2>
  <ul>
    <li><b>The network.</b> The room-one chat, wins, teams and direct messages, from the first day.</li>
    <li><b>Work, both ways.</b> Post a job with your price, or pick up jobs from others.</li>
    <li><b>Your own system.</b> Your plan, your daily tasks with times, and your goals for the week, month and year.</li>
    <li><b>Your link.</b> Bring people in with your own link. When they pay, you get a share.</li>
    <li><b>Levels.</b> Work, help and show up, and your level grows. The highest levels open more.</li>
  </ul>

  <h2>How you start</h2>
  <ol>
    <li><b>Join.</b> Your email, your name and a password.</li>
    <li><b>Say who you are.</b> A few quick questions: what you do, what you build, what you offer and what you need.</li>
    <li><b>You are in.</b> Straight into Room One: say hi, post what you need, chat with everyone inside.</li>
  </ol>

${big30On(env) ? `  <h2>The Big 30</h2>
  <p>A challenge for thirty days: get up at your time, say GM, do what you say. It is not a wall in front of the door. It is how you show the room who you are.</p>` : ""}

  <h2>What it costs</h2>
  <p>${free ? (until ? `Room One is free until ${until}. Join before that day and your account stays free for good. From ${until} it costs ${EUR} a month from day one.` : "Room One is free right now.") : `Room One costs ${EUR} a month from day one.${UP_LINE} You can cancel any month.`}</p>

  <h2>What it is not</h2>
  <p>Room One does not promise that you will earn money, and nothing here is financial advice. It gives you a system and people. The work is yours.</p>
  <p class="how-go"><a class="btn big" href="${m ? "/app" : ref ? `/join?ref=${encodeURIComponent(ref)}` : "/join"}">${m ? "Enter" : "Join"}</a></p>
</main>
${footer()}`);
}

function authPage(title, label, inner, m) {
  return layout(`${title} | Room One`, `<header>${topBar()}</header>
<main class="auth glow">
  <span class="label">${esc(label)}</span>
  <h1>${esc(title)}</h1>
  ${inner}
</main>
${footer()}`, { noindex: true });
}
const field = (label, name, type, extra = "", help = "") =>
  `<label class="field"><span class="label">${label}</span><input id="f-${name}" name="${name}" type="${type}" required ${extra}>${help ? `<small class="help">${help}</small>` : ""}</label>`;
/** The two steps of signing up, with the one you are on marked. */
const joinSteps = (on) => `<ol class="steps" aria-label="Two steps">${["Your email", "Your account"].map((t, i) => `<li${i + 1 === on ? ' class="on" aria-current="step"' : i + 1 < on ? ' class="past"' : ""}><span>${i + 1}</span>${t}</li>`).join("")}</ol>`;

const hidden = (v, names) => names.map((n) => `<input type="hidden" name="${n}" value="${esc(v[n])}">`).join("");
const refLine = (v) => (v.refName ? `<p class="invited">Invited by ${esc(v.refName)}</p>` : "");
const errLine = (error) => (error ? `<p class="err" role="alert">${esc(error)}</p>` : "");
let PROMO_LINE = "", UP_LINE = "";
const priceLine = (free, until) => (free ? (until ? `Free until ${until}. Join before then and your account stays free for good.` : "Free, for good.") : `${PROMO_LINE || `Membership is ${EUR} a month.${UP_LINE}`} You pay after you confirm your email. Cancel any month.`);

/** Step 1 of 3: the email. */
function joinEmailPage(error, v, until, free) {
  return authPage("What is your email?", "Step 1 of 2", `${joinSteps(1)}${refLine(v)}
  <p class="lead">${priceLine(free, until)}</p>
  ${errLine(error)}
  <form method="post" action="/join">
    <input type="hidden" name="step" value="1">
    ${hidden(v, ["ref"])}
    ${field("Your email", "email", "email", `maxlength="120" autocomplete="email" placeholder="Example: name@gmail.com" value="${esc(v.email)}"`, "We send one mail to this address, to check it is yours.")}
    <button class="btn big" type="submit">Next</button>
  </form>
  <p class="alt">Do you have an account already? <a href="/login">Log in here</a>.</p>`);
}
/** Step 2 of 2: name and password. After that, the app asks what you work on. */
function joinAccountPage(error, v, until, free) {
  return authPage("Make your account", "Step 2 of 2", `${joinSteps(2)}
  <p class="lead">${priceLine(free, until)}</p>
  ${errLine(error)}
  <form method="post" action="/join">
    <input type="hidden" name="step" value="2">
    ${hidden(v, ["email", "ref"])}
    ${field("Your name", "name", "text", `maxlength="40" autocomplete="name" placeholder="Example: Alex" value="${esc(v.name)}"`, "Other members see this name.")}
    ${field("A username", "username", "text", `maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Example: alex_b" value="${esc(v.username)}"`, "Short, no spaces. Only letters, numbers and _. Others find you with it.")}
    ${field("A password", "password", "password", 'minlength="8" maxlength="200" autocomplete="new-password"', "At least 8 characters. You need it to log in.")}
    <button class="btn big" type="submit">Make my account</button>
  </form>
  <p class="alt">By making an account you agree to the <a href="/terms">terms</a> and the <a href="/privacy">privacy note</a>.</p>`);
}
function loginPage(error, email = "") {
  return authPage("Log in", "Welcome back", `${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
  <form method="post" action="/login">
    ${field("Your email", "email", "email", `maxlength="120" autocomplete="email" value="${esc(email)}"`)}
    ${field("Your password", "password", "password", 'maxlength="200" autocomplete="current-password"')}
    <button class="btn big" type="submit">Log in</button>
  </form>
  <p class="alt"><a href="/forgot">I forgot my password</a></p>
  <p class="alt">No account yet? <a href="/join">Make one here</a>.</p>`);
}
function forgotPage(done, canMail) {
  const body = done
    ? `<p class="lead">If that email has an account, a reset link is on its way. It works once, for one hour.</p>`
    : `<p class="lead">${canMail ? "Enter your email. We send a link to set a new password." : `Email is not switched on yet. Write to ${CONTACT} and we send you a reset link.`}</p>
  ${canMail ? `<form method="post" action="/forgot">${field("Email", "email", "email", 'maxlength="120" autocomplete="email"')}<button class="btn big" type="submit">Send the link</button></form>` : ""}`;
  return authPage("New password", "Reset", `${body}<p class="alt"><a href="/login">Back to log in</a></p>`);
}
function resetPage(token, error) {
  return authPage("Set a new password", "Reset", `${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
  <form method="post" action="/reset/${esc(token)}">
    ${field("New password", "password", "password", 'minlength="8" maxlength="200" autocomplete="new-password"')}
    <button class="btn big" type="submit">Save and enter</button>
  </form>`);
}
function verifyPage(m, note, devLink) {
  return authPage("Check your mail", "One last step", `<ol class="plainsteps">
    <li>We sent a mail to <b>${esc(m.email)}</b>.</li>
    <li>Open that mail. Look in spam too.</li>
    <li>Press the link in it. Then you are in.</li>
  </ol>
  ${note ? `<p class="err" role="status">${esc(note)}</p>` : ""}
  ${devLink ? `<p class="alt">Test link: <a href="${esc(devLink)}">${esc(devLink)}</a></p>` : ""}
  <form method="post" action="/verify/send"><button class="btn ghost" type="submit">Send the mail again</button></form>
  <form method="post" action="/logout"><button class="btn ghost" type="submit">Log out</button></form>`, m);
}
function payPage(m, note, env) {
  const check = (t) => `<li><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l2.9 2.9 6-6.3"/></svg><span>${t}</span></li>`;
  return authPage("One step left", "Your membership", `<div class="lp-price-card pay-card">
    <span class="lp-price-tag">Room One membership</span>
    ${offer(env)}
    <ul class="lp-list">${check("Get things done with one message, instead of doing it all yourself")}${check("Find the right person for every job you can't or won't do")}${check("Turn your skill into jobs that people pay you for")}${check("Know exactly what to do every day, and finish it")}${check("Earn 20% of every payment from the people you bring in")}${check("Stop any month. No contract.")}</ul>
    ${m.level >= 2 ? '<p class="note">You are invited. The next room opens when your membership starts.</p>' : ""}
    ${note ? `<p class="err" role="alert">${esc(note)}</p>` : ""}
    <a class="btn lp-btn lp-wide" href="/pay">Start my membership</a>
    <p class="note pay-safe">You pay safely through Stripe.</p>
  </div>
  <form method="post" action="/logout"><button class="btn ghost" type="submit">Log out</button></form>`, m);
}
function messagePage(title, text, m) {
  return authPage(title, "Room One", `<p class="lead">${esc(text)}</p><p style="margin-top:28px"><a class="btn" href="/">Back</a></p>`, m);
}

function termsPage(m, free, until, env) {
  return layout("Terms | Room One", `<header class="wrap">${topBar()}</header>
<main class="prose">
  <span class="label">Terms</span>
  <h1>The terms</h1>
  <p>${esc(COMPANY_LINE)}. Questions: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
  <h2>What Room One is</h2>
  <p>Room One is a members' platform with training and a network. You start with thirty days: one path, one chat, a daily log. After those thirty days Room One looks at your run and decides whether Room One opens for you. Later rooms open by invitation only.</p>
  <h2>No promise of income</h2>
  <p>Room One gives you a structure and a group. It does not promise that you will earn money, and nothing on the platform is financial, legal or tax advice. What you do with your path is your own choice and your own risk.</p>
  <h2>Price and payment</h2>
  <p>${free ? (until ? `Room One is free until ${until}. Everyone who joins before that day keeps a free account for good. From ${until}, membership costs ${EUR} a month from day one, paid through Stripe.` : "Room One is free right now. Everyone who joins while it is free keeps a free account for good.") : `Membership costs ${EUR} a month from day one, paid through Stripe.${until ? ` Members who joined before ${until} keep their free account.` : " Members who joined while Room One was free keep their free account."}`}</p>
  <h2>Cancelling</h2>
  <p>You can cancel any month from your account, under Billing. Your access runs until the end of the month you paid for. If you are a consumer in the EU you can also withdraw within 14 days of your first payment by writing to us.</p>
  <h2>Affiliate</h2>
  <p>Every member gets a personal link. When someone joins through your link and pays for Room One, you get ${affiliatePercent(env)}% of every payment they make, for as long as they pay. Commission counts from ${affDate(env)}, on what is really paid: a first month at an offer price brings commission on that price. Free accounts pay nothing, so they bring no commission. There is one level only: you earn nothing on the people your referrals bring.</p>
  <p>We pay out by bank transfer once a month, by agreement with you. You are responsible for your own taxes on what you earn. Always say that it is your own link, for example with "affiliate link" in your post or bio. Do not spam, do not make promises about income, and do not pay for or fake sign-ups. We may hold back commission that comes from fake or self-made accounts, and we may change the share for payments that come after the change.</p>
  <h2>Conduct</h2>
  <p>Be honest about your numbers. No threats, hate, harassment, scams or illegal offers. Do not share what other members write outside the platform. We may remove messages and close accounts that break these rules.</p>
  <h2>Your account</h2>
  <p>You must be 18 or older. Keep your password to yourself. One account per person.</p>
</main>
${footer()}`);
}
function privacyPage(m) {
  return layout("Privacy | Room One", `<header class="wrap">${topBar()}</header>
<main class="prose">
  <span class="label">Privacy</span>
  <h1>Your data</h1>
  <p>${esc(COMPANY_LINE)}. Questions or requests: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
  <h2>What we keep</h2>
  <ul>
    <li>Your name, email and a scrambled form of your password.</li>
    <li>Your path, your daily logs, your numbers and the time of your first GM each day.</li>
    <li>Who invited you, if you joined through someone's link. That member sees how many people joined through their link and how many pay, not who they are.</li>
    <li>What you track on your dashboard: sleep, sport, work hours, tasks and the money lines you add.</li>
    <li>The messages and photos you post in rooms, teams and direct messages. Photos are made smaller in your browser before they are sent, which also drops the hidden camera data such as location.</li>
    <li>Whether you have a membership. Card details stay with Stripe; we never see them.</li>
  </ul>
  <h2>Who can see what</h2>
  <p>Other members see your name, username, level and path, and your messages in the rooms you write in. Direct messages are shown to you and the other person. The owner of Room One can read and remove messages to keep the platform safe, and sees how many days you logged and how often your GM was on time.</p>
  <p>Your dashboard is yours. Your sleep, sport, work hours, tasks and money lines are shown to you only, not to other members. They are kept on our servers so you have them on every device.</p>
  <p>Your tasks are private too. Only when you ask for people on a task, or send it to someone, do the people who follow you see that task: its title, day, price, link and photo. Who says yes, and who you accept, is shown to you and to them.</p>
  <h2>Who helps us run it</h2>
  <p>Cloudflare hosts the platform, Stripe handles payment and Resend sends our emails. One cookie keeps you logged in. We use no tracking or advertising cookies.</p>
  <h2>Your rights</h2>
  <p>You can ask to see, correct or delete your data at any time by writing to us. When you close your account we delete it on request.</p>
</main>
${footer()}`);
}

function appPage(m, env) {
  return layout("Room One", `<div class="splash" id="splash" role="status" aria-label="Loading Room One">${LOGO}</div>
<div class="ob" id="ob" hidden></div>
<div class="app" id="app">
  <nav class="xnav" id="xnav" aria-label="Main">
    <a class="xlogo" href="/app" aria-label="Room One">${LOGO}</a>
    <button type="button" class="xi" data-x="home">${icon("home")}<span>Home</span><i class="dot" id="x-home-dot" hidden></i></button>
    <button type="button" class="xi" data-x="direct">${icon("search")}<span>People</span></button>
    <button type="button" class="xi" data-x="dm"${rank(m) < 1 ? " hidden" : ""}>${icon("chat")}<span>Messages</span><b class="badge" id="x-dm-n" hidden></b></button>
    <button type="button" class="xi" data-x="training">${icon("work")}<span>My work</span></button>
    <button type="button" class="xi" data-x="teams">${icon("people")}<span>Teams</span></button>
    <button type="button" class="xi" data-x="profile">${icon("user")}<span>Profile</span></button>
    <button type="button" class="xi" data-x="affiliate">${icon("link")}<span>Affiliate</span></button>
    <button type="button" class="xi" data-x="tour">${icon("help")}<span>How it works</span></button>
    ${m.admin ? `<button type="button" class="xi" data-x="members">${icon("book")}<span>Members</span></button>` : ""}
    <button type="button" class="btn xpost" id="x-post">${icon("chat")}<span>Post</span></button>
    <button type="button" class="xme" id="x-me"></button>
  </nav>
  <nav class="rail" aria-label="Spaces">
    <button type="button" class="pill" id="rail-home" data-space="home" title="Room One" aria-label="Room One">${LOGO}<i class="dot" id="home-dot" hidden></i></button>
    <button type="button" class="pill" id="rail-dm" data-space="dm" title="Messages" aria-label="Messages"${rank(m) < 1 ? " hidden" : ""}>${icon("chat")}<i class="dot" id="dm-dot" hidden></i></button>
    <span class="rail-line"></span>
    <div class="rail-groups" id="rail-groups"></div>
  </nav>

  <aside class="side">
    <header class="side-head"><span id="side-head">Room One</span><button type="button" class="side-x" id="side-x" aria-label="Close menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
    <div class="side-scroll">
      <div class="pane" id="pane-home">
        <nav class="nav" aria-label="You">
          <span class="cat">You</span>
          <button type="button" class="ch" data-view="profile">${icon("user")}<span>My profile</span></button>
          <button type="button" class="ch" data-view="training" aria-current="true">${icon("work")}<span>My work</span></button>
          <button type="button" class="ch" data-view="affiliate">${icon("link")}<span>Affiliate</span></button>
        </nav>
        <nav class="nav" aria-label="Start"${big30On(env) ? "" : " hidden"}>
          <span class="cat">${big30On(env) ? "The Big 30" : "Start"}</span>
          <button type="button" class="ch" data-room="start"><i>#</i><span>start</span></button>
        </nav>
        <nav class="nav" id="nav-room" aria-label="Room One"${rank(m) < 1 ? " hidden" : ""}>
          <span class="cat">Room One</span>
          <button type="button" class="ch" data-room="roomone" data-min="1"><i>#</i><span>room-one</span><small hidden></small></button>
          <button type="button" class="ch" data-view="teams" data-min="1">${icon("people")}<span>Teams</span><small hidden></small></button>
        </nav>
        ${rank(m) >= 2 ? `<nav class="nav" id="nav-top" aria-label="Restricted">
          <span class="cat">Restricted</span>
          <button type="button" class="ch" data-room="restricted"><i>#</i><span>restricted</span></button>
        </nav>` : ""}
        <nav class="nav" aria-label="Owner" data-admin hidden>
          <span class="cat">Owner</span>
          <button type="button" class="ch" data-view="members">${icon("people")}<span>Members</span></button>
          <button type="button" class="ch" data-view="tasksadmin">${icon("book")}<span>Write tasks</span></button>
          <button type="button" class="ch" id="preview-go">${icon("dash")}<span>See it as a new member</span></button>
        </nav>
      </div>
      <div class="pane" id="pane-dm" hidden>
        <input class="side-search" id="dm-search" maxlength="40" aria-label="Find by username or name" placeholder="Find a person" autocapitalize="none" spellcheck="false">
        <span class="cat">Messages</span>
        <div id="dm-list"></div>
        <p class="side-empty" id="dm-empty" hidden>Nobody by that name.</p>
      </div>
      <div class="pane" id="pane-group" hidden>
        <p class="side-about" id="group-about"></p>
        <nav class="nav" aria-label="Team">
          <span class="cat">Room</span>
          <button type="button" class="ch" id="group-chat" aria-current="true"><i>#</i><span>chat</span></button>
        </nav>
        <div class="side-acts">
          <button type="button" class="btn ghost small" id="group-invite">Invite a person</button>
          <form class="invite" id="side-invite" hidden>
            <input id="side-invite-name" maxlength="21" aria-label="Username to invite" placeholder="username" autocapitalize="none" spellcheck="false">
            <button class="btn small" type="submit">Send invite</button>
          </form>
          <button type="button" class="btn ghost small" id="group-leave">Leave team</button>
        </div>
      </div>
    </div>
    <button type="button" class="me" id="me" data-view="account" title="Your account">
      <span class="av" id="me-av"></span>
      <span class="me-text"><b id="me-name">${esc(m.name)}</b><span id="me-level"></span></span>
      <span class="me-go">Account</span>
    </button>
  </aside>

  <div class="main">
    <header class="bar">
      <button type="button" class="bar-btn" id="open-nav" aria-label="Open the menu" aria-expanded="false">Menu<i class="dot" id="nav-dot" hidden></i></button>
      <i class="bar-glyph" id="bar-glyph" hidden></i>
      <h1 class="bar-title" id="bar-title">My work</h1>
      <span class="bar-logo" aria-hidden="true">${LOGO}</span>
      <span class="bar-sub" id="bar-sub"></span>
      <button type="button" class="bellbtn" id="bell" aria-label="Activity"><svg viewBox="0 0 16 16" class="ic" aria-hidden="true"><path d="M4 11.5V7.2a4 4 0 0 1 8 0v4.3l1.2 1.2H2.8zM6.6 14h2.8"/></svg><b class="badge" id="bell-n" hidden></b></button>
      <button type="button" class="cashpill" id="cash" aria-label="Your cash"><span class="cp-day" id="cash-day"></span><b id="cash-total">€0</b></button>
      <button type="button" class="bar-btn bar-dm" id="bar-dm" aria-label="Messages"${rank(m) < 1 ? " hidden" : ""}>${icon("chat")}<span>Messages</span><b class="badge" id="bar-dm-n" hidden></b></button>
      <button type="button" class="bar-btn" id="toggle-people" aria-pressed="true" hidden>Members</button>
    </header>
    <nav class="mtabs" id="tabs" aria-label="Main">
      <button type="button" class="mtab" data-tab="chat">${icon("home")}<span>Home</span><i class="dot" id="tab-chat-dot" hidden></i></button>
      <button type="button" class="mtab" data-tab="direct">${icon("search")}<span>People</span></button>
      <button type="button" class="mtab" data-tab="dm"${rank(m) < 1 ? " hidden" : ""}>${icon("chat")}<span>Messages</span><b class="badge" id="tab-dm-n" hidden></b></button>
      <button type="button" class="mtab" data-tab="training">${icon("work")}<span>My work</span></button>
      <button type="button" class="mtab" data-tab="profile">${icon("user")}<span>Profile</span></button>
    </nav>
    <div class="preview" id="preview-bar" hidden><span>You see Room One as a new member in The Big 30. Locked rooms are locked for you now too.</span><button class="btn small" id="preview-stop" type="button">Stop</button></div>
    <div class="status" id="status" role="status" hidden></div>
    <div class="body">
    <div class="stage">

    <section class="view" id="v-program">
      <div class="dash-top">
        <div>
          <span class="label" id="dash-date">Today</span>
          <h1 id="dash-title">Room One</h1>
          <p class="lead" id="run-path"></p>
          <p class="note" id="run-aim"></p>
        </div>
        <div class="streak"><b id="t-streak">0</b><span>Day streak</span></div>
      </div>
      <div class="runbar" aria-hidden="true"><i id="runbar-fill"></i><span class="tick" style="left:23.333%"></span><span class="tick" style="left:46.667%"></span><span class="tick" style="left:70%"></span></div>
      <p class="runbar-ends"><span id="run-from">Day one</span><span class="at" style="left:23.333%">Day 7</span><span class="at" style="left:46.667%">Day 14</span><span class="at" style="left:70%">Day 21</span><span id="run-goal">Room One opens after day 30</span></p>

      <form class="card" id="join-form" hidden>
          <h2>First, four questions</h2>
          <p class="lead" style="margin:0">Short answers are fine. You can not change question 1 later.</p>
          <label class="field"><span class="label">1. What will you work on for 30 days?</span><input id="join-path" maxlength="80" placeholder="Example: sell one product in my own webshop" required><small class="help">Pick one thing. This is your path.</small></label>
          <label class="field"><span class="label">2. What do you want to have on day 30?</span><input id="join-goal" maxlength="200" placeholder="Example: my first 10 orders" required></label>
          <label class="field"><span class="label">3. What time will you get up every day?</span><input id="join-wake" type="time" value="06:00" required><small class="help">Every day you say GM in the chat at this time.</small></label>
          <label class="field"><span class="label">4. What day do you start?</span><input id="join-start" type="date" required></label>
          <button class="btn" id="join-go" type="submit">Start my 30 days</button>
        </form>

      <section class="card dcard" id="d-tasks">
        <div class="today-head"><h2 id="d-tasks-title">Your tasks</h2><span class="note" id="d-tasks-count"></span></div>
        <form class="addrow d-add" data-task-form><input maxlength="140" placeholder="Add a task to level up this week" aria-label="New task"><button class="btn" type="submit">Add</button></form>
        <div class="plist" id="d-task-list"></div>
        <button type="button" class="linkbtn" data-open-work>See everything in My work</button>
      </section>

      <section class="card dcard" id="d-reached">
        <h2>What you reached</h2>
        <div class="reach" id="d-reach"></div>
      </section>

      <section class="card dcard" id="d-balance">
        <div class="today-head"><h2>Your balance</h2><button type="button" class="btn small ghost" id="d-money-go">Add money in or out</button></div>
        <div class="reach" id="d-money"></div>
      </section>

      <div class="cols d-two">
        <section class="card dcard" id="d-teams">
          <h2>Your teams</h2>
          <div class="wait" id="d-team-list"></div>
        </section>
        <section class="card dcard" id="wait-card">
          <div class="today-head"><h2>Messages</h2><span class="note" id="wait-count"></span></div>
          <div class="wait" id="wait-list"></div>
        </section>
      </div>

      <div hidden aria-hidden="true">
      <section class="card today" id="today-card" hidden>
        <div class="today-head"><h2>Today, do these four things</h2><span class="note" id="steps-count"></span></div>
        <ol class="todo">
          <li id="st-gm"><span class="num" aria-hidden="true">1</span><div><b>Say GM</b><span id="st-gm-sub"></span></div><button class="btn small" id="gm-go" type="button">Say GM</button></li>
          <li id="st-task"><span class="num" aria-hidden="true">2</span><div><b>Your tasks for today</b><span id="st-task-sub"></span></div><button class="btn small" id="next-go" type="button">Start the task</button></li>
          <li id="st-show"><span class="num" aria-hidden="true">3</span><div><b>Show your work in the chat</b><span id="st-show-sub"></span></div><button class="btn small" id="show-go" type="button">Open the chat</button></li>
          <li id="st-log"><span class="num" aria-hidden="true">4</span><div><b>Fill in your day</b><span id="st-log-sub"></span></div><button class="btn small" id="log-jump" type="button">Go to the questions</button></li>
        </ol>
      </section>

      <div class="quick" id="quick" hidden>
        <button type="button" class="qa" id="qa-help">${icon("chat")}<span><b>Ask for help</b><small>Someone here can fix it</small></span></button>
        <button type="button" class="qa" id="qa-win">${icon("sport")}<span><b>Share a win</b><small>Show the number</small></span></button>
        <button type="button" class="qa" id="qa-photo">${icon("photo")}<span><b>Show your work</b><small>Post a photo</small></span></button>
        <button type="button" class="qa" id="qa-people">${icon("people")}<span><b>Find people</b><small>By skill or name</small></span></button>
      </div>

      <div class="cols3">
        <section class="card" id="match-card">
          <h2>People for you</h2>
          <div class="match" id="match-list"></div>
        </section>
        <section class="card" id="strength-card">
          <div class="today-head"><h2>Your card</h2><span class="note" id="strength-count"></span></div>
          <div class="meter" aria-hidden="true"><i id="strength-fill"></i></div>
          <p class="note" id="strength-why">A full card gets you found. People help who they can see.</p>
          <div class="wait" id="strength-list"></div>
        </section>
      </div>

      <div class="cols">
        <form class="card" id="day-form" hidden>
          <h2 id="day-title">Fill in your day</h2>
          <label class="field"><span class="label">What did you do today?</span><textarea id="day-did" maxlength="600" placeholder="Example: I made my product page and sent 5 messages."></textarea><small class="help">Write at least one line. Without it, today does not count.</small></label>
          <label class="field"><span class="label">Your result today, in one number</span><input id="day-num" type="number" step="any" inputmode="decimal" placeholder="Example: 3"><small class="help">Orders, sales or euros. Only the number. Nothing yet? Fill in 0.</small></label>
          <div class="pair">
            <label class="field"><span class="label">Hours you worked</span><input id="day-work" type="number" min="0" max="24" step="0.25" inputmode="decimal" placeholder="Example: 6"></label>
            <label class="field"><span class="label">Hours you slept</span><input id="day-sleep" type="number" min="0" max="24" step="0.25" inputmode="decimal" placeholder="Example: 7.5"></label>
          </div>
          <div class="pair">
            <label class="field"><span class="label">Minutes of sport</span><input id="day-sport" type="number" min="0" max="1440" step="1" inputmode="numeric" placeholder="Example: 45"></label>
            <label class="field"><span class="label">Which sport</span><input id="day-sport-what" maxlength="60" placeholder="Example: gym"></label>
          </div>
          <small class="help">No sport today? Fill in 0.</small>
          <button class="btn" id="day-go" type="submit">Save my day</button>
          <span class="note" id="day-note"></span>
        </form>
        <div class="stack">
          <div class="card" id="task-card">
            <div class="today-head"><h2>Today's tasks</h2><button type="button" class="linkbtn" data-open-work>Open My work</button></div>
            <form class="addrow" data-task-form><input maxlength="140" placeholder="Example: call the supplier" aria-label="Something to do"><button class="btn" type="submit">Add</button></form>
            <div class="tasks" data-task-list></div>
          </div>
          <div class="card" id="after-card" hidden>
            <h2>What you get after day 30</h2>
            <p class="note">We look at the days you filled in and your GMs. When you made it, Room One opens:</p>
            <ul class="plain">
              <li>One room with everyone who finished</li>
              <li>A place for wins</li>
              <li>Teams to build with</li>
              <li>Direct messages</li>
            </ul>
          </div>
        </div>
      </div>

      <div class="block">
        <span class="label">Your numbers this week. Press one to see more.</span>
        <div class="tiles" id="tiles"></div>
      </div>

      <div class="block">
        <span class="label">Your thirty days. A white square is a day you filled in.</span>
        <div class="tally">
          <div><b id="t-logged">0</b><span>Days filled in</span></div>
          <div><b id="t-left">0</b><span>Days to go</span></div>
          <div><b id="t-up">0</b><span>GM on time</span></div>
        </div>
        <div class="days" id="days" aria-label="Thirty days"></div>
      </div>
      </div>
    </section>

    <section class="view" id="v-work" hidden>
      <h1>Do the work. Count it.</h1>
      <p class="lead">Your tasks and your hours. Only you see this.</p>
      <div class="stats" id="work-stats"></div>
      <div class="chart" id="work-chart"></div>
      <div class="cols">
        <div class="card">
          <h2>Tasks</h2>
          <form class="addrow" data-task-form><input maxlength="140" placeholder="Add a task" aria-label="New task"><button class="btn" type="submit">Add</button></form>
          <div class="tasks" data-task-list></div>
        </div>
        <div>
          <span class="label">What you did</span>
          <div class="rows hist" id="work-rows"></div>
          <p class="empty" id="work-empty">Nothing logged yet.</p>
        </div>
      </div>
      <p class="acts" style="margin-top:28px"><button class="btn ghost" type="button" data-log="day-work">Log today</button></p>
    </section>

    <section class="view" id="v-sport" hidden>
      <h1>Move every day.</h1>
      <p class="lead">Minutes per day. Only you see this.</p>
      <div class="stats" id="sport-stats"></div>
      <div class="chart" id="sport-chart"></div>
      <div class="rows hist" id="sport-rows"></div>
      <p class="empty" id="sport-empty">No sport logged yet.</p>
      <p class="acts" style="margin-top:28px"><button class="btn ghost" type="button" data-log="day-sport">Log today</button></p>
    </section>

    <section class="view" id="v-sleep" hidden>
      <h1>Sleep. Then get up.</h1>
      <p class="lead">Hours per night and whether you were up on time. Only you see this.</p>
      <div class="stats" id="sleep-stats"></div>
      <div class="chart" id="sleep-chart"></div>
      <div class="rows hist" id="sleep-rows"></div>
      <p class="empty" id="sleep-empty">No nights logged yet.</p>
      <p class="acts" style="margin-top:28px"><button class="btn ghost" type="button" data-log="day-sleep">Log today</button></p>
    </section>

    <section class="view" id="v-finance" hidden>
      <h1>Know your numbers.</h1>
      <p class="lead">Money in and money out, this month. Only you see this.</p>
      <div class="stats" id="money-stats"></div>
      <div class="split" id="money-split" hidden></div>
      <div class="cols">
        <form class="card" id="money-form">
          <h2>Add a line</h2>
          <div class="pair">
            <label class="field"><span class="label">In or out</span><select id="money-kind"><option value="in">Money in</option><option value="out">Money out</option></select></label>
            <label class="field"><span class="label">Amount, euro</span><input id="money-amount" inputmode="decimal" maxlength="14" placeholder="49.95" required></label>
          </div>
          <label class="field"><span class="label">What for</span><input id="money-note" maxlength="80" placeholder="Sale, ads, rent"></label>
          <label class="field"><span class="label">Date</span><input id="money-date" type="date" required></label>
          <button class="btn" id="money-go" type="submit">Add</button>
        </form>
        <div>
          <span class="label">This month</span>
          <div class="rows hist" id="money-rows"></div>
          <p class="empty" id="money-empty">No lines this month.</p>
        </div>
      </div>
    </section>

    <section class="view" id="v-chat" hidden>
      <div class="hometabs" id="hometabs" hidden><button type="button" data-home="roomone">Room One</button><button type="button" data-home="wins">Wins</button></div>
      <div class="story" id="story" hidden></div>
      <div class="hdash" id="hdash" hidden></div>
      <div class="pushbar" id="pushbar" hidden><span>${icon("bolt")}<b>Get job alerts on your phone</b></span><button type="button" class="btn small" id="pushbar-on">Turn on</button><button type="button" class="pushbar-x" id="pushbar-x" aria-label="Not now">×</button></div>
      <div class="ffilter" id="ffilter" hidden><button type="button" data-f="" aria-pressed="true">All</button><button type="button" data-f="need" aria-pressed="false">Jobs</button><button type="button" data-f="bounty" aria-pressed="false">Missions</button><button type="button" data-f="done" aria-pressed="false">Wins</button></div>
      <div class="tgoal" id="tgoal" hidden></div>
      <div class="how" id="how" hidden>
        <ol><li><b>Post what needs doing</b></li><li><b>Someone's on it, fast</b></li><li><b>Get it done, get paid</b></li></ol>
        <button type="button" class="how-x" id="how-x" aria-label="Got it">Got it</button>
      </div>
      <div class="filterbar" id="filterbar" hidden><span class="note" hidden>Show:</span><div class="tagset" id="tag-filter"></div></div>
      <details class="pin" id="pin" hidden>
        <summary>How The Big 30 works</summary>
        <ol>
          <li><b>Say GM here every day</b> at your time. That is how we see you are up.</li>
          <li><b>Show your work here.</b> What you did, and your number. Nobody judges it.</li>
          <li><b>Ask for help and help others.</b> This is where you meet people.</li>
          <li><b>Tick your tasks on My work.</b> Every task done counts for your level.</li>
          <li><b>Thirty days, every day.</b> Then you have a habit that runs on its own.</li>
        </ol>
      </details>
      <div class="b30-intro" id="b30-intro" hidden>
        <span class="label">Before you start</span>
        <h1>The Big 30</h1>
        <p class="lead">Room One is one network of people who get things done. Before you get in, you show that you belong here.</p>
        <div class="card">
          <h2>What you do, thirty days in a row</h2>
          <ol class="plain-ol">
            <li><b>Get up at your time</b> and say GM here, in #start.</li>
            <li><b>Do the tasks</b> you set in My work, and mark them done or not done.</li>
            <li><b>Show your work</b> here: what you did, one line is enough.</li>
            <li><b>Do what you say.</b> Every day. No excuses.</li>
          </ol>
        </div>
        <div class="card">
          <h2>What comes after</h2>
          <ol class="plain-ol route">
            <li><b>The Big 30.</b> Thirty days, here in #start. This is the test.</li>
            <li><b>Room One.</b> When you made it, the network opens: the room-one chat, wins, teams and direct messages with people who get things done.</li>
            <li><b>Higher rooms.</b> After Room One, more opens by invitation.</li>
          </ol>
        </div>
        <div class="card b30-price" id="b30-price"></div>
        <div class="acts"><button class="btn" id="b30-go" type="button">I am in. Open the chat</button></div>
      </div>
      <div class="msgs" id="msgs" aria-live="polite"></div>
      <div class="lockbox" id="lockbox" hidden><b id="lock-title">Opens after your thirty days.</b><span id="lock-sub"></span><a class="btn" id="lock-pay" href="/pay" hidden>Start my membership</a></div>
      <button type="button" class="fab" id="fab" aria-label="Post">${icon("pen")}<span>Post</span></button>
      <div class="acts-sheet" id="acts" hidden>
        <button type="button" data-act="work">${icon("work")}<b>Post work</b><small>Find people for a job</small></button>
        <button type="button" data-act="ask">${icon("chat")}<b>Ask</b><small>A question to the room</small></button>
        <button type="button" data-act="win">${icon("bolt")}<b>Share a win</b><small>What you got done</small></button>
        <button type="button" data-act="team">${icon("people")}<b>Start a team</b><small>Work on it together</small></button>
      </div>
      <div class="tagbar" id="tagbar" hidden>
        <span class="note">Label:</span>
        <div class="tagset" id="tag-pick"></div>
      </div>
      <div class="taskbar" id="taskbar" hidden><span id="taskbar-text"></span><button type="button" class="shot-x" id="taskbar-x">Stop</button></div>
      <div class="lf" id="lf" hidden>
        <div class="lf-head"><b>I'm looking for…</b><span class="note">Fill in the blanks. You can still change the text before you send it.</span></div>
        <div class="lf-grid">
          <label class="field"><span class="label">I'm looking for</span><input id="lf-who" maxlength="80" placeholder="someone who runs TikTok ads"></label>
          <label class="field"><span class="label">Who understands</span><input id="lf-knows" maxlength="80" placeholder="pet products"></label>
          <label class="field"><span class="label">And can do it for</span><input id="lf-price" maxlength="40" placeholder="€50 a video"></label>
        </div>
        <p class="lf-prev" id="lf-prev"></p>
        <div class="acts"><button type="button" class="btn small" id="lf-use">Put it in the chat</button><button type="button" class="btn ghost small" id="lf-x">Close</button></div>
      </div>
      <div class="shot" id="shot" hidden><img id="shot-img" alt="The photo you are about to send"><span id="shot-note">Photo ready</span><button type="button" class="shot-x" id="shot-x">Remove photo</button></div>
      <div class="kinds" id="kinds" hidden><button type="button" data-k="Need">Needs doing</button><button type="button" data-k="Offer">Can do</button><button type="button" data-k="Bounty">Mission</button><button type="button" data-k="Done">Done</button></div>
      <form class="dealbox" id="dealbox" hidden>
        <div class="db-head"><b>${icon("deal")}Make a deal</b><span class="note">Both of you see it in this chat. It counts as proven work when it's done.</span></div>
        <label class="field"><span class="label">What gets done</span><input id="deal-title" maxlength="140" required placeholder="3 product videos for my shop"></label>
        <div class="db-row">
          <label class="field"><span class="label">Price in €</span><input id="deal-price" inputmode="decimal" maxlength="10" placeholder="150"></label>
          <label class="field"><span class="label">Ready by</span><input id="deal-due" type="date"></label>
        </div>
        <div class="seg" role="radiogroup" aria-label="Who pays"><label><input type="radio" name="deal-role" value="pay" checked><span>I pay</span></label><label><input type="radio" name="deal-role" value="paid"><span>I get paid</span></label></div>
        <div class="acts"><button type="submit" class="btn small">Send deal</button><button type="button" class="btn ghost small" id="deal-x">Close</button></div>
      </form>
      <form class="compose" id="compose">
        <label class="pic" title="Add a photo">${icon("photo")}<span class="sr">Add a photo</span><input type="file" id="compose-file" accept="image/*"></label>
        <button type="button" class="pic lf-open" id="lf-open" aria-expanded="false" hidden>${icon("search")}<span class="sr">Write: I'm looking for…</span></button>
        <button type="button" class="pic" id="tag-open" aria-expanded="false" hidden>#<span class="sr">Add a label</span></button>
        <button type="button" class="pic deal-open" id="deal-open" aria-expanded="false" title="Make a deal" hidden>${icon("deal")}<span class="sr">Make a deal</span></button>
        <button type="button" class="plus" id="plus" aria-expanded="false" hidden></button>
        <textarea id="compose-text" rows="1" maxlength="2000" aria-label="Message" placeholder="Write a message"></textarea>
        <button class="send" id="compose-go" type="submit" aria-label="Send"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/></svg></button>
      </form>
      <p class="hint">Enter sends. Shift and Enter makes a new line. Paste or drop a photo to add it.</p>
      <div class="lightbox" id="lightbox" hidden><img id="lightbox-img" alt=""><button type="button" class="btn ghost" id="lightbox-x">Close</button></div>
    </section>

    <section class="view" id="v-teams" hidden>
      <h1>Build it with others.</h1>
      <p class="lead">A team works on one thing together. Each team has its own room, for its members only.</p>
      <div class="inline"><input id="team-search" maxlength="40" aria-label="Find a team" placeholder="Find a team"></div>
      <div id="team-rows"></div>
      <p class="empty" id="team-empty">No teams yet. Start the first one.</p>
      <form class="card group-form" id="team-form">
        <h2>Start a team</h2>
        <label class="field"><span class="label">Name</span><input id="team-name" maxlength="40" required></label>
        <label class="field"><span class="label">What it is for (optional)</span><input id="team-about" maxlength="140"></label>
        <label class="check"><input id="team-open" type="checkbox" checked><span>Open: anyone in Room One can find it and join</span></label>
        <button class="btn" type="submit">Start the team</button>
      </form>
    </section>

    <section class="view" id="v-direct" hidden>
      <div class="pp-head">
        <h1>People</h1>
        <label class="sw" title="Others see a green dot and find you under Available now"><input type="checkbox" id="avail-me"><i aria-hidden="true"></i><span>I'm available for work</span></label>
      </div>
      <section class="pp-sec">
        <h2>${icon("spark")}Your matches today</h2>
        <p class="note">Three people who fit what you look for and what you can do. New ones every day.</p>
        <div class="match-cards" id="match-today"></div>
      </section>
      <section class="pp-sec">
        <h2>${icon("search")}Find anyone</h2>
        <div class="inline"><input id="people-search" maxlength="40" aria-label="Find people" placeholder="Search a skill, like Shopify or closing" autocapitalize="none" spellcheck="false"></div>
        <div class="pp-chips"><button type="button" class="chipbtn" id="pp-avail" aria-pressed="false"><i class="g-dot" aria-hidden="true"></i>Available now</button></div>
        <div class="rows" id="direct-rows"></div>
        <p class="empty" id="direct-empty">No other members yet.</p>
      </section>
    </section>

    <section class="view" id="v-affiliate" hidden>
      <h1>Your affiliate job</h1>
      <p class="lead">This job is always open. Share your link. When someone joins through it and pays, you get <b id="af-pct">20%</b> of every payment they make, for as long as they pay.</p>
      <div class="card af-link">
        <h2>1. Copy your link</h2>
        <div class="addrow"><input id="af-url" readonly aria-label="Your link"><button class="btn" id="af-copy" type="button">Copy link</button></div>
        <p class="note" id="af-nouser" hidden>Pick a username under Account first. Your link is made from it.</p>
      </div>
      <div class="cols">
        <div class="card">
          <h2>2. Put it in your bio</h2>
          <p class="note">Copy this text and paste it in your Instagram, TikTok or X bio.</p>
          <textarea class="af-text" id="af-bio" readonly rows="3" aria-label="Text for your bio"></textarea>
          <button class="btn ghost small" type="button" data-copy="af-bio">Copy bio text</button>
        </div>
        <div class="card">
          <h2>3. Or make a post</h2>
          <p class="note">Copy this text for a post or a story. Change it to your own words if you like.</p>
          <textarea class="af-text" id="af-post" readonly rows="6" aria-label="Text for a post"></textarea>
          <button class="btn ghost small" type="button" data-copy="af-post">Copy post text</button>
        </div>
      </div>
      <div class="block">
        <span class="label">4. See what you earn</span>
        <div class="stats" id="af-stats"></div>
        <p class="note" id="af-freenote" style="margin-top:12px"></p>
      </div>
      <div class="card af-rules">
        <h2>The rules</h2>
        <ul class="plain">
          <li>Always say it is your link. Write "affiliate link" in your bio or post.</li>
          <li>No spam. Do not send your link to people who did not ask.</li>
          <li>No promises about money. Say what Room One is, not what someone will earn.</li>
          <li>One level only. You earn on the people you bring, not on the people they bring.</li>
          <li>We pay out by bank transfer once a month. We mail you about it.</li>
        </ul>
      </div>
      <div class="block" id="af-owner" data-admin hidden>
        <span class="label">Owner: affiliates and what is owed</span>
        <div class="scroll-x">
          <table class="board">
            <thead><tr><th class="label">Member</th><th class="label">Email</th><th class="label">Joined</th><th class="label">Earned</th><th class="label">Paid out</th><th class="label">Owed</th><th class="label"></th></tr></thead>
            <tbody id="af-rows"></tbody>
          </table>
        </div>
        <p class="note" id="af-empty">Nobody has joined through a link yet.</p>
        <p class="note">Pay by bank transfer first, then press "I paid this". The button only records it.</p>
      </div>
    </section>

    <section class="view" id="v-training" hidden>
      <section class="deals-box" id="deals-box" hidden></section>
      <div id="door-quiz" hidden></div>
      <div id="setup-box" hidden></div>
      <div id="task-page">
        <section class="road" id="road" aria-label="Where you are">
          <div class="road-stats" id="road-stats"></div>
          <div class="road-lvl">
            <div class="road-row"><b id="lvl-n">Level 1</b><span class="note" id="lvl-sub"></span></div>
            <div class="meter lvl-meter" aria-hidden="true"><i id="lvl-fill"></i></div>
          </div>
          <div class="road-top">
            <div class="road-row"><span id="road-top-t"></span><span class="note" id="road-top-n"></span></div>
            <div class="meter top-meter" aria-hidden="true"><i id="road-top-fill"></i></div>
          </div>
          <div class="road-now">
            <h2 id="road-now-t">Do this now</h2>
            <ol class="road-list" id="road-list"></ol>
          </div>
          <details class="lvl-how"><summary>How you get points</summary><ul class="plain" id="lvl-rules"></ul><p class="note" id="lvl-top"></p></details>
        </section>
        <section class="invite" id="invite" aria-labelledby="inv-h" hidden>
          <div class="inv-main">
            <h2 id="inv-h">Bring your people</h2>
            <p class="note" id="inv-line"></p>
            <div class="inv-count"><b id="inv-n">0</b><span id="inv-n-t">people joined through you</span></div>
            <div class="share" data-share></div>
          </div>
          <div class="inv-top">
            <h3>Most people brought in, this month</h3>
            <ol class="inv-list" id="inv-list"></ol>
          </div>
        </section>
        <div class="card plan-sum" id="plan-card" hidden></div>
        <div class="plan-head">
          <h1>My work</h1>
          <p class="door-now" id="door-now"></p>
        </div>
        <div class="tabs" role="tablist" aria-label="Period">
          <button type="button" role="tab" class="tab" data-tab="today" aria-selected="true">Today</button>
          <button type="button" role="tab" class="tab" data-tab="week" aria-selected="false">Week</button>
          <button type="button" role="tab" class="tab" data-tab="month" aria-selected="false">Month</button>
          <button type="button" role="tab" class="tab" data-tab="year" aria-selected="false">Year</button>
        </div>
        <form class="plan-add" id="plan-add">
          <div class="addrow"><input id="plan-text" maxlength="140" placeholder="Add a task, like: post 3 videos" aria-label="New task"><button class="btn" type="submit">Add</button></div>
          <div class="plan-opts">
            <label class="opt">Day <input type="date" id="plan-due"></label>
            <span class="opt">Every week <span class="daychips" id="plan-days"></span></span>
            <label class="opt" id="plan-goal-wrap">Goal <select id="plan-goal"></select></label>
          </div>
        </form>
        <div id="plan-goals"></div>
        <div id="plan-body"></div>
        <div id="plan-jobs"></div>
        <details class="ideas" id="plan-ideas" hidden><summary>Ideas for your door</summary><div class="idea-list" id="idea-list"></div></details>
      </div>
      <div hidden><div id="next-task"></div><div id="lesson-list"></div></div>
      <p class="empty" id="lesson-empty" hidden>No tasks yet.</p>
    </section>

    <section class="view" id="v-tasksadmin" hidden>
      <h1>Write tasks</h1>
      <p class="lead">Only you see this. Members only see the tasks of the door they chose, plus the tasks for everyone.</p>
      <div id="admin-lessons"></div>
      <form class="card lesson-form" id="lesson-form">
        <h2 id="lesson-form-title">New task</h2>
        <label class="field"><span class="label">For which door</span><select id="lesson-topic">${TOPICS.map((t) => `<option value="${t}">${TOPIC_NAMES[t]}</option>`).join("")}</select></label>
        <label class="field"><span class="label">Title</span><input id="lesson-title" maxlength="100" required></label>
        <label class="field"><span class="label">Why it matters (one line)</span><input id="lesson-why" maxlength="160" placeholder="Example: one product keeps you focused."></label>
        <label class="field"><span class="label">Steps, one per line</span><textarea id="lesson-body" maxlength="8000" required placeholder="Pick one product.&#10;Post it in the chat."></textarea></label>
        <div class="pair">
          <label class="field"><span class="label">Where they do it</span><select id="lesson-go"><option value="chat">In the chat</option><option value="photo">A photo in the chat</option><option value="todo">On the to-do list</option><option value="day">In Fill in your day</option><option value="profile">On their profile</option><option value="people">Accept cards of people who can help</option><option value="help">Help someone in the chat</option><option value="none">Nowhere in Room One</option></select></label>
          <label class="field"><span class="label">Minutes it takes</span><input id="lesson-mins" type="number" min="1" max="600" step="1" placeholder="15"></label>
        </div>
        <label class="field"><span class="label">Ready text for the chat (optional)</span><textarea id="lesson-draft" maxlength="500" placeholder="My product: &#10;My price: "></textarea><small class="help">This text is put in the chat box for them to fill in.</small></label>
        <label class="field"><span class="label">Link (optional, https)</span><input id="lesson-link" type="url" maxlength="300" placeholder="https://"></label>
        <div class="acts"><button class="btn" id="lesson-save" type="submit">Publish</button><button class="btn ghost" id="lesson-cancel" type="button" hidden>Cancel</button></div>
      </form>
    </section>

    <section class="view" id="v-lesson" hidden>
      <button class="back" id="lesson-back" type="button">All tasks</button>
      <span class="label" id="lesson-view-topic">Task</span>
      <h1 id="lesson-view-title"></h1>
      <p class="lead" id="lesson-view-why" hidden></p>
      <ol class="todo task-steps" id="lesson-view-steps"></ol>
      <p id="lesson-view-linkrow" hidden><a class="btn ghost" id="lesson-view-link" target="_blank" rel="noopener noreferrer">Open the link</a></p>
      <div class="card task-do" id="lesson-do">
        <p id="lesson-how"></p>
        <div class="acts">
          <button class="btn" id="lesson-go-btn" type="button">Do it now</button>
          <button class="btn ghost" id="lesson-done" type="button">I did it already</button>
        </div>
      </div>
      <div class="card task-next" id="lesson-next" hidden>
        <b id="lesson-next-text">Done.</b>
        <div class="acts"><button class="btn" id="lesson-next-go" type="button">Next task</button><button class="btn ghost" id="lesson-undo" type="button">Not done yet</button></div>
      </div>
      <div class="acts" style="margin-top:20px">
        <button class="btn ghost" id="lesson-edit" type="button" data-admin hidden>Edit</button>
        <button class="btn ghost" id="lesson-delete" type="button" data-admin hidden>Delete</button>
      </div>
    </section>

    <section class="view" id="v-account" hidden>
      <h1 id="account-no"></h1>
      <p class="lead" id="account-email"></p>
      <p class="note" id="account-state" style="margin-top:6px"></p>
      <form class="card pf" id="profile-form">
        <h2>Your profile</h2>
        <p class="note" style="margin-top:-8px">This is your business card. People see it when they click your name.</p>
        <div class="av-edit">
          <span class="av huge" id="pf-av"></span>
          <div class="av-acts">
            <label class="btn ghost file-btn">Upload a photo<input type="file" id="av-file" accept="image/*"></label>
            <button type="button" class="btn ghost" id="av-remove" hidden>Remove photo</button>
            <small class="help">A clear photo of your face works best.</small>
          </div>
        </div>
        <label class="field"><span class="label">Bio</span><textarea id="pf-bio" maxlength="300" placeholder="Example: I run a pet webshop and help others with product pages."></textarea><small class="help">Up to 300 letters. Who you are and what you do.</small></label>
        <label class="field"><span class="label">Skills</span><input id="pf-skills" maxlength="400" placeholder="Example: Shopify, TikTok ads, copywriting"><small class="help">Put a comma between them. Up to 12.</small></label>
        <fieldset class="socials"><legend class="label">Your socials and links</legend>
          <div class="grid2">
            <label class="field"><span class="label">Instagram</span><input id="pf-instagram" maxlength="200" autocapitalize="none" spellcheck="false" placeholder="@yourname"></label>
            <label class="field"><span class="label">TikTok</span><input id="pf-tiktok" maxlength="200" autocapitalize="none" spellcheck="false" placeholder="@yourname"></label>
            <label class="field"><span class="label">X</span><input id="pf-x" maxlength="200" autocapitalize="none" spellcheck="false" placeholder="@yourname"></label>
            <label class="field"><span class="label">YouTube</span><input id="pf-youtube" maxlength="200" autocapitalize="none" spellcheck="false" placeholder="@yourchannel"></label>
            <label class="field"><span class="label">LinkedIn</span><input id="pf-linkedin" maxlength="200" autocapitalize="none" spellcheck="false" placeholder="linkedin.com/in/yourname"></label>
            <label class="field"><span class="label">Website</span><input id="pf-website" maxlength="200" autocapitalize="none" spellcheck="false" placeholder="https://yourshop.com"></label>
          </div>
          <small class="help">Write your @name or paste a link. Leave empty what you do not use.</small>
        </fieldset>
        <div class="push-box" id="push-box">
          <b>Push on this phone</b>
          <p class="note" id="push-state">Get a message, a job or your team on your lock screen.</p>
          <button type="button" class="btn small" id="push-on">Turn on push</button>
          <p class="note" id="push-ios" hidden>On iPhone: tap Share, then Add to Home Screen. Open Room One from your home screen and turn push on there.</p>
          <label class="check"><input type="checkbox" id="push-dm"><span><b>Messages</b> Direct messages, follows, someone on your job.</span></label>
          <label class="check"><input type="checkbox" id="push-jobs"><span><b>Job alerts</b> Every new "Needs doing" in Room One.</span></label>
          <label class="check"><input type="checkbox" id="push-team"><span><b>Teams</b> New messages in your teams.</span></label>
        </div>
        <label class="check"><input type="checkbox" id="pf-notify"><span><b>Mail me when I am away.</b> A message, a follow or someone for your task while you are not in Room One. One mail per chat until you are back.</span></label>
        <label class="check"><input type="checkbox" id="pf-private"><span><b>Private account.</b> Only people you accept see your bio, skills, links and work. Everyone still sees your name, photo and level.</span></label>
        <p class="note">Your level: <b id="pf-level"></b>. Your level goes up when you finish The Big 30. You cannot set it yourself.</p>
        <div class="acts"><button class="btn" type="submit">Save my profile</button><button type="button" class="btn ghost" id="pf-card">See my card</button><button type="button" class="btn ghost" data-qr>My QR code</button></div>
      </form>
      <div class="cols">
        <div class="card" id="work-card">
          <h2>Your work</h2>
          <p class="note" style="margin-top:-8px">Show what you made: a shop, a video, a result. With a link and a photo if you like.</p>
          <div class="work-rows" id="work-rows"></div>
          <form class="work-add" id="work-form">
            <label class="field"><span class="label">Title</span><input id="wk-title" maxlength="60" placeholder="Example: My pet webshop" required></label>
            <label class="field"><span class="label">Link (if you have one)</span><input id="wk-link" maxlength="200" autocapitalize="none" spellcheck="false" placeholder="https://"></label>
            <label class="field"><span class="label">One line about it</span><input id="wk-about" maxlength="200" placeholder="Example: 120 orders in the first month."></label>
            <label class="btn ghost file-btn" id="wk-photo-btn">Add a photo<input type="file" id="wk-file" accept="image/*"></label>
            <button class="btn" type="submit">Add to my work</button>
          </form>
        </div>
        <div class="card" id="follow-card">
          <h2>Followers</h2>
          <p class="note" id="follow-counts" style="margin-top:-8px"></p>
          <div id="follow-req"></div>
        </div>
      </div>
      <div class="cols">
        <form class="card" id="card-form">
          <h2>Your card</h2>
          <p class="note" style="margin-top:-8px">Other members see this next to your name. It helps the right people find you.</p>
          <label class="field"><span class="label">What you build</span><input id="card-builds" maxlength="60" placeholder="Example: my own webshop in pet products"></label>
          <label class="field"><span class="label">What you look for now</span><input id="card-seeking" maxlength="80" placeholder="Example: someone who runs TikTok ads"></label>
          <label class="field"><span class="label">What you can help others with</span><input id="card-offering" maxlength="80" placeholder="Example: websites and product pages"></label>
          <button class="btn" type="submit">Save my card</button>
        </form>
        <form class="card" id="name-form">
          <h2>Your name</h2>
          <label class="field"><span class="label">Name</span><input id="account-name" maxlength="40" autocomplete="name" required></label>
          <label class="field"><span class="label">Username</span><input id="account-username" maxlength="20" autocapitalize="none" spellcheck="false" placeholder="letters, numbers, _" required></label>
          <button class="btn" type="submit">Save</button>
        </form>
        <form class="card" id="pass-form">
          <h2>Your password</h2>
          <label class="field"><span class="label">Current password</span><input id="pass-current" type="password" maxlength="200" autocomplete="current-password" required></label>
          <label class="field"><span class="label">New password</span><input id="pass-next" type="password" minlength="8" maxlength="200" autocomplete="new-password" required></label>
          <button class="btn" type="submit">Change</button>
        </form>
      </div>
      <div class="acts" style="margin-top:28px">
        <a class="btn ghost" id="me-billing" href="/billing" hidden>Billing</a>
        <form method="post" action="/logout"><button class="btn ghost" type="submit">Log out</button></form>
      </div>
      <p class="lead" style="margin-top:28px">To close your account, write to <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
    </section>

    <section class="view" id="v-profile" hidden>
      <div class="pv-head">
        <span class="av huge" id="pv-av"></span>
        <div class="pv-who"><h1 id="pv-name"></h1><p class="lead" id="pv-handle"></p><p class="note" id="pv-counts"></p></div>
        <div class="acts" id="pv-acts"></div>
      </div>
      <div id="pv-body"></div>
    </section>

    <section class="view" id="v-members" hidden>
      <h1>The members.</h1>
      <p class="lead">See who shows up, and set who moves on. A member sees a room only from the level it belongs to.</p>
      <p class="linkbox" id="reset-box" hidden></p>
      <div class="scroll-x">
        <table class="board">
          <thead><tr><th class="label">No.</th><th class="label">Name</th><th class="label">Email</th><th class="label">State</th><th class="label">Day</th><th class="label">Logged</th><th class="label">GM on time</th><th class="label">Level</th><th class="label">Message</th><th class="label">Password</th><th class="label">Account</th></tr></thead>
          <tbody id="member-rows"></tbody>
        </table>
      </div>
    </section>
    </div>
    <aside class="people" id="people" aria-label="Members" hidden>
      <div id="people-list"></div>
    </aside>
    </div>
  </div>
  <aside class="xnet" id="xnet" aria-label="Your network">
    <label class="xsearch">${icon("search")}<input id="x-search" type="search" placeholder="Search Room One" autocomplete="off" aria-label="Search members"></label>
    <div class="xfound" id="x-found" hidden></div>
    <section class="xcard" id="x-room"></section>
    <section class="xcard" id="x-follow"></section>
  </aside>
  <div class="xdraw-bg" id="xdraw-bg" hidden></div>
  <aside class="xdraw" id="xdraw" aria-label="Menu" hidden>
    <div class="xd-me" id="xd-me"></div>
    <nav class="xd-list">
      <button type="button" data-xd="profile">${icon("user")}<span>Profile</span></button>
      <button type="button" data-xd="teams">${icon("people")}<span>Teams</span></button>
      <button type="button" data-xd="affiliate">${icon("link")}<span>Affiliate</span></button>
      <button type="button" data-xd="tour">${icon("help")}<span>How it works</span></button>
      ${m.admin ? `<button type="button" data-xd="members">${icon("book")}<span>Members</span></button>
      <button type="button" data-xd="tasksadmin">${icon("work")}<span>Write tasks</span></button>` : ""}
    </nav>
    <div class="xd-foot">
      <button type="button" data-xd="account">Account</button>
      <form method="post" action="/logout"><button type="submit">Log out</button></form>
    </div>
  </aside>
  <div class="tour" id="tour" role="dialog" aria-modal="true" aria-labelledby="tour-t" hidden></div>
  <div class="msheet" id="msheet" role="dialog" aria-modal="true" hidden></div>
  <div class="shade" id="shade" hidden></div>
  <div class="pop qrsheet" id="qrsheet" role="dialog" aria-modal="true" aria-labelledby="qr-name" hidden>
    <div class="qr-box" id="qr-box"></div>
    <b id="qr-name"></b>
    <span class="pop-line" id="qr-handle"></span>
    <p class="note qr-line">Scan to join Room One and follow me.</p>
    <span class="qr-link" id="qr-link"></span>
    <div class="share" data-share></div>
    <div class="acts"><button class="btn" id="qr-copy" type="button">Copy link</button><button class="btn ghost" id="qr-save" type="button">Save image</button><button class="btn ghost" id="qr-close" type="button">Close</button></div>
  </div>
  <div class="pop tsheet" id="tsheet" role="dialog" aria-modal="true" aria-labelledby="ts-head" hidden>
    <div class="ts-top"><b id="ts-head">Task</b><button type="button" class="btn ghost small" id="ts-close">Close</button></div>
    <div id="ts-body"></div>
  </div>
  <div class="pop vcard" id="pop" role="dialog" aria-modal="true" aria-labelledby="pop-name" hidden>
    <div class="flip" id="pop-flip">
      <div class="face front" id="pop-front">
        <div class="vc-top">
          <span class="av big" id="pop-av"></span>
          <div class="vc-who"><b id="pop-name"></b><span class="pop-line" id="pop-handle"></span></div>
          <span class="vc-lvl" id="pop-level"></span>
        </div>
        <p class="vc-status" id="pop-bio"></p>
        <p class="vc-look" id="pop-look"></p>
        <div class="vc-skills" id="pop-skills"></div>
        <div class="vc-foot"><span class="vc-links" id="pop-social"></span><button type="button" class="vc-turn" id="pop-turn">Turn over ${icon("turn")}</button></div>
      </div>
      <div class="face back" id="pop-back">
        <span class="vc-logo">${LOGO}<span>Room One</span></span>
        <button class="btn vc-follow" id="pop-follow" type="button">Accept card</button>
        <p class="vc-counts" id="pop-counts"></p>
        <div class="vc-foot">
          <span class="vc-acts">
            <button class="btn ghost small" id="pop-msg" type="button">Message</button>
            <button class="btn ghost small" id="pop-team" type="button" hidden>Invite to a team</button>
            <button class="btn ghost small" id="pop-work" type="button">Profile and work</button>
            <button class="btn ghost small" id="pop-close" type="button">Close</button>
          </span>
          <button type="button" class="vc-turn" id="pop-turn-back">Turn over ${icon("turn")}</button>
        </div>
      </div>
    </div>
  </div>
</div>
</div>
<script src="/static/qr.js?v=${V}" defer></script>
<script src="/static/app.js?v=${V}" defer></script>`, { app: true, noindex: true });
}

/* ---------- account actions ---------- */
/** Marks the email as confirmed. A member who signed up during the free period gets a free account for good. */
async function confirmMember(env, m) {
  if (m.verified) return;
  const admin = isAdmin(env, m.email);
  // A free account given earlier stays free.
  const free = !admin && (m.free || joinedFree(env, m)) ? 1 : 0;
  const status = admin || free || subOk(m) || freeNow(env) ? "active" : "pending";
  await env.DB.prepare("UPDATE members SET verified = 1, free = ?, status = ? WHERE id = ?").bind(free, status, m.id).run();
}
async function sendVerify(env, m, origin) {
  const token = await makeToken(env, m.id, "verify", 48);
  const link = `${origin}/verify/${token}`;
  const sent = await sendMail(env, m.email, "Confirm your seat at Room One",
    `${m.name},\n\nOpen this link to confirm your email and take your seat:\n${link}\n\nThe link works once, for 48 hours. If you did not ask for this, ignore this email.\n\nRoom One`);
  return { link, sent };
}

/** Checks the four questions. Returns { error } or the cleaned answers. */
function checkRun(b, td) {
  const path = String(b.path || "").trim().replace(/\s+/g, " "), start = String(b.start || "");
  const goal = String(b.goal || "").trim().replace(/\s+/g, " "), wake = String(b.wake || "");
  if (path.length < 2 || path.length > 80) return { error: "Name your path in 2 to 80 letters." };
  if (goal.length < 2 || goal.length > 200) return { error: "Say what success is for you, in 2 to 200 letters." };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(wake)) return { error: "Pick the time you get up." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start))) return { error: "Pick a start date." };
  const d = dayNumber(start, td);
  if (d > 1) return { error: "Day one cannot be in the past." };
  if (d < -60) return { error: "Start within the next two months." };
  return { path, goal, wake, start };
}

/** The member whose link someone came through: an active member with that username. */
async function findReferrer(env, username) {
  username = String(username || "").toLowerCase().replace(/^@/, "");
  if (!USERNAME.test(username)) return null;
  const r = await env.DB.prepare("SELECT * FROM members WHERE username = ? AND status = 'active' AND verified = 1").bind(username).first();
  if (!r) return null;
  r.admin = isAdmin(env, r.email);
  // Only a link of someone who has the affiliate job brings a referral.
  return affiliateOpen(env, r) ? { id: r.id, name: r.name, username: r.username } : null;
}
/** Sign-up in two steps on one address: email, then name, username and password. */
async function handleJoin(req, env, url) {
  const f = await req.formData(), td = today(), free = freeNow(env);
  const get = (n) => String(f.get(n) || "");
  const v = {
    email: get("email").trim().toLowerCase(), path: get("path"), goal: get("goal"), wake: get("wake"), start: get("start"),
    name: get("name").trim().replace(/\s+/g, " "),
    username: get("username").trim().toLowerCase().replace(/^@/, ""),
    ref: get("ref").trim().toLowerCase(),
  };
  const step = get("step") || "1", password = get("password");
  const referrer = await findReferrer(env, v.ref);
  if (!referrer) v.ref = ""; else v.refName = referrer.name;
  const seats = freeUntilText(env);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email) || v.email.length > 120) return html(joinEmailPage("That email does not look right.", v, seats, free), 400);
  const canMail = !!env.RESEND_API_KEY || env.DEV === "1";
  if (isAdmin(env, v.email) && !canMail) return html(joinEmailPage("The owner account needs email to be switched on first.", v, seats, free), 400);
  const exists = await env.DB.prepare("SELECT id FROM members WHERE email = ?").bind(v.email).first();
  // A known email goes straight to the password: the landing page has one field for new and existing members.
  if (exists) return html(loginPage("You already have an account. Enter your password.", v.email));
  if (step === "1") return html(joinAccountPage("", v, seats, free));
  // Your 30 days start today; the GM time comes from your day, which the app asks for next.
  Object.assign(v, { path: "The Big 30", goal: "", wake: "07:00", start: td });

  if (v.name.length < 2 || v.name.length > 40) return html(joinAccountPage("Give a name of 2 to 40 letters.", v, seats, free), 400);
  if (!USERNAME.test(v.username)) return html(joinAccountPage("Pick a username of 3 to 20 letters, numbers or _.", v, seats, free), 400);
  const taken = await env.DB.prepare("SELECT id FROM members WHERE username = ?").bind(v.username).first();
  if (taken) return html(joinAccountPage("That username is taken. Pick another.", v, seats, free), 400);
  if (password.length < 8 || password.length > 200) return html(joinAccountPage("Use a password of at least 8 characters.", v, seats, free), 400);
  // Everyone who joins is in Room One right away.
  const r = await env.DB.prepare("INSERT INTO members (email, name, username, pass, path, goal, wake, start, created, referred_by, level) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)")
    .bind(v.email, v.name, v.username, await hashPassword(password), v.path, v.goal, v.wake, v.start, Date.now(), referrer && referrer.username !== v.username ? referrer.id : null).run();
  const m = { id: r.meta.last_row_id, email: v.email, name: v.name, verified: 0 };
  // Joined through someone's link or QR code: you follow them right away (a private account gets a request).
  if (referrer && referrer.username !== v.username) {
    const p = await env.DB.prepare("SELECT private FROM members WHERE id = ?").bind(referrer.id).first();
    await env.DB.prepare("INSERT OR IGNORE INTO follows (follower, followed, ok, ts) VALUES (?, ?, ?, ?)").bind(m.id, referrer.id, p && p.private ? 0 : 1, Date.now()).run();
  }
  const setCookie = await startSession(env, m.id);
  if (!canMail) {
    // No mail provider: nothing to confirm with, so the account counts as confirmed.
    await confirmMember(env, m);
    return redirect("/app", { "Set-Cookie": setCookie });
  }
  const sent = await sendVerify(env, m, url.origin);
  return redirect(env.DEV === "1" ? `/app?dev=${encodeURIComponent(sent.link)}` : "/app", { "Set-Cookie": setCookie });
}

async function handleLogin(req, env) {
  const f = await req.formData();
  const email = String(f.get("email") || "").trim().toLowerCase();
  const password = String(f.get("password") || "");
  const since = Date.now() - 15 * 60000;
  const tries = await env.DB.prepare("SELECT COUNT(*) AS c FROM attempts WHERE email = ? AND ts > ?").bind(email, since).first();
  if (tries && tries.c >= 8) return html(loginPage("Too many tries. Wait fifteen minutes.", email), 429);
  const m = await env.DB.prepare("SELECT id, pass, status FROM members WHERE email = ?").bind(email).first();
  const ok = m ? await checkPassword(password, m.pass) : (await hashPassword(password), false);
  if (!ok || m.status === "closed") {
    await env.DB.prepare("INSERT INTO attempts (email, ts) VALUES (?, ?)").bind(email.slice(0, 120), Date.now()).run();
    return html(loginPage(ok ? "This account is closed." : "Email or password is wrong.", email), 401);
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM attempts WHERE email = ? OR ts < ?").bind(email, since),
    env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()),
  ]);
  return redirect("/app", { "Set-Cookie": await startSession(env, m.id) });
}

async function handlePay(env, m, url) {
  if (gate(m, env) === "verify") return redirect("/app");
  if (m.free || subOk(m) || freeNow(env)) return redirect("/app");
  if (!env.STRIPE_SECRET_KEY) return html(messagePage("Payment is not open yet", `Payment is not switched on yet. Write to ${CONTACT}.`, m), 503);
  const p = new URLSearchParams({
    mode: "subscription",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(PRICE_CENTS),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": "Room One membership",
    client_reference_id: String(m.id),
    success_url: `${url.origin}/pay/done?s={CHECKOUT_SESSION_ID}`,
    cancel_url: `${url.origin}/app`,
    "metadata[app]": "roomone",
    "subscription_data[metadata][app]": "roomone",
    "subscription_data[metadata][member]": String(m.id),
  });
  if (m.stripe_customer) p.set("customer", m.stripe_customer); else p.set("customer_email", m.email);
  try {
    if (promoOn(env)) p.set("discounts[0][coupon]", await promoCoupon(env));
    const s = await stripe(env, "checkout/sessions", p);
    return redirect(s.url);
  } catch (e) {
    console.error("[checkout]", e);
    return html(payPage(m, "The payment page could not open. Try again in a minute.", env), 502);
  }
}
async function handlePaid(env, m, url) {
  const id = url.searchParams.get("s") || "";
  if (!/^cs_[\w]+$/.test(id) || !env.STRIPE_SECRET_KEY) return redirect("/app");
  try {
    const s = await stripe(env, `checkout/sessions/${id}`);
    if (s.status === "complete" && s.mode === "subscription" && s.client_reference_id === String(m.id) && s.subscription) {
      await env.DB.prepare("UPDATE members SET stripe_customer = ?, stripe_sub = ?, sub_status = 'active', sub_checked = ?, status = 'active' WHERE id = ?")
        .bind(String(s.customer || ""), String(s.subscription), Date.now(), m.id).run();
    }
  } catch (e) {
    console.error("[paid]", e);
  }
  return redirect("/app");
}
async function handleBilling(env, m, url) {
  if (!env.STRIPE_SECRET_KEY || !m.stripe_customer) return redirect("/app");
  try {
    const b = new URLSearchParams({ customer: m.stripe_customer, return_url: `${url.origin}/app`, locale: "en" });
    b.set("configuration", await portalConfig(env, url.origin));
    const s = await stripe(env, "billing_portal/sessions", b);
    return redirect(s.url);
  } catch (e) {
    console.error("[billing]", e);
    return html(messagePage("Billing is not open right now", `Try again in a minute, or write to ${CONTACT} to change or cancel.`, m), 502);
  }
}

/* ---------- the platform API ---------- */
async function readJson(req) {
  const text = await req.text();
  if (text.length > 20000) throw new Error("too large");
  const j = JSON.parse(text || "{}");
  return j && typeof j === "object" ? j : {};
}
async function roomFor(env, m, raw) {
  raw = String(raw || "");
  const mine = rank(m);
  if (Object.prototype.hasOwnProperty.call(ROOM_LEVEL, raw)) {
    const need = ROOM_LEVEL[raw];
    // A room above Room One does not exist for a member who was not invited to it.
    if (need >= 2 && mine < need) return null;
    if (raw === "restricted") return { id: raw, ok: m.admin || !!m.free || subOk(m) || freeNow(env), why: "pay" };
    return { id: raw, ok: mine >= need, why: "level" };
  }
  let x = /^team:(\d{1,9})$/.exec(raw);
  if (x) {
    const r = await env.DB.prepare("SELECT 1 AS y FROM team_members WHERE team = ? AND member = ?").bind(Number(x[1]), m.id).first();
    return { id: raw, ok: !!r && mine >= 1, why: "level" };
  }
  x = /^dm:(\d{1,9})$/.exec(raw);
  if (x) {
    const other = Number(x[1]);
    if (other === m.id) return null;
    const r = await env.DB.prepare("SELECT email, level, verified FROM members WHERE id = ? AND status = 'active'").bind(other).first();
    if (!r) return null;
    const theirs = isAdmin(env, r.email) && r.verified ? 2 : r.level;
    return { id: `dm:${Math.min(other, m.id)}:${Math.max(other, m.id)}`, ok: mine >= 1 && theirs >= 1, why: "level" };
  }
  return null;
}

/* ---------- points and levels ---------- */
/** What each thing is worth. A level is every LEVEL_POINTS points. Level TOP_LEVEL opens the top room by itself. */
const POINTS = { task: 10, gm: 15, day: 5, message: 2, messageCap: 10, goal: 25, job: 50, follower: 5, referral: 50 };
const LEVEL_POINTS = 250, TOP_LEVEL = 100;
const levelOf = (xp) => Math.floor(Math.max(0, xp) / LEVEL_POINTS) + 1;
async function countPoints(env, m) {
  const r = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM tasks WHERE member = ?1 AND repeat IS NULL AND result = 1) +
      (SELECT COUNT(*) FROM task_checks c JOIN tasks t ON t.id = c.task WHERE t.member = ?1 AND c.ok = 1) AS tasks,
      (SELECT COUNT(*) FROM daily WHERE member = ?1 AND up = 1 AND gm IS NOT NULL) AS gm,
      (SELECT COUNT(*) FROM member_days WHERE member = ?1) AS days,
      (SELECT COALESCE(SUM(MIN(c, ?2)), 0) FROM (SELECT COUNT(*) AS c FROM messages WHERE member = ?1 GROUP BY ts / 86400000)) AS messages,
      (SELECT COUNT(*) FROM goals WHERE member = ?1 AND done = 1) AS goals,
      (SELECT COUNT(*) FROM task_people tp JOIN tasks t ON t.id = tp.task WHERE tp.member = ?1 AND tp.status = 'ok' AND t.result = 1) AS jobs,
      (SELECT COUNT(*) FROM follows WHERE followed = ?1 AND ok = 1) AS followers,
      (SELECT COUNT(*) FROM members WHERE referred_by = ?1 AND verified = 1) AS referrals`).bind(m.id, POINTS.messageCap).first();
  const parts = { tasks: r.tasks * POINTS.task, gm: r.gm * POINTS.gm, days: r.days * POINTS.day, messages: r.messages * POINTS.message,
    goals: r.goals * POINTS.goal, jobs: r.jobs * POINTS.job, followers: r.followers * POINTS.follower, referrals: r.referrals * POINTS.referral };
  return { xp: Object.values(parts).reduce((a, b) => a + b, 0), parts };
}

async function apiState(env, m) {
  const DB = env.DB, td = today();
  // Being here today counts. Then count the points, keep them for others to see, and open the top room at the top level.
  await DB.batch([DB.prepare("INSERT OR IGNORE INTO member_days (member, date) VALUES (?, ?)").bind(m.id, td),
    DB.prepare("UPDATE members SET active_at = ? WHERE id = ?").bind(Date.now(), m.id)]);
  // Older accounts without a start: their 30 days start today, so nobody is asked the old questions.
  if (!m.path) {
    await DB.prepare("UPDATE members SET path = 'The Big 30', start = ?, wake = COALESCE(wake, '07:00') WHERE id = ? AND path IS NULL").bind(td, m.id).run();
    Object.assign(m, { path: "The Big 30", start: td, wake: m.wake || "07:00" });
  }
  const pts = await countPoints(env, m), myLevel = levelOf(pts.xp);
  if (pts.xp !== m.xp) await DB.prepare("UPDATE members SET xp = ? WHERE id = ?").bind(pts.xp, m.id).run();
  if (!m.admin && m.level === 1 && myLevel >= TOP_LEVEL) { await DB.prepare("UPDATE members SET level = 2 WHERE id = ? AND level = 1").bind(m.id).run(); m.level = 2; }
  const lvl = rank(m);
  const [mine, teams, people, fl] = await Promise.all([
    DB.prepare("SELECT day, did, num, up FROM logs WHERE member = ?").bind(m.id).all(),
    lvl < 1 ? Promise.resolve({ results: [] }) : DB.prepare(`SELECT t.id, t.name, t.about, t.open, t.goal, t.goal_due, t.goal_pct,
        (SELECT COUNT(*) FROM team_members x WHERE x.team = t.id) AS n,
        EXISTS(SELECT 1 FROM team_members y WHERE y.team = t.id AND y.member = ?1) AS mine,
        EXISTS(SELECT 1 FROM team_invites i WHERE i.team = t.id AND i.member = ?1) AS invited
      FROM teams t
      WHERE t.open = 1 OR EXISTS(SELECT 1 FROM team_members y WHERE y.team = t.id AND y.member = ?1) OR EXISTS(SELECT 1 FROM team_invites i WHERE i.team = t.id AND i.member = ?1)
      ORDER BY t.id DESC LIMIT 300`).bind(m.id).all(),
    DB.prepare("SELECT id, name, username, email, level, verified, path, builds, seeking, offering, skills, avatar, private, xp, open_work FROM members WHERE status = 'active' AND id != ?1 AND id NOT IN (SELECT blocker FROM blocks WHERE blocked = ?1) ORDER BY id LIMIT 500").bind(m.id).all(),
    DB.prepare("SELECT follower, followed, ok FROM follows WHERE follower = ? OR followed = ?").bind(m.id, m.id).all(),
  ]);
  // Newest message per room this member can read, so the client can mark unread rooms.
  const open = Object.keys(ROOM_LEVEL).filter((r) => lvl >= ROOM_LEVEL[r] && (r !== "restricted" || m.admin || !!m.free || subOk(m) || freeNow(env)));
  const marks = await DB.prepare(`SELECT room, MAX(id) AS id FROM messages
      WHERE room IN (${open.map(() => "?").join(",")})
        OR (? >= 1 AND (room IN (SELECT 'team:' || team FROM team_members WHERE member = ?) OR room LIKE ? OR room LIKE ?))
      GROUP BY room`)
    .bind(...open, lvl, m.id, `dm:${m.id}:%`, `dm:%:${m.id}`).all();
  const latest = {};
  for (const r of marks.results) {
    const x = /^dm:(\d+):(\d+)$/.exec(r.room);
    if (!x) latest[r.room] = r.id;
    else if (Number(x[1]) === m.id || Number(x[2]) === m.id) latest[`dm:${Number(x[1]) === m.id ? x[2] : x[1]}`] = r.id;
  }
  // The last message of each of your chats, for the inbox: who said it, what, and when.
  const dmLast = {}, dmIds = Object.entries(latest).filter(([k]) => k.startsWith("dm:")).map(([, id]) => id);
  if (dmIds.length) {
    const rows = await DB.prepare(`SELECT id, room, member, text, photo, ts FROM messages WHERE id IN (${dmIds.map(() => "?").join(",")})`).bind(...dmIds).all();
    for (const r of rows.results) {
      const x = /^dm:(\d+):(\d+)$/.exec(r.room);
      if (x) dmLast[`dm:${Number(x[1]) === m.id ? x[2] : x[1]}`] = { t: String(r.text || "").slice(0, 120), photo: !!r.photo, me: r.member === m.id, ts: r.ts };
    }
  }
  const days = {};
  for (const l of mine.results) days[l.day] = { did: l.did, num: l.num, up: !!l.up };
  // The member's own dashboard. Nobody else gets this.
  const monthStart = td.slice(0, 8) + "01", lastStart = addDays(monthStart, -1).slice(0, 8) + "01";
  const yearStart = td.slice(0, 4) + "-01-01";
  const [dailyRows, taskRows, moneyRows, moneySums, goalRows, checkRows, helperRows, jobRows] = await Promise.all([
    DB.prepare("SELECT date, up, gm, did, num, sleep, sport_min, sport_what, work_h FROM daily WHERE member = ? AND date >= ? ORDER BY date").bind(m.id, addDays(td, -89)).all(),
    DB.prepare("SELECT id, text, made, done, due, repeat, goal, link, photo, spots, price, result, at, kind FROM tasks WHERE member = ? AND (result IS NULL OR repeat IS NOT NULL OR COALESCE(done, due, made) >= ?) ORDER BY COALESCE(due, made), id LIMIT 1000").bind(m.id, addDays(yearStart, -7)).all(),
    DB.prepare("SELECT id, date, kind, cents, note FROM money WHERE member = ? AND date >= ? ORDER BY date DESC, id DESC LIMIT 500").bind(m.id, monthStart).all(),
    DB.prepare("SELECT (date >= ?2) AS cur, kind, SUM(cents) AS cents FROM money WHERE member = ?1 AND date >= ?3 GROUP BY cur, kind").bind(m.id, monthStart, lastStart).all(),
    DB.prepare("SELECT id, title, period, done FROM goals WHERE member = ? ORDER BY id LIMIT 200").bind(m.id).all(),
    DB.prepare("SELECT c.task, c.date, c.ok FROM task_checks c JOIN tasks t ON t.id = c.task WHERE t.member = ? AND c.date >= ?").bind(m.id, addDays(yearStart, -7)).all(),
    DB.prepare("SELECT tp.task, tp.member, tp.status FROM task_people tp JOIN tasks t ON t.id = tp.task WHERE t.member = ? LIMIT 2000").bind(m.id).all(),
    // Jobs for this member: open tasks from people they follow, and tasks they are asked for or in.
    DB.prepare(`SELECT t.id, t.member, t.text, t.due, t.link, t.photo, t.spots, t.price, tp.status AS mine,
        (SELECT COUNT(*) FROM task_people x WHERE x.task = t.id AND x.status = 'ok') AS taken
      FROM tasks t JOIN members mm ON mm.id = t.member AND mm.status = 'active'
      LEFT JOIN task_people tp ON tp.task = t.id AND tp.member = ?1
      WHERE t.member != ?1 AND t.result IS NULL AND (tp.member IS NOT NULL OR (t.spots > 0 AND EXISTS(SELECT 1 FROM follows f WHERE f.follower = ?1 AND f.followed = t.member AND f.ok = 1)))
      ORDER BY t.id DESC LIMIT 100`).bind(m.id).all(),
  ]);
  const daily = {};
  for (const r of dailyRows.results) daily[r.date] = { up: !!r.up, gm: r.gm || "", did: r.did || "", num: r.num, sleep: r.sleep, sport: r.sport_min, what: r.sport_what || "", work: r.work_h };
  const sums = { month: { in: 0, out: 0 }, last: { in: 0, out: 0 } };
  for (const r of moneySums.results) if (r.kind === "in" || r.kind === "out") sums[r.cur ? "month" : "last"][r.kind] = r.cents || 0;
  const track = {
    daily,
    tasks: taskRows.results.map((t) => ({ id: t.id, text: t.text, made: t.made, done: t.done, due: t.due || t.made, repeat: daysOf(t.repeat), goal: t.goal || null,
      link: t.link || "", photo: !!t.photo, spots: t.spots || 0, price: t.price || 0, result: t.result === null || t.result === undefined ? null : t.result, at: t.at || "", kind: t.kind || "" })),
    goals: goalRows.results.map((g) => ({ id: g.id, title: g.title, period: g.period, done: !!g.done })),
    checks: checkRows.results.map((c) => [c.task, c.date, c.ok]),
    helpers: helperRows.results.map((h) => [h.task, h.member, h.status]),
    jobs: jobRows.results.map((j) => ({ id: j.id, owner: j.member, text: j.text, due: j.due, link: j.link || "", photo: !!j.photo, spots: j.spots || 0, price: j.price || 0, taken: j.taken, mine: j.mine || "" })),
    money: { entries: moneyRows.results.map((e) => ({ id: e.id, date: e.date, kind: e.kind, cents: e.cents, note: e.note || "" })), month: sums.month, last: sums.last },
  };
  const followOk = new Set(), followAsked = new Set(), followerIds = [];
  let followers = 0, requests = 0, following = 0;
  for (const f of fl.results) {
    if (f.follower === m.id) { if (f.ok) { followOk.add(f.followed); following++; } else followAsked.add(f.followed); }
    else if (f.ok) { followers++; followerIds.push(f.follower); } else requests++;
  }
  const out = {
    today: td,
    me: { id: m.id, name: m.name, level: lvl, free: !!m.free, admin: !!m.admin, sub: subOk(m), path: m.path, goal: m.goal, wake: m.wake, start: m.start, day: dayNumber(runStart(env, m), td), days },
    track,
    todo: await (async () => {
      const [task, msgs] = await Promise.all([
        DB.prepare("SELECT ts FROM lesson_done WHERE member = ? ORDER BY ts DESC LIMIT 1").bind(m.id).first(),
        DB.prepare("SELECT ts, text FROM messages WHERE member = ? AND room IN ('start', 'roomone', 'wins') ORDER BY id DESC LIMIT 30").bind(m.id).all(),
      ]);
      return { task: !!task && dateOf(task.ts) === td, shown: msgs.results.some((r) => dateOf(r.ts) === td && !/^gm\b/i.test(r.text)) };
    })(),
    gmToday: await DB.prepare("SELECT (SELECT COUNT(*) FROM daily d JOIN members mm ON mm.id = d.member WHERE d.date = ?1 AND d.gm IS NOT NULL AND mm.status = 'active') AS said, (SELECT COUNT(*) FROM members WHERE status = 'active' AND verified = 1) AS total").bind(td).first(),
    levels: LEVEL_NAMES.slice(0, lvl >= 2 ? 3 : 2),
    rooms: lvl >= 2 ? TOP_ROOMS : {},
    // A level above the viewer's own reach is shown as Room One: later rooms stay out of sight until you are invited.
    people: people.results.map((p) => {
      // A private account shows only its name, photo and level to people who do not follow it.
      const open = !p.private || m.admin || followOk.has(p.id);
      return { id: p.id, name: p.name, username: p.username || "", level: Math.min(p.level, lvl >= 2 ? 2 : 1), path: open ? p.path : null,
        builds: open ? p.builds || "" : "", seeking: open ? p.seeking || "" : "", offering: open ? p.offering || "" : "", skills: open ? listOf(p.skills) : [],
        av: p.avatar || 0, private: !!p.private, lv: levelOf(p.xp || 0), avail: !!p.open_work, follow: followOk.has(p.id) ? "ok" : (followAsked.has(p.id) ? "asked" : ""), owner: isAdmin(env, p.email) && !!p.verified };
    }),
    latest, dmLast,
    teams: teams.results.map((t) => ({ id: t.id, name: t.name, about: t.about || "", open: !!t.open, n: t.n, mine: !!t.mine, invited: !!t.invited,
      goal: t.mine ? t.goal || "" : "", goalDue: t.mine ? t.goal_due || "" : "", goalPct: t.mine ? t.goal_pct || 0 : 0 })),
    topics: TOPICS,
    topicNames: TOPIC_NAMES,
    doors: Object.entries(DOORS).map(([key, d]) => ({ key, name: d.name, line: d.line })),
    // A member sees the general tasks and the tasks of their door. The owner sees all, to write and edit them.
    lessons: (await DB.prepare(`SELECT l.id, l.topic, l.title, l.mins, l.go, EXISTS(SELECT 1 FROM lesson_done d WHERE d.lesson = l.id AND d.member = ?) AS done FROM lessons l WHERE l.topic IN (${(DOORS[m.door] || DOORS.other).topics.map(() => "?").join(",")}) ORDER BY COALESCE(l.pos, 1000), l.id LIMIT 500`)
        .bind(m.id, ...(DOORS[m.door] ? DOORS[m.door].topics : ["General"])).all())
      .results.map((l) => ({ id: l.id, topic: l.topic, title: l.title, mins: l.mins || null, go: l.go || "none", done: !!l.done })),
  };
  out.me.email = m.email;
  out.me.door = DOORS[m.door] ? m.door : "";
  out.me.plan = m.plan ? objOf(m.plan) : null;
  out.me.setup = !!m.setup;
  out.me.xp = pts.xp; out.me.lv = myLevel; out.me.points = pts.parts;
  out.rules = { points: POINTS, per: LEVEL_POINTS, top: TOP_LEVEL };
  // Everyone who has an account before the free period ends keeps it free for good.
  out.me.freeForever = !!m.free;
  out.me.until = freeUntilText(env);
  out.me.price = PRICE_CENTS;
  out.me.username = m.username || "";
  out.me.builds = m.builds || ""; out.me.seeking = m.seeking || ""; out.me.offering = m.offering || "";
  out.me.bio = m.bio || ""; out.me.skills = listOf(m.skills); out.me.socials = objOf(m.socials); out.me.av = m.avatar || 0; out.me.private = !!m.private;
  const first = await DB.prepare(`SELECT EXISTS(SELECT 1 FROM daily WHERE member = ?1 AND gm IS NOT NULL) AS gm,
      EXISTS(SELECT 1 FROM messages WHERE member = ?1 AND room = 'roomone' AND NOT (text LIKE 'gm' OR text LIKE 'gm %')) AS posted`).bind(m.id).first();
  out.me.firstGm = !!first.gm; out.me.posted = !!first.posted;
  out.me.notify = m.notify !== 0;
  out.me.push = { dm: m.push_dm !== 0, jobs: m.push_jobs !== 0, team: m.push_team !== 0 };
  out.me.avail = !!m.open_work;
  out.me.cash = await cashOf(env, m);
  const an = await DB.prepare(`SELECT (SELECT COUNT(*) FROM activity WHERE member = ?1 AND ts > ?2) + (SELECT COUNT(*) FROM referral_payments WHERE referrer = ?1 AND ts > ?2) AS n`).bind(m.id, m.act_seen || 0).first();
  out.me.actNew = an ? an.n : 0;
  const [blk, dl] = await Promise.all([
    DB.prepare("SELECT blocked FROM blocks WHERE blocker = ? LIMIT 1000").bind(m.id).all(),
    DB.prepare("SELECT * FROM deals WHERE (client = ?1 OR worker = ?1) AND (status IN ('open', 'accepted', 'delivered') OR updated > ?2) ORDER BY updated DESC LIMIT 100").bind(m.id, Date.now() - 30 * 86400000).all(),
  ]);
  out.me.blocked = blk.results.map((r) => r.blocked);
  out.deals = dl.results.map(dealRow);
  out.big30 = big30On(env);
  out.big30From = isDate(env.BIG30_FROM) ? promoDay(env.BIG30_FROM) : "";
  out.me.onboarded = !!(m.onboarded || m.admin);
  out.me.followers = followers; out.me.following = following; out.me.requests = requests; out.me.followerIds = followerIds;
  out.me.work = (await DB.prepare("SELECT COUNT(*) AS c FROM work WHERE member = ?").bind(m.id).first()).c;
  out.me.helped = (await DB.prepare("SELECT COUNT(*) AS c FROM task_people tp JOIN tasks t ON t.id = tp.task WHERE tp.member = ? AND tp.status = 'ok' AND t.result = 1").bind(m.id).first()).c;
  // Bringing people in: how many joined through you, and who brought the most this month (real members only).
  const monthMs = Date.parse(td.slice(0, 8) + "01T00:00:00+01:00");
  out.invite = {
    mine: (await DB.prepare("SELECT COUNT(*) AS c FROM members WHERE referred_by = ? AND verified = 1").bind(m.id).first()).c,
    month: (await DB.prepare("SELECT COUNT(*) AS c FROM members WHERE referred_by = ? AND verified = 1 AND created >= ?").bind(m.id, monthMs).first()).c,
    top: (await DB.prepare(`SELECT r.id, r.name, r.username, r.avatar AS av, COUNT(*) AS n FROM members j JOIN members r ON r.id = j.referred_by
        WHERE j.verified = 1 AND j.created >= ? AND r.status != 'blocked' GROUP BY r.id ORDER BY n DESC, MIN(j.created) LIMIT 5`).bind(monthMs).all()).results,
    free: freeNow(env) ? promoDay(env.FREE_UNTIL || "") : "",
  };
  out.tags = TAGS;
  if (m.admin) out.allLessons = (await DB.prepare("SELECT id, topic, title, mins FROM lessons ORDER BY COALESCE(pos, 1000), id LIMIT 500").all()).results;
  out.affiliate = affiliateOpen(env, m) ? "open" : (rank(m) >= 2 ? affDate(env) : "");
  if (m.admin) {
    // The owner sees who shows up: the run day, days logged and GMs on time.
    const [all, runs] = await Promise.all([
      DB.prepare("SELECT id, name, username, email, level, status, free, verified, sub_status, start, door, builds, offering, seeking, onboarded FROM members ORDER BY id LIMIT 1000").all(),
      DB.prepare("SELECT member, COUNT(*) AS logged, SUM(up) AS ontime FROM logs GROUP BY member").all(),
    ]);
    const run = new Map(runs.results.map((r) => [r.member, r]));
    out.members = all.results.map((x) => ({ id: x.id, name: x.name, username: x.username || "", email: x.email, level: Math.min(2, x.level), status: x.status, free: !!x.free, verified: !!x.verified, sub: SUB_OK.includes(x.sub_status), owner: isAdmin(env, x.email),
      door: DOORS[x.door] ? DOORS[x.door].name : "", builds: x.builds || "", offering: x.offering || "", seeking: x.seeking || "", onboarded: !!x.onboarded,
      day: dayNumber(runStart(env, x), td), logged: run.has(x.id) ? run.get(x.id).logged : 0, ontime: run.has(x.id) ? run.get(x.id).ontime || 0 : 0 }));
  }
  return json(out);
}

/* ---------- My work: own tasks, routines and helpers ---------- */
/** A routine is stored as the days of the week it comes back on: 1 is Monday, 7 is Sunday. */
const daysOf = (v) => String(v || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
const cleanDays = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7))].sort().join(",") || null;
const euroCents = (v) => { const r = String(v === undefined || v === null ? "" : v).trim().replace(",", "."); if (!r) return 0; return /^\d{1,6}(\.\d{1,2})?$/.test(r) ? Math.round(Number(r) * 100) : NaN; };
async function ownTask(env, m, id) {
  id = Number(id);
  return Number.isInteger(id) ? env.DB.prepare("SELECT * FROM tasks WHERE id = ? AND member = ?").bind(id, m.id).first() : null;
}
const follows = async (env, a, b) => !!(await env.DB.prepare("SELECT 1 AS y FROM follows WHERE follower = ? AND followed = ? AND ok = 1").bind(a, b).first());
async function canSeeTask(env, m, t) {
  if (t.member === m.id || m.admin) return true;
  if (await env.DB.prepare("SELECT 1 AS y FROM task_people WHERE task = ? AND member = ?").bind(t.id, m.id).first()) return true;
  return t.spots > 0 && t.result === null && (await follows(env, m.id, t.member));
}
async function postTaskPhoto(req, env, m) {
  const { f, err } = await readForm(req);
  if (err) return err;
  const t = await ownTask(env, m, f.get("id"));
  if (!t) return json({ error: "That task is not there." }, 404);
  const ph = await formPhoto(f, true);
  if (ph.err) return ph.err;
  const r = await env.DB.prepare("INSERT INTO photos (room, member, mime, w, h, data, ts) VALUES ('task', ?, ?, ?, ?, ?, ?)").bind(m.id, ph.mime, ph.w, ph.h, ph.bytes.buffer, Date.now()).run();
  const ops = [env.DB.prepare("UPDATE tasks SET photo = ? WHERE id = ?").bind(r.meta.last_row_id, t.id)];
  if (t.photo) ops.push(env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(t.photo));
  await env.DB.batch(ops);
  return json({ ok: true });
}

/* ---------- profiles ---------- */
const listOf = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };
const objOf = (v) => { try { const o = JSON.parse(v || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; } };
/** Each social: the hosts a link may point at, how a bare handle becomes a link, and the help shown when it is wrong. */
const SOCIALS = {
  instagram: { name: "Instagram", hosts: ["instagram.com"], handle: (h) => `https://instagram.com/${h}`, help: "give your @name or a link to instagram.com." },
  tiktok: { name: "TikTok", hosts: ["tiktok.com"], handle: (h) => `https://www.tiktok.com/@${h}`, help: "give your @name or a link to tiktok.com." },
  x: { name: "X", hosts: ["x.com", "twitter.com"], handle: (h) => `https://x.com/${h}`, help: "give your @name or a link to x.com." },
  youtube: { name: "YouTube", hosts: ["youtube.com", "youtu.be"], handle: (h) => `https://www.youtube.com/@${h}`, help: "give your @name or a link to youtube.com." },
  linkedin: { name: "LinkedIn", hosts: ["linkedin.com"], handle: (h) => `https://www.linkedin.com/in/${h}`, help: "give your profile name or a link to linkedin.com." },
  website: { name: "Website", hosts: null, handle: null, help: "give a full link, like https://yoursite.com." },
};
/** A safe web link: http or https, no password in it, at most 200 characters. */
function webLink(v) {
  v = String(v || "").trim();
  if (!v || v.length > 200) return null;
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  let u;
  try { u = new URL(v); } catch { return null; }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password || !u.hostname.includes(".")) return null;
  return u.href.length <= 220 ? u.href : null;
}
function socialUrl(kind, v) {
  const s = SOCIALS[kind];
  const h = /^@?([A-Za-z0-9._-]{1,40})$/.exec(v);
  if (h && s.handle && !v.includes(".com")) return s.handle(h[1]);
  const u = webLink(v);
  if (!u) return null;
  if (!s.hosts) return u;
  const host = new URL(u).hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  return s.hosts.some((x) => host === x || host.endsWith("." + x)) ? u : null;
}
async function canSeeProfile(env, m, id) {
  if (id === m.id || m.admin) return true;
  const t = await env.DB.prepare("SELECT private FROM members WHERE id = ? AND status = 'active'").bind(id).first();
  if (!t) return false;
  if (!t.private) return true;
  return !!(await env.DB.prepare("SELECT 1 AS y FROM follows WHERE follower = ? AND followed = ? AND ok = 1").bind(m.id, id).first());
}
function photoResponse(ph) {
  // D1 hands a BLOB back as a list of bytes.
  return new Response(new Uint8Array(ph.data), { headers: { "Content-Type": ph.mime, "Cache-Control": "private, max-age=86400", "Content-Disposition": "inline", ...HEADERS, "Content-Security-Policy": "default-src 'none'; sandbox" } });
}
async function getProfile(env, m, raw) {
  const DB = env.DB, u = String(raw || "").trim().toLowerCase().replace(/^@/, "");
  const t = /^\d{1,9}$/.test(u)
    ? await DB.prepare("SELECT * FROM members WHERE id = ? AND status = 'active'").bind(Number(u)).first()
    : USERNAME.test(u) ? await DB.prepare("SELECT * FROM members WHERE username = ? AND status = 'active'").bind(u).first() : null;
  if (!t) return json({ error: "That member is not there." }, 404);
  const self = t.id === m.id, lvl = rank(m), owner = isAdmin(env, t.email) && !!t.verified;
  const [fol, mine, counts] = await Promise.all([
    DB.prepare("SELECT ok FROM follows WHERE follower = ? AND followed = ?").bind(m.id, t.id).first(),
    DB.prepare("SELECT ok FROM follows WHERE follower = ? AND followed = ?").bind(t.id, m.id).first(),
    DB.prepare("SELECT (SELECT COUNT(*) FROM follows WHERE followed = ?1 AND ok = 1) AS followers, (SELECT COUNT(*) FROM follows WHERE follower = ?1 AND ok = 1) AS following").bind(t.id).first(),
  ]);
  const open = self || m.admin || !t.private || !!(fol && fol.ok);
  const level = owner ? 2 : Math.min(t.level, lvl >= 2 ? 2 : 1);
  const out = { id: t.id, name: t.name, username: t.username || "", level, owner, av: t.avatar || 0, private: !!t.private, self, open, lv: levelOf(t.xp || 0),
    follow: fol ? (fol.ok ? "ok" : "asked") : "", followsYou: !!(mine && mine.ok), followers: counts.followers, following: counts.following,
    canMessage: !self && lvl >= 1 && level >= 1, avail: !!t.open_work };
  if (!self && await blockedBetween(env, m.id, t.id)) {
    const iBlocked = await DB.prepare("SELECT 1 AS y FROM blocks WHERE blocker = ? AND blocked = ?").bind(m.id, t.id).first();
    if (!iBlocked) return json({ error: "That member is not there." }, 404);
    out.blocked = true; out.canMessage = false;
  }
  const [done, speed] = await Promise.all([
    DB.prepare("SELECT d.id, d.title, d.updated, d.client, d.worker, mm.name AS cname FROM deals d JOIN members mm ON mm.id = d.client WHERE d.worker = ? AND d.status = 'done' ORDER BY d.updated DESC LIMIT 50").bind(t.id).all(),
    DB.prepare(`SELECT ts - pts AS wait FROM (SELECT member, ts, LAG(member) OVER (PARTITION BY room ORDER BY id) AS pm, LAG(ts) OVER (PARTITION BY room ORDER BY id) AS pts
        FROM messages WHERE (room LIKE ?1 OR room LIKE ?2) AND ts > ?3) WHERE member = ?4 AND pm IS NOT NULL AND pm != ?4 ORDER BY wait LIMIT 500`)
      .bind(`dm:${t.id}:%`, `dm:%:${t.id}`, Date.now() - 60 * 86400000, t.id).all(),
  ]);
  out.dealsDone = done.results.length;
  out.proven = open ? done.results.slice(0, 12).map((d) => ({ title: d.title, for: d.cname, ts: d.updated })) : [];
  const waits = speed.results.map((r) => r.wait).filter((w) => w >= 0);
  out.replyMins = waits.length >= 3 ? Math.max(1, Math.round(waits[Math.floor(waits.length / 2)] / 60000)) : null;
  if (!open) return json(out);
  const [work, flw, fing] = await Promise.all([
    DB.prepare("SELECT id, title, link, about, photo FROM work WHERE member = ? ORDER BY id DESC LIMIT 24").bind(t.id).all(),
    DB.prepare("SELECT mm.id, mm.name, mm.username, mm.avatar FROM follows f JOIN members mm ON mm.id = f.follower WHERE f.followed = ? AND f.ok = 1 AND mm.status = 'active' ORDER BY f.ts DESC LIMIT 200").bind(t.id).all(),
    DB.prepare("SELECT mm.id, mm.name, mm.username, mm.avatar FROM follows f JOIN members mm ON mm.id = f.followed WHERE f.follower = ? AND f.ok = 1 AND mm.status = 'active' ORDER BY f.ts DESC LIMIT 200").bind(t.id).all(),
  ]);
  const small = (r) => ({ id: r.id, name: r.name, username: r.username || "", av: r.avatar || 0 });
  Object.assign(out, { bio: t.bio || "", skills: listOf(t.skills), socials: objOf(t.socials), path: t.path || "", builds: t.builds || "", seeking: t.seeking || "", offering: t.offering || "",
    work: work.results.map((w) => ({ id: w.id, title: w.title, link: w.link || "", about: w.about || "", photo: !!w.photo })),
    followerList: flw.results.map(small), followingList: fing.results.map(small) });
  if (self) out.requests = (await DB.prepare("SELECT mm.id, mm.name, mm.username, mm.avatar FROM follows f JOIN members mm ON mm.id = f.follower WHERE f.followed = ? AND f.ok = 0 AND mm.status = 'active' ORDER BY f.ts LIMIT 200").bind(t.id).all()).results.map(small);
  return json(out);
}
/** Reads one uploaded picture from a form: its bytes and kind, or an error answer. */
async function formPhoto(f, need) {
  const file = f.get("file");
  if (!file || typeof file === "string" || file.size === 0) return need ? { err: json({ error: "Pick a photo first." }, 400) } : {};
  if (file.size > PHOTO_MAX) return { err: json({ error: "That photo is too big. Pick a smaller one." }, 413) };
  const bytes = new Uint8Array(await file.arrayBuffer()), mime = photoKind(bytes);
  if (!mime) return { err: json({ error: "Send a photo as JPEG, PNG or WebP." }, 415) };
  const w = Math.round(Number(f.get("w"))), h = Math.round(Number(f.get("h")));
  return { bytes, mime, w: w >= 1 && w <= 8000 ? w : null, h: h >= 1 && h <= 8000 ? h : null };
}
async function readForm(req) {
  if (Number(req.headers.get("Content-Length") || 0) > PHOTO_MAX + 16384) return { err: json({ error: "That photo is too big. Pick a smaller one." }, 413) };
  try { return { f: await req.formData() }; } catch { return { err: json({ error: "That did not come through. Try again." }, 400) }; }
}
async function postAvatar(req, env, m) {
  const { f, err } = await readForm(req);
  if (err) return err;
  const ph = await formPhoto(f, true);
  if (ph.err) return ph.err;
  const r = await env.DB.prepare("INSERT INTO photos (room, member, mime, w, h, data, ts) VALUES ('avatar', ?, ?, ?, ?, ?, ?)").bind(m.id, ph.mime, ph.w, ph.h, ph.bytes.buffer, Date.now()).run();
  const ops = [env.DB.prepare("UPDATE members SET avatar = ? WHERE id = ?").bind(r.meta.last_row_id, m.id)];
  if (m.avatar) ops.push(env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(m.avatar));
  await env.DB.batch(ops);
  return json({ ok: true, av: r.meta.last_row_id });
}
async function postWork(req, env, m) {
  const DB = env.DB, { f, err } = await readForm(req);
  if (err) return err;
  const title = String(f.get("title") || "").trim().replace(/\s+/g, " "), about = String(f.get("about") || "").trim().replace(/\s+/g, " "), rawLink = String(f.get("link") || "").trim();
  if (title.length < 1 || title.length > 60) return json({ error: "Give your work a title of 1 to 60 letters." }, 400);
  if (about.length > 200) return json({ error: "Keep the line about it under 200 letters." }, 400);
  const link = rawLink ? webLink(rawLink) : null;
  if (rawLink && !link) return json({ error: "The link must be a web address, like https://yourshop.com." }, 400);
  const n = await DB.prepare("SELECT COUNT(*) AS c FROM work WHERE member = ?").bind(m.id).first();
  if (n && n.c >= 24) return json({ error: "24 pieces of work is the limit. Remove one first." }, 409);
  const ph = await formPhoto(f, false);
  if (ph.err) return ph.err;
  let photo = null;
  if (ph.bytes) photo = (await DB.prepare("INSERT INTO photos (room, member, mime, w, h, data, ts) VALUES ('work', ?, ?, ?, ?, ?, ?)").bind(m.id, ph.mime, ph.w, ph.h, ph.bytes.buffer, Date.now()).run()).meta.last_row_id;
  await DB.prepare("INSERT INTO work (member, title, link, about, photo, ts) VALUES (?, ?, ?, ?, ?, ?)").bind(m.id, title, link, about || null, photo, Date.now()).run();
  return json({ ok: true });
}

/* ---------- photos in chats ---------- */
const PHOTO_MAX = 1536 * 1024, PHOTOS_PER_DAY = 60;
/** The kind of picture, read from its first bytes. Only JPEG, PNG and WebP are taken. */
function photoKind(u) {
  if (u.length > 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return "image/jpeg";
  if (u.length > 8 && u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) return "image/png";
  if (u.length > 12 && String.fromCharCode(...u.slice(0, 4)) === "RIFF" && String.fromCharCode(...u.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}
/** Whether this member may see a room as it is stored: dm:a:b, team:n or a top room. */
async function canSeeRoom(env, m, stored) {
  const dm = /^dm:(\d+):(\d+)$/.exec(stored);
  if (dm) {
    const a = Number(dm[1]), b = Number(dm[2]);
    if (m.id !== a && m.id !== b) return !!m.admin;
    const r = await roomFor(env, m, `dm:${m.id === a ? b : a}`);
    return !!(r && r.ok);
  }
  const r = await roomFor(env, m, stored);
  return !!(r && r.ok) || (!!m.admin && !!r);
}
/** The first GM of the day in a main room marks the start of the day, on time or not. */
async function markGm(env, m, roomId, text) {
  if (!GM_ROOMS.includes(roomId) || !/^gm\b/i.test(text)) return {};
  const DB = env.DB, td = today(), had = await DB.prepare("SELECT gm FROM daily WHERE member = ? AND date = ?").bind(m.id, td).first();
  if (had && had.gm) return {};
  const hm = clockNow(), onTime = gmOnTime(hm, m.wake) ? 1 : 0, d = dayNumber(m.start, td);
  const ops = [DB.prepare("INSERT INTO daily (member, date, up, gm, ts) VALUES (?, ?, ?, ?, ?) ON CONFLICT(member, date) DO UPDATE SET up = excluded.up, gm = excluded.gm").bind(m.id, td, onTime, hm, Date.now())];
  // The GM task in My work: done when on time, not done when late.
  ops.push(DB.prepare("INSERT INTO task_checks (task, date, ok) SELECT id, ?, ? FROM tasks WHERE member = ? AND kind = 'gm' ON CONFLICT(task, date) DO UPDATE SET ok = excluded.ok").bind(td, onTime, m.id));
  if (d >= 1 && d <= 30) ops.push(DB.prepare("UPDATE logs SET up = ? WHERE member = ? AND day = ?").bind(onTime, m.id, d));
  await DB.batch(ops);
  return { gm: hm, onTime: !!onTime };
}
async function postPhoto(req, env, m) {
  const DB = env.DB;
  if (Number(req.headers.get("Content-Length") || 0) > PHOTO_MAX + 16384) return json({ error: "That photo is too big. Pick a smaller one." }, 413);
  let f;
  try { f = await req.formData(); } catch { return json({ error: "That did not come through. Try again." }, 400); }
  const room = await roomFor(env, m, f.get("room")), text = String(f.get("text") || "").trim(), file = f.get("file");
  if (!room) return json({ error: "That room does not exist." }, 404);
  if (!room.ok) return json({ error: "This room is locked for you." }, 403);
  if (text.length > 2000) return json({ error: "Write up to 2000 letters." }, 400);
  if (!file || typeof file === "string") return json({ error: "Pick a photo first." }, 400);
  if (file.size < 1 || file.size > PHOTO_MAX) return json({ error: "That photo is too big. Pick a smaller one." }, 413);
  const bytes = new Uint8Array(await file.arrayBuffer()), mime = photoKind(bytes);
  if (!mime) return json({ error: "Send a photo as JPEG, PNG or WebP." }, 415);
  const w = Math.round(Number(f.get("w"))), h = Math.round(Number(f.get("h")));
  const size = w >= 1 && w <= 8000 && h >= 1 && h <= 8000 ? [w, h] : [null, null];
  const [last, count] = await Promise.all([
    DB.prepare("SELECT ts FROM messages WHERE member = ? ORDER BY id DESC LIMIT 1").bind(m.id).first(),
    DB.prepare("SELECT COUNT(*) AS c FROM photos WHERE member = ? AND ts > ?").bind(m.id, Date.now() - 86400000).first(),
  ]);
  if (last && Date.now() - last.ts < 700) return json({ error: "Slow down a little." }, 429);
  if (count && count.c >= PHOTOS_PER_DAY && !m.admin) return json({ error: `${PHOTOS_PER_DAY} photos a day is the limit. Try again tomorrow.` }, 429);
  const tag = TAGS.includes(f.get("tag")) && !room.id.startsWith("dm:") ? f.get("tag") : null, now = Date.now();
  const r = await DB.prepare("INSERT INTO photos (room, member, mime, w, h, data, ts) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(room.id, m.id, mime, size[0], size[1], bytes.buffer, now).run();
  await DB.prepare("INSERT INTO messages (room, member, text, tag, ts, photo) VALUES (?, ?, ?, ?, ?, ?)").bind(room.id, m.id, text, tag, now, r.meta.last_row_id).run();
  WAIT(pushRoom(env, m, room.id, text || "Sent a photo", tag, 0));
  await notifyDm(env, m, room.id, text, true);
  return json({ ok: true, ...(await markGm(env, m, room.id, text)) });
}

async function handleApi(req, env, url, m) {
  const DB = env.DB, path = url.pathname, post = req.method === "POST";
  if (path === "/api/state" && !post) return apiState(env, m);
  if (path === "/api/activity" && !post) {
    const since = Date.now() - 45 * 86400000;
    const [rows, money] = await Promise.all([
      DB.prepare("SELECT a.id, a.kind, a.actor, a.text, a.link, a.ts FROM activity a WHERE a.member = ? AND a.ts > ? ORDER BY a.id DESC LIMIT 60").bind(m.id, since).all(),
      DB.prepare("SELECT r.commission, r.ts, mm.name FROM referral_payments r LEFT JOIN members mm ON mm.id = r.member WHERE r.referrer = ? AND r.ts > ? ORDER BY r.ts DESC LIMIT 30").bind(m.id, since).all(),
    ]);
    const items = rows.results.map((r) => ({ kind: r.kind, actor: r.actor, text: r.text, link: r.link || "", ts: r.ts }))
      .concat(money.results.map((r) => ({ kind: "money", actor: null, text: `You earned €${(r.commission / 100).toFixed(2)}${r.name ? ` from ${r.name}'s membership` : ""}`, link: "cash", ts: r.ts })))
      .sort((x, y) => y.ts - x.ts).slice(0, 60);
    return json({ items, seen: m.act_seen || 0 });
  }
  if (path === "/api/push/key" && !post) return json({ key: (await vapidKeys(env)).pub });
  if (path === "/api/push/next" && !post) {
    // The phone woke up for a push: give it the oldest note it hasn't shown, or else the newest of the last two minutes.
    let n = await DB.prepare("SELECT id, title, body, url, tag FROM push_notes WHERE member = ? AND shown = 0 ORDER BY id LIMIT 1").bind(m.id).first();
    if (n) await DB.prepare("UPDATE push_notes SET shown = 1 WHERE id = ?").bind(n.id).run();
    else n = await DB.prepare("SELECT id, title, body, url, tag FROM push_notes WHERE member = ? AND ts > ? ORDER BY id DESC LIMIT 1").bind(m.id, Date.now() - 120000).first();
    if (Math.random() < 0.05) await DB.prepare("DELETE FROM push_notes WHERE ts < ?").bind(Date.now() - 7 * 86400000).run();
    return json(n || {});
  }

  if (path === "/api/room" && !post) {
    const room = await roomFor(env, m, url.searchParams.get("id"));
    if (!room) return json({ error: "That room does not exist." }, 404);
    if (!room.ok) return json({ locked: true, why: room.why, messages: [] });
    const after = Number(url.searchParams.get("after") || 0);
    const q = after > 0
      ? DB.prepare("SELECT g.id, g.member, g.text, g.tag, g.ts, g.photo, g.closed, g.edited, p.w AS pw, p.h AS ph, mm.name, mm.username FROM messages g JOIN members mm ON mm.id = g.member LEFT JOIN photos p ON p.id = g.photo WHERE g.room = ? AND g.id > ? ORDER BY g.id LIMIT 200").bind(room.id, after)
      : DB.prepare("SELECT * FROM (SELECT g.id, g.member, g.text, g.tag, g.ts, g.photo, g.closed, g.edited, p.w AS pw, p.h AS ph, mm.name, mm.username FROM messages g JOIN members mm ON mm.id = g.member LEFT JOIN photos p ON p.id = g.photo WHERE g.room = ? ORDER BY g.id DESC LIMIT 100) ORDER BY id").bind(room.id);
    const out = { messages: (await q.all()).results };
    if (room.id === "roomone") {
      // Who is on which post: how many, how fast the first one was, and whether you are.
      const rows = (await DB.prepare(`SELECT o.message, COUNT(*) AS n, MIN(o.ts) AS first, MAX(o.member = ?) AS me FROM on_it o
          WHERE o.message IN (SELECT id FROM messages WHERE room = 'roomone' ORDER BY id DESC LIMIT 100) GROUP BY o.message`).bind(m.id).all()).results;
      out.onit = {};
      for (const r of rows) out.onit[r.message] = { n: r.n, first: r.first, me: !!r.me };
      out.changed = (await DB.prepare("SELECT id, text, closed, edited FROM messages WHERE room = 'roomone' AND (closed IS NOT NULL OR edited IS NOT NULL) AND id IN (SELECT id FROM messages WHERE room = 'roomone' ORDER BY id DESC LIMIT 100)").all()).results;
    }
    if (room.id.startsWith("dm:")) out.deals = (await DB.prepare("SELECT * FROM deals WHERE room = ? ORDER BY id DESC LIMIT 200").bind(room.id).all()).results.map(dealRow);
    const team = /^team:(\d+)$/.exec(room.id);
    if (team && !(after > 0)) {
      out.members = (await DB.prepare("SELECT mm.id FROM team_members tm JOIN members mm ON mm.id = tm.member WHERE tm.team = ? AND mm.status = 'active' ORDER BY mm.id LIMIT 500").bind(Number(team[1])).all()).results.map((r) => r.id);
    }
    return json(out);
  }
  if (path === "/api/affiliate" && !post && !affiliateOpen(env, m)) return json({ error: `The affiliate job opens on ${affDate(env)}.`, closed: true }, 403);
  if (path === "/api/affiliate" && !post) {
    await syncReferrals(env, m.id);
    const [joined, paying, earned, paid] = await Promise.all([
      DB.prepare("SELECT COUNT(*) AS c FROM members WHERE referred_by = ? AND verified = 1").bind(m.id).first(),
      DB.prepare(`SELECT COUNT(*) AS c FROM members WHERE referred_by = ? AND sub_status IN (${SUB_OK.map(() => "?").join(",")})`).bind(m.id, ...SUB_OK).first(),
      DB.prepare("SELECT COALESCE(SUM(commission), 0) AS c FROM referral_payments WHERE referrer = ?").bind(m.id).first(),
      DB.prepare("SELECT COALESCE(SUM(cents), 0) AS c FROM payouts WHERE referrer = ?").bind(m.id).first(),
    ]);
    const out = { link: `${url.origin}/r/${m.username || ""}`, username: m.username || "", percent: affiliatePercent(env), price: PRICE_CENTS, free: freeNow(env), until: freeUntilText(env),
      joined: joined.c, paying: paying.c, earned: earned.c, paid: paid.c, owed: Math.max(0, earned.c - paid.c) };
    if (m.admin) {
      await syncReferrals(env, null);
      out.all = (await DB.prepare(`SELECT mm.id, mm.name, mm.username, mm.email,
          (SELECT COUNT(*) FROM members x WHERE x.referred_by = mm.id AND x.verified = 1) AS joined,
          (SELECT COALESCE(SUM(commission), 0) FROM referral_payments p WHERE p.referrer = mm.id) AS earned,
          (SELECT COALESCE(SUM(cents), 0) FROM payouts o WHERE o.referrer = mm.id) AS paid
        FROM members mm WHERE EXISTS(SELECT 1 FROM members x WHERE x.referred_by = mm.id) ORDER BY earned DESC, joined DESC LIMIT 500`).all())
        .results.map((r) => ({ ...r, owed: Math.max(0, r.earned - r.paid) }));
    }
    return json(out);
  }
  if (path === "/api/lesson" && !post) {
    const id = Number(url.searchParams.get("id"));
    const l = Number.isInteger(id) ? await DB.prepare("SELECT id, topic, title, body, link, why, go, draft, mins FROM lessons WHERE id = ?").bind(id).first() : null;
    if (!l) return json({ error: "That lesson does not exist." }, 404);
    const d = await DB.prepare("SELECT 1 AS y FROM lesson_done WHERE member = ? AND lesson = ?").bind(m.id, id).first();
    return json({ ...l, done: !!d });
  }
  if (path === "/api/photo" && !post) {
    const id = Number(url.searchParams.get("id"));
    const ph = Number.isInteger(id) && id > 0 ? await DB.prepare("SELECT room, mime, data FROM photos WHERE id = ?").bind(id).first() : null;
    if (!ph || !(await canSeeRoom(env, m, ph.room))) return json({ error: "That photo is not there." }, 404);
    return photoResponse(ph);
  }
  if (path === "/api/avatar" && !post) {
    const id = Number(url.searchParams.get("id"));
    const ph = Number.isInteger(id) && id > 0 ? await DB.prepare("SELECT p.mime, p.data FROM members mm JOIN photos p ON p.id = mm.avatar WHERE mm.id = ? AND mm.status = 'active'").bind(id).first() : null;
    if (!ph) return json({ error: "No photo." }, 404);
    return photoResponse(ph);
  }
  if (path === "/api/workphoto" && !post) {
    const id = Number(url.searchParams.get("id"));
    const w = Number.isInteger(id) && id > 0 ? await DB.prepare("SELECT w.member, p.mime, p.data FROM work w JOIN photos p ON p.id = w.photo WHERE w.id = ?").bind(id).first() : null;
    if (!w || !(await canSeeProfile(env, m, w.member))) return json({ error: "No photo." }, 404);
    return photoResponse(w);
  }
  if (path === "/api/profile" && !post) return getProfile(env, m, url.searchParams.get("u"));
  if (path === "/api/taskphoto" && !post) {
    const id = Number(url.searchParams.get("id"));
    const t = Number.isInteger(id) ? await DB.prepare("SELECT * FROM tasks WHERE id = ?").bind(id).first() : null;
    const ph = t && t.photo && (await canSeeTask(env, m, t)) ? await DB.prepare("SELECT mime, data FROM photos WHERE id = ?").bind(t.photo).first() : null;
    return ph ? photoResponse(ph) : json({ error: "No photo." }, 404);
  }
  if (!post) return json({ error: "Not found." }, 404);
  if (path === "/api/photo") return postPhoto(req, env, m);
  if (path === "/api/account/avatar") return postAvatar(req, env, m);
  if (path === "/api/work") return postWork(req, env, m);
  if (path === "/api/plan/photo") return postTaskPhoto(req, env, m);

  let b;
  try { b = await readJson(req); } catch { return json({ error: "That did not come through. Try again." }, 400); }

  if (path === "/api/path") {
    if (m.path) return json({ error: "Your path is set. One path, no switching." }, 409);
    const run = checkRun(b, today());
    if (run.error) return json({ error: run.error }, 400);
    await DB.prepare("UPDATE members SET path = ?, goal = ?, wake = ?, start = ? WHERE id = ? AND path IS NULL").bind(run.path, run.goal, run.wake, run.start, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/log") {
    const did = String(b.did || "").trim(), d = dayNumber(m.start, today());
    if (!m.path) return json({ error: "Set your path first." }, 409);
    if (d < 1 || d > 30) return json({ error: "There is no day to log right now." }, 409);
    if (did.length < 1 || did.length > 600) return json({ error: "Say what you did, in up to 600 letters." }, 400);
    const num = b.num === null || b.num === undefined || b.num === "" ? null : Number(b.num);
    if (num !== null && !Number.isFinite(num)) return json({ error: "Your number must be a number." }, 400);
    await DB.prepare("INSERT INTO logs (member, day, did, num, up, ts) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(member, day) DO UPDATE SET did = excluded.did, num = excluded.num, up = excluded.up, ts = excluded.ts")
      .bind(m.id, d, did, num, b.up ? 1 : 0, Date.now()).run();
    return json({ ok: true });
  }
  if (path === "/api/day") {
    // One check-in per day: the run log (when a run day is open) and the private dashboard numbers.
    const td = today(), did = String(b.did || "").trim(), what = String(b.what || "").trim().replace(/\s+/g, " ");
    const num = optNum(b.num, -1e12, 1e12), sleep = optNum(b.sleep, 0, 24), work = optNum(b.work, 0, 24), sport = optNum(b.sport, 0, 1440);
    if (did.length > 600) return json({ error: "Say what you did in up to 600 letters." }, 400);
    if (what.length > 60) return json({ error: "Name the sport in up to 60 letters." }, 400);
    if (Number.isNaN(num)) return json({ error: "Your number must be a number." }, 400);
    if (Number.isNaN(sleep)) return json({ error: "Sleep is 0 to 24 hours." }, 400);
    if (Number.isNaN(work)) return json({ error: "Work is 0 to 24 hours." }, 400);
    if (Number.isNaN(sport) || (sport !== null && !Number.isInteger(sport))) return json({ error: "Sport is 0 to 1440 whole minutes." }, 400);
    const cur = await DB.prepare("SELECT up FROM daily WHERE member = ? AND date = ?").bind(m.id, td).first();
    const up = cur && cur.up ? 1 : 0, now = Date.now(), ops = [
      DB.prepare(`INSERT INTO daily (member, date, up, did, num, sleep, sport_min, sport_what, work_h, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(member, date) DO UPDATE SET did = excluded.did, num = excluded.num, sleep = excluded.sleep, sport_min = excluded.sport_min, sport_what = excluded.sport_what, work_h = excluded.work_h, ts = excluded.ts`)
        .bind(m.id, td, up, did || null, num, sleep, sport, what || null, work, now),
    ];
    const d = dayNumber(m.start, td);
    if (m.path && d >= 1 && d <= 30 && did) {
      ops.push(DB.prepare("INSERT INTO logs (member, day, did, num, up, ts) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(member, day) DO UPDATE SET did = excluded.did, num = excluded.num, up = excluded.up, ts = excluded.ts").bind(m.id, d, did, num, up, now));
    }
    await DB.batch(ops);
    return json({ ok: true });
  }
  if (path === "/api/onboard") {
    // The questions before you enter: what you do, what you build, what you offer, what you need, where people see you.
    const door = String(b.door || ""), clean = (x, n) => String(x || "").trim().replace(/\s+/g, " ").slice(0, n);
    const builds = clean(b.builds, 160), offering = clean(b.offering, 160), seeking = clean(b.seeking, 160);
    const skills = (Array.isArray(b.skills) ? b.skills : String(b.skills || "").split(",")).map((x) => clean(x, 30)).filter(Boolean).slice(0, 8);
    if (!Object.prototype.hasOwnProperty.call(DOORS, door)) return json({ error: "Pick what you do." }, 400);
    if (builds.length < 3) return json({ error: "Say in a few words what you are building." }, 400);
    if (offering.length < 3) return json({ error: "Say in a few words what you can do for others." }, 400);
    if (seeking.length < 3) return json({ error: "Say in a few words what you need." }, 400);
    const socials = objOf(m.socials) || {};
    if (b.link) {
      const u = webLink(String(b.link));
      if (!u) return json({ error: "That link does not work. Try one like instagram.com/yourname." }, 400);
      const host = new URL(u).hostname.replace(/^www\./, "");
      const key = /instagram\.com$/.test(host) ? "instagram" : /(x|twitter)\.com$/.test(host) ? "x" : /tiktok\.com$/.test(host) ? "tiktok" : /linkedin\.com$/.test(host) ? "linkedin" : /youtube\.com$|youtu\.be$/.test(host) ? "youtube" : "website";
      socials[key] = u;
    }
    const plan = m.door === door && m.plan ? m.plan : JSON.stringify({ line: builds });
    await DB.prepare("UPDATE members SET door = ?, plan = ?, builds = ?, offering = ?, seeking = ?, skills = ?, socials = ?, onboarded = 1 WHERE id = ?")
      .bind(door, plan, builds, offering, seeking, skills.length ? JSON.stringify(skills) : null, Object.keys(socials).length ? JSON.stringify(socials) : null, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/door") {
    if (!Object.prototype.hasOwnProperty.call(DOORS, b.door)) return json({ error: "Pick one of the doors." }, 400);
    // A new system gets a new plan; the daily routine stays.
    await DB.prepare("UPDATE members SET door = ?, plan = CASE WHEN door = ? THEN plan ELSE NULL END WHERE id = ?").bind(b.door, b.door, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/task" || path === "/api/plan/edit") {
    // Make or change one of your own tasks: title, day, weekly routine, goal, link, and people wanted with a price.
    const edit = path === "/api/plan/edit", t = edit ? await ownTask(env, m, b.id) : null;
    if (edit && !t) return json({ error: "That task is not there." }, 404);
    const text = b.text === undefined && t ? t.text : String(b.text || "").trim().replace(/\s+/g, " ");
    if (text.length < 1 || text.length > 140) return json({ error: "Write the task in 1 to 140 letters." }, 400);
    const due = b.due === undefined ? (t ? t.due : today()) : (b.due || today());
    if (!isDate(due)) return json({ error: "Pick a day." }, 400);
    const repeat = b.repeat === undefined ? (t ? t.repeat : null) : cleanDays(b.repeat);
    let goal = b.goal === undefined ? (t ? t.goal : null) : (b.goal ? Number(b.goal) : null);
    if (goal && !(await DB.prepare("SELECT 1 AS y FROM goals WHERE id = ? AND member = ?").bind(goal, m.id).first())) goal = null;
    const rawLink = b.link === undefined ? (t ? t.link || "" : "") : String(b.link || "").trim();
    const link = rawLink ? webLink(rawLink) : null;
    if (rawLink && !link) return json({ error: "The link must be a web address, like https://example.com." }, 400);
    let spots = b.spots === undefined ? (t ? t.spots || 0 : 0) : Number(b.spots || 0);
    if (!Number.isInteger(spots) || spots < 0 || spots > 20) return json({ error: "Ask for 0 to 20 people." }, 400);
    const price = b.price === undefined ? (t ? t.price || 0 : 0) : euroCents(b.price);
    if (Number.isNaN(price)) return json({ error: "Give the price as a number, like 25 or 25.50." }, 400);
    const at = b.at === undefined ? (t ? t.at : null) : (b.at || null);
    if (at && !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) return json({ error: "Give the time like 07:30." }, 400);
    if (t && t.result !== null && (price !== (t.price || 0) || spots !== (t.spots || 0))) return json({ error: "This task is finished. The price and people can not change any more." }, 409);
    if (edit) {
      await DB.prepare("UPDATE tasks SET text = ?, due = ?, repeat = ?, goal = ?, link = ?, spots = ?, price = ?, at = ? WHERE id = ?").bind(text, due, repeat, goal, link, spots || null, price || null, at, t.id).run();
      if (t.kind === "gm" && at && m.setup) await DB.prepare("UPDATE members SET wake = ? WHERE id = ? AND setup = 1").bind(at, m.id).run();
      return json({ ok: true });
    }
    const open = await DB.prepare("SELECT COUNT(*) AS c FROM tasks WHERE member = ? AND result IS NULL").bind(m.id).first();
    if (open && open.c >= 300) return json({ error: "Three hundred open tasks is the limit. Finish some first." }, 409);
    const r = await DB.prepare("INSERT INTO tasks (member, text, made, due, repeat, goal, link, at, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(m.id, text, today(), due, repeat, goal, link, at, Date.now()).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  if (path === "/api/task/done" || path === "/api/plan/check") {
    // Done or not done. A routine is marked per day; a one-off task once.
    const t = await ownTask(env, m, b.id);
    if (!t) return json({ error: "That task is not there." }, 404);
    const ok = path === "/api/task/done" ? (b.done ? 1 : null) : (b.ok === true || b.ok === 1 ? 1 : (b.ok === false || b.ok === 0 ? 0 : null));
    const date = b.date || today();
    if (!isDate(date) || date > today()) return json({ error: "Pick a day that has come." }, 400);
    // A task done on a day of the thirty days counts as work shown on that day.
    const runDay = dayNumber(m.start, date);
    if (ok === 1 && m.path && runDay >= 1 && runDay <= 30) {
      await DB.prepare("INSERT INTO logs (member, day, did, num, up, ts) VALUES (?, ?, ?, NULL, 0, ?) ON CONFLICT(member, day) DO UPDATE SET did = substr(logs.did || '; ' || excluded.did, 1, 600), ts = excluded.ts")
        .bind(m.id, runDay, "Done: " + t.text, Date.now()).run();
    }
    if (t.repeat) {
      if (ok === null) await DB.prepare("DELETE FROM task_checks WHERE task = ? AND date = ?").bind(t.id, date).run();
      else await DB.prepare("INSERT INTO task_checks (task, date, ok) VALUES (?, ?, ?) ON CONFLICT(task, date) DO UPDATE SET ok = excluded.ok").bind(t.id, date, ok).run();
    } else {
      await DB.prepare("UPDATE tasks SET result = ?, done = ? WHERE id = ?").bind(ok, ok === null ? null : date, t.id).run();
    }
    return json({ ok: true });
  }
  if (path === "/api/task/delete") {
    const t = await ownTask(env, m, b.id);
    if (!t) return json({ error: "That task is not there." }, 404);
    const ops = [DB.prepare("DELETE FROM tasks WHERE id = ?").bind(t.id), DB.prepare("DELETE FROM task_checks WHERE task = ?").bind(t.id), DB.prepare("DELETE FROM task_people WHERE task = ?").bind(t.id)];
    if (t.photo) ops.push(DB.prepare("DELETE FROM photos WHERE id = ?").bind(t.photo));
    await DB.batch(ops);
    return json({ ok: true });
  }
  if (path === "/api/plan/photo/remove") {
    const t = await ownTask(env, m, b.id);
    if (!t) return json({ error: "That task is not there." }, 404);
    if (t.photo) await DB.batch([DB.prepare("UPDATE tasks SET photo = NULL WHERE id = ?").bind(t.id), DB.prepare("DELETE FROM photos WHERE id = ?").bind(t.photo)]);
    return json({ ok: true });
  }
  if (path === "/api/plan/about") {
    // The plan for your system: a few short answers, kept as they are written.
    const given = b.plan && typeof b.plan === "object" ? b.plan : {}, plan = {};
    for (const k of Object.keys(given).slice(0, 12)) {
      if (!/^[a-z]{2,20}$/.test(k)) continue;
      const v = String(given[k] || "").trim().replace(/\s+/g, " ");
      if (v.length > 200) return json({ error: "Keep each answer under 200 letters." }, 400);
      if (v) plan[k] = v;
    }
    if (!plan.line) return json({ error: "Write your plan in one line first." }, 400);
    await DB.prepare("UPDATE members SET plan = ? WHERE id = ?").bind(JSON.stringify(plan), m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/plan/routine") {
    // The daily routine: GM at your time first, then up to ten tasks with a time, every day.
    const list = Array.isArray(b.tasks) ? b.tasks : [], wake = String(b.wake || m.wake || "");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(wake)) return json({ error: "Give your GM time like 07:00." }, 400);
    const rows = [];
    for (const x of list) {
      const text = String((x && x.text) || "").trim().replace(/\s+/g, " "), at = String((x && x.at) || "");
      if (!text) continue;
      if (text.length > 140) return json({ error: "Keep each task under 140 letters." }, 400);
      if (at && !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) return json({ error: "Give each time like 09:30." }, 400);
      rows.push([text, at || null]);
    }
    if (rows.length > 10) return json({ error: "Ten daily tasks at most. Keep it doable." }, 400);
    const td = today(), now = Date.now(), all = "1,2,3,4,5,6,7", ops = [];
    const gm = await DB.prepare("SELECT id FROM tasks WHERE member = ? AND kind = 'gm'").bind(m.id).first();
    if (gm && !m.setup) ops.push(DB.prepare("UPDATE tasks SET at = ? WHERE id = ?").bind(wake, gm.id));
    else ops.push(DB.prepare("INSERT INTO tasks (member, text, made, due, repeat, at, kind, ts) VALUES (?, 'Say GM in #room-one', ?, ?, ?, ?, 'gm', ?)").bind(m.id, td, td, all, wake, now));
    for (const [text, at] of rows) ops.push(DB.prepare("INSERT INTO tasks (member, text, made, due, repeat, at, ts) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(m.id, text, td, td, all, at, now));
    // The time is set once here; after that GM time follows the first setup.
    ops.push(DB.prepare("UPDATE members SET setup = 1, wake = CASE WHEN setup = 0 THEN ? ELSE wake END WHERE id = ?").bind(wake, m.id));
    await DB.batch(ops);
    return json({ ok: true });
  }
  if (path === "/api/plan/goal") {
    const title = String(b.title || "").trim().replace(/\s+/g, " "), period = ["week", "month", "year"].includes(b.period) ? b.period : null;
    if (title.length < 1 || title.length > 100) return json({ error: "Write the goal in 1 to 100 letters." }, 400);
    if (!period) return json({ error: "Pick week, month or year." }, 400);
    const n = await DB.prepare("SELECT COUNT(*) AS c FROM goals WHERE member = ?").bind(m.id).first();
    if (n && n.c >= 100) return json({ error: "A hundred goals is the limit. Remove old ones first." }, 409);
    await DB.prepare("INSERT INTO goals (member, title, period, ts) VALUES (?, ?, ?, ?)").bind(m.id, title, period, Date.now()).run();
    return json({ ok: true });
  }
  if (path === "/api/plan/goal/done" || path === "/api/plan/goal/delete") {
    const id = Number(b.id);
    const g = Number.isInteger(id) ? await DB.prepare("SELECT id FROM goals WHERE id = ? AND member = ?").bind(id, m.id).first() : null;
    if (!g) return json({ error: "That goal is not there." }, 404);
    if (path.endsWith("delete")) await DB.batch([DB.prepare("DELETE FROM goals WHERE id = ?").bind(id), DB.prepare("UPDATE tasks SET goal = NULL WHERE goal = ? AND member = ?").bind(id, m.id)]);
    else await DB.prepare("UPDATE goals SET done = ? WHERE id = ?").bind(b.done ? 1 : 0, id).run();
    return json({ ok: true });
  }
  if (path === "/api/plan/ask" || path === "/api/plan/invite" || path === "/api/plan/answer" || path === "/api/plan/leave") {
    const id = Number(b.id);
    const t = Number.isInteger(id) ? await DB.prepare("SELECT t.* FROM tasks t JOIN members mm ON mm.id = t.member AND mm.status = 'active' WHERE t.id = ?").bind(id).first() : null;
    if (!t) return json({ error: "That task is not there." }, 404);
    const owner = t.member === m.id, taken = async () => (await DB.prepare("SELECT COUNT(*) AS c FROM task_people WHERE task = ? AND status = 'ok'").bind(id).first()).c;
    if (path === "/api/plan/ask") {
      // A member who follows the owner says: I want to do this. The owner decides.
      if (owner) return json({ error: "This is your own task." }, 400);
      if (t.result !== null || !(t.spots > 0)) return json({ error: "This task does not need people any more." }, 409);
      if (!(await follows(env, m.id, t.member))) return json({ error: "Follow this person first. Then you can say yes to their tasks." }, 403);
      if ((await taken()) >= t.spots) return json({ error: "This task has all the people it needs." }, 409);
      await DB.prepare("INSERT INTO task_people (task, member, status, ts) VALUES (?, ?, 'asked', ?) ON CONFLICT(task, member) DO NOTHING").bind(id, m.id, Date.now()).run();
      await notify(env, t.member, `task:${id}`, `${m.name} wants to do your task in Room One`, [`${m.name} wants to do this with you:`, "", `"${t.text}"`, "", `Say yes or no here: ${ORIGIN}/app#go/training`]);
      return json({ ok: true });
    }
    if (path === "/api/plan/invite") {
      if (!owner) return json({ error: "Only the owner of the task can send it." }, 403);
      const who = Number(b.member);
      if (!Number.isInteger(who) || who === m.id) return json({ error: "Pick a person." }, 400);
      if (!(await follows(env, who, m.id))) return json({ error: "You can only send a task to people who follow you." }, 403);
      await DB.prepare("INSERT INTO task_people (task, member, status, ts) VALUES (?, ?, 'invited', ?) ON CONFLICT(task, member) DO NOTHING").bind(id, who, Date.now()).run();
      await notify(env, who, `task:${id}`, `${m.name} sent you a task in Room One`, [`${m.name} asks you to do this:`, "", `"${t.text}"${t.price ? ` (€${(t.price / 100).toFixed(t.price % 100 ? 2 : 0)} each)` : ""}`, "", `See it here: ${ORIGIN}/app`]);
      return json({ ok: true });
    }
    if (path === "/api/plan/answer") {
      if (owner) {
        const who = Number(b.member), row = await DB.prepare("SELECT status FROM task_people WHERE task = ? AND member = ?").bind(id, who).first();
        if (!row || row.status !== "asked") return json({ error: "Nothing to answer." }, 404);
        if (!b.yes) { await DB.prepare("DELETE FROM task_people WHERE task = ? AND member = ?").bind(id, who).run(); return json({ ok: true }); }
        if (t.spots > 0 && (await taken()) >= t.spots) return json({ error: "This task has all the people it needs. Ask for more people first." }, 409);
        await DB.prepare("UPDATE task_people SET status = 'ok' WHERE task = ? AND member = ?").bind(id, who).run();
        return json({ ok: true });
      }
      const row = await DB.prepare("SELECT status FROM task_people WHERE task = ? AND member = ?").bind(id, m.id).first();
      if (!row || row.status !== "invited") return json({ error: "Nothing to answer." }, 404);
      if (!b.yes) { await DB.prepare("DELETE FROM task_people WHERE task = ? AND member = ?").bind(id, m.id).run(); return json({ ok: true }); }
      if (!(await follows(env, m.id, t.member))) return json({ error: "Follow this person first. Then you can say yes to their task." }, 403);
      await DB.prepare("UPDATE task_people SET status = 'ok' WHERE task = ? AND member = ?").bind(id, m.id).run();
      return json({ ok: true });
    }
    const who = owner ? Number(b.member) : m.id;
    await DB.prepare("DELETE FROM task_people WHERE task = ? AND member = ?").bind(id, who).run();
    return json({ ok: true });
  }
  if (path === "/api/money") {
    const td = today(), kind = b.kind === "in" ? "in" : (b.kind === "out" ? "out" : null);
    const note = String(b.note || "").trim().replace(/\s+/g, " "), date = b.date === undefined || b.date === "" ? td : b.date;
    const raw = String(b.amount === undefined || b.amount === null ? "" : b.amount).trim().replace(/\s/g, "").replace(",", ".");
    const cents = /^\d{1,9}(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0;
    if (!kind) return json({ error: "Choose money in or money out." }, 400);
    if (cents < 1) return json({ error: "Give an amount above zero, like 49.95." }, 400);
    if (note.length > 80) return json({ error: "Keep the note under 80 letters." }, 400);
    if (!isDate(date) || date > td || date < addDays(td, -366)) return json({ error: "Pick a date in the last year, not in the future." }, 400);
    const n = await DB.prepare("SELECT COUNT(*) AS c FROM money WHERE member = ?").bind(m.id).first();
    if (n && n.c >= 5000) return json({ error: "You reached the limit of money lines. Remove old ones first." }, 409);
    await DB.prepare("INSERT INTO money (member, date, kind, cents, note, ts) VALUES (?, ?, ?, ?, ?, ?)").bind(m.id, date, kind, cents, note || null, Date.now()).run();
    return json({ ok: true });
  }
  if (path === "/api/money/delete") {
    const id = Number(b.id);
    if (!Number.isInteger(id)) return json({ error: "Not found." }, 404);
    await DB.prepare("DELETE FROM money WHERE id = ? AND member = ?").bind(id, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/push/subscribe") {
    const ep = String(b.endpoint || "");
    if (!/^https:\/\/[^\s]{10,900}$/.test(ep)) return json({ error: "That device can't get pushes." }, 400);
    await DB.prepare("INSERT INTO push_subs (member, endpoint, created) VALUES (?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET member = excluded.member").bind(m.id, ep, Date.now()).run();
    return json({ ok: true });
  }
  if (path === "/api/push/unsubscribe") {
    await DB.prepare("DELETE FROM push_subs WHERE endpoint = ? AND member = ?").bind(String(b.endpoint || ""), m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/push/prefs") {
    await DB.prepare("UPDATE members SET push_dm = ?, push_jobs = ?, push_team = ? WHERE id = ?").bind(b.dm === false ? 0 : 1, b.jobs === false ? 0 : 1, b.team === false ? 0 : 1, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/onit") {
    // "I'm on it": you jump on a post. The writer gets a direct message right away, so the work starts now.
    const g = await DB.prepare("SELECT g.id, g.member, g.text, g.ts FROM messages g WHERE g.id = ? AND g.room = 'roomone'").bind(Number(b.id) || 0).first();
    if (!g) return json({ error: "That post is gone." }, 404);
    if (g.member === m.id) return json({ error: "That is your own post." }, 400);
    if (rank(m) < 1) return json({ error: "You can do this once you are in Room One." }, 403);
    const fresh = await DB.prepare("INSERT OR IGNORE INTO on_it (message, member, ts) VALUES (?, ?, ?)").bind(g.id, m.id, Date.now()).run();
    if (fresh.meta.changes) {
      const a = Math.min(m.id, g.member), z = Math.max(m.id, g.member), room = `dm:${a}:${z}`, said = String(g.text || "").replace(/\s+/g, " ").trim();
      const text = `I'm on it: "${said.length > 120 ? said.slice(0, 117) + "..." : said}"`;
      await DB.prepare("INSERT INTO messages (room, member, text, ts) VALUES (?, ?, ?, ?)").bind(room, m.id, text, Date.now()).run();
      await notifyDm(env, m, room, text, false);
      WAIT(logAct(env, g.member, "onit", m.id, `${m.name} is on it: "${clip(said, 80)}"`, `dm/${m.id}`));
    }
    return json({ ok: true, to: g.member });
  }
  if (path === "/api/room") {
    const room = await roomFor(env, m, b.id), text = String(b.text || "").trim();
    if (!room) return json({ error: "That room does not exist." }, 404);
    if (!room.ok) return json({ error: "This room is locked for you." }, 403);
    if (text.length < 1 || text.length > 2000) return json({ error: "Write 1 to 2000 letters." }, 400);
    if (room.id.startsWith("dm:") && await blockedBetween(env, m.id, dmOther(room.id, m.id))) return json({ error: "You can't send messages to this person." }, 403);
    const last = await DB.prepare("SELECT ts FROM messages WHERE member = ? ORDER BY id DESC LIMIT 1").bind(m.id).first();
    if (last && Date.now() - last.ts < 700) return json({ error: "Slow down a little." }, 429);
    const tag = TAGS.includes(b.tag) && !room.id.startsWith("dm:") ? b.tag : null;
    const ins = await DB.prepare("INSERT INTO messages (room, member, text, tag, ts) VALUES (?, ?, ?, ?, ?)").bind(room.id, m.id, text, tag, Date.now()).run();
    await notifyDm(env, m, room.id, text, false);
    WAIT(pushRoom(env, m, room.id, text, tag, ins.meta.last_row_id));
    return json({ ok: true, id: ins.meta.last_row_id, ...(await markGm(env, m, room.id, text)) });
  }
  if (path === "/api/cashout") {
    const iban = b.iban ? ibanOk(b.iban) : (m.payout_iban || ""), name = String(b.name || m.payout_name || "").trim().replace(/\s+/g, " ");
    if (!iban) return json({ error: b.iban ? "That IBAN is not right. Check it and try again." : "Add your IBAN first." }, 400);
    if (name.length < 2 || name.length > 80) return json({ error: "Write the name on the bank account." }, 400);
    const c = await cashOf(env, m);
    if (c.left < CASH_MIN) return json({ error: `You can take out money from €${CASH_MIN / 100}. You have €${(c.left / 100).toFixed(2)} now.` }, 409);
    const open = await DB.prepare("SELECT COUNT(*) AS n FROM cashouts WHERE member = ? AND ts > ?").bind(m.id, Date.now() - 86400000).first();
    if (open && open.n >= 3) return json({ error: "You asked three times today. Try again tomorrow." }, 429);
    await DB.batch([DB.prepare("UPDATE members SET payout_iban = ?, payout_name = ? WHERE id = ?").bind(iban, name, m.id),
      DB.prepare("INSERT INTO cashouts (member, cents, iban, name, ts) VALUES (?, ?, ?, ?, ?)").bind(m.id, c.left, iban, name, Date.now())]);
    const to = String(env.ADMIN_EMAILS || "").split(",")[0].trim();
    if (to) WAIT(sendMail(env, to, `Room One cash out: €${(c.left / 100).toFixed(2)} to ${name}`, [`${m.name} (@${m.username || m.id}) takes out €${(c.left / 100).toFixed(2)} from the affiliate job.`, "", `Name: ${name}`, `IBAN: ${iban}`, "", `Pay it by bank transfer, then press "I paid this" under Affiliate in Room One: ${ORIGIN}/app#go/affiliate`].join("\n")));
    return json({ ok: true, cents: c.left, iban: ibanMask(iban) });
  }
  if (path === "/api/avail") {
    await DB.prepare("UPDATE members SET open_work = ? WHERE id = ?").bind(b.on ? 1 : 0, m.id).run();
    return json({ ok: true, avail: !!b.on });
  }
  if (path === "/api/block") {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id === m.id) return json({ error: "Not found." }, 404);
    if (b.on === false) await DB.prepare("DELETE FROM blocks WHERE blocker = ? AND blocked = ?").bind(m.id, id).run();
    else await DB.batch([DB.prepare("INSERT OR IGNORE INTO blocks (blocker, blocked, ts) VALUES (?, ?, ?)").bind(m.id, id, Date.now()),
      DB.prepare("DELETE FROM follows WHERE (follower = ?1 AND followed = ?2) OR (follower = ?2 AND followed = ?1)").bind(m.id, id)]);
    return json({ ok: true });
  }
  if (path === "/api/report") {
    const id = Number(b.id), msg = Number(b.message) || null, why = String(b.why || "").trim().slice(0, 500);
    const t = Number.isInteger(id) ? await DB.prepare("SELECT id, name, username FROM members WHERE id = ?").bind(id).first() : null;
    if (!t || t.id === m.id) return json({ error: "Not found." }, 404);
    const n = await DB.prepare("SELECT COUNT(*) AS c FROM reports WHERE reporter = ? AND ts > ?").bind(m.id, Date.now() - 86400000).first();
    if (n && n.c >= 20) return json({ error: "You sent many reports today. Try again tomorrow." }, 429);
    await DB.prepare("INSERT INTO reports (reporter, member, message, why, ts) VALUES (?, ?, ?, ?, ?)").bind(m.id, t.id, msg, why || null, Date.now()).run();
    const said = msg ? await DB.prepare("SELECT text FROM messages WHERE id = ?").bind(msg).first() : null;
    const to = String(env.ADMIN_EMAILS || "").split(",")[0].trim();
    if (to) WAIT(sendMail(env, to, `Room One report: ${t.name}`, [`${m.name} (@${m.username || m.id}) reported ${t.name} (@${t.username || t.id}).`, "", why ? `Why: ${why}` : "No reason given.", said ? `Message: "${String(said.text || "").slice(0, 400)}"` : "", "", `${ORIGIN}/app`].join("\n")));
    return json({ ok: true });
  }
  if (path === "/api/deal") {
    const room = await roomFor(env, m, b.room);
    if (!room || !room.ok || !room.id.startsWith("dm:")) return json({ error: "Make a deal in a chat with one person." }, 400);
    const other = dmOther(room.id, m.id);
    if (await blockedBetween(env, m.id, other)) return json({ error: "You can't make a deal with this person." }, 403);
    const title = String(b.title || "").trim().replace(/\s+/g, " "), cents = Math.round(Number(b.cents) || 0), due = isDate(b.due) ? b.due : null;
    if (title.length < 3 || title.length > 140) return json({ error: "Say what gets done in 3 to 140 letters." }, 400);
    if (!(cents >= 0 && cents <= 100000000)) return json({ error: "Give a price between €0 and €1,000,000." }, 400);
    if (due && due < today()) return json({ error: "Pick a deadline from today on." }, 400);
    const iPay = b.role !== "paid", client = iPay ? m.id : other, worker = iPay ? other : m.id, now = Date.now();
    const open = await DB.prepare("SELECT COUNT(*) AS c FROM deals WHERE maker = ? AND status = 'open'").bind(m.id).first();
    if (open && open.c >= 30) return json({ error: "You have 30 open deals. Close some first." }, 409);
    const r = await DB.prepare("INSERT INTO deals (room, maker, client, worker, title, cents, due, status, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)").bind(room.id, m.id, client, worker, title, cents, due, now, now).run();
    const id = r.meta.last_row_id, money = cents ? ` for €${(cents / 100).toFixed(cents % 100 ? 2 : 0)}` : "";
    const ins = await DB.prepare("INSERT INTO messages (room, member, text, tag, ts) VALUES (?, ?, ?, 'DealCard', ?)").bind(room.id, m.id, `Deal: ${title}${money}`, now).run();
    await DB.prepare("UPDATE deals SET msg = ? WHERE id = ?").bind(ins.meta.last_row_id, id).run();
    await notifyDm(env, m, room.id, `Deal: ${title}${money}. Accept or decline it in the chat.`, false);
    WAIT(logAct(env, other, "deal", m.id, `${m.name} sent you a deal: ${clip(title, 70)}${money}`, `dm/${m.id}`));
    return json({ ok: true, id });
  }
  if (path === "/api/deal/act") {
    const d = await DB.prepare("SELECT * FROM deals WHERE id = ?").bind(Number(b.id) || 0).first();
    if (!d || (d.client !== m.id && d.worker !== m.id)) return json({ error: "That deal is not there." }, 404);
    const act = String(b.act || ""), other = d.client === m.id ? d.worker : d.client;
    const next = {
      accept: d.status === "open" && d.maker !== m.id ? "accepted" : null,
      decline: d.status === "open" && d.maker !== m.id ? "declined" : null,
      cancel: (d.status === "open" && d.maker === m.id) || d.status === "accepted" ? "cancelled" : null,
      deliver: d.status === "accepted" && d.worker === m.id ? "delivered" : null,
      redo: d.status === "delivered" && d.client === m.id ? "accepted" : null,
      done: (d.status === "delivered" || d.status === "accepted") && d.client === m.id ? "done" : null,
    }[act];
    if (!next) return json({ error: "That step is not possible now." }, 409);
    const now = Date.now();
    await DB.prepare("UPDATE deals SET status = ?, updated = ? WHERE id = ? AND status = ?").bind(next, now, d.id, d.status).run();
    const line = { accepted: act === "redo" ? "asked for changes on" : "accepted", declined: "declined", cancelled: "cancelled", delivered: "delivered", done: "confirmed it is done:" }[next];
    const text = `${line.charAt(0).toUpperCase() + line.slice(1)} ${line.endsWith(":") ? "" : "the deal: "}${d.title}`.replace(/\s+/g, " ");
    await DB.prepare("INSERT INTO messages (room, member, text, tag, ts) VALUES (?, ?, ?, 'DealUp', ?)").bind(d.room, m.id, text, now).run();
    await notifyDm(env, m, d.room, text, false);
    WAIT(logAct(env, other, next === "done" ? "dealdone" : "deal", m.id, `${m.name} ${text.charAt(0).toLowerCase() + text.slice(1)}`, `dm/${m.id}`));
    return json({ ok: true, status: next, other });
  }
  if (path === "/api/team/goal") {
    const id = Number(b.id);
    const t = Number.isInteger(id) ? await DB.prepare("SELECT 1 AS y FROM team_members WHERE team = ? AND member = ?").bind(id, m.id).first() : null;
    if (!t) return json({ error: "Only team members can set the goal." }, 403);
    const goal = String(b.goal || "").trim().replace(/\s+/g, " "), due = isDate(b.due) ? b.due : null, pct = Math.max(0, Math.min(100, Math.round(Number(b.pct) || 0)));
    if (goal.length > 140) return json({ error: "Keep the goal under 140 letters." }, 400);
    await DB.prepare("UPDATE teams SET goal = ?, goal_due = ?, goal_pct = ? WHERE id = ?").bind(goal || null, goal ? due : null, goal ? pct : 0, id).run();
    return json({ ok: true });
  }
  if (path === "/api/message/close" || path === "/api/message/edit") {
    const g = await DB.prepare("SELECT id, member, room, ts, closed FROM messages WHERE id = ?").bind(Number(b.id) || 0).first();
    if (!g || (g.member !== m.id && !m.admin)) return json({ error: "That post is not yours." }, 403);
    if (path.endsWith("close")) {
      await DB.prepare("UPDATE messages SET closed = ? WHERE id = ?").bind(b.open ? null : Date.now(), g.id).run();
      if (!b.open) {
        const on = (await DB.prepare("SELECT member FROM on_it WHERE message = ?").bind(g.id).all()).results;
        WAIT(Promise.all(on.map((o) => logAct(env, o.member, "closed", m.id, `${m.name} closed a post you were on`, "r/roomone"))));
      }
      return json({ ok: true, closed: !b.open });
    }
    const text = String(b.text || "").trim();
    if (text.length < 1 || text.length > 2000) return json({ error: "Write 1 to 2000 letters." }, 400);
    await DB.prepare("UPDATE messages SET text = ?, edited = ? WHERE id = ?").bind(text, Date.now(), g.id).run();
    return json({ ok: true });
  }
  if (path === "/api/activity/seen") {
    await DB.prepare("UPDATE members SET act_seen = ? WHERE id = ?").bind(Date.now(), m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/message/delete") {
    const id = Number(b.id);
    if (!Number.isInteger(id)) return json({ error: "Not found." }, 404);
    const msg = await DB.prepare("SELECT member, photo FROM messages WHERE id = ?").bind(id).first();
    if (!msg || (!m.admin && msg.member !== m.id)) return json({ ok: true });
    const ops = [DB.prepare("DELETE FROM messages WHERE id = ?").bind(id)];
    if (msg.photo) ops.push(DB.prepare("DELETE FROM photos WHERE id = ?").bind(msg.photo));
    await DB.batch(ops);
    return json({ ok: true });
  }
  if (path.startsWith("/api/team") && rank(m) < 1) return json({ error: "Teams open when you are in Room One." }, 403);
  if (path === "/api/team") {
    const name = String(b.name || "").trim().replace(/\s+/g, " "), about = String(b.about || "").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 40) return json({ error: "Name the team in 2 to 40 letters." }, 400);
    if (about.length > 140) return json({ error: "Keep the line about the team under 140 letters." }, 400);
    const own = await DB.prepare("SELECT COUNT(*) AS c FROM teams WHERE owner = ?").bind(m.id).first();
    if (own && own.c >= 10 && !m.admin) return json({ error: "You can start ten teams at most." }, 409);
    const r = await DB.prepare("INSERT INTO teams (name, about, open, owner, ts) VALUES (?, ?, ?, ?, ?)").bind(name, about || null, b.open === false ? 0 : 1, m.id, Date.now()).run();
    await DB.prepare("INSERT INTO team_members (team, member) VALUES (?, ?)").bind(r.meta.last_row_id, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/team/invite" || path === "/api/team/decline") {
    const id = Number(b.id);
    const t = Number.isInteger(id) ? await DB.prepare("SELECT id FROM teams WHERE id = ?").bind(id).first() : null;
    if (!t) return json({ error: "That team does not exist." }, 404);
    if (path.endsWith("decline")) {
      await DB.prepare("DELETE FROM team_invites WHERE team = ? AND member = ?").bind(id, m.id).run();
      return json({ ok: true });
    }
    const inGroup = await DB.prepare("SELECT 1 AS y FROM team_members WHERE team = ? AND member = ?").bind(id, m.id).first();
    if (!inGroup) return json({ error: "Only members of a team can invite." }, 403);
    const username = String(b.username || "").trim().toLowerCase().replace(/^@/, "");
    const who = USERNAME.test(username) ? await DB.prepare("SELECT id, email, level, verified FROM members WHERE username = ? AND status = 'active'").bind(username).first() : null;
    if (!who) return json({ error: "Nobody has that username." }, 404);
    if (who.level < 1 && !(isAdmin(env, who.email) && who.verified)) return json({ error: "That member is still in the thirty days. Invite them once they are in Room One." }, 409);
    const already = await DB.prepare("SELECT 1 AS y FROM team_members WHERE team = ? AND member = ?").bind(id, who.id).first();
    if (already) return json({ error: "That member is already in the team." }, 409);
    await DB.prepare("INSERT OR IGNORE INTO team_invites (team, member, by_member, ts) VALUES (?, ?, ?, ?)").bind(id, who.id, m.id, Date.now()).run();
    const tn = await DB.prepare("SELECT name FROM teams WHERE id = ?").bind(id).first();
    WAIT(logAct(env, who.id, "team", m.id, `${m.name} invited you to the team ${tn ? tn.name : ""}`.trim(), "go/teams"));
    return json({ ok: true });
  }
  if (path === "/api/team/join" || path === "/api/team/leave") {
    const id = Number(b.id);
    const t = Number.isInteger(id) ? await DB.prepare("SELECT id, open FROM teams WHERE id = ?").bind(id).first() : null;
    if (!t) return json({ error: "That team does not exist." }, 404);
    if (path.endsWith("join")) {
      const invited = await DB.prepare("SELECT 1 AS y FROM team_invites WHERE team = ? AND member = ?").bind(id, m.id).first();
      if (!t.open && !invited) return json({ error: "This team is invite only." }, 403);
      await DB.batch([
        DB.prepare("INSERT OR IGNORE INTO team_members (team, member) VALUES (?, ?)").bind(id, m.id),
        DB.prepare("DELETE FROM team_invites WHERE team = ? AND member = ?").bind(id, m.id),
      ]);
    } else {
      await DB.prepare("DELETE FROM team_members WHERE team = ? AND member = ?").bind(id, m.id).run();
      const left = await DB.prepare("SELECT COUNT(*) AS c FROM team_members WHERE team = ?").bind(id).first();
      if (!left || left.c === 0) {
        await DB.batch([
          DB.prepare("DELETE FROM teams WHERE id = ?").bind(id),
          DB.prepare("DELETE FROM messages WHERE room = ?").bind(`team:${id}`),
          DB.prepare("DELETE FROM photos WHERE room = ?").bind(`team:${id}`),
          DB.prepare("DELETE FROM team_invites WHERE team = ?").bind(id),
        ]);
      }
    }
    return json({ ok: true });
  }

  if (path === "/api/lesson/done") {
    const id = Number(b.id);
    const l = Number.isInteger(id) ? await DB.prepare("SELECT id FROM lessons WHERE id = ?").bind(id).first() : null;
    if (!l) return json({ error: "That lesson does not exist." }, 404);
    if (b.done) await DB.prepare("INSERT OR IGNORE INTO lesson_done (member, lesson, ts) VALUES (?, ?, ?)").bind(m.id, id, Date.now()).run();
    else await DB.prepare("DELETE FROM lesson_done WHERE member = ? AND lesson = ?").bind(m.id, id).run();
    return json({ ok: true });
  }
  if (path === "/api/account/name") {
    const name = String(b.name || "").trim().replace(/\s+/g, " ");
    const username = String(b.username || "").trim().toLowerCase().replace(/^@/, "");
    if (name.length < 2 || name.length > 40) return json({ error: "Give a name of 2 to 40 letters." }, 400);
    if (!USERNAME.test(username)) return json({ error: "Pick a username of 3 to 20 letters, numbers or _." }, 400);
    const taken = await DB.prepare("SELECT id FROM members WHERE username = ? AND id != ?").bind(username, m.id).first();
    if (taken) return json({ error: "That username is taken. Pick another." }, 409);
    await DB.prepare("UPDATE members SET name = ?, username = ? WHERE id = ?").bind(name, username, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/account/card") {
    const clean = (v, n) => String(v || "").trim().replace(/\s+/g, " ").slice(0, n);
    const builds = clean(b.builds, 60), seeking = clean(b.seeking, 80), offering = clean(b.offering, 80);
    await DB.prepare("UPDATE members SET builds = ?, seeking = ?, offering = ? WHERE id = ?").bind(builds || null, seeking || null, offering || null, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/account/profile") {
    const bio = String(b.bio || "").trim().replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n");
    if (bio.length > 300) return json({ error: "Keep your bio under 300 letters." }, 400);
    const raw = Array.isArray(b.skills) ? b.skills : String(b.skills || "").split(",");
    const skills = [...new Set(raw.map((x) => String(x).trim().replace(/\s+/g, " ")).filter(Boolean))];
    if (skills.length > 12) return json({ error: "Twelve skills at most." }, 400);
    if (skills.some((x) => x.length > 30)) return json({ error: "Keep each skill under 30 letters." }, 400);
    const socials = {}, given = b.socials && typeof b.socials === "object" ? b.socials : {};
    for (const k of Object.keys(SOCIALS)) {
      const v = String(given[k] || "").trim();
      if (!v) continue;
      const u = socialUrl(k, v);
      if (!u) return json({ error: `${SOCIALS[k].name}: ${SOCIALS[k].help}` }, 400);
      socials[k] = u;
    }
    const priv = b.private ? 1 : 0, ops = [DB.prepare("UPDATE members SET bio = ?, skills = ?, socials = ?, private = ?, notify = ? WHERE id = ?")
      .bind(bio || null, skills.length ? JSON.stringify(skills) : null, Object.keys(socials).length ? JSON.stringify(socials) : null, priv, b.notify === false ? 0 : 1, m.id)];
    // Going public lets everyone who asked in.
    if (!priv) ops.push(DB.prepare("UPDATE follows SET ok = 1 WHERE followed = ? AND ok = 0").bind(m.id));
    await DB.batch(ops);
    return json({ ok: true, socials });
  }
  if (path === "/api/account/avatar/remove") {
    if (m.avatar) await DB.batch([DB.prepare("UPDATE members SET avatar = NULL WHERE id = ?").bind(m.id), DB.prepare("DELETE FROM photos WHERE id = ?").bind(m.avatar)]);
    return json({ ok: true });
  }
  if (path === "/api/work/delete") {
    const id = Number(b.id);
    const w = Number.isInteger(id) ? await DB.prepare("SELECT photo FROM work WHERE id = ? AND member = ?").bind(id, m.id).first() : null;
    if (!w) return json({ error: "Not found." }, 404);
    const ops = [DB.prepare("DELETE FROM work WHERE id = ?").bind(id)];
    if (w.photo) ops.push(DB.prepare("DELETE FROM photos WHERE id = ?").bind(w.photo));
    await DB.batch(ops);
    return json({ ok: true });
  }
  if (path === "/api/follow") {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id === m.id) return json({ error: "You cannot follow that." }, 400);
    const t = await DB.prepare("SELECT id, private FROM members WHERE id = ? AND status = 'active'").bind(id).first();
    if (!t) return json({ error: "That member is not there." }, 404);
    if (b.on === false) {
      await DB.prepare("DELETE FROM follows WHERE follower = ? AND followed = ?").bind(m.id, id).run();
      return json({ ok: true, follow: "" });
    }
    const ok = t.private ? 0 : 1;
    await DB.prepare("INSERT INTO follows (follower, followed, ok, ts) VALUES (?, ?, ?, ?) ON CONFLICT(follower, followed) DO NOTHING").bind(m.id, id, ok, Date.now()).run();
    const now = await DB.prepare("SELECT ok FROM follows WHERE follower = ? AND followed = ?").bind(m.id, id).first();
    WAIT(logAct(env, id, "follow", m.id, now && now.ok ? `${m.name} follows you now` : `${m.name} wants to follow you`, `u/${m.username || m.id}`));
    await notify(env, id, "follow", now && now.ok ? `${m.name} follows you in Room One` : `${m.name} wants to follow you in Room One`,
      [now && now.ok ? `${m.name} accepted your card and follows you now.` : `${m.name} wants to follow you. You decide.`, "", `See their card: ${ORIGIN}/app#u/${m.username || m.id}`]);
    return json({ ok: true, follow: now && now.ok ? "ok" : "asked" });
  }
  if (path === "/api/follow/answer") {
    const id = Number(b.id);
    if (!Number.isInteger(id)) return json({ error: "Not found." }, 404);
    if (b.yes) await DB.prepare("UPDATE follows SET ok = 1 WHERE follower = ? AND followed = ?").bind(id, m.id).run();
    else await DB.prepare("DELETE FROM follows WHERE follower = ? AND followed = ?").bind(id, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/follow/remove") {
    // Remove someone who follows you.
    const id = Number(b.id);
    if (!Number.isInteger(id)) return json({ error: "Not found." }, 404);
    await DB.prepare("DELETE FROM follows WHERE follower = ? AND followed = ?").bind(id, m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/account/password") {
    const current = String(b.current || ""), next = String(b.next || "");
    if (next.length < 8 || next.length > 200) return json({ error: "Use a new password of at least 8 characters." }, 400);
    const since = Date.now() - 15 * 60000;
    const tries = await DB.prepare("SELECT COUNT(*) AS c FROM attempts WHERE email = ? AND ts > ?").bind(m.email, since).first();
    if (tries && tries.c >= 8) return json({ error: "Too many tries. Wait fifteen minutes." }, 429);
    if (!(await checkPassword(current, m.pass))) {
      await DB.prepare("INSERT INTO attempts (email, ts) VALUES (?, ?)").bind(m.email, Date.now()).run();
      return json({ error: "Your current password is wrong." }, 403);
    }
    await DB.prepare("UPDATE members SET pass = ? WHERE id = ?").bind(await hashPassword(next), m.id).run();
    return json({ ok: true });
  }
  if (path === "/api/admin/lesson" || path === "/api/admin/lesson/delete") {
    if (!m.admin) return json({ error: "Owner only." }, 403);
    const id = b.id === undefined || b.id === null ? null : Number(b.id);
    if (path.endsWith("/delete")) {
      if (!Number.isInteger(id)) return json({ error: "That lesson does not exist." }, 404);
      await DB.batch([
        DB.prepare("DELETE FROM lessons WHERE id = ?").bind(id),
        DB.prepare("DELETE FROM lesson_done WHERE lesson = ?").bind(id),
      ]);
      return json({ ok: true });
    }
    const topic = String(b.topic || ""), title = String(b.title || "").trim().replace(/\s+/g, " ");
    const body = String(b.body || "").trim(), link = String(b.link || "").trim();
    if (!TOPICS.includes(topic)) return json({ error: "Pick a topic." }, 400);
    if (title.length < 2 || title.length > 100) return json({ error: "Give a title of 2 to 100 letters." }, 400);
    if (body.length < 1 || body.length > 8000) return json({ error: "Write the lesson, up to 8000 letters." }, 400);
    if (link && !/^https:\/\/[^\s"'<>]{4,290}$/.test(link)) return json({ error: "The link must start with https://" }, 400);
    const why = String(b.why || "").trim().replace(/\s+/g, " "), goTo = TASK_GO.includes(b.go) ? b.go : "none", draft = String(b.draft || "").slice(0, 500);
    const mins = b.mins === "" || b.mins == null ? null : Number(b.mins);
    if (why.length > 160) return json({ error: "Keep the why under 160 letters." }, 400);
    if (mins !== null && !(Number.isInteger(mins) && mins >= 1 && mins <= 600)) return json({ error: "Minutes is a whole number from 1 to 600." }, 400);
    if (id === null) {
      await DB.prepare("INSERT INTO lessons (topic, title, body, link, why, go, draft, mins, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(topic, title, body, link || null, why || null, goTo, draft || null, mins, Date.now()).run();
    } else {
      if (!Number.isInteger(id)) return json({ error: "That lesson does not exist." }, 404);
      await DB.prepare("UPDATE lessons SET topic = ?, title = ?, body = ?, link = ?, why = ?, go = ?, draft = ?, mins = ? WHERE id = ?").bind(topic, title, body, link || null, why || null, goTo, draft || null, mins, id).run();
    }
    return json({ ok: true });
  }

  if (path.startsWith("/api/admin/")) {
    if (!m.admin) return json({ error: "Owner only." }, 403);
    const target = Number(b.member);
    const t = Number.isInteger(target) ? await DB.prepare("SELECT * FROM members WHERE id = ?").bind(target).first() : null;
    if (!t) return json({ error: "That member does not exist." }, 404);
    if (path === "/api/admin/payout") {
      // The owner pays by bank transfer outside the platform, then records it here. Only what is owed can be recorded.
      const e = await DB.prepare("SELECT COALESCE(SUM(commission), 0) AS c FROM referral_payments WHERE referrer = ?").bind(t.id).first();
      const pd = await DB.prepare("SELECT COALESCE(SUM(cents), 0) AS c FROM payouts WHERE referrer = ?").bind(t.id).first();
      const owed = Math.max(0, e.c - pd.c);
      if (owed < 1) return json({ error: "Nothing is owed to this member." }, 409);
      await DB.batch([DB.prepare("INSERT INTO payouts (referrer, cents, ts) VALUES (?, ?, ?)").bind(t.id, owed, Date.now()),
        DB.prepare("UPDATE cashouts SET paid = ? WHERE member = ? AND paid IS NULL").bind(Date.now(), t.id)]);
      WAIT(logAct(env, t.id, "paid", m.id, `€${(owed / 100).toFixed(2)} is sent to your bank`, "cash"));
      WAIT(notify(env, t.id, `paid:${Date.now()}`, "Your money from Room One is on its way", [`We sent €${(owed / 100).toFixed(2)} to your bank account.`, "", "It can take one or two working days to show up."]));
      return json({ ok: true, cents: owed });
    }
    if (path === "/api/admin/level") {
      const level = Number(b.level);
      if (![0, 1, 2].includes(level)) return json({ error: "Pick a level." }, 400);
      await DB.prepare("UPDATE members SET level = ? WHERE id = ?").bind(level, t.id).run();
      return json({ ok: true });
    }
    if (path === "/api/admin/reset") {
      const token = await makeToken(env, t.id, "reset", 24);
      return json({ ok: true, link: `${url.origin}/reset/${token}` });
    }
    if (path === "/api/admin/close") {
      if (t.id === m.id) return json({ error: "You cannot close your own account." }, 400);
      if (b.closed) {
        await DB.batch([
          DB.prepare("UPDATE members SET status = 'closed', free = 0 WHERE id = ?").bind(t.id),
          DB.prepare("DELETE FROM sessions WHERE member = ?").bind(t.id),
        ]);
      } else {
        await DB.prepare("UPDATE members SET status = ? WHERE id = ?").bind(subOk(t) || isAdmin(env, t.email) ? "active" : "pending", t.id).run();
      }
      return json({ ok: true });
    }
  }
  return json({ error: "Not found." }, 404);
}

/* ---------- routing ---------- */
async function route(req, env) {
  PRICE_CENTS = priceUp(env) ? 14900 : 9900; EUR = priceUp(env) ? "€149" : "€99";
  UP_LINE = priceUpSoon(env) ? ` Join before ${upDay(env)} and keep this price. From then on it is €149.` : "";
  PROMO_LINE = promoOn(env) ? `Your first month is €30 if you join before ${promoText(env)}. After that ${EUR} a month.` : "";
  const url = new URL(req.url), path = url.pathname, method = req.method;
  ORIGIN = url.origin;
  if (method !== "GET" && method !== "HEAD" && method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (method === "POST") {
    const origin = req.headers.get("Origin");
    if (origin && origin !== url.origin) return new Response("Forbidden", { status: 403 });
  }
  const m = await currentMember(req, env);
  const post = method === "POST";

  // The live count on the sales page: members who are inside right now (email confirmed, account active).
  if (path === "/api/live") {
    const c = await env.DB.prepare("SELECT COUNT(*) AS n FROM members WHERE verified = 1 AND status = 'active'").first();
    return new Response(JSON.stringify({ n: c ? c.n : 0 }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=10", ...HEADERS } });
  }
  if (path.startsWith("/api/")) {
    if (!m) return json({ error: "Log in again." }, 401);
    if (gate(m, env) !== "ok") return json({ error: "Your membership is not active." }, 402);
    return handleApi(req, env, url, m);
  }

  const refOf = async () => { const r = await findReferrer(env, url.searchParams.get("ref")); return r ? r.username : ""; };
  if (path === "/") {
    const c = await env.DB.prepare("SELECT COUNT(*) AS n FROM members WHERE verified = 1 AND status = 'active'").first();
    return html(landingPage(m, await refOf(), c ? c.n : 0, env));
  }
  const refPath = /^\/r\/([A-Za-z0-9_]{3,20})\/?$/.exec(path);
  if (refPath) {
    // Someone with an account scans a link or QR code: open that person's profile in the app.
    if (m) return redirect(`/app#u/${refPath[1].toLowerCase()}`);
    const r = await findReferrer(env, refPath[1]); return redirect(r ? `/?ref=${r.username}` : "/");
  }
  if (path === "/what") return html(whatPage(m, freeNow(env), freeUntilText(env), await refOf(), env));
  if (path === "/how") return redirect("/what");
  if (path === "/terms") return html(termsPage(m, freeNow(env), freeUntilText(env), env));
  if (path === "/privacy") return html(privacyPage(m));

  if (path === "/join") {
    if (m) return redirect("/app");
    if (post) return handleJoin(req, env, url);
    const r = await findReferrer(env, url.searchParams.get("ref"));
    return html(joinEmailPage("", r ? { ref: r.username, refName: r.name } : {}, freeUntilText(env), freeNow(env)));
  }
  if (path === "/login") {
    if (m) return redirect("/app");
    return post ? handleLogin(req, env) : html(loginPage(""));
  }
  if (path === "/logout" && post) {
    const token = cookie(req, COOKIE);
    if (token && /^[a-f0-9]{64}$/.test(token)) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(await sha256(token)).run();
    return redirect("/", { "Set-Cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
  }
  if (path === "/forgot") {
    const canMail = !!env.RESEND_API_KEY;
    if (!post) return html(forgotPage(false, canMail));
    const email = String((await req.formData()).get("email") || "").trim().toLowerCase();
    const who = await env.DB.prepare("SELECT id, name, email FROM members WHERE email = ? AND status != 'closed'").bind(email).first();
    if (who && canMail) {
      const token = await makeToken(env, who.id, "reset", 1);
      await sendMail(env, who.email, "Set a new password for Room One",
        `${who.name},\n\nOpen this link to set a new password:\n${url.origin}/reset/${token}\n\nThe link works once, for one hour. If you did not ask for this, ignore this email.\n\nRoom One`);
    }
    return html(forgotPage(true, canMail));
  }
  let x = /^\/reset\/([a-f0-9]{48})$/.exec(path);
  if (x) {
    const t = await useToken(env, x[1], "reset");
    if (!t) return html(messagePage("This link has ended", "Ask for a new reset link.", m), 410);
    if (!post) return html(resetPage(x[1], ""));
    const password = String((await req.formData()).get("password") || "");
    if (password.length < 8 || password.length > 200) return html(resetPage(x[1], "Use a password of at least 8 characters."), 400);
    await env.DB.batch([
      env.DB.prepare("UPDATE members SET pass = ? WHERE id = ?").bind(await hashPassword(password), t.member),
      env.DB.prepare("DELETE FROM tokens WHERE token = ?").bind(t.hash),
      env.DB.prepare("DELETE FROM sessions WHERE member = ?").bind(t.member),
    ]);
    return redirect("/app", { "Set-Cookie": await startSession(env, t.member) });
  }
  x = /^\/verify\/([a-f0-9]{48})$/.exec(path);
  if (x) {
    const t = await useToken(env, x[1], "verify");
    if (!t) return m && m.verified ? redirect("/app") : html(messagePage("This link has ended", "Log in and ask for a new confirmation link.", m), 410);
    const who = await env.DB.prepare("SELECT * FROM members WHERE id = ?").bind(t.member).first();
    if (who) await confirmMember(env, who);
    await env.DB.prepare("DELETE FROM tokens WHERE member = ? AND kind = 'verify'").bind(t.member).run();
    return m && m.id === t.member ? redirect("/app") : redirect("/login");
  }

  // Everything below needs a logged-in member.
  if (!m) return redirect("/login");
  if (path === "/verify/send" && post) {
    if (m.verified) return redirect("/app");
    const recent = await env.DB.prepare("SELECT COUNT(*) AS c FROM tokens WHERE member = ? AND kind = 'verify' AND expires > ?").bind(m.id, Date.now() + 47.9 * 3600000).first();
    if (recent && recent.c > 0) return html(verifyPage(m, "We just sent one. Check your inbox and your spam folder."));
    const v = await sendVerify(env, m, url.origin);
    return html(verifyPage(m, v.sent ? "Sent. Check your inbox and your spam folder." : "The email could not be sent. Try again in a minute.", env.DEV === "1" ? v.link : ""));
  }
  if (path === "/app") {
    const g = gate(m, env);
    if (g === "verify") return html(verifyPage(m, "", env.DEV === "1" ? url.searchParams.get("dev") || "" : ""));
    if (g === "pay") return html(payPage(m, "", env));
    return html(appPage(m, env));
  }
  if (path === "/pay") return handlePay(env, m, url);
  if (path === "/pay/done") return handlePaid(env, m, url);
  if (path === "/billing") return handleBilling(env, m, url);

  return html(messagePage("Nothing here", "This page does not exist.", m), 404);
}

export default {
  async fetch(req, env, ctx) {
    WAIT = (p) => { if (ctx && ctx.waitUntil) ctx.waitUntil(Promise.resolve(p).catch((e) => console.error("[later]", e))); return p; };
    try {
      return await route(req, env);
    } catch (e) {
      console.error("[room one]", e && e.stack ? e.stack : e);
      return html(messagePage("Something went wrong", "Try again in a minute."), 500);
    }
  },
};
