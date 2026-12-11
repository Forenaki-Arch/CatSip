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
- **🔔 Promemoria acqua** configurabili (tab Avatar): frequenza 30 min–3 h, fascia
  oraria, salto smart se hai bevuto da poco, niente avvisi a obiettivo raggiunto,
  azione rapida **+250 ml** dalla notifica, notifica di prova. Vedi sezione sotto.
  **Ambience notturna** automatica 21–07.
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
│       ├── notify.js           # promemoria acqua: scheduler, permessi, sync
│       └── app.js              # UI: tab swipe, room, gacha, shop, studio, partner
└── public/
    ├── brand/logo.svg          # logo gatto-goccia
    └── icons/                  # icon.svg + PNG 192/512, badge, apple-touch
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

## 🔔 Promemoria acqua — come funzionano davvero

Impostali in **Avatar → 🔔 Promemoria acqua**: attiva, scegli frequenza
(30 min / 1 h / 1,5 h / 2 h / 3 h) e fascia oraria (default 08:00–22:00).
Il permesso viene chiesto solo quando tocchi **Attiva promemoria**.
Dalla notifica puoi registrare **+250 ml** senza aprire l'app.

Meccanismi, in ordine di affidabilità senza backend:

1. **App aperta o in background** — scheduler interno: promemoria
   all'intervallo scelto; se eri via, al ritorno arriva subito il catch-up
   se sei indietro. Salta se hai bevuto da poco (smart) o a obiettivo fatto.
2. **Android, PWA installata** — *Periodic Background Sync*: il sistema può
   svegliare CatSip anche da chiusa e far partire la notifica. La cadenza
   reale la decide Android (spesso più rada dell'intervallo scelto, in base
   a quanto usi l'app): è un bonus, non un timer garantito.
3. **iPhone** — le notifiche esistono solo con CatSip **installata sulla
   schermata Home** (Safari → Condividi → Aggiungi alla schermata Home,
   iOS 16.4+). Da installata e aperta/in background i promemoria arrivano;
   con l'app **completamente chiusa** iOS non sveglia una PWA a timer:
   serve un server Web Push (sotto). Al prossimo avvio, catch-up immediato.

### Web Push vero (opzionale, app chiusa anche su iPhone)

Serve un piccolo backend: genera chiavi VAPID
(`npx web-push generate-vapid-keys`), mettile in `.env.example` →
Environment Variables, esponi la chiave pubblica come
`window.CATSIP_VAPID_PUBLIC_KEY`, salva la subscription restituita da
`CatSipNotify.subscribePush()` e invia i push dal server. Il service worker
ha già l'handler `push` con azione +250 ml. Senza server, tutto il resto
funziona comunque.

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
