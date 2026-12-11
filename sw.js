/* CatSip service worker — offline app shell + promemoria acqua.
   Notifiche: showNotification via pagina, Periodic Background Sync
   (Chrome/Android installata) e handler push (richiede server VAPID). */
try { importScripts("assets/js/icons-data.js"); } catch (e) { self.CATSIP_ICONS = {}; }
var CACHE = "catsip-v4";
var STATE_CACHE = "catsip-state-v1"; // mirror impostazioni/progressi, mai cancellare
var STATE_KEY = "/__catsip_reminder_state__";
var ASSETS = [
  ".", "index.html", "manifest.webmanifest",
  "assets/css/app.css",
  "assets/js/cats.js", "assets/js/state.js", "assets/js/ocr.js",
  "assets/js/notify.js", "assets/js/icons-data.js", "assets/js/app.js",
  "public/icons/icon.svg", "public/brand/logo.svg"
];
function iconResponse(name) {
  var b64 = self.CATSIP_ICONS && self.CATSIP_ICONS[name];
  if (!b64) return null;
  var raw = atob(b64), bytes = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Response(bytes, { headers: { "Content-Type": "image/png",
    "Cache-Control": "public, max-age=86400" } });
}
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== STATE_CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var pathname = new URL(e.request.url).pathname;
  if (pathname === STATE_KEY) return;
  var iconMatch = pathname.match(/\/public\/icons\/([a-z0-9-]+\.png)$/);
  if (iconMatch) {
    var iconRes = iconResponse(iconMatch[1]);
    if (iconRes) { e.respondWith(iconRes); return; }
  }
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (res) {
        if (res && res.ok && new URL(e.request.url).origin === location.origin) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      }).catch(function () { return hit; });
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
  if (snap && snap.goal > 0) {
    var left = Math.max(0, snap.goal - snap.ml);
    var pct = Math.min(100, Math.round(snap.ml / snap.goal * 100));
    msg += " Sei a " + snap.ml + "/" + snap.goal + " ml (" + pct + "%), mancano " + left + " ml.";
  }
  return msg;
}
function showWaterNotification(snap, bodyOverride) {
  return self.registration.showNotification("CatSip 🐱💧", {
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
  if (cfg.lastNotifiedAt && Date.now() - cfg.lastNotifiedAt < intervalMs) return false;
  if (cfg.smartSkip && snap.lastDrinkAt &&
      Date.now() - snap.lastDrinkAt < Math.max(20, (cfg.intervalMin || 60) * 0.75) * 60000)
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
      if (data.title) title = data.title;
      if (data.body) body = data.body;
      if (data.url) url = data.url;
    }
  } catch (err) {
    try { if (e.data) body = e.data.text() || body; } catch (err2) {}
  }
  e.waitUntil(self.registration.showNotification(title, {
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
    var target = (e.notification.data && e.notification.data.url) || "./?src=notification";
    var url = addMl ? "./?add=" + addMl + "&src=notification" : target;
    if (clients.openWindow) return clients.openWindow(url);
  }));
});
