/* CatSip logic tests — state/migration, catalog, reminders, OCR voting.
   Run: npm test (no network, no DOM: tiny window/localStorage stubs) */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const OCR = require("../assets/js/ocr.js");
const Input = require("../assets/js/input.js");

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ok  " + name + (extra ? " — " + extra : "")); }
  else { fail++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}
function loadScript(file, sandbox) {
  sandbox.window = sandbox;
  sandbox.console = console;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), sandbox);
  return sandbox;
}
function loadState(saved) {
  const store = {};
  if (saved !== undefined) store["catsip-v1"] = typeof saved === "string" ? saved : JSON.stringify(saved);
  const sandbox = loadScript("assets/js/state.js", {
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    }
  });
  return { S: sandbox.CatSipState, store };
}
function dateKey(d) {
  const m = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
}

/* ---- water points: creditedMl anti-farming ---- */
{
  const { S } = loadState();
  const st = S.get();
  check("fresh state defaults", st.tokens === 1 && st.day.ml === 0 && st.day.creditedMl === 0);
  let r = S.setWaterTotal(500);
  check("500 ml earns 50 pts / 5 xp", r.pointsEarned === 50 && st.points === 50 && st.xp === 5);
  S.setWaterTotal(0);
  r = S.setWaterTotal(500);
  check("lower+re-raise earns nothing", r.pointsEarned === 0 && r.creditedDelta === 0 && st.points === 50);
  r = S.setWaterTotal(700);
  check("only new ml above high-water earn", r.creditedDelta === 200 && r.pointsEarned === 20 && st.points === 70);
  const tokensBefore = st.tokens;
  r = S.setWaterTotal(2000);
  check("goal milestone grants 1 token", st.tokens === tokensBefore + 1 && r.newMilestones.includes(100));
  S.setWaterTotal(100);
  S.setWaterTotal(2000);
  check("milestone token not farmable", st.tokens === tokensBefore + 1);
  check("invalid totals rejected", !!S.setWaterTotal(-1).error && !!S.setWaterTotal(10001).error && !!S.setWaterTotal("x").error);
}
{
  // Older save without creditedMl: already-drunk ml must not pay out again.
  const today = dateKey(new Date());
  const { S } = loadState({ day: { date: today, ml: 800, milestones: [25] }, points: 80 });
  const r = S.setWaterTotal(800);
  check("legacy save creditedMl migrated", r.pointsEarned === 0 && S.get().day.creditedMl === 800);
  check("legacy save new ml still earn", S.setWaterTotal(900).pointsEarned === 10);
}
/* ---- corrupted / partial save sanitization ---- */
{
  const today = dateKey(new Date());
  const { S } = loadState({
    points: "abc", dust: -5, tokens: 2.6, xp: null,
    day: { date: today, ml: "900", milestones: "x" },
    profile: { name: 42, sex: "?", age: 999, weight: "heavy", height: 0, goal: 99999 },
    owned: { 1: 2, 2: -1, 999: 5 }, inventory: { kibble: 3, junk: "x" },
    activeCats: [1, 1, 999, 2, "1"],
    room: { hunger: 500, thirst: -3, happiness: "80", skin: "bogus" },
    partner: { linked: 1, name: "A", goal: 0, ml: -50 },
    settings: { reminders: { enabled: 1, intervalMin: 9999, startHour: 99, endHour: 99 } },
    history: { "2026-01-01": "1500", bogus: 10, "2026-01-02": -5 },
    catNames: { 1: "  Micio  ", 2: 7 }, badges: { a: 123, b: "x" },
    counters: { pulls: "3" }, lastDrinkAt: Date.now() + 86400000
  });
  const st = S.get();
  check("corrupt numbers sanitized", st.points === 0 && st.dust === 0 && st.tokens === 3 && st.xp === 0);
  check("corrupt day sanitized", st.day.ml === 900 && Array.isArray(st.day.milestones) && st.day.milestones.length === 0);
  check("corrupt profile clamped", st.profile.goal === 6000 && st.profile.age === 110 && st.profile.sex === "X");
  check("owned/inventory filtered", st.owned[1] === 2 && !st.owned[2] && !st.owned[999] && st.inventory.kibble === 3 && !st.inventory.junk);
  check("activeCats deduped/owned only", JSON.stringify(st.activeCats) === "[1]");
  check("room clamped + skin reset", st.room.hunger === 100 && st.room.thirst === 0 && st.room.skin === "default");
  check("partner/reminders clamped", st.partner.goal === 500 && st.partner.ml === 0 &&
    st.settings.reminders.intervalMin === 720 && st.settings.reminders.endHour === 24);
  check("history/names/badges filtered", st.history["2026-01-01"] === 1500 && !("bogus" in st.history) &&
    st.catNames[1] === "Micio" && !st.catNames[2] && st.badges.a === 123 && !st.badges.b);
  check("future lastDrinkAt clamped", st.lastDrinkAt <= Date.now());
  check("calcGoal survives junk", isFinite(S.calcGoal({ weight: "x", age: null })) && isFinite(S.calcGoal(null)));
}
{
  const { S } = loadState("{not json");
  check("unparseable save starts fresh", S.get().day.ml === 0 && S.get().tokens === 1);
}
/* ---- day rollover ---- */
{
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  const { S, store } = loadState({ day: { date: dateKey(yesterday), ml: 1234, creditedMl: 1234, milestones: [50] } });
  check("rollover archives yesterday", S.get().history[dateKey(yesterday)] === 1234 && S.get().day.ml === 0);
  check("rollover persisted immediately", JSON.parse(store["catsip-v1"]).day.ml === 0);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const fut = loadState({ day: { date: dateKey(tomorrow), ml: 700, milestones: [] } });
  check("future day kept (timezone travel)", fut.S.get().day.ml === 700 && !fut.S.get().history[dateKey(tomorrow)]);
}

