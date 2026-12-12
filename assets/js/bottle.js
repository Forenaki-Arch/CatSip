/* CatSip — WaterH bottle detection via Web Bluetooth.
 *
 * What this does today:
 *  - "Rileva bottiglia vicina": navigator.bluetooth.requestDevice() filtered
 *    to WaterH-like names (a user tap is required by the browser; there is
 *    no silent scanning without a previous grant). The first bottle the
 *    user picks in the system chooser becomes the selected bottle.
 *  - Automatic while the app is open: if a bottle was selected before and
 *    the browser remembers the grant (getDevices()), CatSip silently
 *    watches for its advertisements and reconnects when it is nearby,
 *    on load and whenever the app returns to the foreground.
 *  - Reads only standard GATT services when present (Battery 0x180F,
 *    Device Information 0x180A) and lists discovered services.
 *
 * Honest limits:
 *  - Web Bluetooth never exposes the real MAC address: device.id is an
 *    opaque per-origin identifier. The MAC field is manual (the user can
 *    copy it from the WaterH app) and stays empty until filled in.
 *  - iOS Safari has no Web Bluetooth at all.
 *  - TODO(protocol): the WaterH sip-history protocol is proprietary and
 *    undocumented. Community reverse-engineering suggests a command that
 *    dumps sip records (timestamp, ml, temperature), but the exact
 *    service/characteristic UUIDs are NOT verified here, so no UUID is
 *    invented. When verified on the real bottle, hook it in
 *    readSipHistory() below and feed totals into CatSipState.setWaterTotal.
 */
