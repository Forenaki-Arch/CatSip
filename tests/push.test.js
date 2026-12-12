/* CatSip push backend tests — run: npm test (no network, in-memory store) */
"use strict";
process.env.CATSIP_PUSH_MEMORY = "1";
process.env.CRON_SECRET = "test-secret";
// web-push v4 is ESM-only: dynamic import inside the async runner below
// (require() only happens to work on newer Node, not on Vercel's runtime).
let keys = null;
process.env.VAPID_SUBJECT = "mailto:test@example.com";

const P = require("../api/_lib/push");
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log("  ok  " + name); }
  else { fail++; console.log("FAIL  " + name); }
}
function mockRes() {
  return { statusCode: 0, headers: {}, body: "",
    setHeader(k, v) { this.headers[k] = v; },
    end(b) { this.body = b || ""; },
    json() { return JSON.parse(this.body); } };
}
function mockReq(method, url, body, headers) {
  return { method, url, body, headers: Object.assign({ host: "catsip.test" }, headers || {}),
    on() {} };
}
const sub = {
  endpoint: "https://push.example.com/sub/abc123",
  keys: { p256dh: "B" + "A".repeat(86), auth: "A".repeat(22) }
};
const baseState = {
  enabled: true, intervalMin: 60, startHour: 8, endHour: 22, smartSkip: true,
  timezone: "Europe/Lisbon", goal: 2000, todayMl: 500, date: null,
  lastDrinkAt: 0, name: "Enzo"
};
// 2026-12-11 10:00 Europe/Lisbon (WET, UTC+0 in winter)
const T10 = Date.UTC(2026, 11, 11, 10, 0);
const T23 = Date.UTC(2026, 11, 11, 23, 30);
const T07 = Date.UTC(2026, 11, 11, 7, 0);

(async function () {
  const webpush = await import("web-push");
  keys = webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  /* due logic */
  const rec = (state, lastNotifiedAt) => ({ id: "x", subscription: sub, state, lastNotifiedAt: lastNotifiedAt || 0 });
  const st = (over) => P.validateState(Object.assign({}, baseState, { date: "2026-12-11" }, over || {}));
  check("due in window", P.dueDecision(rec(st()), T10).due === true);
  check("night skip", P.dueDecision(rec(st()), T23).reason === "outside-hours");
  check("early skip", P.dueDecision(rec(st()), T07).reason === "outside-hours");
  check("goal reached skip", P.dueDecision(rec(st({ todayMl: 2000 })), T10).reason === "goal-reached");
  check("disabled skip", P.dueDecision(rec(st({ enabled: false })), T10).reason === "disabled");
  check("too-soon after notify", P.dueDecision(rec(st(), T10 - 30 * 60000), T10).reason === "too-soon");
  check("due after interval", P.dueDecision(rec(st(), T10 - 61 * 60000), T10).due === true);
  check("smart skip recent drink", P.dueDecision(rec(st({ lastDrinkAt: T10 - 10 * 60000 })), T10).reason === "drank-recently");
  check("stale date resets ml", P.dueDecision(rec(st({ date: "2026-12-10", todayMl: 2000 })), T10).due === true);
  // timezone: 10:00 UTC = 05:00 New York -> outside window
  check("timezone respected", P.dueDecision(rec(st({ timezone: "America/New_York" })), T10).reason === "outside-hours");
  check("body has progress+name", /Enzo,/.test(P.dueDecision(rec(st()), T10).body) &&
    /500\/2000/.test(P.dueDecision(rec(st()), T10).body));
  check("invalid subscription rejected", P.validateSubscription({ endpoint: "http://x", keys: {} }) === null);
  check("state clamped", P.validateState({ intervalMin: 99999, goal: -5 }).intervalMin === 720);
  check("far-future lastNotifiedAt does not mute forever",
    P.dueDecision(rec(st(), T10 + 7 * 86400000), T10).due === true);
  check("far-future lastDrinkAt does not smart-skip forever",
    P.dueDecision(rec(st({ lastDrinkAt: T10 + 7 * 86400000 })), T10).due === true);

  /* handlers with in-memory store */
  const config = require("../api/push/config");
  const subscribe = require("../api/push/subscribe");
  const state = require("../api/push/state");
  const sendDue = require("../api/push/send-due");
  const test = require("../api/push/test");

  let res = mockRes();
  config(mockReq("GET", "/api/push/config"), res);
  check("config 200 + key", res.statusCode === 200 && res.json().vapidPublicKey === keys.publicKey);

  res = mockRes();
  await subscribe(mockReq("POST", "/api/push/subscribe",
    { subscription: sub, state: Object.assign({}, baseState, { date: "2026-12-11" }) }), res);
  check("subscribe 200", res.statusCode === 200 && res.json().registered === true);

  res = mockRes();
  await subscribe(mockReq("POST", "/api/push/subscribe", { subscription: { endpoint: "nope" } }), res);
  check("subscribe invalid 400", res.statusCode === 400);

  res = mockRes();
  await state(mockReq("POST", "/api/push/state",
    { endpoint: sub.endpoint, state: Object.assign({}, baseState, { todayMl: 900, date: "2026-12-11" }) }), res);
  check("state update 200", res.statusCode === 200);

  res = mockRes();
  await state(mockReq("POST", "/api/push/state", { endpoint: "https://push.example.com/unknown", state: baseState }), res);
  check("state unknown 404", res.statusCode === 404);

  res = mockRes();
  await sendDue(mockReq("POST", "/api/push/send-due?dryRun=1"), res);
  check("send-due unauthorized 401", res.statusCode === 401);

  res = mockRes();
  await sendDue(mockReq("POST", "/api/push/send-due?dryRun=1", null,
    { "x-catsip-secret": "test-secret" }), res);
  const dry = res.json();
  check("send-due dryRun decisions", res.statusCode === 200 && dry.dryRun === true &&
    dry.total === 1 && dry.decisions.length === 1 && dry.sent === 0);

  res = mockRes();
  await test(mockReq("POST", "/api/push/test", { endpoint: "https://push.example.com/unknown" }), res);
  check("test unknown 404", res.statusCode === 404);

  res = mockRes();
  await subscribe(mockReq("DELETE", "/api/push/subscribe", { endpoint: sub.endpoint }), res);
  check("unsubscribe 200", res.statusCode === 200 && res.json().unsubscribed === true);

  /* unconfigured storage -> clear 503 */
  delete process.env.CATSIP_PUSH_MEMORY;
  res = mockRes();
  config(mockReq("GET", "/api/push/config"), res);
  check("config 503 without storage", res.statusCode === 503 && res.json().error === "push-not-configured");

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
