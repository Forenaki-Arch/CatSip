/* CatSip — assisted/automatic water input (deep links, Shortcuts, share).
 *
 * iPhone reality (researched 2026-12-12):
 *  - A PWA cannot read Apple Health/HealthKit (no web API, no entitlement)
 *    and iOS Safari has no Web Bluetooth and no Web Share Target: CatSip
 *    will not appear in the iOS share sheet. HealthKit/widgets/Live
 *    Activities need a native (e.g. Capacitor) wrapper + App Store.
 *  - What DOES work on iPhone today: iOS Shortcuts. A Shortcut can open
 *    WaterH, take/extract a screenshot ("Extract Text from Image"), pull
 *    the daily total out of the text and open CatSip with ?ml=<total>.
 *    NFC tags, Back Tap, Action Button and time/open-app automations can
 *    trigger that Shortcut. This module is the receiving end.
 *  - Android Chrome supports Web Share Target: the manifest registers
 *    CatSip for shared images/text; the service worker stashes a shared
 *    screenshot and the app runs the normal OCR confirm flow.
 *
 * Safety rule: a deep link NEVER writes silently. It always shows a
 * confirm modal with the detected total (editable), and applying it goes
 * through CatSipState.setWaterTotal, so points only ever grow for new ml
 * above today's credited high-water mark (anti-farming unchanged).
 */
(function (root) {
  "use strict";

  var MAX_ML = 10000;
  var SOURCES = ["shortcut", "share", "nfc", "widget", "url", "health"];

  /* Parse a total typed/produced by a Shortcut: "242", "1.450", "1,450",
     "1 450", "1450 ml". Returns integer 0..10000 or null. */
  function parseMlValue(raw) {
    if (raw == null) return null;
    var s = String(raw).trim().toLowerCase().replace(/\s*ml\s*$/, "");
    if (!s) return null;
    // thousand separators only in valid groups: 1.450 / 1,450 / 1 450
    if (/^\d{1,3}([.,\s]\d{3})+$/.test(s)) s = s.replace(/[.,\s]/g, "");
    if (!/^\d+$/.test(s)) return null;
    var n = Number(s);
    return isFinite(n) && n >= 0 && n <= MAX_ML ? n : null;
  }

  /* Extract the daily total from raw OCR text (e.g. iOS "Extract Text
     from Image" on a WaterH screenshot). The huge central number has no
     unit; poison numbers are the goal line ("12% of 2000 ml goal"), the
     bottle size ("32oz"), battery ("14%") and the clock ("23:32").
     Returns {ml, candidates:[{value,score}]} with ml=null if unsure. */
  function extractMlFromText(text) {
    var src = String(text || "");
    if (!src.trim()) return { ml: null, candidates: [] };
    var found = [];
    var re = /\d{1,3}(?:[.,\s]\d{3})+|\d+/g, m;
    while ((m = re.exec(src)) !== null) {
      var value = parseMlValue(m[0]);
      if (value === null) continue;
      var before = src.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
      var after = src.slice(m.index + m[0].length, m.index + m[0].length + 24).toLowerCase();
      var score = 50;
      // poison contexts
      if (/^\s*%/.test(after)) score -= 90;                    // 12% / battery 14%
      if (/^\s*ml\s+goal/.test(after)) score -= 90;            // 2000 ml goal
      if (/^\s*oz\b/.test(after)) score -= 90;                 // 32oz bottle
      if (/battery|batteria/.test(before)) score -= 60;
      if (/goal|obiettivo/.test(before)) score -= 60;
      if (/:\s*$/.test(before) || /^\s*:/.test(after)) score -= 90; // clock 23:32
      if (value > 6000) score -= 40;                           // unrealistic total
      // a bare number alone on its line is the huge central total
      var lineStart = src.lastIndexOf("\n", m.index - 1) + 1;
      var lineEnd = src.indexOf("\n", m.index);
      var line = src.slice(lineStart, lineEnd === -1 ? src.length : lineEnd).trim();
      if (line === m[0]) score += 40;
      if (/\bml\b/.test(after) && !/goal/.test(after)) score += 10;
      found.push({ value: value, score: score });
    }
    // merge duplicates keeping best score, sort desc
    var byValue = {};
    found.forEach(function (c) {
      if (!byValue[c.value] || byValue[c.value].score < c.score) byValue[c.value] = c;
    });
    var candidates = Object.keys(byValue).map(function (k) { return byValue[k]; })
      .filter(function (c) { return c.score > 0; })
      .sort(function (a, b) { return b.score - a.score; });
    return { ml: candidates.length ? candidates[0].value : null, candidates: candidates };
  }

  function paramMap(search) {
    var out = {};
    var s = String(search || "").replace(/^\?/, "");
    s.split("&").forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf("=");
      var k = i === -1 ? pair : pair.slice(0, i);
      var v = i === -1 ? "" : pair.slice(i + 1);
      try { out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, " ")); }
      catch (e) { out[k] = v; }
    });
    return out;
  }

  /* Parse an incoming deep link / share payload.
     ?ml=242&source=shortcut  |  ?text=<ocr text>  |  ?shared=1 (SW image)
     Returns null when there is nothing to confirm. */
  function parseDeepLink(search) {
    var p = paramMap(search);
    var source = SOURCES.indexOf(String(p.source || p.src || "").toLowerCase()) > -1
      ? String(p.source || p.src).toLowerCase() : "url";
    if (p.shared === "1") return { kind: "shared-image", source: "share" };
    var ml = parseMlValue(p.ml);
    if (ml !== null) return { kind: "total", ml: ml, source: source, candidates: [] };
    if (p.ml !== undefined && String(p.ml).trim() !== "")
      return { kind: "invalid", source: source };
    var text = [p.text, p.title].filter(Boolean).join("\n");
    if (text) {
      var ex = extractMlFromText(text);
      if (ex.ml !== null)
        return { kind: "total", ml: ex.ml, source: source === "url" ? "share" : source,
          candidates: ex.candidates };
      return { kind: "invalid", source: source };
    }
    return null;
  }

  /* Confirm decision vs today's current total. Always confirm: a link
     must never overwrite silently, even when it looks plausible. */
  function confirmDecision(currentMl, ml) {
    var cur = Math.max(0, Math.min(MAX_ML, Math.round(Number(currentMl) || 0)));
    var val = parseMlValue(ml);
    if (val === null) return { ok: false, needsConfirm: true, delta: 0 };
    return { ok: true, needsConfirm: true, ml: val, currentMl: cur,
      delta: val - cur, isLower: val < cur, isSame: val === cur };
  }

  var SOURCE_LABELS = {
    shortcut: "Comando rapido iPhone", share: "Condivisione", nfc: "Tag NFC",
    widget: "Widget", url: "Link", health: "Apple Salute"
  };
  function sourceLabel(source) { return SOURCE_LABELS[source] || SOURCE_LABELS.url; }

  var api = {
    MAX_ML: MAX_ML, parseMlValue: parseMlValue,
    extractMlFromText: extractMlFromText, parseDeepLink: parseDeepLink,
    confirmDecision: confirmDecision, sourceLabel: sourceLabel
  };
  root.CatSipInput = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
