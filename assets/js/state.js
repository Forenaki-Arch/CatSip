/* CatSip — state, persistence (localStorage), hydration/points logic */
(function () {
  "use strict";
  var KEY = "catsip-v1";
  function today() { var d = new Date(), m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day; }
  function defaults() {
    return {
      profile: null, // {name,sex,age,weight,height,goal}
      // creditedMl: highest total already rewarded today (anti re-raise farming)
      day: { date: today(), ml: 0, creditedMl: 0, milestones: [] },
      points: 0, dust: 0, tokens: 1, xp: 0,
      owned: {}, inventory: {}, activeCats: [],
      room: { hunger: 70, thirst: 70, happiness: 80, skin: "default", updatedAt: 0 },
      avatar: { skin: "#f2c29b", faceShape: "round", hair: "short", fringe: "side",
        hairColor: "#3b2a20", hairHighlight: "none", eyes: "#4a3226", eyeShape: "round",
        lashes: false, outfit: "#7c5cff", outfitStyle: "hoodie", accessory: "none", bottle: "#38e1c6" },
      partner: { linked: false, name: "", code: "", ml: 0, goal: 2000, lastPokeAt: 0 },
      settings: { sound: true, reducedMotion: false, reminder: false,
        reminders: { enabled: false, intervalMin: 60, startHour: 8, endHour: 22,
          smartSkip: true, lastNotifiedAt: 0 } },
      lastDrinkAt: 0,
      // WaterH bottle selection (Web Bluetooth): empty until first detected.
      // mac is manual-only (Web Bluetooth hides the real MAC), empty default.
      bottle: { deviceId: "", name: "", mac: "", model: "", lastSeenAt: 0, battery: null },
      catNames: {}, badges: {}, counters: { pulls: 0, pets: 0, pokes: 0 },
      history: {}, historyGoals: {}
    };
  }
  function num(v, min, max, dflt) {
    var n = Number(v);
    return isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
  }
  function int(v, min, max, dflt) { return Math.round(num(v, min, max, dflt)); }
  function plainObject(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  function countMap(v, maxKey) {
    var out = {}, src = plainObject(v);
    Object.keys(src).forEach(function (k) {
      var n = int(src[k], 0, 100000, 0);
      // Keys end up in the UI/shop logic: only plain ids, never proto tricks.
      if (!/^[A-Za-z0-9-]{1,40}$/.test(k)) return;
      if (n > 0 && (!maxKey || (Number(k) >= 1 && Number(k) <= maxKey))) out[k] = n;
    });
    return out;
  }
  function color(v, dflt, allowNone) {
    if (allowNone && v === "none") return "none";
    return /^#[0-9a-fA-F]{6}$/.test(String(v || "")) ? String(v).toLowerCase() : dflt;
  }
  function oneOf(v, list, dflt) { return list.indexOf(v) > -1 ? v : dflt; }
  /* Repair anything a partial/corrupted/older save may contain, so the UI
     never crashes or shows NaN because of one bad field. */
  function sanitize(state) {
    state.points = int(state.points, 0, 10000000, 0);
    state.dust = int(state.dust, 0, 10000000, 0);
    state.tokens = int(state.tokens, 0, 100000, 0);
    state.xp = int(state.xp, 0, 10000000, 0);
    state.day.ml = int(state.day.ml, 0, 10000, 0);
    // Older saves have no creditedMl: everything already drunk was rewarded.
    state.day.creditedMl = Math.max(state.day.ml,
      int(state.day.creditedMl, 0, 10000, state.day.ml));
    state.day.milestones = Array.isArray(state.day.milestones)
      ? state.day.milestones.filter(function (m, i, a) {
          return [25, 50, 75, 100].indexOf(m) > -1 && a.indexOf(m) === i;
        }) : [];
    if (state.profile) {
      var p = plainObject(state.profile);
      state.profile = {
        name: String(p.name || "Tu").slice(0, 30),
        sex: ["M", "F", "X"].indexOf(p.sex) > -1 ? p.sex : "X",
        age: int(p.age, 5, 110, 30), weight: num(p.weight, 25, 300, 70),
        height: num(p.height, 100, 230, 175), goal: int(p.goal, 500, 6000, 2000)
      };
    }
    state.owned = countMap(state.owned, 100);
    state.inventory = countMap(state.inventory, 0);
    var seenCat = {};
    state.activeCats = (Array.isArray(state.activeCats) ? state.activeCats : [])
      .map(Number).filter(function (id) {
        if (!(id >= 1 && id <= 100) || seenCat[id] || !state.owned[id]) return false;
        seenCat[id] = true; return true;
      }).slice(0, 6);
    ["hunger", "thirst", "happiness"].forEach(function (k) {
      state.room[k] = int(state.room[k], 0, 100, 70);
    });
    state.room.updatedAt = num(state.room.updatedAt, 0, Date.now(), 0);
    if (["default", "zen", "sunset"].indexOf(state.room.skin) === -1) state.room.skin = "default";
    // Skins bought before ownership tracking: the active skin is owned.
    if (state.room.skin !== "default" && !state.inventory[state.room.skin])
      state.inventory[state.room.skin] = 1;
    state.partner.linked = !!state.partner.linked;
    state.partner.name = String(state.partner.name || "").slice(0, 40);
    state.partner.code = String(state.partner.code || "").slice(0, 20);
    state.partner.goal = int(state.partner.goal, 500, 6000, 2000);
    state.partner.ml = int(state.partner.ml, 0, 10000, 0);
    state.partner.lastPokeAt = num(state.partner.lastPokeAt, 0, Date.now(), 0);
    state.settings.sound = state.settings.sound !== false;
    state.settings.reducedMotion = !!state.settings.reducedMotion;
    var r = state.settings.reminders;
    r.enabled = !!r.enabled;
    r.intervalMin = int(r.intervalMin, 15, 720, 60);
    r.startHour = int(r.startHour, 0, 23, 8);
    r.endHour = int(r.endHour, 0, 24, 22);
    r.smartSkip = r.smartSkip !== false;
    r.lastNotifiedAt = num(r.lastNotifiedAt, 0, Date.now(), 0);
    state.lastDrinkAt = num(state.lastDrinkAt, 0, Date.now(), 0);
    var bottle = plainObject(state.bottle);
    var macHex = String(bottle.mac || "").replace(/[^0-9a-fA-F]/g, "");
    state.bottle = {
      deviceId: String(bottle.deviceId || "").slice(0, 200),
      name: String(bottle.name || "").slice(0, 60),
      mac: macHex.length === 12 ? macHex.toUpperCase().match(/.{2}/g).join(":") : "",
      model: String(bottle.model || "").slice(0, 60),
      lastSeenAt: num(bottle.lastSeenAt, 0, Date.now(), 0),
      battery: bottle.battery === null || bottle.battery === "" ||
        !isFinite(Number(bottle.battery)) ? null
        : int(bottle.battery, 0, 100, 0)
    };
    // Avatar fields are interpolated into SVG attributes: whitelist every
    // enum/color so a tampered save can never break out of the markup.
    var av = plainObject(state.avatar);
    state.avatar = {
      skin: color(av.skin, "#f2c29b"), faceShape: oneOf(av.faceShape,
        ["round", "oval", "square", "heart"], "round"),
      hair: oneOf(av.hair, ["short", "long", "bob", "bun", "spiky", "mohawk", "bald"], "short"),
      fringe: oneOf(av.fringe, ["side", "straight", "curtain", "none"], "side"),
      hairColor: color(av.hairColor, "#3b2a20"),
      hairHighlight: color(av.hairHighlight, "none", true),
      eyes: color(av.eyes, "#4a3226"),
      eyeShape: oneOf(av.eyeShape, ["round", "almond", "happy", "sparkle"], "round"),
      lashes: av.lashes === true,
      outfit: color(av.outfit, "#7c5cff"),
      outfitStyle: oneOf(av.outfitStyle,
        ["hoodie", "tee", "dress", "sweater", "jacket"], "hoodie"),
      accessory: oneOf(av.accessory, ["none", "glasses", "sunglasses", "hat",
        "cap", "headphones", "catears", "bow"], "none"),
      bottle: color(av.bottle, "#38e1c6")
    };
    var names = plainObject(state.catNames); state.catNames = {};
    Object.keys(names).forEach(function (k) {
      if (Number(k) >= 1 && Number(k) <= 100 &&
          typeof names[k] === "string" && names[k].trim())
        state.catNames[k] = names[k].trim().slice(0, 24);
    });
    var badges = plainObject(state.badges); state.badges = {};
    Object.keys(badges).forEach(function (k) {
      if (/^[a-z0-9-]{1,30}$/.test(k) && Number(badges[k]) > 0)
        state.badges[k] = Math.min(Number(badges[k]), Date.now());
    });
    ["pulls", "pets", "pokes"].forEach(function (k) {
      state.counters[k] = int(state.counters[k], 0, 1000000, 0);
    });
    var history = plainObject(state.history); state.history = {};
    Object.keys(history).sort().forEach(function (k) {
      // Real calendar dates only, never in the future (a fake entry would
      // inflate lifetime litres/badges); keep the most recent ~13 months.
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k);
      if (!m || k >= today()) return; // today lives in state.day, never both
      var d = new Date(+m[1], +m[2] - 1, +m[3]);
      if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 ||
          d.getDate() !== +m[3]) return;
      state.history[k] = int(history[k], 0, 10000, 0);
    });
    var histKeys = Object.keys(state.history);
    if (histKeys.length > 400)
      histKeys.slice(0, histKeys.length - 400).forEach(function (k) {
        delete state.history[k];
      });
    // Goal that applied on each archived day, so changing today's goal
    // never rewrites past streaks/calendar. Legacy days have no entry and
    // fall back to the current goal.
    var goals = plainObject(state.historyGoals); state.historyGoals = {};
    Object.keys(goals).forEach(function (k) {
      if (k in state.history && isFinite(Number(goals[k])))
        state.historyGoals[k] = int(goals[k], 500, 6000, 2000);
    });
    return state;
  }
  var state = defaults();
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var parsed = plainObject(JSON.parse(raw)), base = defaults();
      var nestedDefaults = {};
      ["day","room","avatar","partner","settings","counters","bottle"].forEach(function (k) {
        nestedDefaults[k] = base[k];
      });
      state = Object.assign(base, parsed);
      // Deep-merge nested objects so older saves gain new fields (avatar studio v2)
      Object.keys(nestedDefaults).forEach(function (k) {
        state[k] = Object.assign({}, nestedDefaults[k], plainObject(parsed[k]));
      });
      // reminders migration: old boolean settings.reminder -> settings.reminders.*
      state.settings.reminders = Object.assign({}, base.settings.reminders,
        plainObject(plainObject(parsed.settings).reminders));
      if (parsed.settings && parsed.settings.reminder && !parsed.settings.reminders)
        state.settings.reminders.enabled = true;
      state = sanitize(state);
    }
  } catch (e) { state = defaults(); /* corrupted storage -> start fresh */ }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(state.day.date || "")) {
    state.day = { date: today(), ml: 0, creditedMl: 0, milestones: [] };
  } else if (state.day.date < today()) {
    state.history[state.day.date] = state.day.ml;
    state.historyGoals[state.day.date] =
      state.profile ? state.profile.goal : 2000;
    state.day = { date: today(), ml: 0, creditedMl: 0, milestones: [] };
  }
  // A future day.date (timezone travel / clock change) is kept as-is: its ml
  // still counts for "today" instead of being archived into the future.
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  save(); // persist migration/sanitization/rollover immediately
  function level() { return Math.floor(Math.sqrt(Math.max(0, state.xp) / 50)) + 1; }
  function goalMl() { return state.profile ? state.profile.goal : 2000; }
  function pct() { var g = goalMl(); return g > 0 ? Math.min(100, Math.round(state.day.ml / g * 100)) : 0; }
  function goalOn(key) {
    return key === state.day.date ? goalMl()
      : (state.historyGoals[key] || goalMl());
  }
  function mlOn(key) {
    return key === state.day.date ? state.day.ml : (state.history[key] || 0);
  }
  function keyToUtc(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || "");
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  }
  function utcToKey(t) {
    var d = new Date(t), m = d.getUTCMonth() + 1, day = d.getUTCDate();
    return d.getUTCFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" +
      (day < 10 ? "0" : "") + day;
  }
  /* Current + best-ever streak, each day judged against ITS goal.
     Best-ever matters for badges: a 3-day run last month still counts
     even if it was never checked while it was alive. */
  function streaks() {
    var endKey = state.day.date > today() ? state.day.date : today();
    var end = keyToUtc(endKey), DAY = 86400000;
    function hit(t) { var k = utcToKey(t); return mlOn(k) >= goalOn(k); }
    var t = hit(end) ? end : end - DAY, current = 0;
    while (current <= 400 && hit(t)) { current++; t -= DAY; }
    var best = current, run = 0, prev = null;
    Object.keys(state.history).concat(endKey).sort().forEach(function (k) {
      var kt = keyToUtc(k);
      if (!hit(kt)) { run = 0; prev = kt; return; }
      run = (prev !== null && kt - prev === DAY) ? run + 1 : 1;
      prev = kt; if (run > best) best = run;
    });
    return { current: current, best: best };
  }
  /* Room stats decay with real time away (gentle floors: the cats cope).
     Whole hours only, remainder preserved in updatedAt; a save without
     updatedAt (older version) starts the clock now, no retroactive decay. */
  function applyRoomDecay(nowMs) {
    var now = isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    var r = state.room;
    if (!r.updatedAt || r.updatedAt > now) { r.updatedAt = now; return false; }
    var hours = Math.floor((now - r.updatedAt) / 3600000);
    if (hours < 1) return false;
    var capped = Math.min(hours, 72);
    function decay(v, rate, floor) {
      return v <= floor ? v : Math.max(floor, v - rate * capped);
    }
    var before = r.hunger + "|" + r.thirst + "|" + r.happiness;
    r.hunger = decay(r.hunger, 2, 10);
    r.thirst = decay(r.thirst, 3, 10);
    r.happiness = decay(r.happiness, 1, 25);
    r.updatedAt += hours * 3600000;
    return before !== r.hunger + "|" + r.thirst + "|" + r.happiness;
  }

  /* Seasonal goal: weight-based, sex/age adjustments, summer +15%, winter -5% */
  function calcGoal(p) {
    p = p || {};
    var ml = num(p.weight, 25, 300, 70) * 35;
    if (p.sex === "M") ml *= 1.05; else if (p.sex === "F") ml *= 0.95;
    if (num(p.age, 0, 120, 30) >= 55) ml *= 0.95;
    var month = new Date().getMonth(); // 0-11, northern hemisphere
    if (month >= 5 && month <= 7) ml *= 1.15;
    else if (month === 11 || month <= 1) ml *= 0.95;
    ml = Math.max(1200, Math.min(4000, ml));
    return Math.round(ml / 50) * 50;
  }

  /*
   * Set today's total (overwrite, NOT add — smart-bottle screenshots show the
   * progressive daily total). Points/XP only for ml above the highest total
   * already rewarded today (creditedMl), so lowering then re-raising the
   * total can never farm points: 10 pts / 100 newly credited ml.
   * Returns {delta, creditedDelta, pointsEarned, newMilestones} or {error}.
   */
  function setWaterTotal(ml) {
    ml = Math.round(Number(ml));
    if (!isFinite(ml) || ml < 0) return { error: "Valore non valido." };
    if (ml > 10000) return { error: "Valore irrealistico: massimo 10.000 ml al giorno." };
    var delta = ml - state.day.ml;
    var creditedDelta = Math.max(0, ml - (state.day.creditedMl || 0));
    var earned = Math.floor(creditedDelta / 100) * 10;
    state.day.ml = ml;
    state.day.creditedMl = Math.max(state.day.creditedMl || 0, ml);
    if (delta > 0) state.lastDrinkAt = Date.now();
    state.points += earned;
    state.xp += Math.floor(creditedDelta / 100);
    var hit = [];
    [25, 50, 75, 100].forEach(function (m) {
      if (pct() >= m && state.day.milestones.indexOf(m) === -1) {
        state.day.milestones.push(m); hit.push(m);
        if (m === 100) { state.tokens += 1; } // daily goal bonus token
      }
    });
    save();
    return { delta: delta, creditedDelta: creditedDelta,
      pointsEarned: earned, newMilestones: hit };
  }
  function addWater(ml) { return setWaterTotal(state.day.ml + Number(ml)); }

  if (applyRoomDecay()) save();
  window.CatSipState = {
    get: function () { return state; }, save: save, level: level,
    goalMl: goalMl, goalOn: goalOn, streaks: streaks,
    applyRoomDecay: applyRoomDecay, pct: pct, calcGoal: calcGoal,
    setWaterTotal: setWaterTotal, addWater: addWater, today: today
  };
})();
