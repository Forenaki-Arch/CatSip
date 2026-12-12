/* CatSip service worker — offline app shell + promemoria acqua.
   Notifiche: showNotification via pagina, Periodic Background Sync
   (Chrome/Android installata) e handler push (richiede server VAPID). */
var CACHE = "catsip-v13";
var STATE_CACHE = "catsip-state-v1"; // mirror impostazioni/progressi, mai cancellare
var STATE_KEY = "/__catsip_reminder_state__";
var ASSETS = [
  ".", "index.html", "manifest.webmanifest",
  "assets/css/app.css",
  "assets/js/cats.js", "assets/js/state.js", "assets/js/ocr.js",
  "assets/js/notify.js", "assets/js/bottle.js", "assets/js/input.js",
  "assets/js/app.js",
  "public/icons/icon.svg", "public/brand/logo.svg",
  "public/icons/icon-192.png", "public/icons/icon-512.png",
  "public/icons/apple-touch-icon.png", "public/icons/badge-96.png"
];
self.addEventListener("install", function (e) {
  // Precache asset-by-asset: one missing/renamed file must not fail the
  // whole install (that would kill offline mode AND notifications).
  // Anything missed is runtime-cached on first successful fetch.
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(ASSETS.map(function (a) { return c.add(a).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== STATE_CACHE && k !== "catsip-share-v1"; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var reqUrl = new URL(e.request.url);
  // Web Share Target (Android/Chrome): screenshot condiviso -> cache -> OCR.
  // iOS Safari non supporta share_target: CatSip non appare nel menu condividi.
  if (e.request.method === "POST" && /\/share-target$/.test(reqUrl.pathname)) {
    e.respondWith(e.request.formData().then(function (form) {
      var file = form.get("screenshot");
      // A huge or non-image share must not blow up Cache Storage.
      if (file && file.size && (file.size > 20 * 1024 * 1024 ||
          (file.type && file.type.indexOf("image/") !== 0))) file = null;
      var text = [form.get("text"), form.get("title")].filter(Boolean).join("\n");
      var dest = "./?shared=1";
      if (!file || !file.size) {
        dest = text ? "./?text=" + encodeURIComponent(text) + "&source=share" : "./";
        return Response.redirect(new URL(dest, e.request.url), 303);
      }
      return caches.open("catsip-share-v1").then(function (c) {
        return c.put("/__catsip_shared_image__",
          new Response(file, { headers: { "Content-Type": file.type || "image/png" } }));
      }).then(function () {
        return Response.redirect(new URL(dest, e.request.url), 303);
      });
    }).catch(function () {
      return Response.redirect(new URL("./", e.request.url), 303);
    }));
    return;
  }
  if (e.request.method !== "GET") return;
  var req = new URL(e.request.url);
  if (req.origin !== location.origin) return; // cross-origin: browser default
  if (req.pathname === STATE_KEY) return;
  // Never cache API answers (e.g. /api/push/config): stale VAPID/storage
  // state would break push registration until the cache happened to refresh.
  if (req.pathname.indexOf("/api/") > -1) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (res) {
        // Cache only clean same-origin 200s without a query string:
        // deep links (?ml=, ?add=, ?src=) must not overwrite the shell.
        if (res && res.status === 200 && !req.search && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); }).catch(function () {});
        }
        return res;
      }).catch(function () {
        if (hit) return hit;
        // Offline navigation to an uncached route: serve the app shell
        // instead of the browser error page.
        if (e.request.mode === "navigate") {
          return caches.match("index.html").then(function (shell) {
            return shell || new Response(
              "<!doctype html><meta charset=utf-8><title>CatSip</title>" +
              "<body style='font-family:system-ui;background:#17122b;color:#fff;" +
              "display:grid;place-items:center;height:100vh;margin:0'>" +
              "<p>🐱 CatSip è offline: riprova quando torna la connessione.</p>",
              { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
          });
        }
        return new Response("", { status: 504, statusText: "Offline" });
      });
      return hit || net;
    })
  );
});

