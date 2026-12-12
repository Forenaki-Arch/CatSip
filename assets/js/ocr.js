/* CatSip — WaterH screenshot OCR ("Detecting water…").
 *
 * The ml drank today is the HUGE central number under "Today" (no unit).
 * Everything else — "12% of 2000 ml goal", bottle name/size, battery,
 * connectivity, status-bar clock — must never be returned.
 *
 * Why the old version failed: OCR on the full screenshot reads the small
 * goal line and ignores the giant digits. Fix, verified on real
 * screenshots (242 ml and 0 ml): crop tightly to the central band
 * (excluding the goal line), binarize the blue digits to black-on-white,
 * upscale, then run Tesseract digits-only (PSM 7) on several crop
 * variants and vote by agreement + confidence.
 */
(function (root) {
  "use strict";
  var CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
  var loading = null;

  /* Crop variants as fractions of image size. Central digits live around
     x 27–73%, y 35–46%; the goal line sits below ~47% and is excluded. */
  var VARIANTS = [
    { name: "tight",  x0: 0.15, y0: 0.325, x1: 0.85, y1: 0.465, scale: 1.5 },
    { name: "tight2", x0: 0.20, y0: 0.340, x1: 0.80, y1: 0.460, scale: 2 },
    { name: "band",   x0: 0.08, y0: 0.310, x1: 0.92, y1: 0.470, scale: 1.5 }
  ];

  /* Pure: RGBA pixels -> binarized grayscale (0 digit, 255 background).
     Blue-dominance threshold for WaterH blue digits; if almost no blue is
     found (dark digits / other theme), fall back to luminance threshold. */
  function binarizePixels(data, width, height) {
    var out = new Uint8ClampedArray(width * height);
    var blueCount = 0, i, r, g, b;
    for (i = 0; i < width * height; i++) {
      r = data[i * 4]; g = data[i * 4 + 1]; b = data[i * 4 + 2];
      if (b > 90 && b > r + 30 && r < 185) blueCount++;
    }
    var useBlue = blueCount > width * height * 0.005;
    for (i = 0; i < width * height; i++) {
      r = data[i * 4]; g = data[i * 4 + 1]; b = data[i * 4 + 2];
      var isDigit = useBlue
        ? (b > 90 && b > r + 30 && r < 185)
        : (0.299 * r + 0.587 * g + 0.114 * b) < 140;
      out[i] = isDigit ? 0 : 255;
    }
    return out;
  }

  /* Pure: score OCR pass results [{text, confidence}] into ranked
     candidates. Agreement across passes wins; goal/battery/clock values
     from stray text are penalised; only 1–5 digit values 0–10000 count. */
  function scoreCandidates(passes) {
    var byValue = {};
    (passes || []).forEach(function (p) {
      var text = String(p.text || "").trim();
      // A pass that read the goal line ("12% of 2000 ml goal") is poison:
      // ignore any number from it entirely.
      if (/goal|%/i.test(text)) return;
      // A lone O is Tesseract misreading the giant 0 (seen on real shots).
      if (/^[Oo]$/.test(text)) text = "0";
      // Thousand separators: "1.450" / "1,450" / "1 450" are one total,
      // not 450. Only join when exactly 3 digits follow the separator.
      var joined;
      do {
        joined = text.replace(/(^|[^\d])(\d{1,2})[.,\s](\d{3})(?!\d)/g, "$1$2$3");
        if (joined === text) break;
        text = joined;
      } while (true);
      var m = text.match(/\d{1,5}/g);
      if (!m) return;
      // Prefer the longest digit run in the pass (the central total).
      m.sort(function (a, b) { return b.length - a.length; });
      var value = parseInt(m[0], 10);
      if (!isFinite(value) || value > 10000) return;
      var conf = Math.max(0, Math.min(100, Number(p.confidence) || 0));
      var entry = byValue[value] || (byValue[value] = { value: value, count: 0, confidence: 0, score: 0 });
      entry.count++;
      entry.confidence = Math.max(entry.confidence, conf);
      entry.score += 100 + conf + (m[0].length - 1) * 15; // agreement > digit length > confidence
      if (value === 2000) entry.score -= 60; // goal value suspicion
      if (value === 32) entry.score -= 60;   // bottle oz
    });
    return Object.values(byValue).sort(function (a, b) { return b.score - a.score; });
  }

  /* Legacy full-page candidate parser (kept for tests / fallback). */
  function parseCandidates(words) {
    var out = [];
    (words || []).forEach(function (w, i) {
      var text = String(w.text || "").trim();
      if (!/^\d{1,5}$/.test(text)) return;
      var value = parseInt(text, 10);
      if (value > 10000) return;
      var h = w.bbox ? (w.bbox.y1 - w.bbox.y0) : 0;
      var score = h;
      var ctx = ((words[i + 1] && words[i + 1].text) || "") + " " + ((words[i + 2] && words[i + 2].text) || "");
      if (/goal/i.test(ctx)) score -= 10000;
      if (value === 32) score -= 5000;
      if (value <= 100 && h < 40) score -= 2000;
      out.push({ value: value, score: score, height: h });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  function loadLib() {
    if (root.Tesseract) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = CDN;
      s.onload = resolve;
      s.onerror = function () { reject(new Error("Lettura screenshot non disponibile senza connessione")); };
      document.head.appendChild(s);
    });
    return loading;
  }

  function loadImage(file) {
    if (root.createImageBitmap) return createImageBitmap(file);
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = reject;
      img.src = url;
    });
  }

  /* Crop + binarize one variant onto a canvas with white padding. */
  function preprocess(img, variant) {
    var W = img.width, H = img.height;
    var sx = Math.floor(W * variant.x0), sy = Math.floor(H * variant.y0);
    var sw = Math.floor(W * (variant.x1 - variant.x0));
    var sh = Math.floor(H * (variant.y1 - variant.y0));
    var scale = variant.scale || 1.5;
    var pad = 40;
    var canvas = document.createElement("canvas");
    canvas.width = Math.round(sw * scale) + pad * 2;
    canvas.height = Math.round(sh * scale) + pad * 2;
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, sx, sy, sw, sh, pad, pad, canvas.width - pad * 2, canvas.height - pad * 2);
    var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    var gray = binarizePixels(imageData.data, canvas.width, canvas.height);
    for (var i = 0; i < gray.length; i++) {
      imageData.data[i * 4] = gray[i];
      imageData.data[i * 4 + 1] = gray[i];
      imageData.data[i * 4 + 2] = gray[i];
      imageData.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas;
  }

  function recognize(file) {
    return Promise.all([loadLib(), loadImage(file)]).then(function (pair) {
      var img = pair[1];
      var passes = [];
      var chain = Promise.resolve();
      VARIANTS.forEach(function (variant) {
        chain = chain.then(function () {
          var canvas = preprocess(img, variant);
          return root.Tesseract.recognize(canvas, "eng", {
            tessedit_char_whitelist: "0123456789",
            tessedit_pageseg_mode: "7",
            logger: function () {}
          }).then(function (res) {
            passes.push({
              variant: variant.name,
              text: (res.data && res.data.text) || "",
              confidence: (res.data && res.data.confidence) || 0
            });
          }).catch(function () { /* one failed pass must not sink the rest */ });
        });
      });
      return chain.then(function () {
        var candidates = scoreCandidates(passes);
        if (!candidates.length)
          throw new Error("I gatti non hanno trovato i ml: inserisci il totale a mano.");
        return {
          ml: candidates[0].value,
          candidates: candidates,
          confidence: candidates[0].confidence,
          passes: passes
        };
      });
    });
  }

  var api = {
    recognize: recognize,
    VARIANTS: VARIANTS,
    _binarizePixels: binarizePixels,
    _scoreCandidates: scoreCandidates,
    _parseCandidates: parseCandidates
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CatSipOCR = api;
})(typeof window !== "undefined" ? window : globalThis);