/* ---- catalog ---- */
{
  const sandbox = loadScript("assets/js/cats.js", {});
  const D = sandbox.CatSipData;
  check("100 cats, unique ids+names", D.cats.length === 100 &&
    new Set(D.cats.map((c) => c.id)).size === 100 &&
    new Set(D.cats.map((c) => c.name)).size === 100);
  const counts = {};
  D.cats.forEach((c) => { counts[c.rarity] = (counts[c.rarity] || 0) + 1; });
  check("rarity counts 50/25/15/7/3", counts.comune === 50 && counts.raro === 25 &&
    counts.epico === 15 && counts.leggendario === 7 && counts.mitico === 3);
  check("shop ids unique, skins present", new Set(D.shop.map((i) => i.id)).size === D.shop.length &&
    D.shop.some((i) => i.id === "zen" && i.type === "skin"));
  check("catById bounds", D.catById(1).id === 1 && D.catById(100).id === 100 &&
    D.catById(0) === null && D.catById(101) === null);
}

/* ---- reminder decision logic ---- */
{
  const sandbox = loadScript("assets/js/notify.js", { navigator: { userAgent: "node" }, atob, btoa });
  const N = sandbox.CatSipNotify;
  const cfg = { enabled: true, intervalMin: 60, startHour: 8, endHour: 24, smartSkip: true };
  const at = (h, min) => new Date(2026, 11, 11, h, min || 0);
  check("endHour 24 covers late evening", N.shouldNotify(cfg, { now: at(23, 30), ml: 0, goal: 2000 }).notify === true);
  check("start==end never fires", N.shouldNotify(
    Object.assign({}, cfg, { startHour: 8, endHour: 8 }),
    { now: at(8), ml: 0, goal: 2000 }).reason === "outside-hours");
  const night = Object.assign({}, cfg, { startHour: 22, endHour: 6 });
  check("overnight window wraps", N.shouldNotify(night, { now: at(23), ml: 0, goal: 2000 }).notify &&
    N.shouldNotify(night, { now: at(5), ml: 0, goal: 2000 }).notify &&
    !N.shouldNotify(night, { now: at(12), ml: 0, goal: 2000 }).notify);
  check("goal reached skips", N.shouldNotify(cfg, { now: at(10), ml: 2000, goal: 2000 }).reason === "goal-reached");
  check("smart skip recent drink", N.shouldNotify(cfg,
    { now: at(10), ml: 0, goal: 2000, lastDrinkAt: at(9, 50).getTime() }).reason === "drank-recently");
  const future = at(10).getTime() + 7 * 86400000;
  check("far-future lastNotifiedAt does not mute forever", N.shouldNotify(cfg,
    { now: at(10), ml: 0, goal: 2000, lastNotifiedAt: future }).notify === true);
  check("far-future lastDrinkAt does not smart-skip forever", N.shouldNotify(cfg,
    { now: at(10), ml: 0, goal: 2000, lastDrinkAt: future }).notify === true);
  check("nextDelay ignores far-future timestamps",
    N.nextDelayMs(cfg, { now: at(10), lastNotifiedAt: future, lastDrinkAt: future }) === 0);
  check("pickMessage junk never renders NaN",
    !/NaN/.test(N.pickMessage("junk", 2000, 0)) && !/NaN/.test(N.pickMessage(-50, "x", 0)));
  const key = "B" + "A".repeat(86);
  check("VAPID key match detects rotation",
    N._keyMatches(N._urlB64ToUint8(key).buffer, key) === true &&
    N._keyMatches(N._urlB64ToUint8("C" + "A".repeat(86)).buffer, key) === false &&
    N._keyMatches(null, key) === false);
}

