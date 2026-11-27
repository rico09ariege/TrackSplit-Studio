# Notes de version — 0.4.0

Première release publique de **TrackSplit Studio**.

## Contenu

- Enregistrement de l’audio d’un onglet Brave / Chrome via `tabCapture` + AudioWorklet.
- Édition : nom modifiable, forme d’onde, coupe avec poignées orange début/fin.
- Séparation en 4 tiges : **Batterie**, **Basse**, **Autre**, **Voix** (Demucs ONNX).
- Export WAV : original coupé, tiges mixées, ou original + tiges.
- Moteur local **ONNX Runtime Web 1.31.1** (WASM et WebGPU), sans dépendance distante exécutée.
- Modèle vérifié par SHA-256 avant mise en cache (~172 Mo, téléchargé une seule fois).
- Widget flottant via **Alt+Shift+S** (aucun bouton dans le popup).
- Sécurité renforcée : `web_accessible_resources` minimal, validation des messages, nonce du widget.
- Mémoire : le document offscreen se ferme après 60 s d’inactivité.
- Interface intégralement en français, toutes les fonctionnalités libres, sans licence payante.
- Licence **MIT** du code + [mentions tierces](08-MENTIONS-TIERS.md).

## Installation

1. Télécharger `tracksplit-studio-v0.4.0.zip` ci-dessous et le décompresser.
2. Ouvrir `chrome://extensions` ou `brave://extensions`.
3. Activer le **Mode développeur**.
4. Cliquer sur **Charger l’extension non empaquetée**.
5. Sélectionner le dossier décompressé contenant `manifest.json`.
6. Accepter le téléchargement du modèle au premier lancement (~172 Mo).

> La ZIP n’est pas installable en un clic : elle doit être décompressée puis chargée comme extension non empaquetée. Le modèle `.onnx` n’est pas inclus dans la ZIP, il est téléchargé et vérifié par l’extension.

## Configuration requise

- Brave ou Chrome **127+**.
- Connexion Internet une seule fois pour le modèle.
- WebGPU recommandé ; repli automatique en WASM.

## Documentation

Toute la documentation est dans le dossier [`docs/`](00-INDEX.md) : installation, utilisation, FAQ, sécurité, architecture, développement, publication GitHub et mentions tierces.

## Licence

Code sous licence **MIT** ([LICENSE.md](LICENSE.md)). ONNX Runtime Web reste sous ses propres licences ([08-MENTIONS-TIERS.md](08-MENTIONS-TIERS.md)). Le modèle HuggingFace n’est pas redistribué.
