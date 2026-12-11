/* CatSip — UI: swipe tabs, home, room, gacha, shop, studio, partner */
(function () {
  "use strict";
  var S = window.CatSipState, D = window.CatSipData;
  var st = S.get();
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) {
    return { "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]; }); }
  function toast(msg) {
    var el = document.createElement("div"); el.className = "toast"; el.textContent = msg;
    $("#toast-root").appendChild(el);
    setTimeout(function () { el.remove(); }, 3400);
  }
  function beep(freq) {
    if (!st.settings.sound) return;
    try {
      var ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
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
    var t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      parts.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w/2, -p.h/2, p.w, p.h); ctx.restore();
      });
      if (t - t0 < 2600) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, cv.width, cv.height);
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
    var fillH = Math.max(0, Math.min(100, fillPct)) * 1.72; // px in 200-tall viewBox
    var hair = av.hair === "long"
      ? '<path d="M28 78 q-6 -52 32 -54 q38 2 32 54 l-4 34 h-14 l2 -40 h-32 l2 40 H32 Z" fill="' + av.hairColor + '"/>'
      : av.hair === "bun"
      ? '<circle cx="60" cy="16" r="11" fill="' + av.hairColor + '"/><path d="M29 52 q2 -30 31 -30 q29 0 31 30 q-16 -14 -31 -14 q-15 0 -31 14Z" fill="' + av.hairColor + '"/>'
      : av.hair === "mohawk"
      ? '<path d="M52 34 q8 -30 16 0 l-3 8 h-10Z" fill="' + av.hairColor + '"/>'
      : '<path d="M29 54 q0 -32 31 -32 q31 0 31 32 q-8 -20 -31 -20 q-23 0 -31 20Z" fill="' + av.hairColor + '"/>';
    var acc = av.accessory === "glasses"
      ? '<circle cx="47" cy="58" r="10" fill="none" stroke="#241d33" stroke-width="3"/><circle cx="73" cy="58" r="10" fill="none" stroke="#241d33" stroke-width="3"/><path d="M57 58 h6" stroke="#241d33" stroke-width="3"/>'
      : av.accessory === "hat"
      ? '<ellipse cx="60" cy="34" rx="38" ry="8" fill="#ffd166"/><path d="M38 34 q4 -22 22 -22 q18 0 22 22Z" fill="#ffd166"/>'
      : av.accessory === "headphones"
      ? '<path d="M28 62 q0 -38 32 -38 q32 0 32 38" fill="none" stroke="#241d33" stroke-width="7"/><rect x="20" y="56" width="14" height="24" rx="7" fill="#7c5cff"/><rect x="86" y="56" width="14" height="24" rx="7" fill="#7c5cff"/>'
      : av.accessory === "catears"
      ? '<path d="M34 36 L28 12 L52 26Z" fill="#ff8fb2"/><path d="M86 36 L92 12 L68 26Z" fill="#ff8fb2"/>' : "";
    return '<svg class="cat-svg anim-breathe" viewBox="0 0 120 200" role="img" aria-label="Avatar">' +
      '<defs><clipPath id="clip-' + uid + '"><path d="M60 14 a34 34 0 1 1 -0.1 0 M38 92 q22 -12 44 0 l8 62 q2 18 -14 18 H44 q-16 0 -14 -18Z"/></clipPath>' +
      '<linearGradient id="water-' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#6ff5dd"/><stop offset="1" stop-color="#2b7fff"/></linearGradient></defs>' +
      '<path d="M38 92 q22 -12 44 0 l8 62 q2 18 -14 18 H44 q-16 0 -14 -18Z" fill="' + av.outfit + '"/>' +
      '<circle cx="60" cy="54" r="33" fill="' + av.skin + '"/>' +
      '<g clip-path="url(#clip-' + uid + ')"><g class="water-fill" style="transition:transform 1s cubic-bezier(.2,.9,.3,1.15)" transform="translate(0,' + (186 - fillH) + ')">' +
      '<path d="M-10 8 Q 15 -4 40 8 T 90 8 T 140 8 V190 H-10Z" fill="url(#water-' + uid + ')" opacity="0.82">' +
      '<animateTransform attributeName="transform" type="translate" values="-14 0;14 0;-14 0" dur="3.2s" repeatCount="indefinite"/></path>' +
      '<circle cx="45" cy="46" r="4" fill="rgba(255,255,255,.65)"><animate attributeName="cy" values="80;14" dur="2.6s" repeatCount="indefinite"/></circle>' +
      '<circle cx="72" cy="60" r="3" fill="rgba(255,255,255,.55)"><animate attributeName="cy" values="95;20" dur="3.4s" repeatCount="indefinite"/></circle>' +
      '<circle cx="60" cy="38" r="2.4" fill="rgba(255,255,255,.6)"><animate attributeName="cy" values="70;10" dur="2.1s" repeatCount="indefinite"/></circle>' +
      '</g></g>' + hair +
      '<circle cx="47" cy="58" r="3.6" fill="' + av.eyes + '"/><circle cx="73" cy="58" r="3.6" fill="' + av.eyes + '"/>' +
      '<path d="M51 71 q9 8 18 0" stroke="#8a4b3a" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<circle cx="38" cy="68" r="5" fill="rgba(255,143,178,.55)"/><circle cx="82" cy="68" r="5" fill="rgba(255,143,178,.55)"/>' + acc +
      '<rect x="88" y="118" width="16" height="34" rx="7" fill="#38e1c6"/><rect x="92" y="110" width="8" height="10" rx="3" fill="#241d33"/>' +
      '<path d="M86 128 q-16 4 -18 20" stroke="' + av.skin + '" stroke-width="10" fill="none" stroke-linecap="round"/></svg>';
  }
  /* ---------- modal ---------- */
  function modal(html) {
    var root = $("#modal-root");
    root.innerHTML = '<div class="modal-back"><div class="modal glass" role="dialog" aria-modal="true">' + html + "</div></div>";
    $(".modal-back", root).addEventListener("click", function (e) { if (e.target === e.currentTarget) closeModal(); });
    return $(".modal", root);
  }
  function closeModal() { $("#modal-root").innerHTML = ""; }
  /* ---------- renderers ---------- */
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
      $("#synergy-fill").style.width = syn + "%";
      $("#synergy-text").textContent = "Sinergia " + syn + "% — " + (syn >= 100 ? "giornata perfetta in coppia! 💞" : "bevete insieme, gatti felici.");
    } else $("#synergy-card").hidden = true;
    $("#avatars").innerHTML = html;
    $("#ml-now").textContent = st.day.ml; $("#ml-goal").textContent = S.goalMl();
    $("#progress-fill").style.width = pct + "%"; $("#pct-label").textContent = pct + "%";
    $("#hero-msg").textContent = pct >= 100 ? "Obiettivo raggiunto! I gatti fanno le fusa. 🎉"
      : pct >= 75 ? "Quasi fatto, ultimo sprint!" : pct >= 50 ? "Metà strada, bravissimo/a."
      : pct >= 25 ? "Buon inizio, continua così." : "Un sorso alla volta, i gatti guardano.";
    $("#milestones").innerHTML = [25, 50, 75, 100].map(function (m) {
      return '<div class="milestone' + (st.day.milestones.indexOf(m) > -1 ? " hit" : "") + '">' +
        (m === 100 ? "🏆" : "💧") + "<br>" + m + "%</div>";
    }).join("");
    renderWallet();
  }
  function ownedIds() { return Object.keys(st.owned).map(Number); }
  function renderRoom() {
    if (!st.activeCats.length) st.activeCats = ownedIds().slice(0, 6);
    var room = $("#room");
    room.className = "room" + (st.room.skin !== "default" ? " skin-" + st.room.skin : "");
    $("#room-skin-label").textContent = st.room.skin === "zen" ? "· Giardino Zen 🎋"
      : st.room.skin === "sunset" ? "· Terrazza al Tramonto 🌇" : "";
    var catsHtml = st.activeCats.map(function (cid, i) {
      var cat = D.catById(cid); if (!cat) return "";
      var left = 6 + (i * 15) % 78, bottom = 34 + (i % 3) * 34;
      return '<div class="room-cat" data-pet="' + cid + '" style="left:' + left + "%;bottom:" + bottom + 'px" title="' + esc(cat.name) + '">' +
        '<span class="heart">💗</span>' + catSVG(cat) + "</div>";
    }).join("");
    room.innerHTML = (catsHtml || '<p class="muted" style="padding:18px">Nessun gatto ancora: fai una estrazione nel Gacha! 🎰</p>') +
      '<div class="bowl food" title="Ciotola cibo">🥣</div><div class="bowl water" title="Ciotola acqua">💧</div>';
    $$(".room-cat", room).forEach(function (el) {
      el.addEventListener("click", function () {
        st.xp += 2; st.room.happiness = Math.min(100, st.room.happiness + 3); S.save();
        el.classList.remove("petted"); void el.offsetWidth; el.classList.add("petted");
        beep(880); toast("Fusa! +2 XP 💗"); renderWallet(); renderRoomBars();
      });
    });
    renderRoomBars();
    $("#active-cats").innerHTML = st.activeCats.length ? st.activeCats.map(function (cid) {
      var c = D.catById(cid); return '<span class="chip">' + esc(c.name) + " " + "⭐".repeat(Math.min(5, st.owned[cid] || 1)) + "</span>";
    }).join("") : '<span class="muted">—</span>';
  }
  function renderRoomBars() {
    var r = st.room;
    $("#room-bars").innerHTML = [["🍗 Fame (sazietà)", r.hunger], ["💧 Sete (idratazione)", r.thirst], ["💗 Felicità", r.happiness]]
      .map(function (b) { return '<div class="bar-row"><span>' + b[0] + '</span><div class="progress"><div style="width:' + b[1] + '%"></div></div><b>' + b[1] + "%</b></div>"; }).join("");
  }
  function renderGacha() {
    var n = ownedIds().length;
    $("#gacha-info").textContent = "Token: " + st.tokens + " · Collezione: " + n + "/100 · Polvere di Fusa: " + st.dust + " ✨";
    $("#album-count").textContent = "— " + n + "/100";
    $("#album").innerHTML = D.cats.map(function (cat) {
      var have = !!st.owned[cat.id];
      return '<div class="album-cell' + (have ? "" : " locked") + '" data-cat="' + cat.id + '" title="' +
        (have ? esc(cat.name) : "???") + '"><span class="rarity-dot" style="background:' + cat.rarityColor + '"></span>' +
        catSVG(cat, !have) + (have && st.owned[cat.id] > 1 ? '<span class="stars">' + "⭐".repeat(Math.min(5, st.owned[cat.id])) + "</span>" : "") + "</div>";
    }).join("");
    $$(".album-cell").forEach(function (el) {
      el.addEventListener("click", function () {
        var cat = D.catById(Number(el.dataset.cat)), have = !!st.owned[cat.id];
        modal('<div class="reveal-cat">' + catSVG(cat, !have) + "</div><h3>" + (have ? esc(cat.name) : "Gatto misterioso") + "</h3>" +
          '<p style="color:' + cat.rarityColor + ';font-weight:800">' + cat.rarityLabel + "</p>" +
          "<p>" + (have ? esc(cat.description) : "Non ancora trovato. Bevi, guadagna token, estrai!") + "</p>" +
          '<button class="btn primary" onclick="document.querySelector(\'#modal-root\').innerHTML=\'\'">Chiudi</button>');
      });
    });
  }
  function renderShop() {
    var lvl = S.level();
    $("#shop-info").textContent = "Livello Keeper " + lvl + " · Punti " + st.points + " 💧 — nuovi articoli si sbloccano salendo di livello.";
    $("#shop-grid").innerHTML = D.shop.map(function (item) {
      var locked = lvl < item.minLevel, afford = st.points >= item.price;
      return '<div class="shop-item' + (locked ? " locked" : "") + '"><div class="ico">' + item.icon + "</div><b>" + esc(item.name) + "</b>" +
        "<p>" + esc(item.desc) + "</p><small>" + (locked ? "🔒 Livello " + item.minLevel : item.price + " 💧") + "</small>" +
        '<button class="btn' + (afford && !locked ? " primary" : "") + '" data-buy="' + item.id + '"' +
        (locked || !afford ? " disabled" : "") + ">Compra</button></div>";
    }).join("");
    $$("[data-buy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var item = D.shop.filter(function (i) { return i.id === btn.dataset.buy; })[0];
        if (!item || st.points < item.price || S.level() < item.minLevel) return;
        st.points -= item.price;
        if (item.type === "skin") { st.room.skin = item.id; toast("Skin stanza applicata: " + item.name); }
        else st.inventory[item.id] = (st.inventory[item.id] || 0) + 1;
        st.xp += 5; S.save(); beep(740); toast(item.icon + " " + item.name + " acquistato!");
        renderShop(); renderRoom(); renderWallet();
      });
    });
    var inv = Object.keys(st.inventory).filter(function (k) { return st.inventory[k] > 0; });
    $("#inventory").innerHTML = inv.length ? inv.map(function (k) {
      var item = D.shop.filter(function (i) { return i.id === k; })[0];
      return '<span class="chip">' + item.icon + " " + esc(item.name) + " ×" + st.inventory[k] + "</span>";
    }).join("") : '<span class="muted">Vuoto — compra qualcosa per i gatti.</span>';
  }
  var STUDIO = [
    ["skin", "Pelle", ["#ffe0bd", "#f2c29b", "#d19a66", "#a9714b", "#6f4527"]],
    ["hairColor", "Capelli (colore)", ["#241d33", "#3b2a20", "#7a4a21", "#d9a441", "#e8e3d9", "#b388ff", "#ff8fb2", "#38e1c6"]],
    ["eyes", "Occhi", ["#241d33", "#4a3226", "#2e6b4f", "#2b5ea7", "#7c5cff"]],
    ["outfit", "Outfit", ["#7c5cff", "#38e1c6", "#ff8fb2", "#ffd166", "#4cc9f0", "#43aa8b", "#f94144"]]
  ];
  function renderStudio() {
    $("#studio-preview").innerHTML = '<div class="avatar-box">' + avatarSVG(st.avatar, S.pct(), "studio") + "</div>";
    var html = STUDIO.map(function (row) {
      return '<div class="opt-row"><span class="lbl">' + row[1] + "</span>" + row[2].map(function (c) {
        return '<button class="swatch' + (st.avatar[row[0]] === c ? " sel" : "") + '" data-studio="' + row[0] +
          '" data-val="' + c + '" style="background:' + c + '" aria-label="' + row[1] + " " + c + '"></button>';
      }).join("") + "</div>";
    }).join("");
    html += '<div class="opt-row"><span class="lbl">Taglio</span>' + ["short", "long", "bun", "mohawk"].map(function (h) {
      return '<button class="btn' + (st.avatar.hair === h ? " primary" : "") + '" data-studio="hair" data-val="' + h + '">' +
        ({ short: "Corto", long: "Lungo", bun: "Chignon", mohawk: "Mohawk" })[h] + "</button>";
    }).join("") + "</div>";
    html += '<div class="opt-row"><span class="lbl">Accessorio</span>' + ["none", "glasses", "hat", "headphones", "catears"].map(function (a) {
      return '<button class="btn' + (st.avatar.accessory === a ? " primary" : "") + '" data-studio="accessory" data-val="' + a + '">' +
        ({ none: "Nessuno", glasses: "👓 Occhiali", hat: "👒 Cappello", headphones: "🎧 Cuffie", catears: "🐱 Orecchie" })[a] + "</button>";
    }).join("") + "</div>";
    $("#studio-controls").innerHTML = html;
    $$("[data-studio]").forEach(function (el) {
      el.addEventListener("click", function () {
        st.avatar[el.dataset.studio] = el.dataset.val; S.save(); beep(520);
        renderStudio(); renderHome();
      });
    });
    var p = st.profile;
    $("#profile-box").innerHTML = p
      ? "<p><b>" + esc(p.name) + "</b> · " + p.age + " anni · " + p.weight + " kg · " + p.height + " cm<br>" +
        "Obiettivo: <b>" + p.goal + " ml</b> (stagionale) · Livello Keeper " + S.level() + " · " + st.xp + " XP</p>"
      : '<p class="muted">Profilo non impostato.</p>';
    $("#goal-override").value = S.goalMl();
    $("#btn-sound").textContent = st.settings.sound ? "🔊 Suoni: on" : "🔇 Suoni: off";
    renderPartner();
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
    box.innerHTML = '<p class="muted">Il mio QR / codice (valido per il pairing con consenso):</p>' +
      '<div class="qr-box" id="qr-box"></div><p style="text-align:center"><b>' + myCode() + "</b></p>" +
      '<label class="field">Codice del partner<input id="partner-code" type="text" placeholder="CAT-XXXXXX" autocomplete="off"></label>' +
      '<label class="field">Nome del partner<input id="partner-name" type="text" placeholder="es. Alessia" autocomplete="off"></label>' +
      '<button class="btn primary" id="btn-link" style="margin-top:10px">Scansiona / collega</button>' +
      '<p class="muted small">Standalone: pairing locale con consenso. Sync real-time tra dispositivi richiede Firebase (README).</p>';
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
  }
  function drawQR(el, text) {
    function fallback() { el.innerHTML = '<div class="chip" style="font-size:15px;padding:14px">📷 ' + esc(text) + "</div>"; }
    if (window.QRCode) { try { new window.QRCode(el, { text: text, width: 160, height: 160 }); return; } catch (e) {} }
    var s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js";
    s.onload = function () { try { el.innerHTML = ""; new window.QRCode(el, { text: text, width: 160, height: 160 }); } catch (e) { fallback(); } };
    s.onerror = fallback;
    document.head.appendChild(s);
  }
  function poke() {
    beep(1040); toast("👉 Poke inviato a " + (st.partner.name || "partner") + ": bevi un sorso! 💧");
    st.partner.ml = Math.min(st.partner.goal, st.partner.ml + 100); S.save(); renderHome();
  }
  function renderAll() { renderHome(); renderRoom(); renderGacha(); renderShop(); renderStudio(); }
  /* ---------- water actions ---------- */
  function applyWater(result) {
    if (result.error) { toast("⚠️ " + result.error); return; }
    beep(result.delta > 0 ? 760 : 440);
    if (result.pointsEarned) toast("+" + result.delta + " ml · +" + result.pointsEarned + " punti 💧");
    else if (result.delta > 0) toast("+" + result.delta + " ml 💧");
    else toast("Totale aggiornato: " + st.day.ml + " ml (nessun punto extra)");
    result.newMilestones.forEach(function (m) {
      confetti(); beep(1180);
      toast(m === 100 ? "🏆 100%! Obiettivo raggiunto, +1 token gacha 🎟️" : "🎉 Traguardo " + m + "%!");
    });
    renderAll();
  }
  $$("[data-add]").forEach(function (b) {
    b.addEventListener("click", function () { applyWater(S.addWater(Number(b.dataset.add))); });
  });
  $("#btn-manual").addEventListener("click", function () {
    var v = $("#manual-ml").value;
    if (v === "") { toast("Inserisci i ml totali di oggi."); return; }
    applyWater(S.setWaterTotal(Number(v)));
  });
  $("#btn-poke").addEventListener("click", poke);
  $("#ocr-file").addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    var m = modal("<h3>📸 Lettura screenshot WaterH…</h3><p class='muted'>Cerco il numero enorme al centro sotto “Today”.</p>");
    window.CatSipOCR.recognize(file).then(function (res) {
      confirmOCR(res.ml);
    }).catch(function (err) {
      confirmOCR("", err.message);
    });
    function confirmOCR(ml, note) {
      var mm = modal("<h3>📸 Screenshot WaterH</h3>" +
        (note ? "<p class='muted'>" + esc(note) + "</p>" : "<p>Rilevati <b>" + ml + " ml</b> bevuti oggi. Confermi?</p>") +
        '<label class="field">ml totali di oggi (correggi se serve)' +
        '<input id="ocr-ml" type="number" min="0" max="10000" value="' + esc(ml) + '"></label>' +
        '<p class="muted small">Sovrascrive il totale: punti solo sulla differenza positiva. Goal 2000 ml, % e 32oz ignorati.</p>' +
        '<div class="row center" style="margin-top:12px"><button class="btn primary" id="ocr-yes">Conferma</button>' +
        '<button class="btn ghost" id="ocr-no">Annulla</button></div>');
      $("#ocr-no", mm).addEventListener("click", closeModal);
      $("#ocr-yes", mm).addEventListener("click", function () {
        var v = $("#ocr-ml", mm).value; closeModal();
        if (v === "") { toast("Nessun valore inserito."); return; }
        applyWater(S.setWaterTotal(Number(v)));
      });
    }
  });
  /* ---------- gacha ---------- */
  function rollCat() {
    var total = D.rarities.reduce(function (a, r) { return a + r.weight; }, 0);
    var roll = Math.random() * total, rarity = D.rarities[0];
    for (var i = 0; i < D.rarities.length; i++) { roll -= D.rarities[i].weight; if (roll <= 0) { rarity = D.rarities[i]; break; } }
    var pool = D.cats.filter(function (c) { return c.rarity === rarity.key; });
    return pool[Math.floor(Math.random() * pool.length)];
  }
  $("#btn-buy-token").addEventListener("click", function () {
    if (st.points < 100) { toast("Servono 100 punti 💧 (bevi 1000 ml nuovi)."); return; }
    st.points -= 100; st.tokens += 1; S.save(); beep(700);
    toast("🎟️ Token acquistato!"); renderAll();
  });
  $("#btn-pull").addEventListener("click", function () {
    if (st.tokens < 1) { toast("Nessun token: compra con 100 punti o raggiungi il 100% oggi."); return; }
    st.tokens -= 1;
    var cap = $("#capsule"); cap.classList.remove("shaking"); void cap.offsetWidth; cap.classList.add("shaking");
    beep(560);
    setTimeout(function () {
      var cat = rollCat(), dup = !!st.owned[cat.id];
      var rarity = D.rarities.filter(function (r) { return r.key === cat.rarity; })[0];
      if (dup) { st.owned[cat.id] += 1; st.dust += rarity.dust; }
      else { st.owned[cat.id] = 1; if (st.activeCats.length < 6) st.activeCats.push(cat.id); }
      st.xp += 10; S.save();
      if (cat.rarity === "epico" || cat.rarity === "leggendario" || cat.rarity === "mitico") confetti();
      beep(cat.rarity === "comune" ? 660 : 990);
      var m = modal('<div class="reveal-cat">' + catSVG(cat) + "</div><h3>" + esc(cat.name) + "</h3>" +
        '<p style="color:' + cat.rarityColor + ';font-weight:900;font-size:18px">' + cat.rarityLabel + "</p>" +
        "<p>" + esc(cat.description) + "</p>" +
        (dup ? "<p>Duplicato → +" + rarity.dust + " ✨ Polvere di Fusa e una stella ⭐</p>" : "<p>Nuovo gatto in collezione! 🎉</p>") +
        '<button class="btn primary" id="reveal-ok">Evviva!</button>');
      $("#reveal-ok", m).addEventListener("click", closeModal);
      renderAll();
    }, st.settings.reducedMotion ? 60 : 1500);
  });
  /* ---------- room actions ---------- */
  function useFood() {
    var foods = ["salmon", "wetfood", "kibble"];
    for (var i = 0; i < foods.length; i++) {
      if (st.inventory[foods[i]] > 0) { st.inventory[foods[i]] -= 1; return foods[i]; }
    }
    return null;
  }
  $("#btn-feed").addEventListener("click", function () {
    if (!useFood()) { toast("Nessun cibo in inventario: passa dallo Shop 🛍️"); return; }
    st.room.hunger = Math.min(100, st.room.hunger + 35);
    st.room.happiness = Math.min(100, st.room.happiness + 5); st.xp += 3; S.save();
    beep(620); toast("🥣 Ciotola riempita, gatti felici!"); renderAll();
  });
  $("#btn-water-bowl").addEventListener("click", function () {
    st.room.thirst = Math.min(100, st.room.thirst + 40); st.xp += 2; S.save();
    beep(700); toast("💧 Acqua fresca per i gatti."); renderAll();
  });
  $("#btn-play").addEventListener("click", function () {
    st.room.happiness = Math.min(100, st.room.happiness + 15);
    st.room.hunger = Math.max(0, st.room.hunger - 5); st.xp += 4; S.save();
    beep(920); toast("🧶 Sessione di gioco completata!"); renderAll();
  });
  /* ---------- profile actions ---------- */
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
    toast(st.settings.reducedMotion ? "Animazioni ridotte." : "Animazioni complete.");
  });
  $("#btn-reset").addEventListener("click", function () {
    var m = modal("<h3>Reset dati?</h3><p>Cancella profilo, gatti, punti e progressi salvati in locale.</p>" +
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
      '<label class="field">Nome<input id="ob-name" type="text" maxlength="30" placeholder="es. Enzo"></label>' +
      '<label class="field">Sesso biologico<select id="ob-sex"><option value="M">Maschio</option><option value="F">Femmina</option><option value="X">Altro / preferisco non dirlo</option></select></label>' +
      '<div class="row"><label class="field" style="flex:1">Età<input id="ob-age" type="number" min="5" max="110" value="30"></label>' +
      '<label class="field" style="flex:1">Peso (kg)<input id="ob-weight" type="number" min="25" max="300" value="70"></label>' +
      '<label class="field" style="flex:1">Altezza (cm)<input id="ob-height" type="number" min="100" max="230" value="175"></label></div>' +
      '<p class="muted small" id="ob-goal-preview"></p>' +
      '<button class="btn primary big" id="ob-start" style="width:100%">Inizia a bere 💧</button>');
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
    });
  }
  /* ---------- swipe tabs with reactive tab bar ---------- */
  var track = $("#track"), viewport = $("#viewport"), tabbar = $("#tabbar");
  var current = 0, pos = 0; // pos = fractional tab position, drives pill + icon interpolation
  function setPos(p, animate) {
    pos = Math.max(0, Math.min(4, p));
    track.style.transition = animate && !st.settings.reducedMotion
      ? "transform .45s cubic-bezier(.2,.9,.25,1.08)" : "none";
    track.style.transform = "translateX(" + (-pos * 100) + "%)";
    tabbar.style.setProperty("--pos", pos);
    $$(".tab").forEach(function (tab, i) {
      var d = Math.max(0, 1 - Math.abs(pos - i)); // 1 = active, 0 = far
      tab.style.color = d > 0.5 ? "#fff" : "";
      tab.style.opacity = String(0.55 + 0.45 * d);
      $(".tab-ico", tab).style.transform = "scale(" + (1 + 0.28 * d) + ") translateY(" + (-3 * d) + "px)";
      tab.setAttribute("aria-selected", i === Math.round(pos) ? "true" : "false");
    });
  }
  function goTo(i) { current = Math.max(0, Math.min(4, i)); setPos(current, true); }
  $$(".tab").forEach(function (tab) {
    tab.addEventListener("click", function () { goTo(Number(tab.dataset.go)); beep(500); });
  });
  var drag = null;
  viewport.addEventListener("pointerdown", function (e) {
    if (e.target.closest("button,input,select,label,.album-cell,.room-cat,.shop-item")) return;
    drag = { x: e.clientX, y: e.clientY, startPos: pos, locked: null, t: performance.now(), lastX: e.clientX };
  });
  viewport.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.locked = Math.abs(dx) > Math.abs(dy) * 1.4 ? "x" : "y";
      if (drag.locked === "y") { drag = null; return; }
    }
    var w = viewport.clientWidth || 1;
    var p = drag.startPos - dx / w;
    if (p < 0) p = p * 0.35;                    // rubber-band at first tab
    if (p > 4) p = 4 + (p - 4) * 0.35;          // rubber-band at last tab
    drag.lastX = e.clientX;
    setPos(p, false);
  });
  function endDrag(e) {
    if (!drag) return;
    var dx = (e.clientX || drag.lastX) - drag.x;
    var dt = Math.max(1, performance.now() - drag.t);
    var velocity = dx / dt; // px/ms
    var target = Math.round(pos);
    if (velocity < -0.45) target = Math.min(4, Math.floor(pos) + 1);
    if (velocity > 0.45) target = Math.max(0, Math.ceil(pos) - 1);
    drag = null; goTo(target);
  }
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);
  /* wandering room cats */
  setInterval(function () {
    if (current !== 1 || st.settings.reducedMotion) return;
    $$(".room-cat").forEach(function (el) {
      el.style.left = (4 + Math.random() * 80) + "%";
      el.style.bottom = (30 + Math.random() * 90) + "px";
    });
  }, 3200);
  /* ---------- init ---------- */
  document.body.classList.toggle("reduced-motion", !!st.settings.reducedMotion);
  renderAll(); setPos(0, false);
  if (!st.profile) onboarding();
  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