/* ---------- notifiche promemoria ---------- */
var MESSAGES = [
  "Miao! Un sorso d'acqua e le fusa ripartono 🐱💧",
  "I gatti hanno bevuto. Tocca a te! 💧",
  "Pausa idratazione: la tua borraccia ti sta guardando 👀💧",
  "Un bicchiere d'acqua = un gatto più felice 🐾",
  "Fusa in attesa… manca solo il tuo sorso 💧",
  "Piccolo sorso, grande streak 🔥💧"
];
function reminderBody(snap) {
  var msg = MESSAGES[Math.abs(Math.floor(Date.now() / 60000)) % MESSAGES.length];
  var goal = snap ? Number(snap.goal) : 0;
  var ml = snap ? Number(snap.ml) : 0;
  if (isFinite(goal) && goal > 0 && isFinite(ml)) {
    ml = Math.min(10000, Math.max(0, Math.round(ml)));
    goal = Math.min(10000, Math.round(goal));
    var left = Math.max(0, goal - ml);
    var pct = Math.min(100, Math.round(ml / goal * 100));
    msg += " Sei a " + ml + "/" + goal + " ml (" + pct + "%), mancano " + left + " ml.";
  }
  return msg;
}
/* Only same-origin paths may be opened from a notification: a poisoned
   push payload must not send the tap to an external/javascript: URL. */
function safeNotifUrl(url) {
  try {
    var u = new URL(String(url || "./?src=notification"), location.href);
    if (u.origin !== location.origin) return "./?src=notification";
    return u.pathname + u.search + u.hash;
  } catch (e) { return "./?src=notification"; }
}
function showNotif(title, opts) {
  // Some platforms reject actions/vibrate: retry plain rather than
  // dropping the reminder entirely.
  return self.registration.showNotification(title, opts).catch(function () {
    var plain = { body: opts.body, icon: opts.icon, badge: opts.badge,
      tag: opts.tag, data: opts.data };
    return self.registration.showNotification(title, plain);
  });
}
function showWaterNotification(snap, bodyOverride) {
  return showNotif("CatSip 🐱💧", {
    body: bodyOverride || reminderBody(snap),
    icon: "public/icons/icon-192.png",
    badge: "public/icons/badge-96.png",
    tag: "catsip-water",
    renotify: true,
    vibrate: [120, 60, 120],
    data: { url: "./?src=notification" },
    actions: [
      { action: "add250", title: "+250 ml 💧" },
      { action: "open", title: "Apri CatSip" }
    ]
  });
}
function readMirror() {
  return caches.open(STATE_CACHE).then(function (c) { return c.match(STATE_KEY); })
    .then(function (res) { return res ? res.json() : null; })
    .catch(function () { return null; });
}
function writeMirror(snap) {
  return caches.open(STATE_CACHE).then(function (c) {
    return c.put(STATE_KEY, new Response(JSON.stringify(snap),
      { headers: { "Content-Type": "application/json" } }));
  }).catch(function () {});
}
function saneTs(ts) {
  ts = Number(ts) || 0;
  if (ts <= 0) return 0;
  if (ts > Date.now() + 5 * 60000) return 0;
  return Math.min(ts, Date.now());
}
/* stessa logica di assets/js/notify.js shouldNotify() */
function dueNow(snap) {
  if (!snap || !snap.reminders || !snap.reminders.enabled) return false;
  var cfg = snap.reminders, now = new Date();
  // mirror di un giorno diverso: i ml non sono più validi, non disturbare
  var mm = now.getMonth() + 1, dd = now.getDate();
  var today = now.getFullYear() + "-" + (mm < 10 ? "0" : "") + mm + "-" + (dd < 10 ? "0" : "") + dd;
  if (snap.date && snap.date !== today) return false;
  var h = now.getHours() + now.getMinutes() / 60;
  var inWindow = cfg.startHour <= cfg.endHour
    ? (h >= cfg.startHour && h < cfg.endHour)
    : (h >= cfg.startHour || h < cfg.endHour);
  if (!inWindow) return false;
  if (snap.goal > 0 && snap.ml >= snap.goal) return false;
  var intervalMs = Math.max(5, cfg.intervalMin || 60) * 60000;
  // Far-future timestamps (clock jump / tampered mirror) must not mute
  // reminders indefinitely: ignore anything beyond small clock skew.
  var lastNotified = saneTs(cfg.lastNotifiedAt), lastDrink = saneTs(snap.lastDrinkAt);
  if (lastNotified && Date.now() - lastNotified < intervalMs) return false;
  if (cfg.smartSkip && lastDrink &&
      Date.now() - lastDrink < Math.max(20, (cfg.intervalMin || 60) * 0.75) * 60000)
    return false;
  return true;
}
self.addEventListener("periodicsync", function (e) {
  if (e.tag !== "catsip-water") return;
  e.waitUntil(readMirror().then(function (snap) {
    if (!dueNow(snap)) return;
    snap.reminders.lastNotifiedAt = Date.now();
    return writeMirror(snap).then(function () { return showWaterNotification(snap); });
  }));
});
/* Web Push vero (server Vercel + VAPID): payload JSON {title,body,url} */
self.addEventListener("push", function (e) {
  var title = "CatSip 🐱💧", body = "È ora di un sorso d'acqua 💧", url = "./?src=push";
  try {
    if (e.data) {
      var data = e.data.json();
      if (typeof data.title === "string" && data.title) title = data.title.slice(0, 80);
      if (typeof data.body === "string" && data.body) body = data.body.slice(0, 240);
      if (data.url) url = safeNotifUrl(data.url);
    }
  } catch (err) {
    try { if (e.data) body = String(e.data.text() || body).slice(0, 240); } catch (err2) {}
  }
  e.waitUntil(showNotif(title, {
    body: body,
    icon: "public/icons/icon-192.png",
    badge: "public/icons/badge-96.png",
    tag: "catsip-water",
    renotify: true,
    vibrate: [120, 60, 120],
    data: { url: url },
    actions: [
      { action: "add250", title: "+250 ml 💧" },
      { action: "open", title: "Apri CatSip" }
    ]
  }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var addMl = e.action === "add250" ? 250 : 0;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var client = list[i];
      if (new URL(client.url).origin === location.origin && "focus" in client) {
        if (addMl) client.postMessage({ type: "catsip-add-water", ml: addMl });
        return client.focus();
      }
    }
    var target = safeNotifUrl(e.notification.data && e.notification.data.url);
    var url = addMl ? "./?add=" + addMl + "&src=notification" : target;
    if (clients.openWindow) return clients.openWindow(url);
  }));
});

