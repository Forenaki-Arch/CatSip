/* CatSip — deterministic catalog of 100 cats + shop data (no dependencies) */
(function () {
  "use strict";
  var FIRST = ["Mochi","Luna","Sushi","Nebbia","Baffo","Fusa","Miele","Pepe","Zenzero","Ciliegia",
    "Biscotto","Nuvola","Ombra","Stella","Kiwi","Menta","Caramello","Pistacchio","Vaniglia","Cacao",
    "Fragola","Limone","Mirtillo","Pesca","Albicocca","Castagna","Noce","Oliva","Salvia","Basilico",
    "Timo","Lavanda","Iris","Viola","Rosa","Gelsomino","Azalea","Camelia","Gardenia","Magnolia",
    "Cometa","Aurora","Eclissi","Zenit","Orbita","Quasar","Nova","Pulsar","Galassia","Cosmo"];
  var SECOND = ["","Blu","d'Oro","Reale","Selvaggio","Dolce","Saggio","Veloce","Calmo","Fiero",
    "Gentile","Curioso","Sonnolento","Birichino","Elegante","Coraggioso","Timido","Allegro","Misterioso","Luminoso"];
  var TITLES = ["Sir","Lady","Conte","Contessa","Capitano","Dottor","Professore","Principe","Principessa","Barone"];
  var TRAITS = ["ama le coccole sul divano","ruba calzini per sport","dorme a pancia in su","miagola in do maggiore",
    "adora guardare la pioggia","colleziona tappi di bottiglia","fa le fusa a 432 Hz","insegue ombre immaginarie",
    "si siede sempre sulle scatole","beve solo dal rubinetto","ama il sole del pomeriggio","fa parkour sui mobili",
    "impasta coperte come un panettiere","osserva gli uccelli con giudizio","nasconde giocattoli sotto il tappeto"];
  var ANIMS = ["anim-breathe","anim-tail","anim-blink","anim-hop","anim-yawn","anim-wave","anim-sparkle"];
  var PALETTE = ["#f4a259","#8ecae6","#ffb4a2","#b5838d","#a7c957","#f2cc8f","#90e0c5","#cdb4db","#ffc8dd","#a2d2ff",
    "#e5989b","#84a98c","#f6bd60","#7f5539","#5e60ce","#43aa8b","#f94144","#577590","#f9c74f","#9d4edd"];
  var RARITIES = [
    { key:"comune",     label:"Comune",     count:50, weight:60, color:"#9fb7c9", dust:5 },
    { key:"raro",       label:"Raro",       count:25, weight:25, color:"#4cc9f0", dust:15 },
    { key:"epico",      label:"Epico",      count:15, weight:10, color:"#b388ff", dust:40 },
    { key:"leggendario",label:"Leggendario",count:7,  weight:4,  color:"#ffd166", dust:100 },
    { key:"mitico",     label:"Mitico",     count:3,  weight:1,  color:"#ff5d8f", dust:250 }
  ];
  function mulberry(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
  var rand = mulberry(20261211);
  var cats = [], id = 0;
  RARITIES.forEach(function (r) {
    for (var i = 0; i < r.count; i++) {
      id++;
      var name = FIRST[Math.floor(rand()*FIRST.length)];
      if (r.key === "leggendario" || r.key === "mitico") name = TITLES[Math.floor(rand()*TITLES.length)] + " " + name;
      var second = SECOND[Math.floor(rand()*SECOND.length)];
      if (second && rand() > 0.45) name += " " + second;
      var trait = TRAITS[Math.floor(rand()*TRAITS.length)];
      cats.push({
        id: id, name: name, rarity: r.key, rarityLabel: r.label, rarityColor: r.color,
        color: PALETTE[Math.floor(rand()*PALETTE.length)],
        belly: "#fff6ec", trait: trait,
        description: name + " " + trait + ".",
        anim: ANIMS[id % ANIMS.length],
        pattern: ["plain","stripes","spots","tuxedo","patch"][id % 5]
      });
    }
  });
  // Guarantee unique display names
  var seen = {};
  cats.forEach(function (c) { if (seen[c.name]) c.name += " " + c.id; seen[c.name] = true; });

  var SHOP = [
    {id:"kibble",   name:"Crocchette classiche", icon:"🥣", price:20,  minLevel:1,  type:"food",  desc:"Il pasto base dei gatti felici."},
    {id:"wetfood",  name:"Bustina umido base",   icon:"🍗", price:25,  minLevel:1,  type:"food",  desc:"Morbida e profumata."},
    {id:"bowl-plastic",name:"Ciotola di plastica",icon:"🍽️",price:30, minLevel:1,  type:"decor", desc:"Semplice ma funzionale."},
    {id:"woolball", name:"Gomitolo di lana",     icon:"🧶", price:35,  minLevel:2,  type:"toy",   desc:"Classico intramontabile."},
    {id:"salmon",   name:"Umido gourmet salmone",icon:"🐟", price:60,  minLevel:3,  type:"food",  desc:"Per palati raffinati."},
    {id:"bowl-ceramic",name:"Ciotola in ceramica",icon:"🏺",price:80,  minLevel:3,  type:"decor", desc:"Elegante e pesante, non si rovescia."},
    {id:"scratcher",name:"Tiragraffi piccolo",   icon:"🪵", price:120, minLevel:4,  type:"decor", desc:"Salva il divano, forse."},
    {id:"cushion",  name:"Cuscino soffice",      icon:"🛋️", price:100, minLevel:5,  type:"decor", desc:"Sonni da re e regine."},
    {id:"fountain", name:"Fontanella filtrata",  icon:"⛲", price:250, minLevel:6,  type:"decor", desc:"Acqua sempre fresca e in movimento."},
    {id:"dispenser",name:"Dispenser automatico", icon:"🤖", price:300, minLevel:7,  type:"decor", desc:"Crocchette puntuali come un orologio."},
    {id:"tunnel",   name:"Tunnel da gioco",      icon:"🌀", price:200, minLevel:8,  type:"toy",   desc:"Entra gatto, esce leggenda."},
    {id:"castle",   name:"Letto castello",       icon:"🏰", price:400, minLevel:9,  type:"decor", desc:"Per la nobiltà felina."},
    {id:"smartfeed",name:"Dispenser smart Wi-Fi",icon:"📡", price:600, minLevel:10, type:"decor", desc:"Controllo totale, anche da Tokyo."},
    {id:"tower",    name:"Torre tiragraffi XL",  icon:"🗼", price:800, minLevel:10, type:"decor", desc:"Multi-livello, vista panoramica."},
    {id:"laser",    name:"Robot laser interattivo",icon:"🔴",price:700,minLevel:10, type:"toy",   desc:"Il puntino rosso non si cattura. Mai."},
    {id:"zen",      name:"Skin stanza: Giardino Zen",icon:"🎋",price:1000,minLevel:10,type:"skin", desc:"Serenità giapponese per i tuoi gatti."},
    {id:"sunset",   name:"Skin stanza: Terrazza al Tramonto",icon:"🌇",price:1000,minLevel:10,type:"skin",desc:"Golden hour permanente."}
  ];

  window.CatSipData = { cats: cats, rarities: RARITIES, shop: SHOP,
    catById: function (cid) { return cats[cid - 1] || null; } };
})();
