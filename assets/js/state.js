/* CatSip — state, persistence (localStorage), hydration/points logic */
(function () {
  "use strict";
  var KEY = "catsip-v1";
  function today() { var d = new Date(), m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day; }
  function defaults() {
    return {
      profile: null, // {name,sex,age,weight,height,goal}
      day: { date: today(), ml: 0, milestones: [] },
      points: 0, dust: 0, tokens: 1, xp: 0,
      owned: {}, inventory: {}, activeCats: [],
      room: { hunger: 70, thirst: 70, happiness: 80, skin: "default" },
      avatar: { skin: "#f2c29b", faceShape: "round", hair: "short", fringe: "side",
        hairColor: "#3b2a20", hairHighlight: "none", eyes: "#4a3226", eyeShape: "round",
        lashes: false, outfit: "#7c5cff", outfitStyle: "hoodie", accessory: "none", bottle: "#38e1c6" },
      partner: { linked: false, name: "", code: "", ml: 0, goal: 2000 },
      settings: { sound: true, reducedMotion: false, reminder: false,
        reminders: { enabled: false, intervalMin: 60, startHour: 8, endHour: 22,
          smartSkip: true, lastNotifiedAt: 0 } },
      lastDrinkAt: 0,
      catNames: {}, badges: {}, counters: { pulls: 0, pets: 0, pokes: 0 },
      history: {}
    };
  }
  var state = defaults();
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var parsed = JSON.parse(raw), base = defaults();
      var nestedDefaults = {};
      ["day","room","avatar","partner","settings","counters"].forEach(function (k) {
        nestedDefaults[k] = base[k];
      });
      state = Object.assign(base, parsed);
      // Deep-merge nested objects so older saves gain new fields (avatar studio v2)
      Object.keys(nestedDefaults).forEach(function (k) {
        state[k] = Object.assign({}, nestedDefaults[k], parsed[k] || {});
      });
      if (!state.owned) state.owned = {}; if (!state.inventory) state.inventory = {};
      if (!Array.isArray(state.activeCats)) state.activeCats = [];
      if (!state.history) state.history = {}; if (!state.catNames) state.catNames = {}; if (!state.badges) state.badges = {};
      // reminders migration: old boolean settings.reminder -> settings.reminders.*
      state.settings.reminders = Object.assign({}, base.settings.reminders,
        (parsed.settings && parsed.settings.reminders) || {});
      if (parsed.settings && parsed.settings.reminder && !parsed.settings.reminders)
        state.settings.reminders.enabled = true;
      if (typeof state.lastDrinkAt !== "number") state.lastDrinkAt = 0;
    }
  } catch (e) { /* corrupted storage -> start fresh */ }
  if (state.day.date !== today()) {
    state.history[state.day.date] = state.day.ml;
    state.day = { date: today(), ml: 0, milestones: [] };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function level() { return Math.floor(Math.sqrt(state.xp / 50)) + 1; }
  function goalMl() { return state.profile ? state.profile.goal : 2000; }
  function pct() { var g = goalMl(); return g > 0 ? Math.min(100, Math.round(state.day.ml / g * 100)) : 0; }

  /* Seasonal goal: weight-based, sex/age adjustments, summer +15%, winter -5% */
  function calcGoal(p) {
    var ml = p.weight * 35;
    if (p.sex === "M") ml *= 1.05; else if (p.sex === "F") ml *= 0.95;
    if (p.age >= 55) ml *= 0.95;
    var month = new Date().getMonth(); // 0-11, northern hemisphere
    if (month >= 5 && month <= 7) ml *= 1.15;
    else if (month === 11 || month <= 1) ml *= 0.95;
    ml = Math.max(1200, Math.min(4000, ml));
    return Math.round(ml / 50) * 50;
  }

  /*
   * Set today's total (overwrite, NOT add — smart-bottle screenshots show the
   * progressive daily total). Points only on positive delta: 10 pts / 100 ml.
   * Returns {delta, pointsEarned, newMilestones:[25,50,75,100]} or {error}.
   */
  function setWaterTotal(ml) {
    ml = Math.round(Number(ml));
    if (!isFinite(ml) || ml < 0) return { error: "Valore non valido." };
    if (ml > 10000) return { error: "Valore irrealistico: massimo 10.000 ml al giorno." };
    var delta = ml - state.day.ml;
    var earned = delta > 0 ? Math.floor(delta / 100) * 10 : 0;
    state.day.ml = ml;
    if (delta > 0) state.lastDrinkAt = Date.now();
    state.points += earned;
    if (delta > 0) state.xp += Math.floor(delta / 100);
    var hit = [];
    [25, 50, 75, 100].forEach(function (m) {
      if (pct() >= m && state.day.milestones.indexOf(m) === -1) {
        state.day.milestones.push(m); hit.push(m);
        if (m === 100) { state.tokens += 1; } // daily goal bonus token
      }
    });
    save();
    return { delta: delta, pointsEarned: earned, newMilestones: hit };
  }
  function addWater(ml) { return setWaterTotal(state.day.ml + Number(ml)); }

  window.CatSipState = {
    get: function () { return state; }, save: save, level: level,
    goalMl: goalMl, pct: pct, calcGoal: calcGoal,
    setWaterTotal: setWaterTotal, addWater: addWater, today: today
  };
})();
