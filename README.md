<div align="center">

<img src="public/brand/logo.svg" alt="CatSip logo" width="120">

# CatSip 🐱💧

**Gocce & Fusa** — idratazione gamificata con collezione e cura di **100 gatti virtuali**.

Bevi acqua, riempi il tuo avatar, estrai gatti dal gacha, falli vivere nella Cat Room
e ricevi promemoria anche ad app chiusa — su Android e iPhone.

[![Live](https://img.shields.io/badge/live-catsip--forenaki--archs--projects.vercel.app-7c5cff)](https://catsip-forenaki-archs-projects.vercel.app)
[![PWA](https://img.shields.io/badge/PWA-installabile-38e1c6)](#-installazione-sul-telefono)
[![Stack](https://img.shields.io/badge/stack-vanilla_JS_·_Vercel_Functions-17122b)](#-tech-stack)
[![License](https://img.shields.io/badge/license-personal_project-ff8fb2)](#-licenza)

</div>

## 📸 Screenshot

| Home | Cat Room | Gacha | Shop | Avatar Studio |
|---|---|---|---|---|
| _in arrivo_ | _in arrivo_ | _in arrivo_ | _in arrivo_ | _in arrivo_ |

## ✨ Funzionalità

### 💧 Idratazione
- **Obiettivo stagionale su misura** — calcolato da sesso, età, peso e altezza,
  con aggiustamento stagionale (+15% estate, −5% inverno) e override manuale.
- **Avatar che si riempie d'acqua** — onde animate, bolle e percentuale in tempo
  reale; con il partner collegato, due avatar affiancati e barra di sinergia.
- **Aggiornamento rapido** — pulsanti +100/+250/+500 ml, totale manuale e
  **screenshot WaterH**: l'OCR legge solo il numero centrale dei ml bevuti,
  con conferma/correzione prima di applicare.
- **Bottiglia WaterH vicina (Bluetooth)** — in Avatar → Bottiglia WaterH,
  "Rileva bottiglia vicina" seleziona la prima bottiglia rilevata; poi
  CatSip la riconosce e si ricollega da sola quando apri l'app (Android/
  Chrome; iOS Safari non supporta il Bluetooth web). Campo MAC facoltativo,
  vuoto finché non lo inserisci tu: il browser non espone il MAC vero.
- **Punti anti-exploit** — il totale giornaliero si sovrascrive, i punti
  crescono solo con i nuovi ml (10 punti / 100 ml), cap 10.000 ml/giorno.
- **Traguardi 25/50/75/100%** con confetti; obiettivo completato = +1 token.
- **Streak, calendario 28 giorni e grafico settimanale**, più 16 achievement.

### 🐱 Gatti
- **100 gatti unici** — nome, rarità (Comune → Mitico), carattere e animazione
  idle; album completo con silhouette per quelli da trovare.
- **Gacha** con capsula animata e reveal per rarità; i duplicati diventano
  Polvere di Fusa ✨ e una stella extra.
- **Cat Room** — i gatti attivi vagano, dormono e giocano; fame, sete e
  felicità da curare con ciotole e carezze (+2 XP); skin sbloccabili.
- **Soprannomi personalizzati** per ogni gatto trovato.
- **Shop a livelli Keeper** — da crocchette e ciotole a fontanella filtrata,
  dispenser smart, torre tiragraffi XL e robot laser.

### 🎨 Avatar & partner
- **Avatar Studio** — viso, capelli (taglio, frangia, riflessi), occhi, outfit,
  accessori e borraccia colorata; anteprima animata con slider di riempimento,
  look casuale e salvataggio immediato.
- **Partner via QR/codice** con consenso esplicito, sinergia di coppia e poke
  promemoria.
- **Swipe fluido tra le 5 schede** (Home, Stanza, Gacha, Shop, Avatar) con tab
  bar reattiva durante il trascinamento.
- **Ambience notturna** automatica, suoni disattivabili, reduced-motion rispettato.

### 🔔 Promemoria acqua
Frequenza 30 min – 3 h, fascia oraria personalizzata, salto smart se hai
bevuto da poco, niente avvisi a obiettivo raggiunto e azione rapida
**+250 ml** direttamente dalla notifica. Con il backend push configurato
arrivano **anche ad app completamente chiusa**, su Android e iPhone.
Dettagli nella sezione [Notifiche](#-notifiche-e-web-push).

## 🧱 Tech stack

| Layer | Tecnologia |
|---|---|
| Frontend | HTML + CSS + JavaScript vanilla (nessun build step) |
| Design | Dark glassmorphism, accenti neon viola/aqua, claymorphism |
| PWA | Manifest + Service Worker, offline-first, installabile |
| OCR | Tesseract.js (lazy-load da CDN) |
| Backend push | Vercel Functions (Node) + `web-push` (VAPID) |
| Storage push | Vercel KV / Upstash Redis **oppure** Vercel Blob (privato) |
| Dati utente | `localStorage` sul dispositivo |
| Hosting | Vercel (auto-deploy a ogni push su `main`) |

## 🏗️ Architettura

```
┌─────────────────────────────┐      ┌──────────────────────────────┐
│  PWA (browser / Home icon)  │      │  Vercel                      │
│  index.html · assets/js/*   │─────▶│  api/push/config             │
│  Service Worker (sw.js)     │      │  api/push/subscribe · state  │
│  localStorage (stato)       │◀─────│  api/push/test · send-due    │
└─────────────────────────────┘ push └──────────────┬───────────────┘
        ▲                                           │
        └──────────── Web Push (VAPID) ─────────────┤
                                                    ▼
                              Storage: KV/Upstash o Blob (privato)
                              Scheduler esterno ogni 15 min ──▶ send-due
```

Il frontend è statico e funziona anche senza backend: in quel caso i
promemoria restano locali (app aperta/background + Periodic Background Sync
su Android installata) e l'interfaccia lo dichiara chiaramente.

## 🚀 Getting started

```bash
# 1) Clona la repo
git clone https://github.com/Forenaki-Arch/CatSip.git && cd CatSip

# 2) Avvia in locale (qualsiasi static server)
python3 -m http.server 8000
#    → http://localhost:8000

# 3) Test (nessuna rete: push, logica, contratto DOM, service worker)
npm install && npm test
# OCR sugli screenshot WaterH reali:
npm run test:ocr
```

## ☁️ Deploy su Vercel

1. [vercel.com](https://vercel.com) → **Add New Project** → importa
   `Forenaki-Arch/CatSip`.
2. Framework Preset: **Other** · nessuna build command · output = root
   (già impostato in `vercel.json`).
3. **Deploy**. Da quel momento ogni push su `main` fa auto-deploy.
4. Per le notifiche ad app chiusa, completa la configurazione qui sotto.

## 🔔 Notifiche e Web Push

### Configurazione server (una volta sola)

1. **Storage** — Vercel → Storage → provisiona **KV / Upstash Redis**
   (consigliato) oppure **Blob** con store privato, e collegalo al progetto
   `catsip`. Vercel imposta automaticamente le env di storage.
2. **Variabili d'ambiente** — Vercel → Project → Settings → Environment
   Variables (Production), vedi tabella sotto.
3. **Scheduler** — Vercel Cron su piano Hobby è solo giornaliero: chiama
   `POST /api/push/send-due` **ogni 15 minuti** da uno scheduler esterno
   con header `x-catsip-secret: <CRON_SECRET>`. `?dryRun=1` restituisce le
   decisioni senza inviare (utile per verificare).

### Variabili d'ambiente

| Variabile | Obbligatoria | Descrizione |
|---|---|---|
| `VAPID_PUBLIC_KEY` | ✅ push | Chiave pubblica VAPID (`npx web-push generate-vapid-keys`) |
| `VAPID_PRIVATE_KEY` | ✅ push | Chiave privata VAPID — mai in repo |
| `VAPID_SUBJECT` | ✅ push | `mailto:tu@esempio.com` |
| `CRON_SECRET` | ✅ push | Segreto condiviso per `send-due` |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | storage A | Vercel KV / Upstash Redis |
| `BLOB_READ_WRITE_TOKEN` | storage B | Vercel Blob (alternativa a KV) |
| `VITE_FIREBASE_*` | opzionale | Sync partner real-time (futuro) |

### API push

| Endpoint | Metodo | Descrizione |
|---|---|---|
| `/api/push/config` | GET | Chiave pubblica VAPID; 503 chiaro se non configurato |
| `/api/push/subscribe` | POST / DELETE | Registra / rimuove subscription + stato promemoria |
| `/api/push/state` | POST | Aggiorna stato (bevuta, impostazioni, obiettivo) |
| `/api/push/test` | POST | Push di prova alla propria subscription |
| `/api/push/send-due` | POST | Invia i promemoria dovuti (auth `x-catsip-secret`) |

Logica di invio: intervallo scelto, fascia oraria nel **fuso dell'utente**,
mai di notte, mai a obiettivo raggiunto, salto smart se hai bevuto da poco.
Subscription scadute (404/410) vengono rimosse automaticamente. Con il push
attivo lo scheduler locale cede il passo ad app nascosta: niente doppioni.

### 📱 Installazione sul telefono

- **Android (Chrome)** — apri CatSip → menu ⋮ → **Installa app** →
  apri dall'icona → Avatar → 🔔 Promemoria acqua → **Attiva** → consenti.
  Se i promemoria tardano, escludi CatSip dall'ottimizzazione batteria.
- **iPhone (Safari, iOS 16.4+)** — apri CatSip → **Condividi** →
  **Aggiungi alla schermata Home** → apri dall'icona → Avatar →
  🔔 Promemoria acqua → **Attiva** → consenti. Su iOS le notifiche web
  esistono solo dall'app installata.


## 🍎 Input acqua su iPhone (e condivisione Android)

Su iPhone una web app non può leggere **Apple Salute** (HealthKit è solo
per app native) né usare il Bluetooth web, e non appare nel menu di
condivisione. La via che funziona oggi è **Comandi rapidi**:

1. Comando **"Aggiorna CatSip"**: *Apri app → WaterH*, screenshot, poi
   *Ottieni ultimi screenshot → Estrai testo dall'immagine → Trova testo*
   per isolare il totale del giorno.
2. *URL* → `https://catsip-forenaki-archs-projects.vercel.app/?ml=<totale>&source=shortcut`
   → *Apri URL*.
3. CatSip mostra sempre una **conferma** col totale rilevato (modificabile):
   niente viene salvato in silenzio, punti solo per i nuovi ml.

Il Comando si può avviare da **tag NFC** (vicino a borraccia/frigo),
**Back Tap**, **pulsante Azione** o automazioni a orario. Guida passo-passo
in app: Avatar → 🍎 Input automatico iPhone.

Su **Android/Chrome** CatSip è anche una **share target**: condividi uno
screenshot WaterH verso CatSip e parte subito l'OCR con conferma.
Widget, Live Activity e lettura Salute richiederebbero una versione
nativa (wrapper Capacitor + App Store): in roadmap, non nella PWA.

## 📁 Struttura del progetto

```
CatSip/
├── index.html                  # shell app, 5 schede
├── manifest.webmanifest        # PWA manifest (icone maskable)
├── sw.js                       # service worker: offline, push, azioni notifica
├── vercel.json                 # output, header cache, funzioni API
├── package.json                # dipendenze backend (web-push, @vercel/blob)
├── .env.example                # nomi delle variabili d'ambiente
├── api/
│   ├── _lib/push.js            # logica push, storage adapter, validazione
│   └── push/                   # config · subscribe · state · test · send-due
├── assets/
│   ├── css/app.css             # design system glass/neon, animazioni, swipe UI
│   └── js/
│       ├── cats.js             # catalogo 100 gatti + shop
│       ├── state.js            # stato, obiettivo stagionale, punti
│       ├── ocr.js              # OCR screenshot WaterH
│       ├── notify.js           # promemoria: permessi, scheduler, push client
│       ├── bottle.js           # rilevamento bottiglia WaterH (Web Bluetooth)
│       ├── input.js            # deep link ?ml=, Comandi rapidi, condivisione
│       └── app.js              # UI: schede, stanza, gacha, shop, studio
├── tests/                      # push · logic · dom-contract · sw-notify (npm test)
│                               # ocr.test.js: screenshot WaterH reali (npm run test:ocr)
└── public/
    ├── brand/logo.svg          # logo gatto-goccia
    └── icons/                  # icone PWA + badge notifica
```

## 🗺️ Roadmap

- [ ] Sync partner real-time tra dispositivi (Firebase / backend dedicato)
- [ ] Screenshot ufficiali e pagina di presentazione
- [ ] Eventi stagionali e gatti limitati
- [ ] Statistiche mensili e obiettivi settimanali
- [ ] Widget schermata Home (dove supportato)

## 📸 Nota OCR WaterH

Lo screenshot WaterH mostra il totale del giorno come numero enorme al centro
sotto "Today", senza unità. CatSip ritaglia la banda centrale (escludendo la
riga dell'obiettivo), binarizza le cifre blu, ingrandisce e legge il numero
con tre passaggi OCR votati tra loro — verificato su screenshot reali
(242 ml e 0 ml letti correttamente a ogni passaggio). Obiettivo, percentuale,
batteria e orologio non vengono mai restituiti. Il valore è sempre mostrato
per conferma/correzione, con candidati alternativi toccabili se incerti, e
aggiorna il totale senza sommarlo. Test: `npm run test:ocr`.

## 📄 Licenza

Progetto personale di Enzo & Alessia — tutti i diritti riservati.
Haku e Yumi approvano. 🐱🐱

