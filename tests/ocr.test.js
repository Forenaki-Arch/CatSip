/* CatSip OCR tests — real WaterH screenshots through the exact pipeline
   shipped in assets/js/ocr.js (crop variants + blue binarize + Tesseract
   digits-only PSM 7 + candidate voting).
   Run: npm run test:ocr   (needs devDeps tesseract.js, jpeg-js, pngjs)
   Screenshot paths can be overridden: CATSIP_OCR_242=/path CATSIP_OCR_0=/path */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const jpeg = require("jpeg-js");
const { PNG } = require("pngjs");
const Tesseract = require("tesseract.js");
const OCR = require("../assets/js/ocr.js");

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ok  " + name + (extra ? " — " + extra : "")); }
  else { fail++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}

/* Mirror of browser preprocess(): crop variant, nearest/bilinear-ish scale
   via simple resample, binarizePixels, white padding, PNG encode. */
function preprocessToPng(img, variant) {
  const sx = Math.floor(img.width * variant.x0), sy = Math.floor(img.height * variant.y0);
  const sw = Math.floor(img.width * (variant.x1 - variant.x0));
  const sh = Math.floor(img.height * (variant.y1 - variant.y0));
  const scale = variant.scale || 1.5, pad = 40;
  const W = Math.round(sw * scale) + pad * 2, H = Math.round(sh * scale) + pad * 2;
  const rgba = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < H - pad * 2; y++) {
    for (let x = 0; x < W - pad * 2; x++) {
      const srcX = sx + Math.min(sw - 1, Math.floor(x / scale));
      const srcY = sy + Math.min(sh - 1, Math.floor(y / scale));
      const si = (srcY * img.width + srcX) * 4;
      const di = ((y + pad) * W + (x + pad)) * 4;
      rgba[di] = img.data[si]; rgba[di + 1] = img.data[si + 1];
      rgba[di + 2] = img.data[si + 2]; rgba[di + 3] = 255;
    }
  }
  const gray = OCR._binarizePixels(rgba, W, H);
  const png = new PNG({ width: W, height: H });
  for (let i = 0; i < gray.length; i++) {
    png.data[i * 4] = gray[i]; png.data[i * 4 + 1] = gray[i];
    png.data[i * 4 + 2] = gray[i]; png.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(png);
}

async function recognizeScreenshot(file) {
  const img = jpeg.decode(fs.readFileSync(file), { useTArray: true });
  const passes = [];
  for (const variant of OCR.VARIANTS) {
    const png = preprocessToPng(img, variant);
    const tmp = path.join(os.tmpdir(), "catsip-ocr-" + variant.name + ".png");
    fs.writeFileSync(tmp, png);
    const res = await Tesseract.recognize(tmp, "eng", {
      tessedit_char_whitelist: "0123456789",
      tessedit_pageseg_mode: "7",
      logger: () => {}
    });
    passes.push({ variant: variant.name, text: res.data.text || "", confidence: res.data.confidence || 0 });
    console.log("    pass " + variant.name + ": " + JSON.stringify(passes[passes.length - 1].text.trim()) +
      " conf " + Math.round(passes[passes.length - 1].confidence));
  }
  return { passes, candidates: OCR._scoreCandidates(passes) };
}

(async function () {
  /* candidate voting unit checks */
  check("goal line poison ignored",
    OCR._scoreCandidates([{ text: "12% of 2000 ml goal", confidence: 90 }]).length === 0);
  check("agreement beats stray 2000",
    OCR._scoreCandidates([
      { text: "242", confidence: 91 }, { text: "242", confidence: 95 },
      { text: "2000", confidence: 99 }
    ])[0].value === 242);
  check("battery/clock fragments lose",
    OCR._scoreCandidates([
      { text: "242", confidence: 90 }, { text: "14", confidence: 99 }
    ])[0].value === 242);

  const cases = [
    { env: "CATSIP_OCR_242", dflt: "/home/hatch/workspace/user/files/62440_2_s24d.jpg", expect: 242 },
    { env: "CATSIP_OCR_0", dflt: "/home/hatch/workspace/user/files/62435_0_msw2.jpg", expect: 0 }
  ];
  for (const c of cases) {
    const file = process.env[c.env] || c.dflt;
    if (!fs.existsSync(file)) { console.log("  skip real screenshot (not found): " + file); continue; }
    console.log("  screenshot " + path.basename(file) + " -> expect " + c.expect);
    const { candidates } = await recognizeScreenshot(file);
    check("reads " + c.expect + " ml", candidates.length > 0 && candidates[0].value === c.expect,
      "candidates " + JSON.stringify(candidates.map((x) => x.value)));
    check("never returns 2000 goal", !candidates.some((x) => x.value === 2000 && x === candidates[0]));
  }
  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
