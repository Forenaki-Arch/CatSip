/* CatSip — UI: swipe tabs, home, room, gacha, shop, studio, partner */
(function () {
  "use strict";
  var S = window.CatSipState, D = window.CatSipData, IN = window.CatSipInput;
  var st = S.get();
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) {
    return { "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]; }); }
  function toast(msg) {
    var root = $("#toast-root");
    while (root.children.length >= 3) root.firstChild.remove();
    var el = document.createElement("div"); el.className = "toast"; el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () {
      el.classList.add("leaving");
      setTimeout(function () { el.remove(); }, 260);
    }, 3200);
  }
  /* tap guard: swallow double-fires / frantic repeat taps on the same control */
  var tapLocks = {};
  function guard(key, ms) {
    var now = performance.now();
    if (tapLocks[key] && now - tapLocks[key] < (ms || 320)) return false;
    tapLocks[key] = now; return true;
  }
  function catName(cat) { return (st.catNames && st.catNames[cat.id]) || cat.name; }
  function beep(freq) {
    if (!st.settings.sound) return;
    try {
      var ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
      if (ctx.state === "suspended") ctx.resume();
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = freq || 660; o.type = "sine";
      g.gain.setValueAtTime(0.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.25);
    } catch (e) {}
  }
  /* ---------- confetti ---------- */
  function confetti() {
    if (st.settings.reducedMotion) return;
    var cv = $("#confetti"), ctx = cv.getContext("2d");
    cv.width = innerWidth; cv.height = innerHeight;
    var parts = [], colors = ["#7c5cff","#38e1c6","#ff8fb2","#ffd166","#4cc9f0"];
    for (var i = 0; i < 130; i++) parts.push({ x: Math.random()*cv.width, y: -20-Math.random()*cv.height*0.4,
      w: 6+Math.random()*7, h: 8+Math.random()*8, vy: 2+Math.random()*3.5, vx: -1.5+Math.random()*3,
      rot: Math.random()*Math.PI, vr: -0.1+Math.random()*0.2, c: colors[i % colors.length] });
    if (confetti.raf) cancelAnimationFrame(confetti.raf);
    var t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      parts.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w/2, -p.h/2, p.w, p.h); ctx.restore();
      });
      if (t - t0 < 2600) confetti.raf = requestAnimationFrame(frame);
      else { confetti.raf = null; ctx.clearRect(0, 0, cv.width, cv.height); }
    })(t0);
  }
  /* ---------- SVG art ---------- */
  function catSVG(cat, silhouette) {
    var body = silhouette ? "#2a2340" : cat.color, belly = silhouette ? "#2a2340" : cat.belly;
    var stripes = (!silhouette && cat.pattern === "stripes")
      ? '<path d="M38 34 q4 6 0 12 M50 30 q4 7 0 14 M62 34 q4 6 0 12" stroke="rgba(0,0,0,.25)" stroke-width="3" fill="none" stroke-linecap="round"/>' : "";
    var tux = (!silhouette && cat.pattern === "tuxedo")
      ? '<ellipse cx="50" cy="78" rx="17" ry="16" fill="#fff6ec"/>' : "";
    return '<svg class="cat-svg ' + (silhouette ? "" : cat.anim) + '" viewBox="0 0 100 100" role="img" aria-label="' + esc(cat.name) + '">' +
      '<path d="M78 78 q18 -4 14 -22" stroke="' + body + '" stroke-width="8" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="50" cy="74" rx="27" ry="21" fill="' + body + '"/>' + tux +
      '<ellipse cx="50" cy="79" rx="15" ry="13" fill="' + belly + '"/>' +
      '<path d="M28 34 L24 12 L44 24 Z" fill="' + body + '"/><path d="M72 34 L76 12 L56 24 Z" fill="' + body + '"/>' +
      '<path d="M30 29 L28 18 L39 24 Z" fill="#ffb4c8"/><path d="M70 29 L72 18 L61 24 Z" fill="#ffb4c8"/>' +
      '<circle cx="50" cy="42" r="26" fill="' + body + '"/>' + stripes +
      '<circle cx="41" cy="42" r="3.4" fill="#241d33"/><circle cx="59" cy="42" r="3.4" fill="#241d33"/>' +
      '<circle cx="42.2" cy="40.8" r="1.2" fill="#fff"/><circle cx="60.2" cy="40.8" r="1.2" fill="#fff"/>' +
      '<path d="M47 49 q3 3 6 0" stroke="#241d33" stroke-width="2" fill="none" stroke-linecap="round"/>' +
      '<path d="M50 47 l-2.4 -2 h4.8 Z" fill="#ff8fb2"/>' +
      '<path d="M20 46 h13 M21 52 l12 -2 M80 46 H67 M79 52 l-12 -2" stroke="rgba(36,29,51,.5)" stroke-width="1.6" stroke-linecap="round"/>' +
      '<ellipse cx="36" cy="93" rx="8" ry="4.5" fill="' + body + '"/><ellipse cx="64" cy="93" rx="8" ry="4.5" fill="' + body + '"/></svg>';
  }
  function avatarSVG(av, fillPct, uid) {
    av = Object.assign({ skin:"#f2c29b", faceShape:"round", hair:"short", fringe:"side",
      hairColor:"#3b2a20", hairHighlight:"none", eyes:"#4a3226", eyeShape:"round",
      lashes:false, outfit:"#7c5cff", outfitStyle:"hoodie", accessory:"none", bottle:"#38e1c6" }, av || {});
    var fillH = Math.max(0, Math.min(100, fillPct)) * 1.72;
    var hc = av.hairColor, hl = av.hairHighlight !== "none" ? av.hairHighlight : hc;
    /* face shapes */
    var face = {
      round:  '<circle cx="60" cy="54" r="33" fill="' + av.skin + '"/>',
      oval:   '<ellipse cx="60" cy="56" rx="29" ry="36" fill="' + av.skin + '"/>',
      square: '<rect x="29" y="24" width="62" height="62" rx="20" fill="' + av.skin + '"/>',
      heart:  '<path d="M60 90 C34 74 27 58 28 44 a32 30 0 0 1 64 0 c1 14 -6 30 -32 46Z" fill="' + av.skin + '"/>'
    }[av.faceShape] || "";
    if (!face) face = '<circle cx="60" cy="54" r="33" fill="' + av.skin + '"/>';
    /* hair back layer */
    var hairBack = av.hair === "long"
      ? '<path d="M24 118 q-8 -86 36 -90 q44 4 36 90 l-6 26 h-16 l3 -58 h-34 l3 58 H30Z" fill="' + hc + '"/>'
      : av.hair === "bob"
      ? '<path d="M25 96 q-7 -66 35 -68 q42 2 35 68 l-4 14 h-14 l2 -44 h-38 l2 44 H29Z" fill="' + hc + '"/>'
      : "";
    var bun = av.hair === "bun" ? '<circle cx="60" cy="15" r="12" fill="' + hc + '"/><circle cx="55" cy="11" r="4" fill="' + hl + '" opacity=".7"/>' : "";
    var mohawk = av.hair === "mohawk"
      ? '<path d="M50 36 q2 -34 10 -36 q8 2 10 36 l-4 10 h-12Z" fill="' + hc + '"/><path d="M57 8 q3 12 2 26" stroke="' + hl + '" stroke-width="4" fill="none" stroke-linecap="round"/>' : "";
    var spikes = av.hair === "spiky"
      ? '<path d="M30 50 l-4 -18 14 8 -2 -20 15 12 6 -22 8 20 14 -14 -1 20 13 -8 -5 22 q-28 -18 -68 0Z" fill="' + hc + '"/>' : "";
    /* fringe / front hair */
    var fringe = "";
    if (av.hair !== "mohawk" && av.hair !== "spiky" && av.hair !== "bald") {
      if (av.fringe === "straight")
        fringe = '<path d="M27 56 q-2 -34 33 -34 q35 0 33 34 l-7 -4 v-12 h-52 v12Z" fill="' + hc + '"/>';
      else if (av.fringe === "curtain")
        fringe = '<path d="M27 58 q-2 -36 33 -36 q35 0 33 36 q-6 -20 -20 -24 q4 10 2 16 q-6 -12 -15 -13 q-9 1 -15 13 q-2 -6 2 -16 q-14 4 -20 24Z" fill="' + hc + '"/>';
      else if (av.fringe === "none")
        fringe = '<path d="M28 48 q2 -28 32 -28 q30 0 32 28 q-10 -16 -32 -16 q-22 0 -32 16Z" fill="' + hc + '"/>';
      else /* side sweep */
        fringe = '<path d="M27 56 q0 -34 33 -34 q33 0 33 34 q-4 -22 -24 -26 q-24 6 -42 26Z" fill="' + hc + '"/>';
      if (av.hairHighlight !== "none")
        fringe += '<path d="M40 30 q10 -7 22 -6 M36 40 q12 -8 26 -7" stroke="' + hl + '" stroke-width="4" fill="none" stroke-linecap="round" opacity=".85"/>';
    }
    /* eyes */
    function eye(cx) {
      var lash = av.lashes
        ? '<path d="M' + (cx - 6) + ' 52 l-4 -4 M' + cx + ' 50 v-6 M' + (cx + 6) + ' 52 l4 -4" stroke="#241d33" stroke-width="2.2" stroke-linecap="round"/>' : "";
      var shape;
      if (av.eyeShape === "happy")
        shape = '<path d="M' + (cx - 7) + ' 60 q7 -9 14 0" stroke="' + av.eyes + '" stroke-width="3.6" fill="none" stroke-linecap="round"/>';
      else if (av.eyeShape === "almond")
        shape = '<ellipse cx="' + cx + '" cy="58" rx="6.4" ry="4.2" fill="#fff"/><circle cx="' + cx + '" cy="58" r="3.4" fill="' + av.eyes + '"/><circle cx="' + (cx + 1.2) + '" cy="56.8" r="1.1" fill="#fff"/>';
      else if (av.eyeShape === "sparkle")
        shape = '<circle cx="' + cx + '" cy="58" r="5" fill="' + av.eyes + '"/><path d="M' + cx + ' 50 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6Z" fill="#fff"/>';
      else
        shape = '<circle cx="' + cx + '" cy="58" r="4" fill="' + av.eyes + '"/><circle cx="' + (cx + 1.4) + '" cy="56.4" r="1.4" fill="#fff"/>';
      return '<g class="eye-blink">' + shape + "</g>" + lash;
    }
    var brows = '<path d="M40 48 q7 -4 14 -1 M66 47 q7 -3 14 1" stroke="' + hc + '" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".75"/>';
    /* outfit styles */
    var outfitBody = '<path d="M38 92 q22 -12 44 0 l8 62 q2 18 -14 18 H44 q-16 0 -14 -18Z" fill="' + av.outfit + '"/>';
    var outfitDetail = "";
    if (av.outfitStyle === "hoodie")
      outfitDetail = '<path d="M44 92 q16 12 32 0 l-4 14 q-12 7 -24 0Z" fill="rgba(0,0,0,.22)"/>' +
        '<rect x="47" y="140" width="26" height="18" rx="7" fill="rgba(0,0,0,.20)"/>' +
        '<path d="M54 104 v12 M66 104 v12" stroke="#fff" stroke-width="3" stroke-linecap="round"/>';
    else if (av.outfitStyle === "tee")
      outfitDetail = '<circle cx="60" cy="126" r="13" fill="rgba(255,255,255,.85)"/>' +
        '<path d="M53 126 q7 -10 14 0 q-7 8 -14 0Z" fill="#38e1c6"/>' +
        '<path d="M38 96 l-8 18 14 5 M82 96 l8 18 -14 5" fill="' + av.outfit + '"/>';
    else if (av.outfitStyle === "dress")
      outfitDetail = '<path d="M42 92 h36 l14 66 q1 14 -14 14 H42 q-15 0 -14 -14Z" fill="' + av.outfit + '"/>' +
        '<path d="M42 118 h36" stroke="rgba(255,255,255,.7)" stroke-width="5"/>' +
        '<circle cx="52" cy="142" r="4" fill="rgba(255,255,255,.8)"/><circle cx="70" cy="152" r="4" fill="rgba(255,255,255,.8)"/><circle cx="62" cy="132" r="3" fill="rgba(255,255,255,.8)"/>';
    else if (av.outfitStyle === "sweater")
      outfitDetail = '<path d="M36 112 h48 M35 128 h50 M35 144 h50 M36 160 h48" stroke="rgba(255,255,255,.45)" stroke-width="6"/>' +
        '<rect x="48" y="86" width="24" height="12" rx="6" fill="rgba(0,0,0,.22)"/>';
    else if (av.outfitStyle === "jacket")
      outfitDetail = '<path d="M60 92 v80" stroke="rgba(0,0,0,.35)" stroke-width="5"/>' +
        '<path d="M44 90 l16 18 16 -18 -6 -8 H50Z" fill="rgba(255,255,255,.85)"/>' +
        '<rect x="40" y="138" width="14" height="10" rx="3" fill="rgba(0,0,0,.25)"/><rect x="66" y="138" width="14" height="10" rx="3" fill="rgba(0,0,0,.25)"/>';
    /* accessories */
    var acc = av.accessory === "glasses"
      ? '<circle cx="47" cy="58" r="11" fill="rgba(255,255,255,.14)" stroke="#241d33" stroke-width="3"/><circle cx="73" cy="58" r="11" fill="rgba(255,255,255,.14)" stroke="#241d33" stroke-width="3"/><path d="M58 58 h4 M36 54 l-8 -4 M84 54 l8 -4" stroke="#241d33" stroke-width="3" stroke-linecap="round"/>'
      : av.accessory === "sunglasses"
      ? '<path d="M34 50 h52 l-4 16 q-1 6 -8 6 h-9 q-6 0 -7 -6 l-1 -4 h-2 l-1 4 q-1 6 -7 6 h-9 q-7 0 -8 -6Z" fill="#241d33"/><path d="M40 56 l10 -2 M66 56 l10 -2" stroke="rgba(255,255,255,.65)" stroke-width="3" stroke-linecap="round"/>'
      : av.accessory === "hat"
      ? '<ellipse cx="60" cy="34" rx="40" ry="8" fill="#ffd166"/><path d="M38 34 q4 -24 22 -24 q18 0 22 24Z" fill="#ffd166"/><path d="M38 30 h44" stroke="#ff8fb2" stroke-width="6"/>'
      : av.accessory === "cap"
      ? '<path d="M30 42 q2 -24 30 -24 q28 0 30 24Z" fill="#4cc9f0"/><ellipse cx="88" cy="44" rx="20" ry="6" fill="#2b7fff"/><circle cx="60" cy="18" r="4" fill="#fff"/>'
      : av.accessory === "headphones"
      ? '<path d="M27 64 q0 -40 33 -40 q33 0 33 40" fill="none" stroke="#241d33" stroke-width="7"/><rect x="18" y="56" width="15" height="26" rx="7" fill="#7c5cff"/><rect x="87" y="56" width="15" height="26" rx="7" fill="#7c5cff"/><circle cx="25" cy="69" r="4" fill="#38e1c6"/><circle cx="94" cy="69" r="4" fill="#38e1c6"/>'
      : av.accessory === "catears"
      ? '<path d="M34 38 L27 10 L54 25Z" fill="#ff8fb2"/><path d="M86 38 L93 10 L66 25Z" fill="#ff8fb2"/><path d="M36 31 L33 18 L46 25Z" fill="#ffd6e4"/><path d="M84 31 L87 18 L74 25Z" fill="#ffd6e4"/>'
      : av.accessory === "bow"
      ? '<path d="M78 24 l16 -9 v20Z M78 24 l-14 -10 v20Z" fill="#ff5d8f"/><circle cx="78" cy="24" r="5.5" fill="#ffd166"/>' : "";
    return '<svg class="cat-svg anim-breathe" viewBox="0 0 120 200" role="img" aria-label="Avatar">' +
      '<defs><clipPath id="clip-' + uid + '"><path d="M60 14 a34 34 0 1 1 -0.1 0 M38 92 q22 -12 44 0 l8 62 q2 18 -14 18 H44 q-16 0 -14 -18Z"/></clipPath>' +
      '<linearGradient id="water-' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#6ff5dd"/><stop offset="1" stop-color="#2b7fff"/></linearGradient></defs>' +
      hairBack +
      '<rect x="52" y="80" width="16" height="18" rx="7" fill="' + av.skin + '"/>' +
      outfitBody + outfitDetail + face +
      '<circle cx="28" cy="58" r="6" fill="' + av.skin + '"/><circle cx="92" cy="58" r="6" fill="' + av.skin + '"/>' +
      '<g clip-path="url(#clip-' + uid + ')"><g class="water-fill" style="transform:translateY(' + (186 - fillH) + 'px)">' +
      '<path d="M-10 8 Q 15 -4 40 8 T 90 8 T 140 8 V190 H-10Z" fill="url(#water-' + uid + ')" opacity="0.80">' +
      '<animateTransform attributeName="transform" type="translate" values="-14 0;14 0;-14 0" dur="3.2s" repeatCount="indefinite"/></path>' +
      '<circle cx="45" cy="46" r="4" fill="rgba(255,255,255,.65)"><animate attributeName="cy" values="80;14" dur="2.6s" repeatCount="indefinite"/></circle>' +
      '<circle cx="72" cy="60" r="3" fill="rgba(255,255,255,.55)"><animate attributeName="cy" values="95;20" dur="3.4s" repeatCount="indefinite"/></circle>' +
      '<circle cx="60" cy="38" r="2.4" fill="rgba(255,255,255,.6)"><animate attributeName="cy" values="70;10" dur="2.1s" repeatCount="indefinite"/></circle>' +
      '</g></g>' + bun + mohawk + spikes + fringe + brows + eye(47) + eye(73) +
      '<path d="M60 62 q2 4 -1 6" stroke="rgba(138,75,58,.7)" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      '<path d="M50 73 q10 9 20 0" stroke="#8a4b3a" stroke-width="3.2" fill="none" stroke-linecap="round"/>' +
      '<circle cx="37" cy="69" r="5.5" fill="rgba(255,143,178,.55)"/><circle cx="83" cy="69" r="5.5" fill="rgba(255,143,178,.55)"/>' + acc +
      '<path d="M34 104 q-12 22 -6 40" stroke="' + av.skin + '" stroke-width="10" fill="none" stroke-linecap="round"/>' +
      '<path d="M84 106 q14 10 13 30" stroke="' + av.skin + '" stroke-width="10" fill="none" stroke-linecap="round"/>' +
      '<rect x="88" y="116" width="18" height="40" rx="9" fill="' + av.bottle + '"/>' +
      '<path d="M88 132 q9 6 18 0 v15 q0 9 -9 9 q-9 0 -9 -9Z" fill="rgba(43,127,255,.55)"/>' +
      '<rect x="91.5" y="121" width="4" height="27" rx="2" fill="rgba(255,255,255,.65)"/>' +
      '<rect x="92" y="106" width="10" height="12" rx="3.5" fill="#241d33"/>' +
      '<rect x="94" y="102" width="6" height="6" rx="2" fill="#4cc9f0"/>' +
      '<circle cx="97" cy="138" r="6.5" fill="' + av.skin + '"/>' +
      '<ellipse cx="46" cy="184" rx="11" ry="6" fill="#241d33"/><ellipse cx="74" cy="184" rx="11" ry="6" fill="#241d33"/></svg>';
  }
  /* ---------- modal ---------- */
  var lastFocus = null;
  function setBackgroundInert(on) {
    // While a dialog is open the page behind it must not take focus/clicks.
    $$(".topbar,#viewport,#tabbar").forEach(function (el) {
      el.inert = !!on;
      if (on) el.setAttribute("aria-hidden", "true");
      else el.removeAttribute("aria-hidden");
    });
  }
  function modal(html, opts) {
    opts = opts || {};
    var root = $("#modal-root");
    lastFocus = document.activeElement;
    root.innerHTML = '<div class="modal-back"><div class="modal glass" role="dialog" aria-modal="true">' + html + "</div></div>";
    document.body.classList.add("modal-open"); modal.stickyOpen = !!opts.sticky;
    setBackgroundInert(true);
    var back = $(".modal-back", root);
    if (!opts.sticky) back.addEventListener("click", function (e) { if (e.target === e.currentTarget) closeModal(); });
    // Focus trap: Tab cycles inside the dialog instead of escaping behind it.
    back.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var focusable = $$("button:not([disabled]),input,select,textarea,a[href],[tabindex]", back)
        .filter(function (el) { return el.getClientRects().length > 0 || el === document.activeElement; });
      if (!focusable.length) return;
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    var first = $("button,input,select", back);
    if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) {} }, 60);
    return $(".modal", root);
  }
  function closeModal() {
    var root = $("#modal-root"), back = $(".modal-back", root);
    document.body.classList.remove("modal-open"); modal.stickyOpen = false;
    setBackgroundInert(false); // before restoring focus to the opener
    if (!back) { root.innerHTML = ""; return; }
    if (st.settings.reducedMotion) { root.innerHTML = ""; }
    else {
      back.classList.add("closing");
      setTimeout(function () { if (back.parentNode) root.innerHTML = ""; }, 190);
    }
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && $(".modal-back") && !modal.stickyOpen) closeModal();
  });
  /* ---------- renderers ---------- */
  function setFill(el, pct) { if (el) el.style.transform = "scaleX(" + Math.max(0, Math.min(100, pct)) / 100 + ")"; }
  function renderWallet() {
    $("#w-points").textContent = st.points; $("#w-tokens").textContent = st.tokens;
    $("#w-dust").textContent = st.dust; $("#w-level").textContent = S.level();
  }
  function renderHome() {
    var pct = S.pct();
    var me = st.profile ? st.profile.name : "Tu";
    var html = '<div class="avatar-box">' + avatarSVG(st.avatar, pct, "me") +
      '<div class="avatar-name">' + esc(me) + '</div><div class="avatar-pct">' + pct + "%</div></div>";
    if (st.partner.linked) {
      var pp = Math.min(100, Math.round(st.partner.ml / st.partner.goal * 100));
      html += '<div class="avatar-box partner">' + avatarSVG(Object.assign({}, st.avatar, { outfit: "#ff8fb2", hair: "long" }), pp, "partner") +
        '<div class="avatar-name">' + esc(st.partner.name) + '</div><div class="avatar-pct">' + pp + "%</div></div>";
      $("#synergy-card").hidden = false;
      var syn = Math.round((pct + pp) / 2);
      setFill($("#synergy-fill"), syn);
      $("#synergy-text").textContent = "Sinergia " + syn + "% — " + (syn >= 100 ? "giornata perfetta in coppia! 💞" : "bevete insieme, gatti felici.");
    } else $("#synergy-card").hidden = true;
    $("#avatars").innerHTML = html;
    $("#ml-now").textContent = st.day.ml; $("#ml-goal").textContent = S.goalMl();
    setFill($("#progress-fill"), pct); $("#pct-label").textContent = pct + "%";
    var bar = $("#progress-bar");
    if (bar) { bar.setAttribute("aria-valuenow", String(pct));
      bar.setAttribute("aria-valuetext", st.day.ml + " di " + S.goalMl() + " ml, " + pct + "%"); }
    $("#hero-msg").textContent = pct >= 100 ? "Obiettivo raggiunto! I gatti fanno le fusa. 🎉"
      : pct >= 75 ? "Quasi fatto, ultimo sprint!" : pct >= 50 ? "Metà strada, bravissimo/a."
      : pct >= 25 ? "Buon inizio, continua così." : "Un sorso alla volta, i gatti guardano.";
    $("#milestones").innerHTML = [25, 50, 75, 100].map(function (m) {
      return '<div class="milestone' + (st.day.milestones.indexOf(m) > -1 ? " hit" : "") + '">' +
        (m === 100 ? "🏆" : "💧") + "<br>" + m + "%</div>";
    }).join("");
    renderWallet(); renderStats();
  }

  function dateKey(d) { var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day; }
  function mlOn(key) { return key === S.today() ? st.day.ml : (st.history[key] || 0); }
  // Each day judged against the goal that applied then (state.js).
  function streakDays() { return S.streaks().current; }
  function bestStreakDays() { return S.streaks().best; }
  var statsSig = "";
  function renderStats() {
    var goal = S.goalMl(), sig = st.day.ml + "|" + goal + "|" +
      JSON.stringify(st.history) + JSON.stringify(st.historyGoals);
    if (sig === statsSig) return; statsSig = sig;
    var streak = streakDays();
    $("#streak-label").textContent = "🔥 " + streak;
    $("#streak-sub").textContent = streak > 0
      ? streak + (streak === 1 ? " giorno" : " giorni") + " di fila all'obiettivo. Non spezzare la catena!"
      : "Raggiungi l'obiettivo oggi per accendere la streak 🔥";
    var days = ["Dom","Lun","Mar","Mer","Gio","Ven","Sab"], cols = "", i, d, ml, h;
    for (i = 6; i >= 0; i--) {
      d = new Date(); d.setDate(d.getDate() - i); ml = mlOn(dateKey(d));
      h = Math.max(4, Math.min(100, Math.round(ml / S.goalOn(dateKey(d)) * 100)));
      cols += '<div class="week-col"><b>' + (ml ? (ml >= 1000 ? (ml / 1000).toFixed(1).replace(".", ",") + "L" : ml) : "·") +
        '</b><div class="week-bar' + (i === 0 ? " today" : "") + '" style="height:' + h + '%"></div><small>' +
        days[d.getDay()] + "</small></div>";
    }
    $("#week-chart").innerHTML = cols;
    var cal = "";
    for (i = 27; i >= 0; i--) {
      d = new Date(); d.setDate(d.getDate() - i); ml = mlOn(dateKey(d));
      cal += '<div class="cal-day' + (ml >= S.goalOn(dateKey(d)) ? " hit" : ml > 0 ? " partial" : "") +
        (i === 0 ? " today" : "") + '" title="' + dateKey(d) + ": " + ml + " / " +
        S.goalOn(dateKey(d)) + ' ml">' + d.getDate() + "</div>";
    }
    $("#streak-cal").innerHTML = cal;
  }
  /* ---------- achievements ---------- */
  function lifetimeMl() {
    var t = st.day.ml;
    Object.keys(st.history).forEach(function (k) { t += st.history[k] || 0; });
    return t;
  }
  var BADGES = [
    ["first-sip","💧","Primo sorso","Registra la prima acqua",function(){return lifetimeMl()>0;}],
    ["goal-1","🎯","Obiettivo!","Raggiungi il 100% un giorno",function(){return S.pct()>=100||Object.keys(st.history).some(function(k){return st.history[k]>=S.goalOn(k);});}],
    ["streak-3","🔥","In serie","3 giorni di streak",function(){return bestStreakDays()>=3;}],
    ["streak-7","🌋","Inarrestabile","7 giorni di streak",function(){return bestStreakDays()>=7;}],
    ["litres-10","🪣","10 litri","10 L bevuti in totale",function(){return lifetimeMl()>=10000;}],
    ["litres-50","🌊","50 litri","50 L bevuti in totale",function(){return lifetimeMl()>=50000;}],
    ["cat-1","🐱","Primo gatto","Trova il tuo primo gatto",function(){return ownedIds().length>=1;}],
    ["cat-10","🐾","Branco","10 gatti in collezione",function(){return ownedIds().length>=10;}],
    ["cat-50","🏰","Santuario","50 gatti in collezione",function(){return ownedIds().length>=50;}],
    ["cat-100","👑","Leggenda felina","Tutti i 100 gatti!",function(){return ownedIds().length>=100;}],
    ["rare","💎","Rarità","Trova un Epico o superiore",function(){return ownedIds().some(function(id){var c=D.catById(id);return c&&["epico","leggendario","mitico"].indexOf(c.rarity)>-1;});}],
    ["pulls-10","🎰","Gacha lover","10 estrazioni",function(){return (st.counters.pulls||0)>=10;}],
    ["pets-25","💗","Coccolone","Accarezza i gatti 25 volte",function(){return (st.counters.pets||0)>=25;}],
    ["level-5","⭐","Keeper Lv5","Raggiungi il livello 5",function(){return S.level()>=5;}],
    ["level-10","🌟","Keeper Lv10","Raggiungi il livello 10",function(){return S.level()>=10;}],
    ["partner","💞","In coppia","Collega il partner",function(){return !!st.partner.linked;}]
  ];
  function checkBadges(announce) {
    // Unknown badge ids from a tampered/older save must not inflate the count.
    var known = {};
    BADGES.forEach(function (b) { known[b[0]] = true; });
    Object.keys(st.badges).forEach(function (k) {
      if (!known[k]) delete st.badges[k];
    });
    var fresh = [];
    BADGES.forEach(function (b) {
      if (!st.badges[b[0]] && b[4]()) { st.badges[b[0]] = Date.now(); fresh.push(b); }
    });
    if (fresh.length) {
      S.save();
      if (announce) fresh.forEach(function (b) { toast("🏅 Achievement: " + b[1] + " " + b[2]); beep(1320); });
    }
    return fresh;
  }
  var badgesSig = "";
  function renderBadges() {
    checkBadges(false);
    var sig = Object.keys(st.badges).sort().join(",");
    if (sig === badgesSig) return; badgesSig = sig;
    var n = Object.keys(st.badges).length;
    $("#badge-count").textContent = "— " + n + "/" + BADGES.length;
    $("#badges").innerHTML = BADGES.map(function (b) {
      return '<div class="badge' + (st.badges[b[0]] ? " unlocked" : "") + '"><div class="ico">' + b[1] +
        "</div><b>" + b[2] + "</b><small>" + b[3] + "</small></div>";
    }).join("");
  }
  function ownedIds() { return Object.keys(st.owned).map(Number); }
  var roomSig = "";
  function renderRoom() {
    if (S.applyRoomDecay()) S.save();
    // Rebuilding the room on every renderAll (e.g. adding water) reset the
    // wandering cats and stole keyboard focus: rebuild only on real change.
    var sig = st.room.skin + "|" + st.activeCats.join(",") + "|" +
      st.activeCats.map(function (cid) {
        var c = D.catById(cid); return c ? catName(c) + ":" + (st.owned[cid] || 0) : "?";
      }).join("|") + "|" + (ownedIds().length > 0);
    if (sig === roomSig) { renderRoomBars(); return; }
    roomSig = sig;
    var room = $("#room");
    room.className = "room" + (st.room.skin !== "default" ? " skin-" + st.room.skin : "");
    $("#room-skin-label").textContent = st.room.skin === "zen" ? "· Giardino Zen 🎋"
      : st.room.skin === "sunset" ? "· Terrazza al Tramonto 🌇" : "";
    var skinBtn = $("#btn-skin-default");
    if (skinBtn) skinBtn.hidden = st.room.skin === "default";
    var catsHtml = st.activeCats.map(function (cid, i) {
      var cat = D.catById(cid); if (!cat) return "";
      var x = 14 + (i * 52) % 300, y = -((i % 3) * 36);
      return '<div class="room-cat" role="button" tabindex="0" data-pet="' + cid +
        '" data-x="' + x + '" data-y="' + y +
        '" style="transform:translate3d(' + x + "px," + y + 'px,0)" title="' + esc(catName(cat)) +
        '" aria-label="Accarezza ' + esc(catName(cat)) + '">' +
        '<span class="heart">💗</span>' + catSVG(cat) + "</div>";
    }).join("");
    var emptyMsg = ownedIds().length
      ? "Stanza vuota: scegli fino a 6 gatti dall'album nel Gacha 🐾"
      : "Nessun gatto ancora: fai una estrazione nel Gacha! 🎰";
    room.innerHTML = (catsHtml || '<p class="muted" style="padding:18px">' + emptyMsg + "</p>") +
      '<div class="bowl food" title="Ciotola cibo">🥣</div><div class="bowl water" title="Ciotola acqua">💧</div>';
    $$(".room-cat", room).forEach(function (el) {
      function pet() {
        if (!guard("pet:" + el.dataset.pet, 300)) return;
        st.counters.pets = (st.counters.pets || 0) + 1;
        // XP only while happiness actually rises: no infinite petting farm.
        var gained = st.room.happiness < 100;
        if (gained) { st.xp += 2; st.room.happiness = Math.min(100, st.room.happiness + 3); }
        S.save();
        el.classList.remove("petted"); void el.offsetWidth; el.classList.add("petted");
        beep(880); toast(gained ? "Fusa! +2 XP 💗" : "Fusa a volontà 💗");
        checkBadges(true); renderWallet(); renderRoomBars();
      }
      el.addEventListener("click", pet);
      el.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pet(); }
      });
    });
    renderRoomBars();
    $("#active-cats").innerHTML = st.activeCats.length ? st.activeCats.map(function (cid) {
      var c = D.catById(cid); if (!c) return ""; return '<span class="chip">' + esc(catName(c)) + " " + "⭐".repeat(Math.min(5, st.owned[cid] || 1)) + "</span>";
    }).join("") : '<span class="muted">Nessuno in stanza — tocca un gatto nell\'album per aggiungerlo.</span>';
  }
  function renderRoomBars() {
    var r = st.room;
    $("#room-bars").innerHTML = [["🍗 Fame (sazietà)", r.hunger], ["💧 Sete (idratazione)", r.thirst], ["💗 Felicità", r.happiness]]
      .map(function (b) { return '<div class="bar-row"><span>' + b[0] + '</span><div class="progress" role="progressbar" aria-label="' + b[0] + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + b[1] + '"><div class="fill" style="transform:scaleX(' + b[1] / 100 + ')"></div></div><b>' + b[1] + "%</b></div>"; }).join("");
  }
  var albumBuilt = false;
  function renderGacha() {
    var n = ownedIds().length;
    $("#gacha-info").textContent = "Token: " + st.tokens + " · Collezione: " + n + "/100 · Polvere di Fusa: " + st.dust + " ✨";
    $("#album-count").textContent = "— " + n + "/100";
    var album = $("#album");
    if (!albumBuilt) {
      albumBuilt = true;
      album.innerHTML = D.cats.map(function (cat) {
        return '<div class="album-cell locked" data-cat="' + cat.id + '" role="button" tabindex="0">' +
          '<span class="rarity-dot" style="background:' + cat.rarityColor + '"></span>' +
          '<span class="album-art"></span><span class="stars"></span></div>';
      }).join("");
      $$(".album-cell", album).forEach(function (el) {
        function open() { openCat(Number(el.dataset.cat)); }
        el.addEventListener("click", open);
        el.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
      });
    }
    $$(".album-cell", album).forEach(function (el) {
      var cat = D.catById(Number(el.dataset.cat)), have = !!st.owned[cat.id];
      var sig = (have ? "1" : "0") + ":" + (st.owned[cat.id] || 0) + ":" + catName(cat);
      if (el.dataset.sig === sig) return;
      el.dataset.sig = sig;
      el.classList.toggle("locked", !have);
      el.title = have ? catName(cat) : "???";
      el.setAttribute("aria-label", have
        ? catName(cat) + ", " + cat.rarityLabel
        : "Gatto misterioso, non ancora trovato");
      $(".album-art", el).innerHTML = catSVG(cat, !have);
      $(".stars", el).textContent = have && st.owned[cat.id] > 1 ? "⭐".repeat(Math.min(5, st.owned[cat.id])) : "";
    });
    renderBadges();
  }
  function openCat(cid) {
    var cat = D.catById(cid); if (!cat) return;
    var have = !!st.owned[cat.id];
    var m = modal('<div class="reveal-cat">' + catSVG(cat, !have) + "</div><h3>" +
      (have ? esc(catName(cat)) : "Gatto misterioso") + "</h3>" +
      (have && catName(cat) !== cat.name ? '<p class="muted small">Nome originale: ' + esc(cat.name) + "</p>" : "") +
      '<p style="color:' + cat.rarityColor + ';font-weight:800">' + cat.rarityLabel + "</p>" +
      "<p>" + (have ? esc(cat.description) : "Non ancora trovato. Bevi, guadagna token, estrai!") + "</p>" +
      (have ? '<label class="field">Soprannome tuo<input id="cat-nick" type="text" maxlength="24" value="' +
        esc(st.catNames[cat.id] || "") + '" placeholder="' + esc(cat.name) + '"></label>' +
        '<div class="row center wrap" style="margin-top:12px"><button class="btn primary" id="cat-save">Salva nome</button>' +
        '<button class="btn" id="cat-room">' +
        (st.activeCats.indexOf(cat.id) > -1 ? "🏠 Togli dalla stanza" : "🏠 Metti in stanza") +
        '</button><button class="btn ghost" id="cat-close">Chiudi</button></div>'
        : '<button class="btn primary" id="cat-close">Chiudi</button>'));
    $("#cat-close", m).addEventListener("click", closeModal);
    var nickInput = $("#cat-nick", m);
    if (nickInput) nickInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); var b = $("#cat-save", m); if (b) b.click(); }
    });
    var roomBtn = $("#cat-room", m);
    if (roomBtn) roomBtn.addEventListener("click", function () {
      var i = st.activeCats.indexOf(cat.id);
      if (i > -1) {
        st.activeCats.splice(i, 1);
        toast("🐾 " + catName(cat) + " riposa fuori dalla stanza.");
      } else if (st.activeCats.length >= 6) {
        toast("Stanza piena (6 gatti): togliene uno prima 🏠"); return;
      } else {
        st.activeCats.push(cat.id);
        toast("🏠 " + catName(cat) + " è in stanza!");
      }
      S.save(); closeModal(); renderRoom(); syncHeight(false);
    });
    var saveBtn = $("#cat-save", m);
    if (saveBtn) saveBtn.addEventListener("click", function () {
      var v = $("#cat-nick", m).value.trim().slice(0, 24);
      if (v) st.catNames[cat.id] = v; else delete st.catNames[cat.id];
      S.save(); closeModal(); toast("🐾 Ora si chiama " + catName(cat));
      renderGacha(); renderRoom();
    });
  }
  var shopBuilt = false;
  function renderShop() {
    var lvl = S.level();
    $("#shop-info").textContent = "Livello Keeper " + lvl + " · Punti " + st.points + " 💧 — nuovi articoli si sbloccano salendo di livello.";
    var grid = $("#shop-grid");
    if (!shopBuilt) {
      shopBuilt = true;
      grid.innerHTML = D.shop.map(function (item) {
        return '<div class="shop-item" data-item="' + item.id + '"><div class="ico">' + item.icon + "</div><b>" + esc(item.name) + "</b>" +
          "<p>" + esc(item.desc) + '</p><small class="price"></small>' +
          '<button class="btn" data-buy="' + item.id + '">Compra</button></div>';
      }).join("");
      $$("[data-buy]", grid).forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!guard("buy:" + btn.dataset.buy, 450)) return;
          var item = D.shop.filter(function (i) { return i.id === btn.dataset.buy; })[0];
          if (!item || S.level() < item.minLevel) return;
          // Owned room skins re-apply for free; never charge twice for a skin.
          if (item.type === "skin" && st.inventory[item.id] > 0) {
            st.room.skin = item.id; S.save(); beep(740);
            toast("🏠 Stanza: " + item.name.replace(/^Skin stanza: /, ""));
            renderShop(); renderRoom(); renderWallet(); return;
          }
          if (st.points < item.price) return;
          st.points -= item.price;
          // XP only the first time an item is owned: repeat kibble buys
          // must not farm Keeper levels.
          var firstBuy = !(st.inventory[item.id] > 0);
          if (item.type === "skin") {
            st.room.skin = item.id; st.inventory[item.id] = 1;
            toast("Skin stanza applicata: " + item.name);
          }
          else st.inventory[item.id] = (st.inventory[item.id] || 0) + 1;
          if (firstBuy) st.xp += 5;
          S.save(); beep(740); toast(item.icon + " " + item.name + " acquistato!");
          checkBadges(true); renderShop(); renderRoom(); renderWallet();
        });
      });
    }
    $$(".shop-item", grid).forEach(function (el) {
      var item = D.shop.filter(function (i) { return i.id === el.dataset.item; })[0];
      var locked = lvl < item.minLevel, afford = st.points >= item.price;
      var ownedSkin = item.type === "skin" && st.inventory[item.id] > 0;
      var activeSkin = ownedSkin && st.room.skin === item.id;
      el.classList.toggle("locked", locked && !ownedSkin);
      $(".price", el).textContent = ownedSkin
        ? (activeSkin ? "✓ In uso" : "Già tua")
        : locked ? "🔒 Livello " + item.minLevel : item.price + " 💧";
      var btn = $("[data-buy]", el);
      btn.textContent = activeSkin ? "In uso ✓" : ownedSkin ? "Applica" : "Compra";
      btn.disabled = activeSkin || (!ownedSkin && (locked || !afford));
      btn.classList.toggle("primary", ownedSkin ? !activeSkin : afford && !locked);
    });
    var invSig = JSON.stringify(st.inventory);
    if (invSig === renderShop._invSig) return;
    renderShop._invSig = invSig;
    var inv = Object.keys(st.inventory).filter(function (k) {
      return st.inventory[k] > 0 && D.shop.some(function (i) { return i.id === k; });
    });
    $("#inventory").innerHTML = inv.length ? inv.map(function (k) {
      var item = D.shop.filter(function (i) { return i.id === k; })[0];
      return '<span class="chip">' + item.icon + " " + esc(item.name) + " ×" + st.inventory[k] + "</span>";
    }).join("") : '<span class="muted">Vuoto — compra qualcosa per i gatti.</span>';
  }
  /* ---------- Avatar Studio v2 ---------- */
  var AV_DEFAULTS = { skin:"#f2c29b", faceShape:"round", hair:"short", fringe:"side",
    hairColor:"#3b2a20", hairHighlight:"none", eyes:"#4a3226", eyeShape:"round",
    lashes:false, outfit:"#7c5cff", outfitStyle:"hoodie", accessory:"none", bottle:"#38e1c6" };
  var STUDIO_CATS = [
    ["viso", "😊 Viso", [
      ["skin", "Tono pelle", "swatch", ["#ffe0bd","#f7cf9f","#f2c29b","#dba06b","#c07f4e","#96582f","#6f4527","#4a2c17"]],
      ["faceShape", "Forma del viso", "chip", [["round","Rotondo"],["oval","Ovale"],["square","Squadrato"],["heart","A cuore"]]]
    ]],
    ["capelli", "💇 Capelli", [
      ["hair", "Taglio", "chip", [["short","Corto"],["long","Lungo"],["bob","Bob"],["bun","Chignon"],["spiky","Spiky"],["mohawk","Mohawk"],["bald","Calvo"]]],
      ["fringe", "Frangia", "chip", [["side","Laterale"],["straight","Dritta"],["curtain","A tendina"],["none","Nessuna"]]],
      ["hairColor", "Colore", "swatch", ["#241d33","#3b2a20","#6b4423","#a9713a","#d9a441","#e8e3d9","#b388ff","#ff8fb2","#ff5d5d","#38e1c6","#4cc9f0"]],
      ["hairHighlight", "Riflessi", "swatch", ["none","#ffd166","#ff8fb2","#b388ff","#38e1c6","#ffffff"]]
    ]],
    ["occhi", "👀 Occhi", [
      ["eyeShape", "Forma", "chip", [["round","Rotondi"],["almond","A mandorla"],["happy","Felici ^ ^"],["sparkle","Sparkle ✨"]]],
      ["eyes", "Colore", "swatch", ["#241d33","#4a3226","#8a5a2b","#2e6b4f","#2b5ea7","#7c5cff","#ff5d8f"]],
      ["lashes", "Ciglia", "chip", [[false,"Senza"],[true,"Con ciglia"]]]
    ]],
    ["outfit", "👕 Outfit", [
      ["outfitStyle", "Stile", "chip", [["hoodie","Felpa"],["tee","T-shirt"],["dress","Vestito"],["sweater","Maglione"],["jacket","Giacca"]]],
      ["outfit", "Colore", "swatch", ["#7c5cff","#38e1c6","#ff8fb2","#ffd166","#4cc9f0","#43aa8b","#f94144","#f3722c","#577590","#241d33"]],
      ["bottle", "Borraccia", "swatch", ["#38e1c6","#4cc9f0","#ff8fb2","#ffd166","#b388ff","#241d33","#ffffff"]]
    ]],
    ["accessori", "🎧 Accessori", [
      ["accessory", "Accessorio", "chip", [["none","Nessuno"],["glasses","👓 Occhiali"],["sunglasses","🕶️ Da sole"],["hat","👒 Cappello"],["cap","🧢 Berretto"],["headphones","🎧 Cuffie"],["catears","🐱 Orecchie gatto"],["bow","🎀 Fiocco"]]]
    ]]
  ];
  var studioCat = "viso", previewFill = null, studioBuilt = false;
  function updateStudioPreview(pop) {
    var stage = $("#studio-stage-art");
    if (!stage) return;
    var fill = previewFill == null ? S.pct() : previewFill;
    stage.innerHTML = avatarSVG(st.avatar, fill, "studio");
    if (pop && !st.settings.reducedMotion) {
      stage.classList.remove("studio-pop"); void stage.offsetWidth; stage.classList.add("studio-pop");
    }
    var sub = $("#studio-sub");
    if (sub) sub.textContent = "💧 Riempimento " + fill + "%" + (previewFill == null ? " (di oggi)" : " (anteprima)");
    var slider = $("#fill-slider");
    if (slider && previewFill == null) slider.value = S.pct();
  }
  function renderStudio() {
    var preview = $("#studio-preview");
    if (!studioBuilt) {
      studioBuilt = true;
      preview.innerHTML =
        '<div class="studio-stage">' +
        '<span class="blob" style="width:70px;height:70px;left:8%;top:12%;background:#7c5cff"></span>' +
        '<span class="blob" style="width:46px;height:46px;right:10%;top:22%;background:#38e1c6;animation-delay:-2s"></span>' +
        '<span class="blob" style="width:34px;height:34px;right:20%;bottom:16%;background:#ff8fb2;animation-delay:-3.4s"></span>' +
        '<div class="studio-preview"><div class="studio-main" id="studio-stage-art"></div>' +
        '<div class="studio-partner" id="studio-partner" hidden></div></div>' +
        '<div class="studio-name" id="studio-name"></div><div class="studio-sub" id="studio-sub"></div>' +
        '<label class="fill-preview">💧 Anteprima acqua <input id="fill-slider" type="range" min="0" max="100" step="1" value="0"></label>' +
        '<div class="studio-actions">' +
        '<button class="btn" id="studio-random">🎲 Sorprendimi</button>' +
        '<button class="btn ghost" id="studio-reset">↺ Reset</button>' +
        '<button class="btn primary" id="studio-save">💾 Salva avatar</button></div></div>' +
        '<div class="cat-tabs" role="tablist">' + STUDIO_CATS.map(function (c) {
          return '<button class="cat-tab" role="tab" data-cat="' + c[0] + '">' + c[1] + "</button>";
        }).join("") + "</div>" +
        '<div id="studio-panel"></div>';
      $$(".cat-tab", preview).forEach(function (tab) {
        tab.addEventListener("click", function () {
          if (studioCat === tab.dataset.cat) return;
          studioCat = tab.dataset.cat; beep(540); renderStudioPanel(); syncHeight();
        });
        tab.addEventListener("keydown", function (e) {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          var all = $$(".cat-tab", preview), i = all.indexOf(tab);
          var next = all[(i + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length];
          e.preventDefault(); next.focus(); next.click();
        });
      });
      $("#fill-slider").addEventListener("input", function (e) {
        previewFill = Number(e.target.value); updateStudioPreview(false);
      });
      $("#fill-slider").addEventListener("change", function () {
        setTimeout(function () { previewFill = null; updateStudioPreview(false); }, 1600);
      });
      $("#studio-random").addEventListener("click", function () {
        if (!guard("studio-random", 350)) return;
        STUDIO_CATS.forEach(function (c) { c[2].forEach(function (row) {
          var opts = row[3], pick = opts[Math.floor(Math.random() * opts.length)];
          st.avatar[row[0]] = row[2] === "chip" ? pick[0] : pick;
        }); });
        S.save(); beep(880); updateStudioPreview(true); renderStudioPanel(); renderHome();
        toast("🎲 Nuovo look a sorpresa!");
      });
      $("#studio-reset").addEventListener("click", function () {
        st.avatar = Object.assign({}, AV_DEFAULTS); S.save(); beep(440);
        updateStudioPreview(true); renderStudioPanel(); renderHome(); toast("↺ Avatar ripristinato.");
      });
      $("#studio-save").addEventListener("click", function () {
        if (!guard("studio-save", 500)) return;
        S.save(); beep(990); confetti(); updateStudioPreview(true);
        toast("💾 Avatar salvato, " + (st.profile ? st.profile.name : "Keeper") + "!");
        renderHome();
      });
      renderStudioPanel();
    }
    $("#studio-name").textContent = st.profile ? st.profile.name : "Il tuo avatar";
    var partnerBox = $("#studio-partner");
    if (st.partner.linked) {
      partnerBox.hidden = false;
      var pp = Math.min(100, Math.round(st.partner.ml / st.partner.goal * 100));
      partnerBox.innerHTML = avatarSVG(Object.assign({}, st.avatar, { outfit: "#ff8fb2", hair: "long", accessory: "bow" }), pp, "studiopartner") +
        "<small>💞 " + esc(st.partner.name) + " · " + pp + "%</small>";
    } else partnerBox.hidden = true;
    updateStudioPreview(false);
    var p = st.profile;
    $("#profile-box").innerHTML = p
      ? "<p><b>" + esc(p.name) + "</b> · " + p.age + " anni · " + p.weight + " kg · " + p.height + " cm<br>" +
        "Obiettivo: <b>" + p.goal + " ml</b> (stagionale) · Livello Keeper " + S.level() + " · " + st.xp + " XP</p>"
      : '<p class="muted">Completa il profilo per un obiettivo su misura.</p>';
    var goalInput = $("#goal-override");
    if (document.activeElement !== goalInput) goalInput.value = S.goalMl();
    $("#btn-sound").textContent = st.settings.sound ? "🔊 Suoni: on" : "🔇 Suoni: off";
    renderNotify();
    renderPartner();
  }
  function renderStudioPanel() {
    $$(".cat-tab").forEach(function (t) {
      t.classList.toggle("sel", t.dataset.cat === studioCat);
      t.setAttribute("aria-selected", t.dataset.cat === studioCat ? "true" : "false");
    });
    var cat = STUDIO_CATS.filter(function (c) { return c[0] === studioCat; })[0];
    var panel = $("#studio-panel");
    panel.innerHTML = '<div class="studio-panel">' + cat[2].map(function (row) {
      var key = row[0], label = row[1], kind = row[2], opts = row[3];
      var btns = opts.map(function (o) {
        var val = kind === "chip" ? o[0] : o;
        var sel = st.avatar[key] === val || String(st.avatar[key]) === String(val);
        if (kind === "swatch")
          return '<button class="swatch' + (val === "none" ? " none" : "") + (sel ? " sel" : "") +
            '" data-studio="' + key + '" data-val="' + val + '" style="' +
            (val === "none" ? "" : "background:" + val) + '" aria-label="' + label + " " + val + '"></button>';
        return '<button class="chip-btn' + (sel ? " sel" : "") + '" data-studio="' + key +
          '" data-val="' + val + '">' + o[1] + "</button>";
      }).join("");
      return '<div class="opt-row"><span class="lbl">' + label + "</span>" + btns + "</div>";
    }).join("") + "</div>";
    $$("[data-studio]", panel).forEach(function (el) {
      el.addEventListener("click", function () {
        var key = el.dataset.studio, val = el.dataset.val;
        if (key === "lashes") val = val === "true";
        if (st.avatar[key] === val) return;
        st.avatar[key] = val; S.save(); beep(560);
        $$('[data-studio="' + key + '"]', panel).forEach(function (b) {
          b.classList.toggle("sel", b === el);
        });
        updateStudioPreview(true); renderHome();
      });
    });
  }
  function myCode() {
    if (!st.partner.code) { st.partner.code = "CAT-" + Math.random().toString(36).slice(2, 8).toUpperCase(); S.save(); }
    return st.partner.code;
  }
  function renderPartner() {
    var box = $("#partner-box");
    if (st.partner.linked) {
      box.innerHTML = "<p>💞 Collegato/a con <b>" + esc(st.partner.name) + "</b> — progressi condivisi in Home.</p>" +
        '<div class="row wrap"><button class="btn" id="btn-poke2">👉 Poke</button>' +
        '<button class="btn ghost danger" id="btn-unlink">Scollega</button></div>';
      $("#btn-poke2").addEventListener("click", poke);
      $("#btn-unlink").addEventListener("click", function () {
        st.partner = { linked: false, name: "", code: st.partner.code, ml: 0, goal: 2000 };
        S.save(); renderPartner(); renderHome(); toast("Partner scollegato.");
      });
      return;
    }
    // A re-render (sound toggle, studio…) must not eat a half-typed code.
    var prevCode = $("#partner-code", box), prevName = $("#partner-name", box);
    var keepCode = prevCode ? prevCode.value : "", keepName = prevName ? prevName.value : "";
    box.innerHTML = '<p class="muted">Il mio QR / codice (valido per il pairing con consenso):</p>' +
      '<div class="qr-box" id="qr-box"></div><p style="text-align:center"><b>' + myCode() + "</b></p>" +
      '<label class="field">Codice del partner<input id="partner-code" type="text" maxlength="20" placeholder="CAT-XXXXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>' +
      '<label class="field">Nome del partner<input id="partner-name" type="text" maxlength="40" placeholder="es. Giulia" autocomplete="off"></label>' +
      '<button class="btn primary" id="btn-link" style="margin-top:10px">Scansiona / collega</button>';
    $("#partner-code").value = keepCode; $("#partner-name").value = keepName;
    drawQR($("#qr-box"), "catsip://pair/" + myCode());
    $("#btn-link").addEventListener("click", function () {
      var code = $("#partner-code").value.trim().toUpperCase();
      var name = $("#partner-name").value.trim() || "Partner";
      if (!/^CAT-[A-Z0-9]{4,}$/.test(code)) { toast("Codice non valido (formato CAT-XXXXXX)."); return; }
      var m = modal("<h3>💞 Richiesta di collegamento</h3><p><b>" + esc(name) + "</b> vorrebbe collegarsi con te per condividere " +
        "i progressi dell'acqua e sbloccare i gatti insieme. Accetti?</p>" +
        '<div class="row center"><button class="btn primary" id="consent-yes">Accetto</button>' +
        '<button class="btn ghost" id="consent-no">Rifiuto</button></div>');
      $("#consent-no", m).addEventListener("click", closeModal);
      $("#consent-yes", m).addEventListener("click", function () {
        st.partner.linked = true; st.partner.name = name;
        st.partner.ml = Math.round(st.partner.goal * (0.3 + Math.random() * 0.5));
        S.save(); closeModal(); confetti(); beep(990);
        toast("Collegati! Sinergia attiva in Home 💞");
        renderPartner(); renderHome();
      });
    });
    ["#partner-code", "#partner-name"].forEach(function (sel) {
      $(sel).addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); $("#btn-link").click(); }
      });
    });
  }
  function drawQR(el, text) {
    function fallback() { el.innerHTML = '<div class="chip" style="font-size:15px;padding:14px">📷 ' + esc(text) + "</div>"; }
    if (window.QRCode) { try { new window.QRCode(el, { text: text, width: 160, height: 160 }); return; } catch (e) {} }
    if (drawQR.loading) { drawQR.loading.then(function () { drawQR(el, text); }, fallback); return; }
    drawQR.loading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js";
      s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
    drawQR.loading.then(function () {
      try { el.innerHTML = ""; new window.QRCode(el, { text: text, width: 160, height: 160 }); }
      catch (e) { fallback(); }
    }, fallback);
  }
  function poke() {
    if (!guard("poke", 600)) return;
    st.counters.pokes = (st.counters.pokes || 0) + 1;
    beep(1040); toast("👉 Poke inviato a " + (st.partner.name || "partner") + ": bevi un sorso! 💧");
    // Simulated partner progress at most once per 30 min: no poke farming.
    if (Date.now() - (st.partner.lastPokeAt || 0) >= 30 * 60000) {
      st.partner.lastPokeAt = Date.now();
      st.partner.ml = Math.min(st.partner.goal, st.partner.ml + 100);
    }
    S.save(); renderHome();
  }
  function renderAll() {
    renderHome(); renderRoom(); renderGacha(); renderShop(); renderStudio(); renderBottle(); syncHeight();
  }
  /* ---------- water actions ---------- */
  function applyWater(result) {
    if (result.error) { toast("⚠️ " + result.error); return; }
    beep(result.delta > 0 ? 760 : 440);
    if (result.pointsEarned) toast("+" + result.delta + " ml · +" + result.pointsEarned + " punti 💧");
    else if (result.delta > 0 && result.creditedDelta === 0)
      toast("Totale aggiornato: " + st.day.ml + " ml (già conteggiato oggi)");
    else if (result.delta > 0) toast("+" + result.delta + " ml 💧");
    else toast("Totale aggiornato: " + st.day.ml + " ml (nessun punto extra)");
    checkBadges(true);
    result.newMilestones.forEach(function (m) {
      confetti(); beep(1180);
      toast(m === 100 ? "🏆 100%! Obiettivo raggiunto, +1 token gacha 🎟️" : "🎉 Traguardo " + m + "%!");
    });
    renderHome(); renderGacha(); renderShop(); updateStudioPreview(false); syncHeight();
    if (window.CatSipNotify) window.CatSipNotify.refresh();
  }
  $$("[data-add]").forEach(function (b) {
    b.addEventListener("click", function () { if (guard("add:" + b.dataset.add, 300)) applyWater(S.addWater(Number(b.dataset.add))); });
  });
  $("#manual-ml").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $("#btn-manual").click(); }
  });
  $("#btn-manual").addEventListener("click", function () {
    if (!guard("manual", 400)) return;
    var v = $("#manual-ml").value;
    if (v === "") { toast("Inserisci i ml totali di oggi."); return; }
    applyWater(S.setWaterTotal(Number(v)));
  });
  $("#btn-poke").addEventListener("click", poke);
  var ocrBusy = false;
  $("#ocr-file").addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = "";
    processOcrFile(file);
  });
  function processOcrFile(file) {
    if (!file || ocrBusy) return;
    if (file.type && file.type.indexOf("image/") !== 0) { toast("⚠️ Scegli uno screenshot WaterH per far investigare i gatti."); return; }
    if (file.size > 15 * 1024 * 1024) { toast("⚠️ Immagine troppo grande (max 15 MB)."); return; }
    ocrBusy = true;
    var previewUrl = "";
    try { previewUrl = URL.createObjectURL(file); } catch (e) {}
    var detectives = [D.cats[0], D.cats[57] || D.cats[1]];
    var thoughts = ["Hmm… dove sono i ml? 🔍", "Sniff sniff… acqua rilevata 💧",
      "Quel numero è sospetto… 🐾", "Quasi… i baffi vibrano! ✨"];
    var scanModal = modal(
      "<h3>🔍 I gatti investigano…</h3>" +
      '<div class="scan-stage">' +
        (previewUrl ? '<img class="scan-img" src="' + previewUrl + '" alt="Screenshot WaterH">' : "") +
        '<div class="scan-line" aria-hidden="true"></div>' +
        '<div class="scan-cat left">' + catSVG(detectives[0]) + "</div>" +
        '<div class="scan-cat right">' + catSVG(detectives[1]) + "</div>" +
        '<div class="scan-mag" aria-hidden="true">🔍</div>' +
        '<div class="scan-thought" id="scan-thought">' + thoughts[0] + "</div>" +
      "</div>" +
      '<p class="muted">I gatti stanno investigando il tuo screenshot…</p>',
      { sticky: true });
    var thoughtIdx = 0;
    var thoughtTimer = setInterval(function () {
      thoughtIdx = (thoughtIdx + 1) % thoughts.length;
      var el = $("#scan-thought", scanModal);
      if (el) el.textContent = thoughts[thoughtIdx];
    }, 1400);
    function finishScan() {
      clearInterval(thoughtTimer);
      if (previewUrl) setTimeout(function () { URL.revokeObjectURL(previewUrl); }, 400);
    }
    window.CatSipOCR.recognize(file).then(function (res) {
      ocrBusy = false; finishScan(); confirmOCR(res.ml, null, res);
    }).catch(function (err) {
      ocrBusy = false; finishScan(); confirmOCR("", err.message);
    });
    function confirmOCR(ml, note, res) {
      var delta = ml === "" ? 0 : Number(ml) - st.day.ml;
      var headline, sub;
      if (note) {
        headline = "🐱 I gatti non hanno trovato i ml";
        sub = "Nessun problema: inserisci il totale di oggi e ci pensiamo noi.";
      } else if (delta > 0) {
        headline = "🎉 Trovati! +" + delta + " ml";
        sub = "Totale di oggi: <b>" + ml + " ml</b>. I gatti approvano: ora qualche sorso! 💧";
      } else if (delta === 0) {
        headline = "🐾 Già tutto contato";
        sub = "Sei a <b>" + ml + " ml</b> oggi. I gatti dicono: un altro sorso non guasta.";
      } else {
        headline = "🔍 Trovati " + ml + " ml";
        sub = "È meno del totale attuale (" + st.day.ml + " ml): correggi se serve, poi conferma.";
      }
      var mm = modal("<h3>" + headline + "</h3><p>" + sub + "</p>" +
        (res && res.candidates && res.candidates.length > 1
          ? '<div class="row wrap center" style="margin:10px 0">' +
            res.candidates.slice(0, 3).map(function (c) {
              return '<button type="button" class="chip-btn ocr-chip" data-ml="' + c.value + '">' +
                c.value + " ml</button>";
            }).join("") + "</div>"
          : "") +
        '<label class="field">Totale bevuto oggi (ml)' +
        '<input id="ocr-ml" type="number" min="0" max="10000" inputmode="numeric" value="' + esc(ml) + '"></label>' +
        '<p class="muted small">I punti crescono solo con i nuovi ml bevuti.</p>' +
        '<div class="row center" style="margin-top:12px"><button class="btn primary" id="ocr-yes">Conferma 💧</button>' +
        '<button class="btn ghost" id="ocr-no">Annulla</button></div>');
      $$(".ocr-chip", mm).forEach(function (chip) {
        chip.addEventListener("click", function () { $("#ocr-ml", mm).value = chip.dataset.ml; });
      });
      $("#ocr-ml", mm).addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); $("#ocr-yes", mm).click(); }
      });
      $("#ocr-no", mm).addEventListener("click", closeModal);
      $("#ocr-yes", mm).addEventListener("click", function () {
        var v = $("#ocr-ml", mm).value; closeModal();
        if (v === "") { toast("Inserisci i ml totali di oggi."); return; }
        applyWater(S.setWaterTotal(Number(v)));
      });
    }
  }
  /* ---------- input assistito: deep link ?ml=, Comandi rapidi, condivisione ---------- */
  var pendingInput = null;
  function confirmDeepLink(link) {
    if (!link) return;
    if (link.kind === "invalid") {
      toast("🐱 Valore ricevuto non valido: controlla il Comando rapido.");
      return;
    }
    if (link.kind === "shared-image") { consumeSharedImage(); return; }
    var d = IN.confirmDecision(st.day.ml, link.ml);
    if (!d.ok) { toast("🐱 Valore ricevuto non valido."); return; }
    var sub = d.delta > 0
      ? "Totale di oggi: <b>" + d.ml + " ml</b> (+" + d.delta + " ml). Confermi?"
      : d.isSame
        ? "Sei già a <b>" + d.ml + " ml</b> oggi. Confermi comunque?"
        : "È meno del totale attuale (" + d.currentMl + " ml): correggi se serve, poi conferma.";
    var mm = modal("<h3>💧 Acqua da " + esc(IN.sourceLabel(link.source)) + "</h3><p>" + sub + "</p>" +
      (link.candidates && link.candidates.length > 1
        ? '<div class="row wrap center" style="margin:10px 0">' +
          link.candidates.slice(0, 3).map(function (c) {
            return '<button type="button" class="chip-btn ocr-chip" data-ml="' + c.value + '">' +
              c.value + " ml</button>";
          }).join("") + "</div>"
        : "") +
      '<label class="field">Totale bevuto oggi (ml)' +
      '<input id="dl-ml" type="number" min="0" max="10000" inputmode="numeric" value="' + d.ml + '"></label>' +
      '<p class="muted small">Niente viene salvato senza la tua conferma. ' +
      'I punti crescono solo con i nuovi ml bevuti.</p>' +
      '<div class="row center" style="margin-top:12px"><button class="btn primary" id="dl-yes">Conferma 💧</button>' +
      '<button class="btn ghost" id="dl-no">Annulla</button></div>');
    $$(".ocr-chip", mm).forEach(function (chip) {
      chip.addEventListener("click", function () { $("#dl-ml", mm).value = chip.dataset.ml; });
    });
    $("#dl-ml", mm).addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); $("#dl-yes", mm).click(); }
    });
    $("#dl-no", mm).addEventListener("click", closeModal);
    $("#dl-yes", mm).addEventListener("click", function () {
      var v = $("#dl-ml", mm).value; closeModal();
      if (v === "") { toast("Inserisci i ml totali di oggi."); return; }
      applyWater(S.setWaterTotal(Number(v)));
    });
  }
  function consumeSharedImage() {
    if (!("caches" in window)) { toast("🐱 Condivisione non disponibile qui."); return; }
    caches.open("catsip-share-v1").then(function (c) {
      return c.match("/__catsip_shared_image__").then(function (res) {
        if (!res) { toast("🐱 Nessuno screenshot condiviso trovato."); return null; }
        return c.delete("/__catsip_shared_image__").then(function () { return res.blob(); });
      });
    }).then(function (blob) {
      if (blob) processOcrFile(new File([blob], "screenshot.png", { type: blob.type || "image/png" }));
    }).catch(function () { toast("🐱 Non riesco a leggere lo screenshot condiviso."); });
  }
  function handleIncomingInput() {
    if (!IN) return;
    var link = IN.parseDeepLink(location.search);
    if (!link) return;
    // Pulisci l'URL: un refresh non deve riproporre la conferma.
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
    if (!st.profile) { pendingInput = link; return; } // dopo l'onboarding
    setTimeout(function () { confirmDeepLink(link); }, 350);
  }
  /* ---------- gacha ---------- */
  function rollCat() {
    var total = D.rarities.reduce(function (a, r) { return a + r.weight; }, 0);
    var roll = Math.random() * total, rarity = D.rarities[0];
    for (var i = 0; i < D.rarities.length; i++) { roll -= D.rarities[i].weight; if (roll <= 0) { rarity = D.rarities[i]; break; } }
    var pool = D.cats.filter(function (c) { return c.rarity === rarity.key; });
    return pool[Math.floor(Math.random() * pool.length)];
  }
  $("#btn-buy-token").addEventListener("click", function () {
    if (!guard("buytoken", 450)) return;
    if (st.points < 100) { toast("Servono 100 punti 💧 (bevi 1000 ml nuovi)."); return; }
    st.points -= 100; st.tokens += 1; S.save(); beep(700);
    toast("🎟️ Token acquistato!"); renderAll();
  });
  var pulling = false;
  $("#btn-pull").addEventListener("click", function () {
    if (pulling) return;
    if (st.tokens < 1) { toast("Nessun token: compra con 100 punti o raggiungi il 100% oggi."); return; }
    pulling = true; $("#btn-pull").disabled = true;
    st.tokens -= 1; st.counters.pulls = (st.counters.pulls || 0) + 1;
    // Roll + credit NOW, reveal after the shake: closing/reloading the app
    // mid-animation must never eat the token without giving the cat.
    var cat = rollCat(), dup = !!st.owned[cat.id];
    var rarity = D.rarities.filter(function (r) { return r.key === cat.rarity; })[0];
    if (dup) { st.owned[cat.id] += 1; st.dust += rarity.dust; }
    else { st.owned[cat.id] = 1; if (st.activeCats.length < 6) st.activeCats.push(cat.id); }
    st.xp += 10; S.save();
    var cap = $("#capsule"); cap.classList.remove("shaking"); void cap.offsetWidth; cap.classList.add("shaking");
    beep(560);
    setTimeout(function () {
      if (cat.rarity === "epico" || cat.rarity === "leggendario" || cat.rarity === "mitico") confetti();
      beep(cat.rarity === "comune" ? 660 : 990);
      var m = modal('<div class="reveal-cat">' + catSVG(cat) + "</div><h3>" + esc(cat.name) + "</h3>" +
        '<p style="color:' + cat.rarityColor + ';font-weight:900;font-size:18px">' + cat.rarityLabel + "</p>" +
        "<p>" + esc(cat.description) + "</p>" +
        (dup ? "<p>Duplicato → +" + rarity.dust + " ✨ Polvere di Fusa e una stella ⭐</p>" : "<p>Nuovo gatto in collezione! 🎉</p>") +
        '<button class="btn primary" id="reveal-ok">Evviva!</button>');
      $("#reveal-ok", m).addEventListener("click", closeModal);
      pulling = false; $("#btn-pull").disabled = false;
      checkBadges(true); renderAll();
    }, st.settings.reducedMotion ? 60 : 1500);
  });
  /* ---------- room actions ---------- */
  function useFood() {
    // Cheapest first: never burn the gourmet salmon while kibble remains.
    var foods = ["kibble", "wetfood", "salmon"];
    for (var i = 0; i < foods.length; i++) {
      if (st.inventory[foods[i]] > 0) { st.inventory[foods[i]] -= 1; return foods[i]; }
    }
    return null;
  }
  $("#btn-feed").addEventListener("click", function () {
    if (!guard("btn-feed", 450)) return;
    if (st.room.hunger >= 100) { toast("🥣 Sono già sazi: cibo conservato per dopo."); return; }
    var foodId = useFood();
    if (!foodId) { toast("Nessun cibo in inventario: passa dallo Shop 🛍️"); return; }
    var food = D.shop.filter(function (i) { return i.id === foodId; })[0];
    st.room.hunger = Math.min(100, st.room.hunger + 35);
    st.room.happiness = Math.min(100, st.room.happiness + 5); st.xp += 3; S.save();
    beep(620); toast("🥣 Ciotola riempita (" + (food ? food.name : "cibo") + "), gatti felici!");
    renderAll();
  });
  $("#btn-water-bowl").addEventListener("click", function () {
    if (!guard("btn-water-bowl", 450)) return;
    if (st.room.thirst >= 100) { toast("💧 La ciotola è già piena."); return; }
    st.room.thirst = Math.min(100, st.room.thirst + 40); st.xp += 2; S.save();
    beep(700); toast("💧 Acqua fresca per i gatti."); renderAll();
  });
  $("#btn-play").addEventListener("click", function () {
    if (!guard("btn-play", 450)) return;
    if (st.room.happiness >= 100) { toast("🧶 Sono già felicissimi, lasciali riposare."); return; }
    st.room.happiness = Math.min(100, st.room.happiness + 15);
    st.room.hunger = Math.max(0, st.room.hunger - 5); st.xp += 4; S.save();
    beep(920); toast("🧶 Sessione di gioco completata!"); renderAll();
  });
  var skinDefaultBtn = $("#btn-skin-default");
  if (skinDefaultBtn) skinDefaultBtn.addEventListener("click", function () {
    st.room.skin = "default"; S.save(); beep(540);
    toast("🏠 Stanza classica ripristinata."); renderRoom(); renderShop();
  });
  /* ---------- profile actions ---------- */
  $("#goal-override").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $("#btn-goal").click(); }
  });
  $("#btn-goal").addEventListener("click", function () {
    var v = Number($("#goal-override").value);
    if (!st.profile) { toast("Completa prima l'onboarding."); return; }
    if (!(v >= 500 && v <= 6000)) { toast("Obiettivo tra 500 e 6000 ml."); return; }
    st.profile.goal = Math.round(v); S.save(); toast("🎯 Obiettivo: " + st.profile.goal + " ml"); renderAll();
  });
  $("#btn-sound").addEventListener("click", function () {
    st.settings.sound = !st.settings.sound; S.save(); renderStudio(); beep(660);
  });
  $("#btn-motion").addEventListener("click", function () {
    st.settings.reducedMotion = !st.settings.reducedMotion; S.save();
    document.body.classList.toggle("reduced-motion", st.settings.reducedMotion);
    toast(st.settings.reducedMotion ? "Animazioni ridotte." : "Animazioni complete."); syncHeight(false);
  });
  /* ---------- promemoria acqua (notifiche PWA) ---------- */
  var N = window.CatSipNotify;
  function notifySnapshot() {
    return {
      date: S.today(), ml: st.day.ml, goal: S.goalMl(),
      name: st.profile ? st.profile.name : "",
      lastDrinkAt: st.lastDrinkAt || 0,
      reminders: Object.assign({}, st.settings.reminders)
    };
  }
  function hourOptions(sel, allow24) {
    var out = "";
    for (var h = 0; h < (allow24 ? 25 : 24); h++)
      out += '<option value="' + h + '"' + (h === sel ? " selected" : "") + ">" +
        (h < 10 ? "0" : "") + h + ":00</option>";
    return out;
  }
  function renderNotify() {
    var box = $("#notify-box");
    if (!box || !N) return;
    var activeId = box.contains(document.activeElement) ? document.activeElement.id : "";
    var cfg = st.settings.reminders, perm = N.permission();
    var ios = N.isIOS(), standalone = N.isStandalone();
    var status, cls;
    if (perm === "unsupported") { status = "Notifiche non supportate da questo browser"; cls = "bad"; }
    else if (ios && !standalone) { status = "Su iPhone serve prima installare CatSip"; cls = "warn"; }
    else if (perm === "granted") { status = cfg.enabled ? "Promemoria attivi 🔔" : "Permesso concesso, promemoria spenti"; cls = cfg.enabled ? "ok" : "warn"; }
    else if (perm === "denied") { status = "Notifiche bloccate nelle impostazioni del telefono"; cls = "bad"; }
    else { status = "Permesso notifiche da chiedere"; cls = "warn"; }
    var pushSt = N.pushStatus ? N.pushStatus() : "unknown";
    var pushLine = pushSt === "registered"
      ? "🔔 Notifiche ad app chiusa attive."
      : pushSt === "not-configured"
        ? "🔔 Promemoria attivi con app aperta o in background."
        : pushSt === "unsupported"
          ? "🔔 Promemoria attivi con app aperta o in background."
          : "🔔 Le notifiche ad app chiusa si attivano con i promemoria.";
    var intervals = [[30, "Ogni 30 minuti"], [60, "Ogni ora"], [90, "Ogni ora e mezza"],
      [120, "Ogni 2 ore"], [180, "Ogni 3 ore"]];
    // Preserve a custom interval coming from another version/save instead of
    // silently showing (and then saving) the first option.
    if (!intervals.some(function (o) { return o[0] === cfg.intervalMin; }))
      intervals.push([cfg.intervalMin, "Ogni " + cfg.intervalMin + " minuti"]);
    box.innerHTML =
      '<div class="notify-status ' + cls + '"><span class="dot"></span>' + status + "</div>" +
      '<p class="muted small">' + pushLine + "</p>" +
      '<p class="muted small">Ti ricordo di bere durante la giornata, con azione rapida “+250 ml” ' +
      "direttamente dalla notifica. Niente promemoria se hai già raggiunto l'obiettivo.</p>" +
      '<div class="row wrap">' +
      (cfg.enabled
        ? '<button class="btn" id="notify-off">🔕 Disattiva promemoria</button>'
        : '<button class="btn primary" id="notify-on">🔔 Attiva promemoria</button>') +
      '<button class="btn ghost" id="notify-test">' +
      (pushSt === "registered" ? "Prova notifica ad app chiusa" : "Invia notifica di prova") +
      "</button></div>" +
      '<div class="notify-grid">' +
      '<label class="field">Frequenza<select id="notify-interval">' +
      intervals.map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === cfg.intervalMin ? " selected" : "") + ">" + o[1] + "</option>";
      }).join("") + "</select></label>" +
      '<label class="field">Dalle<select id="notify-start">' + hourOptions(cfg.startHour) + "</select></label>" +
      '<label class="field">Alle<select id="notify-end">' + hourOptions(cfg.endHour, true) + "</select></label>" +
      "</div>" +
      '<label class="notify-check"><input type="checkbox" id="notify-smart"' +
      (cfg.smartSkip ? " checked" : "") + "> Salta se ho bevuto da poco (smart)</label>" +
      (ios && !standalone
        ? '<div class="notify-note">📱 <b>iPhone:</b> le notifiche funzionano solo con CatSip installata ' +
          "(iOS 16.4+). In Safari tocca <b>Condividi → Aggiungi alla schermata Home</b>, poi apri " +
          "CatSip dall'icona e attiva i promemoria da lì.</div>"
        : "") +
      (!ios && !standalone
        ? '<div class="notify-note">📱 <b>Android:</b> per promemoria più affidabili installa CatSip ' +
          "(menu Chrome → <b>Installa app</b> / Aggiungi a schermata Home) e consenti le notifiche.</div>"
        : "") +
      (perm === "denied"
        ? '<div class="notify-note">🚫 Hai bloccato le notifiche: riattivale da ' +
          "<b>Impostazioni telefono → App → CatSip (o il browser) → Notifiche</b>, poi torna qui.</div>"
        : "") +
      '<p class="muted small" style="margin-top:12px">Come funziona: con le notifiche ad app chiusa attive ' +
      "i promemoria arrivano anche ad app completamente chiusa, su Android e su iPhone con CatSip " +
      "installata sulla schermata Home (iOS 16.4+), solo nella fascia oraria scelta e mai a obiettivo " +
      "raggiunto.</p>";
    function changed() {
      st.settings.reminder = cfg.enabled; S.save(); N.refresh(); syncHeight(false);
    }
    var onBtn = $("#notify-on", box), offBtn = $("#notify-off", box);
    if (onBtn) onBtn.addEventListener("click", function () {
      if (!guard("notify-on", 600)) return;
      N.requestPermission().then(function (result) {
        if (result === "granted") {
          cfg.enabled = true; changed();
          N.registerPeriodicSync();
          N.subscribePush().then(function () { renderNotify(); syncHeight(false); });
          toast("🔔 Promemoria attivi: ci pensano i gatti.");
          N.showReminder(true);
        } else if (result === "denied") {
          toast("🚫 Notifiche bloccate: sbloccale nelle impostazioni del telefono.");
        } else if (result === "unsupported") {
          toast(ios && !standalone
            ? "📱 Installa prima CatSip sulla schermata Home."
            : "Notifiche non supportate da questo browser.");
        }
        renderNotify(); syncHeight(false);
      });
    });
    if (offBtn) offBtn.addEventListener("click", function () {
      cfg.enabled = false; changed(); N.unregisterPeriodicSync(); N.unsubscribePush();
      toast("🔕 Promemoria disattivati."); renderNotify(); syncHeight(false);
    });
    $("#notify-test", box).addEventListener("click", function () {
      if (!guard("notify-test", 800)) return;
      if (N.pushActive && N.pushActive()) {
        N.testPush().then(function (r) {
          toast(r.ok ? "📨 Notifica di prova in arrivo." : "Prova non riuscita, invio una notifica locale.");
          if (!r.ok) N.showReminder(true);
        });
      } else if (N.permission() === "granted") {
        N.showReminder(true); toast("📨 Notifica di prova inviata.");
      } else {
        N.requestPermission().then(function (result) {
          if (result === "granted") { N.showReminder(true); toast("📨 Notifica di prova inviata."); }
          else toast("Prima consenti le notifiche 🔔");
          renderNotify(); syncHeight(false);
        });
      }
    });
    $("#notify-interval", box).addEventListener("change", function (e) {
      cfg.intervalMin = Number(e.target.value); changed();
      if (cfg.enabled) N.registerPeriodicSync();
      toast("⏰ Frequenza aggiornata.");
    });
    function windowWarning() {
      if (cfg.startHour === cfg.endHour)
        toast("⚠️ Inizio e fine uguali: nessun promemoria in questa fascia.");
    }
    $("#notify-start", box).addEventListener("change", function (e) {
      cfg.startHour = Number(e.target.value); changed(); windowWarning();
    });
    $("#notify-end", box).addEventListener("change", function (e) {
      cfg.endHour = Number(e.target.value); changed(); windowWarning();
    });
    $("#notify-smart", box).addEventListener("change", function (e) {
      cfg.smartSkip = !!e.target.checked; changed();
    });
    // Async re-renders (push registration) must not drop keyboard focus;
    // the on/off button swaps id, so follow it to its replacement.
    if (activeId) {
      var restore = $("#" + activeId, box) ||
        (activeId === "notify-on" ? $("#notify-off", box)
          : activeId === "notify-off" ? $("#notify-on", box) : null);
      if (restore) restore.focus({ preventScroll: true });
    }
  }
  /* ---------- bottiglia WaterH (Bluetooth) ---------- */
  var B = window.CatSipBottle;
  function renderBottle() {
    var box = $("#bottle-box");
    if (!box || !B) return;
    // Never wipe the MAC field while the user is typing in it.
    var macInput = $("#bottle-mac", box);
    if (macInput && document.activeElement === macInput) return;
    var activeBottleId = box.contains(document.activeElement)
      ? document.activeElement.id : "";
    var sel = st.bottle || {}, bs = B.getStatus();
    var cls = bs.state === "connected" || bs.state === "nearby" ? "ok"
      : bs.state === "unsupported" || bs.state === "bluetooth-off" ||
        bs.state === "error" ? "bad" : "warn";
    var label = bs.message || "Nessuna bottiglia selezionata";
    var details = [];
    if (sel.name) details.push("Nome: <b>" + esc(sel.name) + "</b>");
    if (sel.model) details.push("Modello: <b>" + esc(sel.model) + "</b>");
    if (sel.battery != null) details.push("Batteria: <b>" + sel.battery + "%</b>");
    if (sel.lastSeenAt) details.push("Vista: <b>" +
      new Date(sel.lastSeenAt).toLocaleString("it-IT",
        { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + "</b>");
    box.innerHTML =
      '<div class="notify-status ' + cls + '"><span class="dot"></span>' + esc(label) + "</div>" +
      (details.length ? '<p class="muted small">' + details.join(" · ") + "</p>" : "") +
      '<p class="muted small">La prima bottiglia rilevata qui vicino diventa la tua: ' +
      "poi CatSip la riconosce da sola ogni volta che apri l'app. " +
      "Il browser chiede un tocco per la prima ricerca, è una sua regola di sicurezza.</p>" +
      '<div class="row wrap">' +
      '<button class="btn primary" id="bottle-detect">📡 Rileva bottiglia vicina</button>' +
      (sel.deviceId ? '<button class="btn ghost" id="bottle-forget">Dimentica bottiglia</button>' : "") +
      "</div>" +
      '<button class="btn ghost small-btn" id="bottle-detect-all">Non la vedi? Mostra tutti i dispositivi Bluetooth</button>' +
      '<label class="field">Indirizzo MAC della bottiglia (facoltativo)' +
      '<span class="row"><input id="bottle-mac" type="text" inputmode="text" ' +
      'autocomplete="off" autocapitalize="characters" spellcheck="false" ' +
      'placeholder="AA:BB:CC:DD:EE:FF" value="' + esc(sel.mac || "") + '">' +
      '<button class="btn" id="bottle-mac-save">Salva</button></span></label>' +
      '<p class="muted small">Vuoto finché non lo inserisci tu: lo trovi nell\'app WaterH, ' +
      "nella pagina della bottiglia. Puoi cambiarlo o cancellarlo quando vuoi. " +
      "Il Bluetooth del browser non mostra il MAC vero, quindi CatSip non lo inventa.</p>" +
      (bs.ios
        ? '<div class="notify-note">📱 <b>iPhone:</b> Safari non supporta il Bluetooth web, ' +
          "quindi qui la bottiglia non si può rilevare: continua con lo screenshot WaterH 📸, " +
          "che funziona ovunque.</div>"
        : "") +
      (bs.services && bs.services.length
        ? '<p class="muted small bottle-services">Servizi Bluetooth rilevati: ' +
          esc(bs.services.join(", ")) + "</p>"
        : "");
    $("#bottle-detect", box).addEventListener("click", function () {
      if (!guard("bottle-detect", 800)) return;
      B.detect(false).then(function (picked) {
        if (picked) toast("🍶 Bottiglia selezionata: " + (picked.name || "WaterH"));
        renderBottle(); syncHeight(false);
      });
    });
    $("#bottle-detect-all", box).addEventListener("click", function () {
      if (!guard("bottle-detect-all", 800)) return;
      B.detect(true).then(function (picked) {
        if (picked) toast("🍶 Dispositivo selezionato: " + (picked.name || "senza nome"));
        renderBottle(); syncHeight(false);
      });
    });
    var forgetBtn = $("#bottle-forget", box);
    if (forgetBtn) forgetBtn.addEventListener("click", function () {
      B.forget(); toast("🍶 Bottiglia dimenticata."); renderBottle(); syncHeight(false);
    });
    $("#bottle-mac", box).addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); $("#bottle-mac-save", box).click(); }
    });
    $("#bottle-mac-save", box).addEventListener("click", function () {
      var r = B.setMac($("#bottle-mac", box).value);
      if (r.error) { toast("⚠️ " + r.error); return; }
      toast(r.mac ? "✅ MAC salvato: " + r.mac : "MAC cancellato.");
      renderBottle(); syncHeight(false);
    });
    if (activeBottleId) {
      var restoreB = $("#" + activeBottleId, box);
      if (restoreB) restoreB.focus({ preventScroll: true });
    }
  }
  $("#btn-reset").addEventListener("click", function () {
    var m = modal("<h3>Reset dati?</h3><p>Cancella profilo, gatti, punti e progressi su questo dispositivo.</p>" +
      '<div class="row center"><button class="btn primary" id="reset-yes">Sì, resetta</button>' +
      '<button class="btn ghost" id="reset-no">Annulla</button></div>');
    $("#reset-no", m).addEventListener("click", closeModal);
    $("#reset-yes", m).addEventListener("click", function () {
      localStorage.removeItem("catsip-v1"); location.reload();
    });
  });
  /* ---------- onboarding ---------- */
  function onboarding() {
    var m = modal(
      '<img src="public/brand/logo.svg" alt="" width="84" height="84">' +
      "<h3>Benvenuto/a in CatSip 🐱💧</h3><p class='muted'>Bevi acqua, colleziona 100 gatti, fai le fusa.</p>" +
      '<label class="field">Nome<input id="ob-name" type="text" maxlength="30" autocomplete="name" placeholder="es. Mario"></label>' +
      '<label class="field">Sesso biologico<select id="ob-sex"><option value="M">Maschio</option><option value="F">Femmina</option><option value="X">Altro / preferisco non dirlo</option></select></label>' +
      '<div class="row"><label class="field" style="flex:1">Età<input id="ob-age" type="number" min="5" max="110" inputmode="numeric" value="30"></label>' +
      '<label class="field" style="flex:1">Peso (kg)<input id="ob-weight" type="number" min="25" max="300" step="0.1" inputmode="decimal" value="70"></label>' +
      '<label class="field" style="flex:1">Altezza (cm)<input id="ob-height" type="number" min="100" max="230" inputmode="numeric" value="175"></label></div>' +
      '<p class="muted small" id="ob-goal-preview"></p>' +
      '<button class="btn primary big" id="ob-start" style="width:100%">Inizia a bere 💧</button>', { sticky: true });
    function preview() {
      var p = read(); $("#ob-goal-preview", m).textContent =
        "Obiettivo stagionale stimato: " + S.calcGoal(p) + " ml/giorno (modificabile in Avatar).";
    }
    function read() {
      return { name: $("#ob-name", m).value.trim().slice(0, 30) || "Tu", sex: $("#ob-sex", m).value,
        age: Math.max(5, Math.min(110, Number($("#ob-age", m).value) || 30)),
        weight: Math.max(25, Math.min(300, Number($("#ob-weight", m).value) || 70)),
        height: Math.max(100, Math.min(230, Number($("#ob-height", m).value) || 175)) };
    }
    $$("input,select", m).forEach(function (el) { el.addEventListener("input", preview); });
    preview();
    $("#ob-start", m).addEventListener("click", function () {
      var p = read(); p.goal = S.calcGoal(p); st.profile = p; S.save();
      closeModal(); confetti(); beep(990);
      toast("Ciao " + p.name + "! Obiettivo: " + p.goal + " ml 🎯");
      renderAll();
      if (pendingInput) { var link = pendingInput; pendingInput = null;
        setTimeout(function () { confirmDeepLink(link); }, 350); }
    });
  }
  /* ---------- swipe tabs with reactive tab bar (rAF-throttled, transform-only) ---------- */
  var track = $("#track"), viewport = $("#viewport"), tabbar = $("#tabbar");
  var panels = $$(".panel"), tabs = $$(".tab"), tabIcons = tabs.map(function (t) { return $(".tab-ico", t); });
  var current = 0, pos = 0, lastAria = -1;
  function panelHeight(i) { return panels[i] ? panels[i].offsetHeight : viewport.clientHeight; }
  function syncHeight(animate) {
    var lo = Math.floor(Math.max(0, Math.min(4, pos))), hi = Math.min(4, lo + 1);
    var frac = Math.max(0, Math.min(1, pos - lo));
    var h = panelHeight(lo) + (panelHeight(hi) - panelHeight(lo)) * frac;
    viewport.classList.toggle("dragging", !animate);
    viewport.style.height = Math.round(h) + "px";
  }
  function setPos(p, animate) {
    pos = p;
    var useAnim = animate && !st.settings.reducedMotion;
    track.style.transition = useAnim ? "transform .45s cubic-bezier(.2,.9,.25,1.08)" : "none";
    track.style.transform = "translate3d(" + (-pos * 100) + "%,0,0)";
    tabbar.classList.toggle("animating", !!useAnim);
    tabbar.style.setProperty("--pos", Math.max(0, Math.min(4, pos)));
    for (var i = 0; i < tabs.length; i++) {
      var d = Math.max(0, 1 - Math.abs(pos - i));
      tabs[i].style.opacity = String(0.55 + 0.45 * d);
      tabs[i].style.color = d > 0.5 ? "#fff" : "";
      tabIcons[i].style.transform = "scale(" + (1 + 0.28 * d) + ") translateY(" + (-3 * d) + "px)";
    }
    var round = Math.round(Math.max(0, Math.min(4, pos)));
    if (round !== lastAria) {
      lastAria = round;
      tabs.forEach(function (tab, i) { tab.setAttribute("aria-selected", i === round ? "true" : "false"); });
    }
    syncHeight(useAnim);
  }
  function visualPos() {
    // Where the track actually is mid-transition (so grabbing it never jumps)
    try {
      var m = new DOMMatrixReadOnly(getComputedStyle(track).transform);
      var w = viewport.clientWidth || 1;
      return Math.max(-0.4, Math.min(4.4, -m.m41 / w));
    } catch (e) { return pos; }
  }
  function updatePanelAccess() {
    // Off-screen panels stay in the DOM for swipe: keep them out of the
    // tab order / accessibility tree until they become current.
    panels.forEach(function (panel, i) {
      panel.inert = i !== current;
      panel.classList.toggle("panel-current", i === current);
      if (i !== current) panel.setAttribute("aria-hidden", "true");
      else panel.removeAttribute("aria-hidden");
    });
  }
  function goTo(i) {
    current = Math.max(0, Math.min(4, i));
    updatePanelAccess();
    setPos(current, true);
    if (st.settings.reducedMotion) syncHeight(false);
  }
  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      var i = Number(tab.dataset.go);
      if (i !== current) beep(500);
      goTo(i);
    });
  });
  tabbar.addEventListener("keydown", function (e) {
    var i = tabs.indexOf(document.activeElement);
    if (i === -1) return;
    var next = e.key === "ArrowRight" ? Math.min(4, i + 1)
      : e.key === "ArrowLeft" ? Math.max(0, i - 1)
      : e.key === "Home" ? 0 : e.key === "End" ? 4 : -1;
    if (next === -1) return;
    e.preventDefault(); goTo(next); tabs[next].focus();
  });
  var drag = null, pendingMove = null, moveRaf = 0, suppressClick = false;
  viewport.addEventListener("click", function (e) {
    if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopPropagation(); }
  }, true);
  viewport.addEventListener("pointerdown", function (e) {
    if (drag || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (e.target.closest("button,input,select,textarea,label,a,.album-cell,.room-cat,.shop-item,.cat-tab,.swatch,.chip-btn")) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, startPos: visualPos(),
      locked: null, samples: [{ x: e.clientX, t: performance.now() }] };
    pos = drag.startPos;
  }, { passive: true });
  function applyMove(e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.locked) {
      if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
      drag.locked = Math.abs(dx) > Math.abs(dy) * 1.35 ? "x" : "y";
      if (drag.locked === "y") { drag = null; return; }
      viewport.classList.add("dragging");
      try { viewport.setPointerCapture(drag.id); } catch (err) {}
    }
    var w = viewport.clientWidth || 1;
    var p = drag.startPos - dx / w;
    if (p < 0) p = p * 0.32;                 // rubber-band at first tab
    if (p > 4) p = 4 + (p - 4) * 0.32;       // rubber-band at last tab
    drag.samples.push({ x: e.clientX, t: performance.now() });
    if (drag.samples.length > 6) drag.samples.shift();
    setPos(p, false);
  }
  viewport.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    pendingMove = { clientX: e.clientX, clientY: e.clientY };
    if (!moveRaf) moveRaf = requestAnimationFrame(function () {
      moveRaf = 0;
      if (pendingMove) { applyMove(pendingMove); pendingMove = null; }
    });
  }, { passive: true });
  function endDrag(e) {
    if (!drag || (e.pointerId != null && e.pointerId !== drag.id)) return;
    if (moveRaf) { cancelAnimationFrame(moveRaf); moveRaf = 0; }
    if (pendingMove) { applyMove(pendingMove); pendingMove = null; }
    var wasLocked = drag && drag.locked === "x";
    var samples = drag ? drag.samples : [];
    var velocity = 0;
    if (samples.length > 1) {
      var a = samples[0], b = samples[samples.length - 1];
      if (b.t > a.t) velocity = (b.x - a.x) / (b.t - a.t); // px/ms, recent motion
    }
    drag = null;
    viewport.classList.remove("dragging");
    if (!wasLocked) { setPos(current, true); return; }
    suppressClick = true;
    setTimeout(function () { suppressClick = false; }, 350);
    var target = Math.round(Math.max(0, Math.min(4, pos)));
    if (velocity < -0.4) target = Math.min(4, Math.floor(pos) + 1);
    else if (velocity > 0.4) target = Math.max(0, Math.ceil(pos) - 1);
    goTo(target);
  }
  viewport.addEventListener("pointerup", endDrag, { passive: true });
  viewport.addEventListener("pointercancel", endDrag, { passive: true });
  var resizeRaf = 0;
  window.addEventListener("resize", function () {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(function () { resizeRaf = 0; syncHeight(false); });
  }, { passive: true });
  /* wandering room cats (transform only, paused off-tab / reduced motion) */
  setInterval(function () {
    if (current !== 1 || st.settings.reducedMotion || document.hidden) return;
    var roomW = Math.max(220, $("#room").clientWidth - 96);
    $$(".room-cat").forEach(function (el) {
      var x = Math.round(Math.random() * roomW), y = -Math.round(Math.random() * 96);
      el.dataset.x = x; el.dataset.y = y;
      el.style.transform = "translate3d(" + x + "px," + y + "px,0)";
    });
  }, 3200);
  /* room decay while the app stays open or returns to foreground */
  function refreshRoomDecay() { if (S.applyRoomDecay()) { S.save(); renderRoomBars(); } }
  setInterval(refreshRoomDecay, 15 * 60000);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) refreshRoomDecay();
  });
  /* ---------- init ---------- */
  document.body.classList.toggle("reduced-motion", !!st.settings.reducedMotion);
  var hour = new Date().getHours();
  document.body.classList.toggle("night", hour >= 21 || hour < 7);
  checkBadges(false);
  renderAll(); updatePanelAccess(); setPos(0, false);
  requestAnimationFrame(function () { syncHeight(false); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { syncHeight(false); });
  if (!st.profile) onboarding();
  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    // A new service worker takes over fetches immediately (skipWaiting),
    // but this page still runs the previous JS until reload: say so
    // instead of mixing versions silently. First install is not an update.
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (hadController) toast("✨ CatSip aggiornata: ricarica per la nuova versione.");
      hadController = true;
    });
    navigator.serviceWorker.register("sw.js").then(function (reg) {
      if (st.settings.reminders.enabled) N.registerPeriodicSync();
      // Installed PWAs can stay open for days: check for updates when
      // returning to foreground and once an hour.
      var checkUpdate = function () { reg.update().catch(function () {}); };
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) checkUpdate();
      });
      setInterval(checkUpdate, 60 * 60000);
    }).catch(function () {});
  }
  window.addEventListener("offline", function () {
    toast("📴 Offline: CatSip continua a funzionare, i dati restano sul telefono.");
  });
  window.addEventListener("online", function () { toast("📶 Di nuovo online."); });
  /* promemoria acqua: scheduler + catch-up + azione +250 ml da notifica */
  N.init({
    getSnapshot: notifySnapshot,
    onAddWater: function (ml) { applyWater(S.addWater(ml)); },
    onNotified: function (ts) {
      st.settings.reminders.lastNotifiedAt = ts; S.save(); N.refresh();
    },
    toast: toast
  });
  N.refresh();
  if (st.settings.reminders.enabled && N.permission() === "granted")
    N.subscribePush().then(function () { renderNotify(); });
  // catch-up all'avvio: promemoria maturato mentre l'app era chiusa
  setTimeout(function () { N.checkAndNotify().then(function () { N.schedule(); }); }, 2500);
  handleIncomingInput();
  /* bottiglia WaterH: se già selezionata, rilevamento automatico in app */
  if (B) B.init({
    getSelection: function () { return st.bottle; },
    saveSelection: function (sel) { st.bottle = sel; S.save(); },
    onStatus: function () { renderBottle(); },
    toast: toast
  });
})();
