/* CatSip — WaterH screenshot OCR (Tesseract.js via CDN, lazy-loaded).
 *
 * RULE (from Enzo's real WaterH Boost screenshot): read ONLY the huge central
 * number under "Today" — that's ml drank today, no unit shown. IGNORE the
 * "0% of 2000 ml goal" line, the percentage, the "WaterH Boost 32oz" bottle
 * size, connectivity/battery and status-bar clock numbers.
 *
 * Heuristic: among OCR words that are pure numbers, the central total is by
 * far the largest glyph on screen, so we score candidates by bounding-box
 * height and penalise values that look like the goal (e.g. followed by
 * "ml goal" context), percentages, oz sizes and clock times.
 */
(function () {
  "use strict";
  var CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
  var loading = null;
  function loadLib() {
    if (window.Tesseract) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = CDN; s.onload = resolve; s.onerror = function () { reject(new Error("OCR non disponibile offline")); };
      document.head.appendChild(s);
    });
    return loading;
  }
  function parseCandidates(words) {
    var out = [];
    (words || []).forEach(function (w, i) {
      var text = String(w.text || "").trim();
      if (!/^\d{1,5}$/.test(text)) return; // pure numbers only (drops %, oz, times with :)
      var value = parseInt(text, 10);
      if (value > 10000) return;
      var h = w.bbox ? (w.bbox.y1 - w.bbox.y0) : 0;
      var score = h;
      var ctx = ((words[i + 1] && words[i + 1].text) || "") + " " + ((words[i + 2] && words[i + 2].text) || "");
      if (/goal/i.test(ctx)) score -= 10000;        // "2000 ml goal" -> not drank amount
      if (value === 32) score -= 5000;              // bottle size 32oz
      if (value <= 100 && h < 40) score -= 2000;    // percentage / battery / clock fragments
      out.push({ value: value, score: score, height: h });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }
  function recognize(file) {
    return loadLib().then(function () {
      return window.Tesseract.recognize(file, "eng", {
        tessedit_char_whitelist: "0123456789%mlgoalTodayoz ",
        logger: function () {}
      });
    }).then(function (res) {
      var words = (res && res.data && res.data.words) || [];
      var cands = parseCandidates(words);
      if (!cands.length) throw new Error("Nessun numero centrale rilevato: inserisci i ml a mano.");
      return { ml: cands[0].value, candidates: cands };
    });
  }
  window.CatSipOCR = { recognize: recognize, _parseCandidates: parseCandidates };
})();
