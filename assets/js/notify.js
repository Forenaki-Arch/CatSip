/* CatSip — promemoria acqua: notifiche PWA senza backend.
   Layered delivery:
   1) Service Worker showNotification (azioni +250 ml / Apri CatSip)
   2) Scheduler in-app (app aperta o tab in background) + catch-up al ritorno
   3) Periodic Background Sync (Chrome/Android, PWA installata) con mirror
      dello stato in Cache Storage letto dal service worker
   4) Web Push vero via backend Vercel (api/push/*): app chiusa, Android + iPhone */
(function () {
  "use strict";

  var MESSAGES = [
    "Miao! Un sorso d'acqua e le fusa ripartono 🐱💧",
    "I gatti hanno bevuto. Tocca a te! 💧",
    "Pausa idratazione: la tua borraccia ti sta guardando 👀💧",
    "Un bicchiere d'acqua = un gatto più felice 🐾",
    "Fusa in attesa… manca solo il tuo sorso 💧",
    "Haku e Yumi approvano questo promemoria 🐱🐱💧",
    "Piccolo sorso, grande streak 🔥💧",
    "La ciotola dei gatti è piena. La tua? 💧"
  ];

  function pickMessage(ml, goal, seed) {
    var i = Math.abs(Math.floor(seed == null ? Date.now() / 60000 : seed)) % MESSAGES.length;
    var msg = MESSAGES[i];
    ml = Number(ml); goal = Number(goal);
    if (isFinite(goal) && goal > 0 && isFinite(ml)) {
      ml = Math.min(10000, Math.max(0, Math.round(ml)));
      goal = Math.min(10000, Math.round(goal));
      var left = Math.max(0, goal - ml);
      var pct = Math.min(100, Math.round(ml / goal * 100));
      msg += " Sei a " + ml + "/" + goal + " ml (" + pct + "%), mancano " + left + " ml.";
    }
    return msg;
  }
  /* Far-future timestamps (clock jump / tampered save) must not mute
     reminders indefinitely; small clock skew is clamped to now. */
  function saneTs(ts, nowMs) {
    ts = Number(ts) || 0;
    var now = nowMs == null ? Date.now() : nowMs;
    if (ts <= 0 || ts > now + 5 * 60000) return 0;
    return Math.min(ts, now);
  }

  /* Pure decision logic (unit-testable). ctx: {now(Date|ms), ml, goal,
     lastDrinkAt, lastNotifiedAt}. Returns {notify:bool, reason:string}. */
  function shouldNotify(cfg, ctx) {
    if (!cfg || !cfg.enabled) return { notify: false, reason: "disabled" };
    var now = ctx.now instanceof Date ? ctx.now : new Date(ctx.now || Date.now());
    var h = now.getHours() + now.getMinutes() / 60;
    var start = cfg.startHour, end = cfg.endHour;
    var inWindow = start <= end ? (h >= start && h < end) : (h >= start || h < end);
    if (!inWindow) return { notify: false, reason: "outside-hours" };
    if (ctx.goal > 0 && ctx.ml >= ctx.goal) return { notify: false, reason: "goal-reached" };
    var intervalMs = Math.max(5, cfg.intervalMin || 60) * 60000;
    var lastNotified = saneTs(ctx.lastNotifiedAt, now.getTime());
    var lastDrink = saneTs(ctx.lastDrinkAt, now.getTime());
    if (lastNotified && now.getTime() - lastNotified < intervalMs)
      return { notify: false, reason: "too-soon" };
    if (cfg.smartSkip && lastDrink) {
      var skipMs = Math.max(20, (cfg.intervalMin || 60) * 0.75) * 60000;
      if (now.getTime() - lastDrink < skipMs)
        return { notify: false, reason: "drank-recently" };
    }
    return { notify: true, reason: "due" };
  }

  /* ms until the next moment a reminder could fire (for the scheduler) */
  function nextDelayMs(cfg, ctx) {
    var now = ctx.now instanceof Date ? ctx.now : new Date(ctx.now || Date.now());
    var intervalMs = Math.max(5, cfg.intervalMin || 60) * 60000;
    var lastNotified = saneTs(ctx.lastNotifiedAt, now.getTime());
    var lastDrink = saneTs(ctx.lastDrinkAt, now.getTime());
    var due = lastNotified ? lastNotified + intervalMs : now.getTime();
    if (cfg.smartSkip && lastDrink) {
      var skipUntil = lastDrink + Math.max(20, (cfg.intervalMin || 60) * 0.75) * 60000;
      if (skipUntil > due) due = skipUntil;
    }
    var delay = due - now.getTime();
    if (delay < 0) delay = 0;
    return Math.min(delay, 60000); // re-check at least every minute (hours window, goal…)
  }

  /* ---------- platform detection ---------- */
  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || "") ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function isStandalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
  }
  function permission() {
    if (!("Notification" in window)) return "unsupported";
    return Notification.permission; // granted | denied | default
  }

  /* ---------- state mirror for the service worker (Cache Storage) ---------- */
  var STATE_CACHE = "catsip-state-v1";
  var STATE_KEY = "/__catsip_reminder_state__";
  function mirrorState(snapshot) {
    if (!("caches" in window)) return Promise.resolve(false);
    return caches.open(STATE_CACHE).then(function (c) {
      return c.put(STATE_KEY, new Response(JSON.stringify(snapshot),
        { headers: { "Content-Type": "application/json" } }));
    }).then(function () { return true; }).catch(function () { return false; });
  }

  /* ---------- delivery ---------- */
  var hooks = null; // {getSnapshot(), onAddWater(ml), toast(msg), onSettingsChanged()}
  var timer = null;

  function snapshot() { return hooks && hooks.getSnapshot ? hooks.getSnapshot() : null; }

  function showReminder(test) {
    var snap = snapshot() || { ml: 0, goal: 2000 };
    var body = test
      ? "Notifica di prova riuscita! I promemoria CatSip funzionano 🐱💧"
      : pickMessage(snap.ml, snap.goal);
    var opts = {
      body: body,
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
    };
    function fallback() {
      try { new Notification("CatSip 🐱💧", { body: body, icon: opts.icon, tag: opts.tag }); return true; }
      catch (e) { return false; }
    }
    if ("serviceWorker" in navigator && navigator.serviceWorker.ready) {
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.showNotification("CatSip 🐱💧", opts).catch(function () {
          // platforms that reject actions/vibrate still get the reminder
          return reg.showNotification("CatSip 🐱💧",
            { body: body, icon: opts.icon, badge: opts.badge, tag: opts.tag, data: opts.data });
        });
      }).then(function () { return true; }).catch(function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  function checkAndNotify() {
    var snap = snapshot();
    if (!snap) return Promise.resolve(false);
    var decision = shouldNotify(snap.reminders, {
      now: new Date(), ml: snap.ml, goal: snap.goal,
      lastDrinkAt: snap.lastDrinkAt, lastNotifiedAt: snap.reminders.lastNotifiedAt
    });
    if (!decision.notify) return Promise.resolve(false);
    if (permission() !== "granted") return Promise.resolve(false);
    // push server attivo + app nascosta: ci pensa il server, niente doppioni
    if (pushActive() && document.hidden) return Promise.resolve(false);
    return showReminder(false).then(function (ok) {
      if (ok && hooks.onNotified) hooks.onNotified(Date.now());
      return ok;
    });
  }

  function schedule() {
    if (timer) { clearTimeout(timer); timer = null; }
    var snap = snapshot();
    if (!snap || !snap.reminders.enabled) return;
    var delay = nextDelayMs(snap.reminders, {
      now: new Date(), lastDrinkAt: snap.lastDrinkAt,
      lastNotifiedAt: snap.reminders.lastNotifiedAt
    });
    timer = setTimeout(function () {
      checkAndNotify().then(schedule, schedule);
    }, Math.max(1000, delay));
  }

  /* Periodic Background Sync: Chrome/Android + PWA installata.
     Il browser decide la cadenza reale (spesso ~12h, in base all'uso):
     è un bonus, non un timer garantito. */
  function registerPeriodicSync() {
    if (!("serviceWorker" in navigator)) return Promise.resolve("unsupported");
    return navigator.serviceWorker.ready.then(function (reg) {
      if (!("periodicSync" in reg)) return "unsupported";
      var snap = snapshot();
      var minInterval = Math.max(30, (snap && snap.reminders.intervalMin) || 60) * 60000;
      function doRegister() {
        return reg.periodicSync.register("catsip-water", { minInterval: minInterval })
          .then(function () { return "registered"; })
          .catch(function () { return "denied"; });
      }
      if (navigator.permissions && navigator.permissions.query) {
        return navigator.permissions.query({ name: "periodic-background-sync" })
          .then(function (st) { return st.state === "granted" ? doRegister() : "denied"; })
          .catch(function () { return doRegister(); });
      }
      return doRegister();
    }).catch(function () { return "unsupported"; });
  }
  function unregisterPeriodicSync() {
    if (!("serviceWorker" in navigator)) return Promise.resolve();
    return navigator.serviceWorker.ready.then(function (reg) {
      if ("periodicSync" in reg) return reg.periodicSync.unregister("catsip-water");
    }).catch(function () {});
  }

  /* ---------- Web Push vero (app chiusa, Android + iPhone installata) ----------
     Backend Vercel: /api/push/config|subscribe|state|test|send-due.
     Se il server non è configurato, tutto degrada ai promemoria locali. */
  var pushState = { status: "unknown", endpoint: null, lastSyncAt: 0 };
  // status: unknown|registered|not-configured|unsupported|error|unregistered
  function urlB64ToUint8(base64) {
    var pad = "=".repeat((4 - base64.length % 4) % 4);
    var raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    var arr = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    return arr;
  }
  /* Existing subscription created with an older VAPID key can never
     receive pushes signed with the new one: detect and re-subscribe. */
  function keyMatches(existingKey, vapidPublicKey) {
    if (!existingKey) return false;
    try {
      var want = urlB64ToUint8(vapidPublicKey);
      var have = new Uint8Array(existingKey);
      if (have.length !== want.length) return false;
      for (var i = 0; i < want.length; i++) if (have[i] !== want[i]) return false;
      return true;
    } catch (e) { return false; }
  }
  function pushSupported() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }
  function statePayload() {
    var snap = snapshot() || {};
    var cfg = snap.reminders || {};
    return {
      enabled: !!cfg.enabled, intervalMin: cfg.intervalMin || 60,
      startHour: cfg.startHour == null ? 8 : cfg.startHour,
      endHour: cfg.endHour == null ? 22 : cfg.endHour,
      smartSkip: cfg.smartSkip !== false,
      timezone: (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || "Europe/Lisbon",
      goal: snap.goal || 2000, todayMl: snap.ml || 0, date: snap.date || null,
      lastDrinkAt: snap.lastDrinkAt || 0, name: snap.name || ""
    };
  }
  function apiJson(path, options) {
    var opts = Object.assign({ headers: { "Content-Type": "application/json" } }, options || {});
    // A hung request must not leave subscribe/test pending forever.
    if (typeof AbortController !== "undefined" && !opts.signal) {
      var ctrl = new AbortController();
      opts.signal = ctrl.signal;
      setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 10000);
    }
    return fetch(path, opts)
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { status: res.status, data: data };
        });
      });
  }
  function subscribePush() {
    if (!pushSupported()) { pushState.status = "unsupported"; return Promise.resolve({ ok: false, reason: "unsupported" }); }
    if (permission() !== "granted") return Promise.resolve({ ok: false, reason: "no-permission" });
    return apiJson("api/push/config").then(function (cfgRes) {
      if (cfgRes.status !== 200 || !cfgRes.data.vapidPublicKey) {
        pushState.status = "not-configured";
        return { ok: false, reason: "server-not-configured" };
      }
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription().then(function (existing) {
          if (existing && keyMatches(existing.options && existing.options.applicationServerKey,
              cfgRes.data.vapidPublicKey)) return existing;
          var fresh = function () {
            return reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlB64ToUint8(cfgRes.data.vapidPublicKey)
            });
          };
          return existing ? existing.unsubscribe().then(fresh, fresh) : fresh();
        });
      }).then(function (sub) {
        pushState.endpoint = sub.endpoint;
        return apiJson("api/push/subscribe", {
          method: "POST",
          body: JSON.stringify({ subscription: sub.toJSON(), state: statePayload() })
        }).then(function (res) {
          if (res.status === 200 && res.data.ok) {
            pushState.status = "registered"; pushState.lastSyncAt = Date.now();
            return { ok: true, subscription: sub.toJSON() };
          }
          pushState.status = res.status === 503 ? "not-configured" : "error";
          return { ok: false, reason: res.data.error || ("http-" + res.status) };
        });
      });
    }).catch(function (e) {
      pushState.status = "error";
      return { ok: false, reason: String(e && e.message || e) };
    });
  }
  var syncTimer = null, syncResolve = null;
  function syncPushState() { // debounced: bevuta / impostazioni / obiettivo
    if (pushState.status !== "registered" || !pushState.endpoint) return Promise.resolve(false);
    if (syncTimer) { clearTimeout(syncTimer); if (syncResolve) syncResolve(false); }
    return new Promise(function (resolve) {
      syncResolve = resolve;
      syncTimer = setTimeout(function () {
        var snap = snapshot() || {};
        apiJson("api/push/state", {
          method: "POST",
          body: JSON.stringify({
            endpoint: pushState.endpoint, state: statePayload(),
            lastNotifiedAt: (snap.reminders && snap.reminders.lastNotifiedAt) || 0
          })
        }).then(function (res) {
          if (res.status === 404) { // server ha perso la registrazione: ri-registra
            pushState.status = "unknown";
            subscribePush().then(function (r) { resolve(!!r.ok); });
            return;
          }
          pushState.lastSyncAt = Date.now();
          resolve(res.status === 200);
        }).catch(function () { resolve(false); });
      }, 800);
    });
  }
  function unsubscribePush() {
    var endpoint = pushState.endpoint;
    pushState.status = "unregistered"; pushState.endpoint = null;
    // After a page reload pushState.endpoint is unknown, but the browser
    // subscription still exists: recover its endpoint so the server
    // record is deleted too (no orphan reminders after switching off).
    var local = Promise.resolve();
    if (pushSupported()) {
      local = navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription();
      }).then(function (sub) {
        if (sub) { if (!endpoint) endpoint = sub.endpoint; return sub.unsubscribe(); }
      }).catch(function () {});
    }
    return local.then(function () {
      if (!endpoint) return { ok: true };
      return apiJson("api/push/subscribe", {
        method: "DELETE", body: JSON.stringify({ endpoint: endpoint })
      }).catch(function () {}).then(function () { return { ok: true }; });
    });
  }
  function testPush() {
    if (pushState.status !== "registered" || !pushState.endpoint)
      return Promise.resolve({ ok: false, reason: pushState.status });
    return apiJson("api/push/test", {
      method: "POST", body: JSON.stringify({ endpoint: pushState.endpoint })
    }).then(function (res) {
      return { ok: res.status === 200 && !!res.data.ok, reason: res.data.error || null };
    }).catch(function (e) { return { ok: false, reason: String(e && e.message || e) }; });
  }
  function pushStatus() { return pushState.status; }
  function pushActive() { return pushState.status === "registered"; }

  function requestPermission() {
    if (!("Notification" in window)) return Promise.resolve("unsupported");
    if (Notification.permission !== "default") return Promise.resolve(Notification.permission);
    try {
      var p = Notification.requestPermission();
      if (p && p.then) return p.catch(function () { return permission(); });
    } catch (e) { /* Safari vecchio: callback style */
      return new Promise(function (resolve) {
        try { Notification.requestPermission(function (r) { resolve(r); }); }
        catch (err) { resolve(permission()); }
      });
    }
    return Promise.resolve(permission());
  }

  function init(h) {
    hooks = h;
    // catch-up: se un promemoria è maturato mentre eri via, avvisa al ritorno
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) { checkAndNotify().then(schedule, schedule); }
    });
    window.addEventListener("focus", function () { schedule(); });
    // Back online: flush the mirror/push state that could not sync
    // offline, and re-register push if it never completed.
    window.addEventListener("online", function () {
      refresh();
      var snap = snapshot();
      if (snap && snap.reminders && snap.reminders.enabled &&
          permission() === "granted" && pushState.status !== "registered")
        subscribePush();
    });
    // azione "+250 ml" dalla notifica quando l'app è già aperta
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", function (e) {
        if (e.data && e.data.type === "catsip-add-water" && hooks.onAddWater)
          hooks.onAddWater(Number(e.data.ml) || 250);
      });
    }
    // azione dalla notifica ad app chiusa: ?add=250&src=notification
    try {
      var q = new URLSearchParams(location.search);
      var add = Number(q.get("add"));
      if (add > 0 && add <= 2000 && hooks.onAddWater) {
        hooks.onAddWater(add);
        q.delete("add"); q.delete("src");
        var clean = location.pathname + (q.toString() ? "?" + q.toString() : "");
        history.replaceState(null, "", clean);
      }
    } catch (e) {}
    schedule();
  }

  function refresh() { // dopo cambi impostazioni / acqua bevuta
    var snap = snapshot();
    if (snap) mirrorState(snap);
    schedule();
    syncPushState();
  }

  window.CatSipNotify = {
    MESSAGES: MESSAGES, pickMessage: pickMessage,
    shouldNotify: shouldNotify, nextDelayMs: nextDelayMs,
    isIOS: isIOS, isStandalone: isStandalone, permission: permission,
    requestPermission: requestPermission, showReminder: showReminder,
    checkAndNotify: checkAndNotify, schedule: schedule, refresh: refresh,
    mirrorState: mirrorState, registerPeriodicSync: registerPeriodicSync,
    unregisterPeriodicSync: unregisterPeriodicSync, subscribePush: subscribePush,
    unsubscribePush: unsubscribePush, syncPushState: syncPushState,
    testPush: testPush, pushStatus: pushStatus, pushActive: pushActive, pushSupported: pushSupported,
    init: init, STATE_CACHE: STATE_CACHE, STATE_KEY: STATE_KEY,
    _saneTs: saneTs, _keyMatches: keyMatches, _urlB64ToUint8: urlB64ToUint8
  };
})();
