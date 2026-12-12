/* CatSip DOM contract tests — static wiring between index.html, app.js,
   sw.js and the manifest (no jsdom in this repo: these catch the broken
   id / aria / precache class of bugs without a browser).
   Run: npm test */
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const html = read("index.html");
const app = read("assets/js/app.js");
const sw = read("sw.js");
const css = read("assets/css/app.css");
const manifest = JSON.parse(read("manifest.webmanifest"));

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ok  " + name + (extra ? " — " + extra : "")); }
  else { fail++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}

/* ids: unique in HTML; every $("#id") app.js looks up exists statically
   or is created by app.js itself (id="…" in a template string). */
const htmlIds = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
check("index.html ids unique", new Set(htmlIds).size === htmlIds.length,
  htmlIds.length + " ids");
const dynamicIds = new Set([...app.matchAll(/\bid="([a-z0-9-]+)"/g)].map((m) => m[1]));
const lookedUp = [...app.matchAll(/\$\("#([a-z0-9-]+)"/g)].map((m) => m[1]);
const missing = [...new Set(lookedUp)].filter(
  (id) => !htmlIds.includes(id) && !dynamicIds.has(id));
check("every $(\"#id\") resolves (static or dynamic)", missing.length === 0,
  missing.join(",") || lookedUp.length + " lookups");

/* tabs <-> panels wiring */
const panels = [...html.matchAll(/<section class="panel[^"]*"[^>]*>/g)].map((m) => m[0]);
const tabs = [...html.matchAll(/<button class="tab"[^>]*>/g)].map((m) => m[0]);
check("5 panels / 5 tabs", panels.length === 5 && tabs.length === 5);
const panelIds = panels.map((p) => (p.match(/\bid="([^"]+)"/) || [])[1]);
const tabIds = tabs.map((t) => (t.match(/\bid="([^"]+)"/) || [])[1]);
check("tab aria-controls -> panel ids", tabs.every((t, i) =>
  t.includes('aria-controls="' + panelIds[i] + '"') &&
  t.includes('data-go="' + i + '"')));
check("panel aria-labelledby -> tab ids", panels.every((p, i) =>
  p.includes('aria-labelledby="' + tabIds[i] + '"')));
check("exactly one tab aria-selected=true at boot",
  tabs.filter((t) => t.includes('aria-selected="true"')).length === 1);
check("off-screen panels made inert in JS",
  app.includes("panel.inert") && app.includes("updatePanelAccess"));
check("modal makes background inert", app.includes("setBackgroundInert(true)") &&
  app.includes("setBackgroundInert(false)"));

/* script load order: data/state before app, app last */
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
check("script order cats,state,ocr,notify,bottle,input,app",
  JSON.stringify(scripts) === JSON.stringify([
    "assets/js/cats.js", "assets/js/state.js", "assets/js/ocr.js",
    "assets/js/notify.js", "assets/js/bottle.js", "assets/js/input.js",
    "assets/js/app.js"]), scripts.join(" "));
scripts.forEach((src) => check("script exists " + src,
  fs.existsSync(path.join(root, src))));

/* service worker precache: every listed asset exists on disk */
const assetsBlock = (sw.match(/var ASSETS = \[([\s\S]*?)\];/) || [])[1] || "";
const assets = [...assetsBlock.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
check("SW precache list parsed", assets.length >= 10, assets.length + " assets");
assets.filter((a) => a !== ".").forEach((a) =>
  check("precache exists " + a, fs.existsSync(path.join(root, a))));
check("SW cache versioned", /var CACHE = "catsip-v\d+";/.test(sw));
check("SW never caches /api/", sw.includes("/api/"));

/* manifest + share target agree with SW/app */
(manifest.icons || []).forEach((icon) =>
  check("manifest icon exists " + icon.src,
    fs.existsSync(path.join(root, icon.src))));
check("share_target action handled by SW",
  manifest.share_target && sw.includes("/share-target"));
check("shared-image cache name agrees app<->SW",
  app.includes("catsip-share-v1") && sw.includes("catsip-share-v1") &&
  app.includes("/__catsip_shared_image__") &&
  sw.includes("/__catsip_shared_image__"));

/* gacha integrity: credit before the reveal timeout, not inside it */
const pullAt = app.indexOf('$("#btn-pull")');
const creditAt = app.indexOf("st.owned[cat.id] = 1", pullAt);
const timeoutAt = app.indexOf("setTimeout(function () {", pullAt);
check("gacha credits cat before reveal animation ends",
  pullAt > -1 && creditAt > pullAt && timeoutAt > creditAt);

/* clean product microcopy: no dev/conversation labels in the UI shell */
check("no dev labels in index.html",
  !/Muse|whatsapp/i.test(html));
check("CSS braces balanced",
  (css.match(/\{/g) || []).length === (css.match(/\}/g) || []).length);
check("focus-visible covers room cats + chips + guide",
  css.includes(".room-cat:focus-visible") &&
  css.includes(".chip-btn:focus-visible") &&
  css.includes(".guide summary:focus-visible"));

/* round 4: SW precaches the real icon PNGs, not 81 KB of base64 */
check("SW does not import icons-data base64 bundle",
  !sw.includes("icons-data") && !sw.includes("CATSIP_ICONS"));
check("SW precaches real icon PNGs",
  ["icon-192.png", "icon-512.png", "apple-touch-icon.png", "badge-96.png"]
    .every((f) => sw.includes("public/icons/" + f)));
/* off-tab animations paused; room/inventory rebuilds signature-cached */
check("panel-current wired html+js+css",
  html.includes('class="panel panel-current"') &&
  app.includes('classList.toggle("panel-current"') &&
  css.includes(".panel:not(.panel-current)") &&
  css.includes("animation-play-state:paused"));
check("room + inventory renders signature-cached",
  app.includes("roomSig") && app.includes("_invSig"));
/* contrast: no white text on the light sky/aqua gradient ends */
check("primary gradient keeps white text readable",
  css.includes("linear-gradient(135deg,#6d28d9,#2563eb)") &&
  css.includes('.tab[aria-selected="true"]'));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
