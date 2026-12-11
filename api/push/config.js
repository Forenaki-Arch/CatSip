"use strict";
const { vapidConfig, storageKind, sendJson } = require("../_lib/push");
module.exports = function handler(req, res) {
  if (req.method !== "GET") return sendJson(res, 405, { ok: false, error: "method-not-allowed" });
  const v = vapidConfig();
  const storage = storageKind();
  if (!v.configured || !storage) {
    return sendJson(res, 503, {
      ok: false, error: "push-not-configured",
      vapid: v.configured, storage: !!storage,
      message: "Push server non ancora configurato (env VAPID/storage mancanti)."
    });
  }
  sendJson(res, 200, { ok: true, vapidPublicKey: v.publicKey, storage });
};
