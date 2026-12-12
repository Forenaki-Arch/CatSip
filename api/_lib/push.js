/* CatSip Web Push backend — shared logic for api/push/* functions.
   Storage adapters (first configured wins):
   1) Vercel KV / Upstash Redis via REST  (KV_REST_API_URL + KV_REST_API_TOKEN,
      or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
   2) Vercel Blob private JSON document   (BLOB_READ_WRITE_TOKEN)
   3) In-memory (only when CATSIP_PUSH_MEMORY=1, for local tests)
   No storage configured -> handlers answer a clear 503, never crash. */
"use strict";
const crypto = require("crypto");

const MAX_BODY = 16384;
const KV_KEY = "catsip:push:subs";
const BLOB_PATH = "catsip/push-subscriptions.json";

/* ---------------- config ---------------- */
function vapidConfig() {
  const pub = process.env.VAPID_PUBLIC_KEY || "";
  const priv = process.env.VAPID_PRIVATE_KEY || "";
  const subject = process.env.VAPID_SUBJECT || "mailto:catsip@example.com";
  return { publicKey: pub, privateKey: priv, subject, configured: !!(pub && priv) };
}
function storageKind() {
  if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) return "kv";
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) return "kv";
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (process.env.CATSIP_PUSH_MEMORY === "1") return "memory";
  return null;
}

/* ---------------- validation / sanitization ---------------- */
function cleanString(v, max) {
  return typeof v === "string" ? v.replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, max) : "";
}
function clampNum(v, min, max, dflt) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
}
function validTimezone(tz) {
  if (typeof tz !== "string" || tz.length > 64) return "Europe/Lisbon";
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return tz; }
  catch (e) { return "Europe/Lisbon"; }
}
function validateSubscription(sub) {
  if (!sub || typeof sub !== "object") return null;
  const endpoint = cleanString(sub.endpoint, 2048);
  let url;
  try { url = new URL(endpoint); } catch (e) { return null; }
  if (url.protocol !== "https:") return null;
  const keys = sub.keys || {};
  const p256dh = cleanString(keys.p256dh, 256);
  const auth = cleanString(keys.auth, 128);
  if (!/^[A-Za-z0-9_-]+$/.test(p256dh) || p256dh.length < 80) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(auth) || auth.length < 16) return null;
  return { endpoint, keys: { p256dh, auth } };
}
function validateState(s) {
  s = s && typeof s === "object" ? s : {};
  const r = s.reminders && typeof s.reminders === "object" ? s.reminders : s;
  return {
    enabled: r.enabled !== false,
    intervalMin: clampNum(r.intervalMin, 15, 720, 60),
    startHour: clampNum(r.startHour, 0, 23, 8),
    endHour: clampNum(r.endHour, 0, 24, 22),
    smartSkip: r.smartSkip !== false,
    timezone: validTimezone(s.timezone || r.timezone),
    goal: clampNum(s.goal, 0, 10000, 2000),
    todayMl: clampNum(s.todayMl != null ? s.todayMl : s.ml, 0, 10000, 0),
    date: /^\d{4}-\d{2}-\d{2}$/.test(s.date || "") ? s.date : null,
    // Small future tolerance for clock skew only: a far-future lastDrinkAt
    // would otherwise suppress smart-skip reminders for a whole day.
    lastDrinkAt: clampNum(s.lastDrinkAt, 0, Date.now() + 5 * 60000, 0),
    name: cleanString(s.name, 40)
  };
}
function recordId(endpoint) {
  return crypto.createHash("sha256").update(endpoint).digest("hex").slice(0, 32);
}

/* ---------------- due logic (timezone aware) ---------------- */
function localParts(nowMs, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  }).formatToParts(new Date(nowMs));
  const get = (t) => parts.find((p) => p.type === t).value;
  let hour = Number(get("hour")); if (hour === 24) hour = 0;
  return {
    date: get("year") + "-" + get("month") + "-" + get("day"),
    hourFloat: hour + Number(get("minute")) / 60
  };
}
const MESSAGES = [
  "Miao! Un sorso d'acqua e le fusa ripartono 🐱💧",
  "I gatti hanno bevuto. Tocca a te! 💧",
  "Pausa idratazione: la tua borraccia ti sta guardando 👀💧",
  "Un bicchiere d'acqua = un gatto più felice 🐾",
  "Fusa in attesa… manca solo il tuo sorso 💧",
  "Haku e Yumi approvano questo promemoria 🐱🐱💧",
  "Piccolo sorso, grande streak 🔥💧",
  "La ciotola dei gatti è piena. La tua? 💧"
];
function dueDecision(record, nowMs) {
  const st = record.state || {};
  if (!st.enabled) return { due: false, reason: "disabled" };
  const local = localParts(nowMs, st.timezone || "Europe/Lisbon");
  const start = st.startHour, end = st.endHour, h = local.hourFloat;
  const inWindow = start <= end ? (h >= start && h < end) : (h >= start || h < end);
  if (!inWindow) return { due: false, reason: "outside-hours" };
  const ml = st.date && st.date !== local.date ? 0 : (st.todayMl || 0);
  if (st.goal > 0 && ml >= st.goal) return { due: false, reason: "goal-reached" };
  const intervalMs = Math.max(15, st.intervalMin || 60) * 60000;
  // Legacy/tampered far-future timestamps must not mute reminders forever.
  const sane = (ts) => {
    ts = Number(ts) || 0;
    return ts <= 0 || ts > nowMs + 5 * 60000 ? 0 : Math.min(ts, nowMs);
  };
  const lastNotified = sane(record.lastNotifiedAt), lastDrink = sane(st.lastDrinkAt);
  if (lastNotified && nowMs - lastNotified < intervalMs)
    return { due: false, reason: "too-soon" };
  if (st.smartSkip && lastDrink &&
      nowMs - lastDrink < Math.max(20, (st.intervalMin || 60) * 0.75) * 60000)
    return { due: false, reason: "drank-recently" };
  // Also respect the interval since the last drink when we have never notified:
  // first reminder of the day fires once the window opens and interval passed
  // since last drink (or immediately if no drink recorded today).
  const msg = MESSAGES[Math.abs(Math.floor(nowMs / 60000)) % MESSAGES.length];
  let body = msg;
  if (st.goal > 0) {
    const left = Math.max(0, st.goal - ml);
    const pct = Math.min(100, Math.round(ml / st.goal * 100));
    body += " Sei a " + ml + "/" + st.goal + " ml (" + pct + "%), mancano " + left + " ml.";
  }
  if (st.name) body = st.name + ", " + body.charAt(0).toLowerCase() + body.slice(1);
  return { due: true, reason: "due", body, ml };
}