/* Browser rotated/expired the subscription: re-subscribe with the same
   application server key and re-register, or closed-app reminders would
   silently stop until the next manual toggle. State comes from the mirror. */
self.addEventListener("pushsubscriptionchange", function (e) {
  var oldSub = e.oldSubscription;
  var key = oldSub && oldSub.options && oldSub.options.applicationServerKey;
  e.waitUntil((async function () {
    try {
      if (!key && !e.newSubscription) {
        // No old key to reuse: fetch the current VAPID public key.
        var cfgRes = await fetch(new URL("api/push/config", location.href));
        var cfgData = await cfgRes.json().catch(function () { return {}; });
        if (cfgData.vapidPublicKey) {
          var b64 = cfgData.vapidPublicKey.replace(/-/g, "+").replace(/_/g, "/");
          b64 += "=".repeat((4 - b64.length % 4) % 4);
          var raw = atob(b64), arr = new Uint8Array(raw.length);
          for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
          key = arr;
        }
      }
      var sub = e.newSubscription || await self.registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: key || undefined
      });
      var snap = await readMirror();
      var cfg = (snap && snap.reminders) || {};
      var state = {
        enabled: cfg.enabled !== false, intervalMin: cfg.intervalMin || 60,
        startHour: cfg.startHour == null ? 8 : cfg.startHour,
        endHour: cfg.endHour == null ? 22 : cfg.endHour,
        smartSkip: cfg.smartSkip !== false,
        timezone: (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || "Europe/Lisbon",
        goal: (snap && snap.goal) || 2000, todayMl: (snap && snap.ml) || 0,
        date: (snap && snap.date) || null,
        lastDrinkAt: (snap && snap.lastDrinkAt) || 0,
        name: (snap && snap.name) || ""
      };
      await fetch(new URL("api/push/subscribe", location.href), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), state: state })
      });
      if (oldSub && oldSub.endpoint && oldSub.endpoint !== sub.endpoint) {
        await fetch(new URL("api/push/subscribe", location.href), {
          method: "DELETE", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: oldSub.endpoint })
        }).catch(function () {});
      }
    } catch (err) { /* next app open re-registers via subscribePush() */ }
  })());
});
