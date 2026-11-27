# TrackSplit Studio — prototype MV3

Recréation fonctionnelle de Sample / Sample+ sous forme d’extension Manifest V3, sans contrôle de licence.

> Documentation complète — aide, utilisation, sécurité, dépannage et publication GitHub : [dossier `docs/`](docs/00-INDEX.md).

## Aperçus

| En-tête | Enregistrement | Modèle |
|:---:|:---:|:---:|
| ![En-tête du popup](docs/screenshots/01-entete.jpg) | ![Enregistrement en cours](docs/screenshots/02-enregistrement.jpg) | ![Téléchargement du modèle](docs/screenshots/03-modele.jpg) |

| Studio d’édition | 4 tiges | Export |
|:---:|:---:|:---:|
| ![Studio d’édition](docs/screenshots/04-studio.jpg) | ![Séparation en 4 tiges](docs/screenshots/05-stems.jpg) | ![Export WAV](docs/screenshots/06-export.jpg) |

## Fonctionnalités

- Capture de l’audio de l’onglet actif via `chrome.tabCapture` + AudioWorklet (`pcm-capture`, lots de 8192 frames, Int16 stéréo).
- Enregistrements stockés en IndexedDB (WAV original + WAV inversé pour l’affichage).
- Coupe/début-fin appliquée à l’enregistrement et aux tiges déjà séparées.
- Séparation en 4 tiges (`drums`, `bass`, `other`, `vocals`) avec ONNX Runtime Web 1.31.1 (WebGPU si disponible, sinon WASM).
- Pipeline DSP identique à celui observé dans l’extension d’origine : FFT radix-2, spectrogramme complexe `[1,4,2048,336]`, ISTFT du masque, recouvrement 25 % avec fondu.
- Mixage des tiges (gain, solo, mute) et export WAV : original coupé, tiges mixées, ou original + tiges.
- Widget injecté dans la page via `Alt+Shift+S` (plus de bouton dédié dans le popup).

## Chargement

1. Ouvrir `chrome://extensions` dans Brave/Chrome.
2. Activer « Mode développeur ».
3. « Charger l’extension non empaquetée » → sélectionner ce dossier.
4. Cliquer sur l’icône de l’extension dans un onglet contenant de l’audio.

## Modèle

Le modèle n’est pas inclus (~172 Mo). Le popup propose « Télécharger le modèle » ; il est mis en cache dans Cache Storage sous `sample-stems` avec vérification SHA-256 :

```
e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077
```

Source : `https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx`.

Les fichiers WASM/ORT sont locaux dans `vendor/`. Le worker tente WebGPU si disponible, puis retombe sur le WASM ; aucun JSEP n’est utilisé.

## Performances et interface

- Le worker essaie WebGPU puis retombe sur le WASM ; le backend utilisé est affiché dans le popup.
- Le manifeste active l’isolation cross-origin, ce qui permet à ORT d’utiliser 4 threads quand `crossOriginIsolated` est vrai.
- La forme d’onde est décodée une seule fois et mise en cache ; les poignées orange se glissent directement dessus pour régler la coupe.
- Le nom de l’enregistrement est éditable dans l’en-tête de l’éditeur.
- L’icône `icons/` est un logo vectoriel généré localement : une onde qui se scinde en 4 tiges colorées.

## Sécurité et cycle de vie

- Aucun code distant n’est exécuté : le modèle est vérifié par SHA-256 avant d’être mis en cache, et les fichiers ONNX/WASM restent locaux dans `vendor/`.
- `web_accessible_resources` est limité à `island.html` et `island-frame.js` : le worker de séparation, le worklet et les fichiers ORT ne sont plus exposés aux sites web.
- Les messages sont validés selon leur origine : popup, script du widget ou service worker/offscreen. Un contenu web ne peut pas commander directement l’offscreen ni injecter le widget sur un autre onglet.
- Le pont `postMessage` du widget utilise un nonce aléatoire par session, ce qui empêche une page tiers d’imiter l’iframe du widget.
- Le service worker MV3 se suspend tout seul quand il est inactif. L’offscreen se ferme aussi après **60 s sans activité** ; un enregistrement, une séparation, un téléchargement ou un export en cours le maintient actif. Aucune interface n’a changé.

## Limites connues

- Prototype : la séparation peut rester longue en WASM (quelques minutes selon la durée) ; WebGPU accélère fortement le traitement quand il est disponible.
- Aucun ffmpeg.wasm : les exports sont des WAV PCM 16 bits générés en JavaScript.
- L’interface du widget est volontairement simplifiée par rapport à l’original.
- Le modèle téléchargé doit être accessible en CORS depuis l’extension (vérifié sur l’URL ci-dessus).
