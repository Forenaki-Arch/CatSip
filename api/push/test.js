"use strict";
const P = require("../_lib/push");
module.exports = async function handler(req, res) {
  if (req.method !== "POST") return P.sendJson(res, 405, { ok: false, error: "method-not-allowed" });
  if (!P.sameOrigin(req)) return P.sendJson(res, 403, { ok: false, error: "bad-origin" });
  const store = P.store();
  if (!store) return P.notConfigured(res, "storage");
  const vapid = P.vapidConfig();
  if (!vapid.configured) return P.notConfigured(res, "vapid");
  if (P.rateLimited("test:" + P.clientKey(req), 6, 60000))
    return P.sendJson(res, 429, { ok: false, error: "rate-limited" });
  const body = await P.readBody(req);
  if (!body || !body.endpoint) return P.sendJson(res, 400, { ok: false, error: "endpoint-required" });
  let record;
  try { record = await store.get(P.recordId(String(body.endpoint).slice(0, 2048))); }
  catch (e) { return P.sendJson(res, 502, { ok: false, error: "storage-unavailable" }); }
  if (!record) return P.sendJson(res, 404, { ok: false, error: "not-registered" });
  // web-push v4 is ESM-only (named exports, no default): dynamic import.
  const webpush = await import("web-push");
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  try {
    await webpush.sendNotification(record.subscription, JSON.stringify({
      title: "CatSip 🐱💧",
      body: "Notifica push di prova riuscita! Anche ad app chiusa ci pensano i gatti 🔔",
      url: "./?src=push-test"
    }), { TTL: 600, urgency: "high" });
    P.sendJson(res, 200, { ok: true, sent: true });
  } catch (e) {
    const code = e && e.statusCode;
    if (code === 404 || code === 410) await store.remove(record.id).catch(() => {});
    P.sendJson(res, 502, { ok: false, error: "push-failed", statusCode: code || null });
  }
};
