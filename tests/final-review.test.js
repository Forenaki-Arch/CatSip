/* CatSip final-review tests — release hygiene: manifest identity,
   security headers, README/test-suite alignment, clean product labels,
   gitignore coverage for local-only files. Run: npm test */
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const html = read("index.html");
const manifest = JSON.parse(read("manifest.webmanifest"));
const vercel = JSON.parse(read("vercel.json"));
const readme = read("README.md");
const gitignore = read(".gitignore");
const pkg = JSON.parse(read("package.json"));

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ok  " + name + (extra ? " — " + extra : "")); }
  else { fail++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}

/* PWA identity: stable id so installs survive start_url tweaks */
check("manifest has stable id/scope/start_url",
  manifest.id === "." && manifest.scope === "." && manifest.start_url === ".");
check("manifest theme matches index meta",
  html.includes('name="theme-color" content="' + manifest.theme_color + '"'));
check("modern + apple capable metas present",
  html.includes('name="mobile-web-app-capable"') &&
  html.includes('name="apple-mobile-web-app-capable"'));

/* Security headers on every route (CSP intentionally not improvised:
   it must be designed around OCR worker / push / Bluetooth origins) */
const allHeaders = (vercel.headers || []).flatMap((h) => h.headers || []);
const headerVal = (k) => (allHeaders.find((h) => h.key === k) || {}).value;
check("nosniff + referrer policy headers",
  headerVal("X-Content-Type-Options") === "nosniff" &&
  headerVal("Referrer-Policy") === "strict-origin-when-cross-origin");

/* README describes the suites that actually run */
const suites = ["push", "logic", "dom-contract", "sw-notify", "final-review"];
check("npm test runs every suite",
  suites.every((s) => pkg.scripts.test.includes("tests/" + s + ".test.js")));
check("README names the test suites + OCR command",
  readme.includes("dom-contract") && readme.includes("sw-notify") &&
  readme.includes("npm run test:ocr"));

/* Clean product microcopy: no dev/conversation labels in shipped UI */
const shipped = ["index.html", "assets/js/app.js", "assets/js/notify.js",
  "assets/js/bottle.js", "assets/js/input.js", "sw.js"]
  .map(read).join("\n").toLowerCase();
check("no whatsapp/Muse labels in shipped UI",
  !shipped.includes("whatsapp") && !shipped.includes("Muse"));

/* Local-only files can never ride along on the morning push */
check("gitignore covers night log, secrets, OCR data",
  gitignore.includes("NIGHT-LOG.md") &&
  gitignore.includes(".env.local.secrets") &&
  gitignore.includes("*.traineddata"));

/* icons-data.js (82 KB base64) is unreferenced since round 4: the SW
   precaches the real PNGs. Kept in repo pending Enzo's call on removal;
   this check fails loudly if something starts depending on it again. */
check("icons-data bundle unreferenced by shipped code",
  !shipped.includes("icons-data") && !html.includes("icons-data"));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