/* ---- OCR candidate voting edge cases ---- */
{
  const top = (passes) => (OCR._scoreCandidates(passes)[0] || {}).value;
  check("OCR thousand separator dot", top([{ text: "1.450", confidence: 90 }]) === 1450);
  check("OCR thousand separator space", top([{ text: "1 450", confidence: 90 }]) === 1450);
  check("OCR thousand separator comma", top([{ text: "1,450", confidence: 90 }]) === 1450);
  check("OCR lone O reads as 0", top([{ text: "O", confidence: 70 }]) === 0);
  check("OCR total beats bottle oz fragment", top([{ text: "242 32", confidence: 90 }]) === 242);
  check("OCR two 3-digit numbers not joined", top([{ text: "242 320", confidence: 90 }]) !== 242320);
  check("OCR unrealistic total rejected", OCR._scoreCandidates([{ text: "12.500", confidence: 90 }]).length === 0);
}

/* ---- WaterH bottle: MAC, selection, state migration ---- */
{
  const Bottle = require("../assets/js/bottle.js");
  check("MAC empty stays empty", Bottle.normalizeMac("") === "" &&
    Bottle.normalizeMac(null) === "" && Bottle.normalizeMac("  ") === "");
  check("MAC normalized uppercase colon", Bottle.normalizeMac("aa-bb-cc-dd-ee-ff") === "AA:BB:CC:DD:EE:FF" &&
    Bottle.normalizeMac("aabbccddeeff") === "AA:BB:CC:DD:EE:FF" &&
    Bottle.normalizeMac(" AA:bb:Cc:dD:Ee:Ff ") === "AA:BB:CC:DD:EE:FF");
  check("MAC invalid rejected", Bottle.normalizeMac("xyz") === null &&
    Bottle.normalizeMac("AA:BB:CC") === null &&
    Bottle.normalizeMac("ZZ:BB:CC:DD:EE:FF") === null &&
    Bottle.normalizeMac("AABBCCDDEEFF00") === null);
  check("WaterH name detection", Bottle.isWaterHName("WaterH Boost 32oz") &&
    Bottle.isWaterHName("Boost") && !Bottle.isWaterHName("AirPods") &&
    !Bottle.isWaterHName(""));
  const first = Bottle.pickFirstBottle([{ name: "AirPods" }, { name: "WaterH Boost" }, { name: "WaterH 2" }]);
  check("first WaterH bottle wins", first.name === "WaterH Boost");
  check("fallback first device", Bottle.pickFirstBottle([{ name: "X" }]).name === "X" &&
    Bottle.pickFirstBottle([]) === null && Bottle.pickFirstBottle(null) === null);
  const prev = { deviceId: "id-1", name: "WaterH Boost", mac: "AA:BB:CC:DD:EE:FF",
    model: "Boost 32oz", lastSeenAt: 1, battery: 72 };
  const same = Bottle.selectionFromDevice({ id: "id-1", name: "WaterH Boost" }, prev);
  check("same bottle keeps manual MAC", same.mac === "AA:BB:CC:DD:EE:FF" && same.battery === 72);
  const other = Bottle.selectionFromDevice({ id: "id-2", name: "WaterH Boost" }, prev);
  check("different bottle starts with empty MAC", other.mac === "" && other.model === "" &&
    other.battery === null && other.deviceId === "id-2");
  const fresh = Bottle.selectionFromDevice({ id: "id-9", name: "WaterH" }, null);
  check("first selection MAC empty, never invented", fresh.mac === "");
  const junk = Bottle.sanitizeSelection({ deviceId: 42, name: "x".repeat(200),
    mac: "not-a-mac", battery: 250, lastSeenAt: Date.now() + 999999 });
  check("selection sanitized", junk.mac === "" && junk.battery === 100 &&
    junk.name.length === 60 && junk.lastSeenAt <= Date.now());
  check("empty selection shape", Bottle.sanitizeSelection(undefined).mac === "" &&
    Bottle.emptySelection().deviceId === "");
}
{
  // Fresh state: bottle present and empty; old saves gain it via migration.
  const { S } = loadState();
  check("fresh bottle empty", S.get().bottle.mac === "" && S.get().bottle.deviceId === "" &&
    S.get().bottle.battery === null);
  const today = dateKey(new Date());
  const old = loadState({ day: { date: today, ml: 100, milestones: [] }, points: 10 });
  check("old save gains empty bottle", old.S.get().bottle.mac === "" &&
    old.S.get().bottle.name === "");
  const saved = loadState({ day: { date: today, ml: 0, milestones: [] },
    bottle: { deviceId: "id-1", name: "WaterH Boost", mac: "aa-bb-cc-dd-ee-ff",
      model: "Boost 32oz", battery: 14, lastSeenAt: 123 } });
  check("saved bottle kept + MAC normalized", saved.S.get().bottle.mac === "AA:BB:CC:DD:EE:FF" &&
    saved.S.get().bottle.battery === 14 && saved.S.get().bottle.deviceId === "id-1");
  const corrupt = loadState({ day: { date: today, ml: 0, milestones: [] },
    bottle: { mac: "garbage!!", battery: "x", name: 7 } });
  check("corrupt bottle repaired", corrupt.S.get().bottle.mac === "" &&
    corrupt.S.get().bottle.battery === null);
}


