# CatSip 🐱💧

**Gocce & Fusa** — PWA gamificata di idratazione quotidiana con collezione e cura
virtuale di **100 gatti** (stile Tamagotchi / gacha co-op), pensata per la
bottiglia smart **WaterH Boost 32oz**.

Versione standalone **zero-dependency**: HTML + CSS + JavaScript vanilla, nessun
build step. Vercel la serve così com'è. I dati vivono in `localStorage`.

![Logo CatSip](public/brand/logo.svg)

## ✨ Funzionalità

- **Onboarding + obiettivo stagionale** — sesso, età, peso, altezza; goal calcolato
  sul peso con aggiustamento stagionale (+15% estate, −5% inverno), override manuale.
- **Avatar clay che si riempie d'acqua** — onde animate, bolle, percentuale in tempo
  reale; avatar del partner affiancato quando collegato, barra di sinergia e poke.
- **Swipe tra le 5 tab** (Home, Stanza, Gacha, Shop, Avatar) con tab bar che reagisce
  *durante* il trascinamento: pillola, icone e opacità interpolate, rubber-banding ai bordi.
- **OCR screenshot WaterH** (Tesseract.js via CDN, lazy-load) — legge **solo il numero
  enorme al centro sotto "Today"** come ml bevuti; ignora "2000 ml goal", percentuale
  e "32oz". Anteprima con correzione manuale.
- **Logica anti-exploit** — il totale giornaliero si *sovrascrive* (non si aggiunge);
  punti solo sulla differenza positiva (10 punti / 100 ml); cap 10.000 ml/giorno;
  input sanitizzati (niente HTML injection).
- **Traguardi 25/50/75/100%** con confetti; 100% = +1 token gacha.
- **100 gatti** deterministici con nome, rarità (Comune/Raro/Epico/Leggendario/Mitico),
  descrizione, carattere e animazione idle; album 10×10 con silhouette.
- **Gacha** con capsula che trema, reveal per rarità, duplicati → Polvere di Fusa ✨ + stella.
- **Cat Room** — gatti attivi che vagano, fame/sete/felicità, ciotole da riempire,
  carezze (+2 XP), skin stanza sbloccabili.
- **Shop a livelli Keeper** — Lv 1–2 base, 3–5 intermedio, 6–9 avanzato, 10+ master
  (dispenser smart Wi-Fi, torre XL, robot laser, skin Zen/Tramonto).
- **Avatar Studio** — categorie Viso/Capelli/Occhi/Outfit/Accessori: forma del viso,
  tagli + frangia + riflessi, forme occhi + ciglia, 5 stili outfit, borraccia colorata,
  anteprima grande animata (respiro, battito ciglia, riempimento acqua con slider),
  randomize, reset, salvataggio con feedback, mini-anteprima partner.
- **🔥 Streak + calendario 28 giorni + grafico settimanale** degli ultimi 7 giorni.
- **🏅 16 achievement** (streak, litri totali, collezione, livello Keeper, partner…).
- **Soprannomi personalizzati** per i gatti trovati (tocca un gatto nell'album).
- **⏰ Promemoria smart** opzionale: avviso se resti indietro rispetto al ritmo
  giornaliero (notifica browser se concessa). **Ambience notturna** automatica 21–07.
- **Fluidità** — swipe rAF-throttled con direction lock e velocity snap, animazioni
  solo transform/opacity, render incrementali (album/shop costruiti una volta),
  guard anti doppio-tap, altezza pannelli interpolata senza salti.
- **Partner via QR/codice** con modale di consenso, sinergia e poke (pairing locale;
  sync real-time tra dispositivi = Firebase opzionale, vedi sotto).
- **PWA offline-first** — manifest + service worker, installabile su iOS/Android.
- Accessibilità: `prefers-reduced-motion` rispettato + toggle manuale, suoni disattivabili.

## 📁 Struttura

```
CatSip/
├── index.html                  # shell app, 5 pannelli tab
├── manifest.webmanifest        # PWA manifest (icone maskable)
├── sw.js                       # service worker (cache offline app-shell)
├── vercel.json                 # header cache / service worker
├── .env.example                # chiavi Firebase opzionali (sync partner)
├── assets/
│   ├── css/app.css             # glassmorphism cozy-tech, animazioni, swipe UI
│   └── js/
│       ├── cats.js             # catalogo 100 gatti + dati shop
│       ├── state.js            # stato, localStorage, goal stagionale, punti
│       ├── ocr.js              # OCR WaterH (regola numero centrale)
│       └── app.js              # UI: tab swipe, room, gacha, shop, studio, partner
└── public/
    ├── brand/logo.svg          # logo gatto-goccia
    └── icons/icon.svg          # icona PWA / favicon / apple-touch
```

## 🚀 I 3 comandi

```bash
# 1) Clona la repo
git clone https://github.com/Forenaki-Arch/CatSip.git && cd CatSip

# 2) Avvia in locale (qualsiasi static server va bene)
python3 -m http.server 8000
#    → apri http://localhost:8000

# 3) Deploy su Vercel
npx vercel --prod
#    oppure: vercel.com → Add New Project → importa Forenaki-Arch/CatSip
#    (Framework Preset: Other, nessuna build command, output = root)
```

## 🔥 Sync partner reale (opzionale)

Senza configurazione l'app è completa in locale. Per la sincronizzazione
real-time tra due partner: crea un progetto Firebase (Firestore + Auth),
copia `.env.example` nelle Environment Variables di Vercel e collega uno
storage adapter in `assets/js/state.js`. Firestore è schemaless: le collezioni
si creano da sole al primo write, nessuna tabella manuale.

## 📸 Nota OCR WaterH

Lo screenshot WaterH mostra il totale del giorno come numero enorme al centro
sotto "Today", senza unità. CatSip seleziona il numero con i glifi più grandi
e scarta goal ("2000 ml goal"), percentuale, dimensione bottiglia (32oz) e
numeri della status bar. Il valore viene sempre mostrato per conferma/correzione
prima di applicarlo, e sovrascrive il totale invece di sommarlo.

---

Fatto con 💧 e fusa per Enzo & Alessia — Haku e Yumi approvano.