(function (root) {
  "use strict";

  /* ---------- pure logic (unit-tested in Node) ---------- */

  /* Normalize a MAC typed by the user: accepts AA:BB:.., AA-BB-.., AABB..,
     lowercase, stray spaces. Returns "AA:BB:CC:DD:EE:FF", "" for empty
     input, or null when it is not a valid 48-bit MAC. */
  function normalizeMac(input) {
    if (input == null) return "";
    if (!String(input).trim()) return "";
    var hex = String(input).replace(/[^0-9a-fA-F]/g, "");
    if (hex.length !== 12) return null;
    return hex.toUpperCase().match(/.{2}/g).join(":");
  }

  function isWaterHName(name) {
    return /water\s*h|boost/i.test(String(name || ""));
  }

  /* The system considers the first bottle detected: prefer the first
     WaterH-like name, otherwise the first device in the list. */
  function pickFirstBottle(devices) {
    var list = Array.isArray(devices) ? devices.filter(Boolean) : [];
    for (var i = 0; i < list.length; i++)
      if (isWaterHName(list[i].name)) return list[i];
    return list[0] || null;
  }

  function emptySelection() {
    return { deviceId: "", name: "", mac: "", model: "", lastSeenAt: 0, battery: null };
  }

  /* Repair a persisted selection (older/corrupt saves, manual edits). */
  function sanitizeSelection(raw) {
    var src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    var mac = normalizeMac(src.mac);
    var battery = Number(src.battery);
    return {
      deviceId: String(src.deviceId || "").slice(0, 200),
      name: String(src.name || "").slice(0, 60),
      mac: mac || "",
      model: String(src.model || "").slice(0, 60),
      lastSeenAt: Math.max(0, Math.min(Date.now(), Number(src.lastSeenAt) || 0)),
      battery: isFinite(battery) && src.battery !== null && src.battery !== ""
        ? Math.round(Math.min(100, Math.max(0, battery))) : null
    };
  }

  /* Selection after picking a device: keep a manually typed MAC only when
     it is still the same bottle; a different bottle starts with empty MAC
     (never carry one bottle's MAC onto another, never invent one). */
  function selectionFromDevice(device, previous) {
    var prev = sanitizeSelection(previous);
    var same = !!device && !!prev.deviceId && device.id === prev.deviceId;
    return {
      deviceId: device ? String(device.id || "") : "",
      name: device ? String(device.name || "") : "",
      mac: same ? prev.mac : "",
      model: same ? prev.model : "",
      lastSeenAt: Date.now(),
      battery: same ? prev.battery : null
    };
  }

  /* ---------- browser manager ---------- */
  var hooks = null;          // {getSelection, saveSelection, onStatus, toast}
  var device = null;         // current BluetoothDevice, if any
  var status = { state: "idle", services: [], message: "" };
  var lastAutoTry = 0;
  var lastSeenSave = 0;

  function supported() {
    return typeof navigator !== "undefined" && !!navigator.bluetooth &&
      typeof navigator.bluetooth.requestDevice === "function";
  }
  function isIOS() {
    return typeof navigator !== "undefined" &&
      /iPad|iPhone|iPod/.test(navigator.userAgent || "");
  }
  function setStatus(state, message, services) {
    status = { state: state, message: message || "",
      services: services || status.services || [] };
    if (hooks && hooks.onStatus) hooks.onStatus(getStatus());
  }
  function getStatus() {
    return { state: status.state, message: status.message,
      services: status.services.slice(), supported: supported(), ios: isIOS(),
      connected: !!(device && device.gatt && device.gatt.connected) };
  }
  function selection() {
    return sanitizeSelection(hooks ? hooks.getSelection() : null);
  }
  function persist(sel) { if (hooks && hooks.saveSelection) hooks.saveSelection(sel); }

  function touchSeen() {
    var now = Date.now();
    if (now - lastSeenSave < 60000) return; // throttle localStorage writes
    lastSeenSave = now;
    var sel = selection(); sel.lastSeenAt = now; persist(sel);
  }

  function watch(deviceToWatch) {
    if (!deviceToWatch || typeof deviceToWatch.watchAdvertisements !== "function")
      return Promise.resolve(false);
    if (deviceToWatch.watchingAdvertisements) return Promise.resolve(true);
    return deviceToWatch.watchAdvertisements().then(function () { return true; },
      function () { return false; });
  }

  function onAdvertisement() {
    touchSeen();
    if (!(device && device.gatt && device.gatt.connected)) {
      setStatus("nearby", "Bottiglia vicina rilevata 🐾");
      connect(device, true);
    }
  }
  function onDisconnected() {
    setStatus("offline", "Bottiglia fuori portata o spenta");
  }
  function bindDevice(d) {
    if (!d || d.__catsipBound) return d;
    d.__catsipBound = true;
    d.addEventListener("advertisementreceived", onAdvertisement);
    d.addEventListener("gattserverdisconnected", onDisconnected);
    return d;
  }

  /* Read standard services only; proprietary sip history is a future step
     (see TODO at the top). Never throws: every step is best-effort. */
  function readStandardServices(server) {
    var found = [];
    var chain = Promise.resolve();
    if (server.getPrimaryServices) {
      chain = server.getPrimaryServices().then(function (services) {
        found = services.map(function (s) { return String(s.uuid); });
      }, function () { /* service discovery may be restricted */ });
    }
    return chain.then(function () {
      return server.getPrimaryService("battery_service")
        .then(function (svc) { return svc.getCharacteristic("battery_level"); })
        .then(function (ch) { return ch.readValue(); })
        .then(function (value) {
          var level = value.getUint8(0);
          var sel = selection(); sel.battery = level; sel.lastSeenAt = Date.now();
          persist(sel);
        });
    }).catch(function () { /* no battery service: fine */ })
    .then(function () {
      return server.getPrimaryService("device_information")
        .then(function (svc) { return svc.getCharacteristic("model_number_string"); })
        .then(function (ch) { return ch.readValue(); })
        .then(function (value) {
          var model = new TextDecoder().decode(value).trim();
          if (model) { var sel = selection(); sel.model = model.slice(0, 60); persist(sel); }
        });
    }).catch(function () { /* no device info: fine */ })
    .then(function () { return found; });
  }

  function connect(d, silent) {
    if (!d || !d.gatt) return Promise.resolve(false);
    if (d.gatt.connected) { setStatus("connected", "Bottiglia collegata 💧"); return Promise.resolve(true); }
    if (!silent) setStatus("connecting", "Collegamento alla bottiglia…");
    return d.gatt.connect().then(function (server) {
      touchSeen();
      return readStandardServices(server).then(function (services) {
        setStatus("connected", "Bottiglia collegata 💧", services);
        return true;
      });
    }).catch(function () {
      setStatus("offline", "Bottiglia non raggiungibile: è vicina e accesa?");
      return false;
    });
  }

  /* Manual detection. MUST be called from a user gesture (browser rule).
     acceptAll=true shows every nearby Bluetooth device as a fallback. */
  function detect(acceptAll) {
    if (!supported()) {
      setStatus("unsupported", isIOS()
        ? "Su iPhone il Bluetooth web non è disponibile: usa lo screenshot WaterH 📸"
        : "Bluetooth web non supportato da questo browser");
      return Promise.resolve(null);
    }
    setStatus("searching", "I gatti annusano l'aria… cerca la bottiglia 🐱");
    var options = acceptAll
      ? { acceptAllDevices: true, optionalServices: ["battery_service", "device_information"] }
      : { filters: [{ namePrefix: "WaterH" }, { namePrefix: "waterh" },
                    { namePrefix: "Boost" }],
          optionalServices: ["battery_service", "device_information"] };
    return navigator.bluetooth.requestDevice(options).then(function (picked) {
      device = bindDevice(picked);
      persist(selectionFromDevice(picked, selection()));
      setStatus("nearby", "Bottiglia rilevata: " + (picked.name || "senza nome") + " 🐾");
      watch(device);
      return connect(device, false).then(function () { return picked; });
    }).catch(function (err) {
      if (err && err.name === "NotFoundError")
        setStatus("not-found", acceptAll
          ? "Nessun dispositivo scelto"
          : "Nessuna bottiglia WaterH trovata vicino: è accesa?");
      else if (err && (err.name === "NotAllowedError" || err.name === "SecurityError"))
        setStatus("bluetooth-off", "Bluetooth spento o permesso negato: controlla le impostazioni");
      else
        setStatus("error", "Rilevamento non riuscito, riprova");
      return null;
    });
  }

  /* Automatic detection while the app is open: only possible for a bottle
     the user already selected once (browser remembers the grant). */
  function autoDetect() {
    if (!supported()) {
      setStatus("unsupported", isIOS()
        ? "Su iPhone il Bluetooth web non è disponibile: usa lo screenshot WaterH 📸"
        : "Bluetooth web non supportato da questo browser");
      return Promise.resolve(false);
    }
    var sel = selection();
    if (!sel.deviceId) { setStatus("idle", "Nessuna bottiglia selezionata"); return Promise.resolve(false); }
    var now = Date.now();
    if (now - lastAutoTry < 20000) return Promise.resolve(false);
    lastAutoTry = now;
    if (typeof navigator.bluetooth.getDevices !== "function") {
      setStatus("selected", "Bottiglia salvata: tocca Rileva per ricollegarla");
      return Promise.resolve(false);
    }
    if (navigator.bluetooth.getAvailability) {
      return navigator.bluetooth.getAvailability().then(function (available) {
        if (!available) {
          setStatus("bluetooth-off", "Bluetooth spento sul telefono");
          return false;
        }
        return reconnectKnown(sel);
      }).catch(function () { return reconnectKnown(sel); });
    }
    return reconnectKnown(sel);
  }
  function reconnectKnown(sel) {
    return navigator.bluetooth.getDevices().then(function (devices) {
      var known = devices.filter(function (d) { return d.id === sel.deviceId; })[0] ||
        pickFirstBottle(devices.filter(function (d) { return isWaterHName(d.name); }));
      if (!known) {
        setStatus("selected", "Bottiglia salvata, non ancora rilevata qui vicino");
        return false;
      }
      device = bindDevice(known);
      return watch(device).then(function () { return connect(device, true); });
    }).catch(function () {
      setStatus("selected", "Bottiglia salvata: tocca Rileva per ricollegarla");
      return false;
    });
  }

  function setMac(input) {
    var mac = normalizeMac(input);
    if (mac === null) return { error: "MAC non valido: servono 12 cifre esadecimali, es. AA:BB:CC:DD:EE:FF" };
    var sel = selection(); sel.mac = mac; persist(sel);
    return { mac: mac };
  }
  function forget() {
    if (device && device.gatt && device.gatt.connected) {
      try { device.gatt.disconnect(); } catch (e) {}
    }
    device = null;
    persist(emptySelection());
    setStatus("idle", "Nessuna bottiglia selezionata");
  }

  function init(h) {
    hooks = h || {};
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) autoDetect();
      });
    }
    autoDetect();
  }

  var api = {
    init: init, detect: detect, autoDetect: autoDetect, forget: forget,
    setMac: setMac, getStatus: getStatus, supported: supported, isIOS: isIOS,
    normalizeMac: normalizeMac, isWaterHName: isWaterHName,
    pickFirstBottle: pickFirstBottle, sanitizeSelection: sanitizeSelection,
    selectionFromDevice: selectionFromDevice, emptySelection: emptySelection
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CatSipBottle = api;
})(typeof window !== "undefined" ? window : globalThis);
