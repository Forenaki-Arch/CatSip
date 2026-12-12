/* Serves CatSip PNG icons at /public/icons/<name>.png (vercel.json rewrite).
   Binary files cannot travel through the UTF-8 GitHub connector push. */
const ICONS = require("./_lib/icon-bytes.js");

module.exports = (req, res) => {
  const name = String((req.query && req.query.name) || "");
  const b64 = ICONS[name];
  if (!b64) {
    res.status(404).json({ error: "icon-not-found" });
    return;
  }
  const buf = Buffer.from(b64, "base64");
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400, immutable");
  res.status(200).send(buf);
};
