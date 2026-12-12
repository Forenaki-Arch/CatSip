"use strict";
const P = require("../_lib/push");
module.exports = async function handler(req, res) {
  if (!P.sameOrigin(req)) return P.sendJson(res, 403, { ok: false, error: "bad-origin" });
  const store = P.store();
  if (!store) return P.notConfigured(res, "storage");
  if (P.rateLimited("sub:" + P.clientKey(req), 30, 60000))
    return P.sendJson(res, 429, { ok: false, error: "rate-limited" });
  const body = await P.readBody(req);
  if (!body) return P.sendJson(res, 400, { ok: false, error: "bad-json" });

  if (req.method === "DELETE" || body.action === "unsubscribe") {
    const sub = P.validateSubscription(body.subscription || { endpoint: body.endpoint, keys: { p256dh: "x".repeat(88), auth: "x".repeat(22) } });
    const endpoint = body.endpoint || (body.subscription && body.subscription.endpoint);
    if (!endpoint) return P.sendJson(res, 400, { ok: false, error: "endpoint-required" });
    try { await store.remove(P.recordId(String(endpoint).slice(0, 2048))); }
    catch (e) { return P.sendJson(res, 502, { ok: false, error: "storage-unavailable" }); }
    return P.sendJson(res, 200, { ok: true, unsubscribed: true });
  }
  if (req.method !== "POST") return P.sendJson(res, 405, { ok: false, error: "method-not-allowed" });
  const sub = P.validateSubscription(body.subscription);
  if (!sub) return P.sendJson(res, 400, { ok: false, error: "invalid-subscription" });
  const id = P.recordId(sub.endpoint);
  const existing = await store.get(id).catch(() => null);
  const now = Date.now();
  const record = {
    id, subscription: sub, state: P.validateState(body.state),
    lastNotifiedAt: existing ? existing.lastNotifiedAt || 0 : 0,
    createdAt: existing ? existing.createdAt || now : now,
    updatedAt: now, failures: 0
  };
  try { await store.put(record); }
  catch (e) { return P.sendJson(res, 502, { ok: false, error: "storage-unavailable" }); }
  P.sendJson(res, 200, { ok: true, id, registered: true });
};
