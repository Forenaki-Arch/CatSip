/* CatSip service-worker simulation tests — no browser, no network.
   Loads sw.js in a vm with fake caches/clients/registration/fetch and
   fires install/activate/fetch/push/periodicsync/notificationclick/
   pushsubscriptionchange events. Run via npm test. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ok  " + name + (extra ? " — " + extra : "")); }
  else { fail++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}
const ORIGIN = "https://catsip.test";
const today = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
};

function loadSW(opts) {
  opts = opts || {};
  const handlers = {};
  const notifications = [];
  const fetches = [];
  const opened = [];
  const cacheStores = new Map(); // name -> Map(key -> Response)
  let online = opts.online !== false;

  function keyOf(req, ignoreSearch) {
    const raw = typeof req === "string" ? req : req.url;
    const u = new URL(raw, ORIGIN + "/");
    return ignoreSearch ? u.origin + u.pathname : u.href;
  }
  function makeCache(name) {
    if (!cacheStores.has(name)) cacheStores.set(name, new Map());
    const store = cacheStores.get(name);
    return {
      add: (url) => fetchMock(url).then((res) => {
        if (!res.ok) throw new Error("add " + res.status);
        store.set(keyOf(url), res);
      }),
      put: (req, res) => { store.set(keyOf(req), res); return Promise.resolve(); },
      match: (req) => Promise.resolve(store.get(keyOf(req, true)) || store.get(keyOf(req))),
      delete: (req) => Promise.resolve(store.delete(keyOf(req)) || store.delete(keyOf(req, true)))
    };
  }
  const caches = {
    open: (name) => Promise.resolve(makeCache(name)),
    keys: () => Promise.resolve(Array.from(cacheStores.keys())),
    delete: (name) => Promise.resolve(cacheStores.delete(name)),
    match: (req, o) => {
      for (const store of cacheStores.values()) {
        const hit = store.get(keyOf(req, o && o.ignoreSearch)) || store.get(keyOf(req));
        if (hit) return Promise.resolve(hit.clone ? hit.clone() : hit);
      }
      return Promise.resolve(undefined);
    }
  };
  function fetchMock(url, init) {
    const href = new URL(String(url && url.url ? url.url : url), ORIGIN + "/").href;
    fetches.push({ url: href, method: (init && init.method) || "GET",
      body: init && init.body ? JSON.parse(init.body) : null });
    if (!online) return Promise.reject(new Error("offline"));
    if (opts.failAsset && href.includes(opts.failAsset))
      return Promise.resolve(new Response("nope", { status: 404 }));
    if (href.includes("api/push/config"))
      return Promise.resolve(Response.json({ vapidPublicKey: "B" + "A".repeat(86) }));
    const res = new Response("body:" + href, { status: 200 });
    Object.defineProperty(res, "type", { value: "basic" });
    return Promise.resolve(res);
  }
  const sandbox = {
    console, URL, Response, Intl, atob, setTimeout, clearTimeout,
    location: { origin: ORIGIN, href: ORIGIN + "/sw.js" },
    caches, fetch: fetchMock,
    clients: {
      matchAll: () => Promise.resolve(opts.clients || []),
      openWindow: (url) => { opened.push(url); return Promise.resolve({}); }
    },
    registration: {
      showNotification: (title, o) => {
        if (opts.rejectActions && o.actions) return Promise.reject(new Error("actions unsupported"));
        notifications.push({ title, opts: o });
        return Promise.resolve();
      },
      pushManager: { subscribe: () => Promise.resolve(opts.newSub) }
    },
    skipWaiting: () => { sandbox._skipped = true; return Promise.resolve(); },
    addEventListener: (type, fn) => { handlers[type] = fn; }
  };
  sandbox.self = sandbox;
  sandbox.clients.claim = () => Promise.resolve();
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8"), sandbox);

  async function fire(type, event) {
    let waited = null, responded = null;
    event = event || {};
    event.waitUntil = (p) => { waited = Promise.resolve(p); };
    event.respondWith = (p) => { responded = Promise.resolve(p); };
    handlers[type](event);
    if (waited) await waited;
    return responded ? await responded : null;
  }
  return { handlers, notifications, fetches, opened, cacheStores, fire,
    setOnline: (v) => { online = v; }, sandbox,
    seedMirror: async (snap) => {
      const c = await caches.open("catsip-state-v1");
      await c.put("/__catsip_reminder_state__",
        new Response(JSON.stringify(snap), { headers: { "Content-Type": "application/json" } }));
    } };
}
const req = (url, over) => Object.assign(
  { url: ORIGIN + url, method: "GET", mode: "cors" }, over || {});
const mirror = (over) => Object.assign({
  date: today(), ml: 500, goal: 2000, lastDrinkAt: 0, name: "Enzo",
  reminders: { enabled: true, intervalMin: 60, startHour: 0, endHour: 24,
    smartSkip: true, lastNotifiedAt: 0 }
}, over || {});

(async function () {
  /* install: one broken asset must not kill the whole SW */
  {
    const sw = loadSW({ failAsset: "badge-96" });
    await sw.fire("install");
    const cached = Array.from(sw.cacheStores.values())
      .reduce((n, m) => n + m.size, 0);
    check("install survives one 404 asset", sw.sandbox._skipped === true && cached >= 14,
      cached + " assets cached");
    // activate: old caches deleted, state/share preserved
    await (await sw.sandbox.caches.open("catsip-v1")).put("/x", new Response("x"));
    await (await sw.sandbox.caches.open("catsip-share-v1")).put("/y", new Response("y"));
    await sw.seedMirror(mirror());
    await sw.fire("activate");
    const names = Array.from(sw.cacheStores.keys());
    check("activate prunes old, keeps state+share",
      !names.includes("catsip-v1") && names.includes("catsip-state-v1") &&
      names.includes("catsip-share-v1"));
  }
  /* fetch routing */
  {
    const sw = loadSW();
    await sw.fire("install");
    check("cross-origin fetch untouched",
      (await sw.fire("fetch", { request: req("", { url: "https://cdn.example.com/x.js" }) })) === null);
    check("/api/ fetch untouched (never cached)",
      (await sw.fire("fetch", { request: req("/api/push/config") })) === null);
    check("non-GET untouched",
      (await sw.fire("fetch", { request: req("/index.html", { method: "POST" }) })) === null);
    // deep-link navigation must not overwrite the cached shell
    const before = sw.cacheStores.get("catsip-v13").size;
    const res = await sw.fire("fetch", { request: req("/?ml=242&source=shortcut", { mode: "navigate" }) });
    check("deep link served, shell cache unpolluted",
      res && res.status === 200 && sw.cacheStores.get("catsip-v13").size === before);
    // offline: uncached route -> app shell; uncached asset -> 504
    sw.setOnline(false);
    const nav = await sw.fire("fetch", { request: req("/qualche-rotta", { mode: "navigate" }) });
    check("offline navigation serves app shell", nav && nav.status === 200);
    const asset = await sw.fire("fetch", { request: req("/assets/js/mai-visto.js") });
    check("offline uncached asset -> 504 (no hang)", asset && asset.status === 504);
  }
  {
    const sw = loadSW({ online: false }); // never installed: no shell cached
    const nav = await sw.fire("fetch", { request: req("/", { mode: "navigate" }) });
    const text = nav ? await nav.text() : "";
    check("offline without shell -> friendly 503", nav.status === 503 && /offline/.test(text));
  }
  /* share target guards */
  {
    const sw = loadSW();
    const share = (file) => sw.fire("fetch", { request: {
      url: ORIGIN + "/share-target", method: "POST",
      formData: () => Promise.resolve({ get: (k) => k === "screenshot" ? file : null })
    } });
    let res = await share({ size: 30 * 1024 * 1024, type: "image/png" });
    check("huge shared file rejected, no cache blow-up",
      res.status === 303 && !sw.cacheStores.has("catsip-share-v1"));
    res = await share({ size: 1000, type: "application/pdf" });
    check("non-image share rejected", res.status === 303 && !sw.cacheStores.has("catsip-share-v1"));
    res = await share(new Blob(["png"], { type: "image/png" }));
    check("normal screenshot share cached + redirect",
      res.status === 303 && sw.cacheStores.has("catsip-share-v1") &&
      /shared=1/.test(res.headers.get("location") || ""));
  }
  /* periodic sync due logic incl. far-future timestamps */
  {
    const sw = loadSW();
    await sw.seedMirror(mirror());
    await sw.fire("periodicsync", { tag: "catsip-water" });
    check("periodic sync fires when due, body has progress",
      sw.notifications.length === 1 && /500\/2000/.test(sw.notifications[0].opts.body));
    await sw.fire("periodicsync", { tag: "catsip-water" });
    check("periodic sync respects interval (mirror updated)", sw.notifications.length === 1);

    const sw2 = loadSW();
    const m = mirror(); m.reminders.lastNotifiedAt = Date.now() + 7 * 86400000;
    await sw2.seedMirror(m);
    await sw2.fire("periodicsync", { tag: "catsip-water" });
    check("far-future lastNotifiedAt does not mute forever", sw2.notifications.length === 1);

    const sw3 = loadSW();
    await sw3.seedMirror(mirror({ date: "2020-01-01" }));
    await sw3.fire("periodicsync", { tag: "catsip-water" });
    check("stale-day mirror stays silent", sw3.notifications.length === 0);

    const sw4 = loadSW();
    await sw4.seedMirror(mirror({ ml: "junk", goal: 2000 }));
    await sw4.fire("periodicsync", { tag: "catsip-water" });
    check("junk ml never renders NaN",
      sw4.notifications.length === 1 && !/NaN/.test(sw4.notifications[0].opts.body));
  }
  /* push payload sanitization + actions fallback */
  {
    const sw = loadSW({ rejectActions: true });
    await sw.fire("push", { data: { json: () => ({
      title: "T".repeat(200), body: "B".repeat(500),
      url: "https://evil.example.com/phish" }) } });
    const n = sw.notifications[0];
    check("poisoned push: capped, external url dropped, plain fallback shown",
      !!n && n.title.length === 80 && n.opts.body.length === 240 &&
      n.opts.data.url === "./?src=notification" && !n.opts.actions);
    const sw2 = loadSW();
    await sw2.fire("push", { data: { json: () => ({ url: "javascript:alert(1)" }) } });
    check("javascript: push url dropped",
      sw2.notifications[0].opts.data.url === "./?src=notification");
    await sw2.fire("push", { data: { json: () => ({ body: "ok", url: "./?src=push" }) } });
    check("legit relative push url kept", sw2.notifications[1].opts.data.url === "/?src=push");
  }
  /* notification click */
  {
    const sw = loadSW();
    await sw.fire("notificationclick", { action: "",
      notification: { close() {}, data: { url: "https://evil.example.com/" } } });
    check("click on tampered url opens CatSip, not external",
      sw.opened.length === 1 && sw.opened[0] === "./?src=notification");
    const msgs = [];
    const client = { url: ORIGIN + "/", focus: () => Promise.resolve(),
      postMessage: (m) => msgs.push(m) };
    const sw2 = loadSW({ clients: [client] });
    await sw2.fire("notificationclick", { action: "add250",
      notification: { close() {}, data: { url: "./?src=push" } } });
    check("+250 action messages the open client",
      msgs.length === 1 && msgs[0].type === "catsip-add-water" && msgs[0].ml === 250);
  }
  /* subscription rotation re-registers with mirror state */
  {
    const newSub = { endpoint: "https://push.example.com/new",
      toJSON: () => ({ endpoint: "https://push.example.com/new",
        keys: { p256dh: "B" + "A".repeat(86), auth: "A".repeat(22) } }) };
    const sw = loadSW({ newSub });
    await sw.seedMirror(mirror());
    await sw.fire("pushsubscriptionchange", {
      oldSubscription: { endpoint: "https://push.example.com/old",
        options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer } },
      newSubscription: null });
    const post = sw.fetches.find((f) => f.method === "POST");
    const del = sw.fetches.find((f) => f.method === "DELETE");
    check("rotated subscription re-registered with mirror state",
      !!post && post.body.subscription.endpoint === newSub.endpoint &&
      post.body.state.todayMl === 500 && post.body.state.enabled === true);
    check("old subscription deleted server-side",
      !!del && del.body.endpoint === "https://push.example.com/old");
  }

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
