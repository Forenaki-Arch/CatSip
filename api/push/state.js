"use strict";
const P = require("../_lib/push");
module.exports = async function handler(req, res) {
  if (req.method !== "POST") return P.sendJson(res, 405, { ok: false, error: "method-not-allowed" });
  if (!P.sameOrigin(req)) return P.sendJson(res, 403, { ok: false, error: "bad-origin" });
  const store = P.store();
  if (!store) return P.notConfigured(res, "storage");
  if (P.rateLimited("state:" + P.clientKey(req), 120, 60000))
    return P.sendJson(res, 429, { ok: false, error: "rate-limited" });
  const body = await P.readBody(req);
  if (!body || !body.endpoint) return P.sendJson(res, 400, { ok: false, error: "endpoint-required" });
  const id = P.recordId(String(body.endpoint).slice(0, 2048));
  let record;
  try { record = await store.get(id); }
  catch (e) { return P.sendJson(res, 502, { ok: false, error: "storage-unavailable" }); }
  if (!record) return P.sendJson(res, 404, { ok: false, error: "not-registered" });
  record.state = P.validateState(body.state);
  if (Number(body.lastNotifiedAt) > 0)
    // Clamp to now: a far-future timestamp would mute reminders indefinitely.
    record.lastNotifiedAt = Math.min(Date.now(),
      Math.max(record.lastNotifiedAt || 0, Number(body.lastNotifiedAt)));
  record.updatedAt = Date.now();
  try { await store.put(record); }
  catch (e) { return P.sendJson(res, 502, { ok: false, error: "storage-unavailable" }); }
  P.sendJson(res, 200, { ok: true, updated: true });
};
