# Architecture technique

## Structure du projet

```text
sample-clone/
├── docs/                     ← ce dossier, toute la documentation
├── README.md                 ← résumé rapide, renvoie vers docs/
├── manifest.json             ← configuration MV3, permissions, CSP, COOP/COEP, icônes
├── service-worker.js         ← capture, routage des messages, cycle de vie de l’offscreen
├── offscreen.html
├── offscreen.js              ← enregistreur, IndexedDB, pilote du worker, exports, timer d’inactivité
├── pcm-worklet.js            ← capture PCM Int16 dans l’AudioWorklet
├── stems-worker.js           ← ONNX Runtime Web + DSP + cache du modèle
├── popup.html
├── popup.css
├── popup.js                  ← interface, forme d’onde, coupe, mixage, exports
├── island.html
├── island.js                 ← script injecté, pont postMessage avec nonce
├── island-frame.js           ← iframe du widget
├── lib/
│   ├── db.js                 ← IndexedDB (base « sample-clone », store « recordings »)
│   └── wav.js                ← encode/decode/slice/reverse/mix WAV
├── icons/
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
├── icon-source.png           ← source vectorielle 1024×1024 (facultative)
└── vendor/
    ├── ort.all.min.mjs
    ├── ort-wasm-simd-threaded.asyncify.mjs
    └── ort-wasm-simd-threaded.asyncify.wasm
```

## Flux de données

```text
Popup
  │  chrome.runtime.sendMessage
  ▼
Service worker (MV3)
  │  getMediaStreamId + target: 'offscreen'
  ▼
Document offscreen
  ├── getUserMedia(chromeMediaSourceId) → AudioWorklet pcm-capture → Int16 PCM
  ├── IndexedDB (WAV original + WAV inversé)
  ├── Worker stems-worker.js → ONNX → 4 tiges
  └── mix/slice WAV → téléchargement
```

## Permissions du manifeste

| Permission | Pourquoi |
|---|---|
| `activeTab` | identifier l’onglet sur lequel l’utilisateur clique. |
| `tabCapture` | obtenir le flux audio de l’onglet. |
| `storage` | préférences / état local. |
| `offscreen` | héberger AudioContext et le worker hors du popup. |
| `unlimitedStorage` | stocker les WAV dans IndexedDB. |
| `downloads` | télécharger les exports WAV. |
| `scripting` | injecter le widget quand l’utilisateur appuie sur `Alt+Shift+S`. |
| `tabs` | retrouver l’onglet actif et relayer les événements au widget. |

## Constantes DSP

```text
SAMPLE_RATE       = 44100
FFT_SIZE          = 4096
HOP_SIZE          = 1024
TRAINING_SAMPLES  = 343980
SPEC_BINS         = 2048
SPEC_FRAMES       = 336
SEGMENT_OVERLAP   = 0.25
TRACKS            = drums, bass, other, vocals
```

Entrée modèle : waveform `[1,2,343980]` et spectrogramme complexe `[1,4,2048,336]`.  
Sorties : time `[1,4,2,N]` et mask `[1,1,4,2048,336]`.

## Modèle

- **URL :** `https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx`
- **Taille :** ~172 Mo
- **SHA-256 attendu :**

```text
e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077
```

- **Cache :** Cache Storage, clé `sample-stems`, entrée indexée par l’URL exacte ci-dessus.
- Vérification effectuée avant mise en cache. Le modèle n’est jamais fourni dans le dépôt.

Vérification manuelle :

```powershell
(Get-FileHash -Algorithm SHA256 .\htdemucs_embedded.onnx).Hash.ToLower()
```

```bash
sha256sum htdemucs_embedded.onnx
```

## ONNX Runtime

- Version **1.31.1**, fichiers locaux dans `vendor/`.
- `env.wasm.wasmPaths` pointe sur les fichiers locaux via `chrome.runtime.getURL`.
- `env.wasm.numThreads = 4` si `crossOriginIsolated` est vrai, sinon `1`.
- Ordre des providers : `webgpu` puis `wasm`. Le backend retenu est affiché dans le popup.
- Licences et notices des fichiers vendored : voir [08-MENTIONS-TIERS.md](08-MENTIONS-TIERS.md).