/* ---- assisted input: deep links / Shortcuts / share ---- */
{
  check("ml param plain", Input.parseMlValue("242") === 242);
  check("ml thousand separators", Input.parseMlValue("1.450") === 1450 &&
    Input.parseMlValue("1,450") === 1450 && Input.parseMlValue("1 450") === 1450 &&
    Input.parseMlValue("1450 ml") === 1450);
  check("ml invalid rejected", Input.parseMlValue("") === null &&
    Input.parseMlValue("-5") === null && Input.parseMlValue("10001") === null &&
    Input.parseMlValue("12.5") === null && Input.parseMlValue("abc") === null &&
    Input.parseMlValue(null) === null);
  const dl = Input.parseDeepLink("?ml=242&source=shortcut");
  check("deep link shortcut", dl.kind === "total" && dl.ml === 242 && dl.source === "shortcut");
  check("deep link source whitelist", Input.parseDeepLink("?ml=10&source=evil").source === "url");
  check("deep link invalid ml", Input.parseDeepLink("?ml=99999").kind === "invalid");
  check("deep link empty is null", Input.parseDeepLink("") === null &&
    Input.parseDeepLink("?src=notification") === null);
  check("shared image link", Input.parseDeepLink("?shared=1").kind === "shared-image");
  // iOS Extract Text on Enzo's real WaterH screenshot layout
  const ocrText = "23:32\nToday\n242\n12% of 2000 ml goal\nBottiglia\nWaterH Boost 32oz\nBattery 14%";
  const ex = Input.extractMlFromText(ocrText);
  check("extract central total, never goal/battery/clock/oz", ex.ml === 242, JSON.stringify(ex.candidates));
  check("extract zero total", Input.extractMlFromText("Today\n0\n0% of 2000 ml goal\n32oz").ml === 0);
  check("extract thousand total", Input.extractMlFromText("Today\n1.450\n72% of 2000 ml goal").ml === 1450);
  check("extract nothing", Input.extractMlFromText("nessun numero").ml === null &&
    Input.extractMlFromText("").ml === null);
  const viaText = Input.parseDeepLink("?text=" + encodeURIComponent(ocrText) + "&source=shortcut");
  check("deep link via OCR text", viaText.kind === "total" && viaText.ml === 242);
  const d = Input.confirmDecision(100, 242);
  check("confirm always required, delta computed", d.ok && d.needsConfirm && d.delta === 142 && !d.isLower);
  check("confirm lower flagged", Input.confirmDecision(500, 242).isLower === true);
  check("confirm same flagged", Input.confirmDecision(242, 242).isSame === true);
  check("confirm invalid not ok", Input.confirmDecision(0, "x").ok === false);
  // anti-farming through the real state path the confirm modal uses
  const { S } = loadState();
  S.setWaterTotal(Input.parseDeepLink("?ml=500&source=shortcut").ml);
  const pts = S.get().points;
  S.setWaterTotal(0);
  const again = S.setWaterTotal(Input.parseDeepLink("?ml=500&source=nfc").ml);
  check("deep link re-raise earns nothing", again.pointsEarned === 0 && S.get().points === pts);
}