/* ---------------- storage adapters ---------------- */
const memoryStore = global.__catsipPushMemory || (global.__catsipPushMemory = new Map());

async function kvCommand(cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout
      ? AbortSignal.timeout(8000) : undefined
  });
  if (!res.ok) throw new Error("kv " + res.status);
  const data = await res.json();
  return data.result;
}
const kvAdapter = {
  async getAll() {
    const flat = await kvCommand(["HGETALL", KV_KEY]);
    const out = [];
    if (Array.isArray(flat)) {
      for (let i = 1; i < flat.length; i += 2) {
        try { out.push(JSON.parse(flat[i])); } catch (e) {}
      }
    } else if (flat && typeof flat === "object") {
      Object.values(flat).forEach((v) => { try { out.push(JSON.parse(v)); } catch (e) {} });
    }
    return out;
  },
  async get(id) {
    const v = await kvCommand(["HGET", KV_KEY, id]);
    return v ? JSON.parse(v) : null;
  },
  async put(record) { await kvCommand(["HSET", KV_KEY, record.id, JSON.stringify(record)]); },
  async remove(id) { await kvCommand(["HDEL", KV_KEY, id]); }
};

async function blobReadAll() {
  const { get } = require("@vercel/blob");
  try {
    const res = await get(BLOB_PATH, { access: "private" });
    if (!res || !res.stream) return [];
    const text = await new Response(res.stream).text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    if (e && /not.?found/i.test(String(e.message || e))) return [];
    throw e;
  }
}
async function blobWriteAll(records) {
  const { put } = require("@vercel/blob");
  await put(BLOB_PATH, JSON.stringify(records), {
    access: "private", contentType: "application/json",
    addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 0
  });
}
const blobAdapter = {
  async getAll() { return blobReadAll(); },
  async get(id) { return (await blobReadAll()).find((r) => r.id === id) || null; },
  async put(record) {
    const all = await blobReadAll();
    const i = all.findIndex((r) => r.id === record.id);
    if (i >= 0) all[i] = record; else all.push(record);
    await blobWriteAll(all.slice(-500));
  },
  async remove(id) { await blobWriteAll((await blobReadAll()).filter((r) => r.id !== id)); }
};

const memoryAdapter = {
  async getAll() { return Array.from(memoryStore.values()); },
  async get(id) { return memoryStore.get(id) || null; },
  async put(record) { memoryStore.set(record.id, record); },
  async remove(id) { memoryStore.delete(id); }
};

function store() {
  const kind = storageKind();
  if (kind === "kv") return kvAdapter;
  if (kind === "blob") return blobAdapter;
  if (kind === "memory") return memoryAdapter;
  return null;
}

/* ---------------- HTTP helpers ---------------- */
function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  if (typeof req.body === "string") {
    try { return Promise.resolve(JSON.parse(req.body)); } catch (e) { return Promise.resolve(null); }
  }
  return new Promise((resolve) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
    req.on("end", () => {
      if (size > MAX_BODY) return resolve(null);
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch (e) { resolve(null); }
    });
    req.on("error", () => resolve(null));
  });
}
function sameOrigin(req) {
  const origin = req.headers && req.headers.origin;
  if (!origin) return true; // non-browser caller (cron)
  try { return new URL(origin).host === req.headers.host; } catch (e) { return false; }
}
/* tiny in-memory rate limit (per warm instance) */
const rateBuckets = global.__catsipRate || (global.__catsipRate = new Map());
function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  // Prune stale buckets so a long-lived warm instance cannot grow forever.
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) {
      if (!v.length || now - v[v.length - 1] >= windowMs) rateBuckets.delete(k);
    }
  }
  const bucket = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  bucket.push(now);
  rateBuckets.set(key, bucket);
  return bucket.length > limit;
}
function clientKey(req) {
  const fwd = (req.headers && req.headers["x-forwarded-for"]) || "";
  return String(fwd).split(",")[0].trim() || "unknown";
}
function secretOk(req) {
  const expected = process.env.CRON_SECRET || "";
  if (!expected) return false;
  const given = (req.headers && (req.headers["x-catsip-secret"] ||
    String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""))) || "";
  const a = Buffer.from(String(given)), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function notConfigured(res, what) {
  sendJson(res, 503, {
    ok: false, error: "push-not-configured",
    message: what === "storage"
      ? "Storage push non configurato: provisiona Vercel KV/Upstash o Blob e imposta le env."
      : "Chiavi VAPID non configurate sul server."
  });
}

module.exports = {
  vapidConfig, storageKind, store, validateSubscription, validateState,
  recordId, dueDecision, localParts, sendJson, readBody, sameOrigin,
  rateLimited, clientKey, secretOk, notConfigured, cleanString
};
