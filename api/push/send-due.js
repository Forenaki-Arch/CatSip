"use strict";
const P = require("../_lib/push");
module.exports = async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET")
    return P.sendJson(res, 405, { ok: false, error: "method-not-allowed" });
  if (!P.secretOk(req)) return P.sendJson(res, 401, { ok: false, error: "unauthorized" });
  const store = P.store();
  if (!store) return P.notConfigured(res, "storage");
  const vapid = P.vapidConfig();
  if (!vapid.configured) return P.notConfigured(res, "vapid");
  const url = new URL(req.url || "/", "http://localhost");
  const dryRun = url.searchParams.get("dryRun") === "1";
  const now = Date.now();
  const records = await store.getAll();
  const decisions = [];
  let sent = 0, pruned = 0, failed = 0;
  let webpush = null;
  if (!dryRun) {
    // web-push v4 is ESM-only (named exports, no default): dynamic import.
    webpush = await import("web-push");
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  }
  for (const record of records) {
    const d = P.dueDecision(record, now);
    decisions.push({ id: record.id, due: d.due, reason: d.reason });
    if (!d.due || dryRun) continue;
    try {
      await webpush.sendNotification(record.subscription, JSON.stringify({
        title: "CatSip 🐱💧", body: d.body, url: "./?src=push"
      }), { TTL: 3600, urgency: "normal" });
      record.lastNotifiedAt = now; record.failures = 0; record.updatedAt = now;
      await store.put(record); sent++;
    } catch (e) {
      const code = e && e.statusCode;
      if (code === 404 || code === 410) { await store.remove(record.id); pruned++; }
      else {
        failed++; record.failures = (record.failures || 0) + 1; record.updatedAt = now;
        if (record.failures >= 10) { await store.remove(record.id); pruned++; }
        else await store.put(record).catch(() => {});
      }
    }
  }
  P.sendJson(res, 200, { ok: true, dryRun, total: records.length, sent, pruned, failed, decisions });
};