/* ---- avatar / history / key sanitization (round 2) ---- */
{
  const today = dateKey(new Date());
  const y = new Date(); y.setDate(y.getDate() - 1);
  const tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
  const { S } = loadState({
    day: { date: today, ml: 100, milestones: [] },
    avatar: { skin: 'red"/><script>alert(1)</script>', faceShape: "evil",
      hair: "mohawk", fringe: "x", hairColor: "#AABBCC", hairHighlight: "none",
      eyes: "url(javascript:x)", eyeShape: "sparkle", lashes: "yes",
      outfit: "#7C5CFF", outfitStyle: "dress", accessory: "catears",
      bottle: 42 },
    catNames: { 1: "Micio", 999: "Nope", "__proto__": "x", abc: "y" },
    badges: { "first-sip": Date.now() + 99999999, "Bad Key!": 123 },
    inventory: { kibble: 2, "__proto__": 5, "bad key": 3 },
    history: { [dateKey(y)]: 1500, [today]: 9999, [dateKey(tmr)]: 9999,
      "2026-02-30": 500, "2026-13-01": 500 }
  });
  const st = S.get();
  check("avatar markup injection neutralized",
    st.avatar.skin === "#f2c29b" && st.avatar.eyes === "#4a3226" &&
    st.avatar.bottle === "#38e1c6" && !JSON.stringify(st.avatar).includes("<"));
  check("avatar valid choices kept, enums repaired",
    st.avatar.hair === "mohawk" && st.avatar.eyeShape === "sparkle" &&
    st.avatar.outfitStyle === "dress" && st.avatar.accessory === "catears" &&
    st.avatar.hairColor === "#aabbcc" && st.avatar.hairHighlight === "none" &&
    st.avatar.faceShape === "round" && st.avatar.fringe === "side" &&
    st.avatar.lashes === false);
  check("catNames only real cat ids", st.catNames[1] === "Micio" &&
    Object.keys(st.catNames).length === 1);
  check("badges key whitelist + future clamped",
    st.badges["first-sip"] <= Date.now() && !("Bad Key!" in st.badges));
  check("inventory proto/bad keys dropped",
    st.inventory.kibble === 2 && Object.keys(st.inventory).length === 1);
  check("history real past dates only (no today/future/impossible)",
    st.history[dateKey(y)] === 1500 && Object.keys(st.history).length === 1);
  const many = {};
  for (let i = 1; i <= 450; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    many[dateKey(d)] = 100;
  }
  const pruned = loadState({ day: { date: today, ml: 0, milestones: [] }, history: many });
  check("history pruned to 400 most recent",
    Object.keys(pruned.S.get().history).length === 400);
}


/* ---- room decay / historical goals / streaks (round 3) ---- */
{
  const today = dateKey(new Date());
  const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dateKey(d); };
  // 10 h away: hunger -20, thirst -30, happiness -10; remainder preserved.
  const t0 = Date.now() - 10 * 3600000 - 1800000;
  const { S } = loadState({
    day: { date: today, ml: 0, milestones: [] },
    room: { hunger: 70, thirst: 70, happiness: 80, skin: "default", updatedAt: t0 }
  });
  const st = S.get();
  check("room decays over time away",
    st.room.hunger === 50 && st.room.thirst === 40 && st.room.happiness === 70,
    JSON.stringify(st.room));
  check("decay keeps sub-hour remainder", st.room.updatedAt === t0 + 10 * 3600000);
  check("no decay within the hour", S.applyRoomDecay(Date.now() + 60000) === false);
  // Gentle floors after a long absence; already-low stats never raised.
  const old = loadState({
    day: { date: today, ml: 0, milestones: [] },
    room: { hunger: 90, thirst: 5, happiness: 90, skin: "default",
      updatedAt: Date.now() - 30 * 86400000 }
  }).S.get();
  check("decay floors, low stats untouched",
    old.room.hunger === 10 && old.room.thirst === 5 && old.room.happiness === 25);
  // Legacy save without updatedAt: clock starts now, no retroactive decay.
  const legacy = loadState({
    day: { date: today, ml: 0, milestones: [] },
    room: { hunger: 70, thirst: 70, happiness: 80, skin: "default" }
  }).S.get();
  check("legacy room no retroactive decay",
    legacy.room.hunger === 70 && legacy.room.updatedAt > 0);
  // Rollover archives the goal that applied that day.
  const roll = loadState({
    profile: { name: "A", sex: "X", age: 30, weight: 70, height: 175, goal: 1500 },
    day: { date: ago(1), ml: 1600, creditedMl: 1600, milestones: [100] }
  });
  check("rollover archives historical goal",
    roll.S.get().historyGoals[ago(1)] === 1500 && roll.S.goalOn(ago(1)) === 1500);
  // Past days judged by their own goal; raising today's goal keeps streak.
  const hist = {}, goals = {};
  [3, 2, 1].forEach((n) => { hist[ago(n)] = 1600; goals[ago(n)] = 1500; });
  goals[ago(9)] = 1500; // orphan goal without history entry: dropped
  const s2 = loadState({
    profile: { name: "A", sex: "X", age: 30, weight: 70, height: 175, goal: 3000 },
    day: { date: today, ml: 0, milestones: [] }, history: hist, historyGoals: goals
  }).S;
  check("streak uses historical goals, not today's",
    s2.streaks().current === 3 && s2.streaks().best === 3,
    JSON.stringify(s2.streaks()));
  check("orphan historyGoal dropped", !(ago(9) in s2.get().historyGoals));
  // Broken current streak still remembers the best run (badge edge).
  const hist2 = {}; [10, 9, 8, 7].forEach((n) => { hist2[ago(n)] = 2000; });
  const s3 = loadState({
    day: { date: today, ml: 0, milestones: [] }, history: hist2
  }).S;
  check("best streak survives a break",
    s3.streaks().current === 0 && s3.streaks().best === 4,
    JSON.stringify(s3.streaks()));
  // Gap day breaks the run; today in progress does not.
  const hist3 = {}; [4, 3, 1].forEach((n) => { hist3[ago(n)] = 2000; });
  const s4 = loadState({
    day: { date: today, ml: 500, milestones: [] }, history: hist3
  }).S;
  check("gap breaks run, today in progress keeps yesterday",
    s4.streaks().current === 1 && s4.streaks().best === 2,
    JSON.stringify(s4.streaks()));
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
