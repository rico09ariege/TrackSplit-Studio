# Préparation GitHub

## Configuration recommandée du dépôt

```text
Repository name:        tracksplit-studio
Description:            Tab audio recorder, trimmer and 4-stem splitter for Brave/Chrome (MV3)
Default branch:         main
Issues:                 activées
Discussions:            facultatives
Wiki:                   inutile, tout est dans docs/
```

**Description courte en français :**

> TrackSplit Studio : extension Manifest V3 pour Brave/Chrome qui enregistre l’audio d’un onglet, coupe la piste, sépare 4 tiges (batterie, basse, autre, voix) avec ONNX Runtime Web (WebGPU/WASM) et exporte en WAV. 100 % local, sans licence payante.

**Topics GitHub suggérés :**

```text
chrome-extension brave-browser manifest-v3 audio-recording tab-capture demucs stem-separation onnx-runtime web-audio wav-export
```

**Badges facultatifs** (remplace `<USER>/<REPO>`) :

```markdown
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![Version](https://img.shields.io/badge/version-0.4.0-green)](00-INDEX.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE.md)
```

## `.gitignore`

Un modèle est fourni dans [`gitignore-template.txt`](gitignore-template.txt). À la publication, copie-le à la **racine du dépôt** sous le nom `.gitignore`.

> `vendor/*.wasm` et `vendor/*.mjs` doivent rester versionnés : ils sont nécessaires au fonctionnement hors ligne. Seul le grand modèle `.onnx` doit rester hors du dépôt.

## Licence

La licence MIT proposée se trouve dans [`LICENSE.md`](LICENSE.md). Tu peux la copier à la racine sous le nom `LICENSE` si tu préfères le format attendu par GitHub.

Les licences des composants tiers sont détaillées dans [`08-MENTIONS-TIERS.md`](08-MENTIONS-TIERS.md) : ONNX Runtime (MIT + notices Apache-2.0 intégrées), modèle HuggingFace non redistribué, et icône générée localement.

## Checklist de publication

- [ ] `manifest.json` : nom `TrackSplit Studio`, version voulue, description à jour.
- [ ] `docs/00-INDEX.md` : version cohérente avec le manifeste.
- [ ] `README.md` : résumé cohérent et lien vers `docs/00-INDEX.md`.
- [ ] Icônes `icons/icon16.png`, `icon32.png`, `icon48.png`, `icon128.png` présentes.
- [ ] `vendor/` contient bien les 3 fichiers ORT.
- [ ] Aucun `.onnx`, `.wav`, log ou fichier personnel dans le dossier.
- [ ] `icon-ref.png` supprimé.
- [ ] Syntaxe JS vérifiée avec `node --check`.
- [ ] `manifest.json` valide (`ConvertFrom-Json`).
- [ ] Test final : enregistrement → coupe → séparation → export.
- [ ] Test `Alt+Shift+S` sur une page normale.
- [ ] Extension supprimée/rechargée depuis le dossier propre.
- [ ] `.gitignore` copié à la racine.
- [ ] `LICENSE` copié à la racine si souhaité.
- [ ] `docs/08-MENTIONS-TIERS.md` présent et en-têtes ORT conservés dans `vendor/`.

Après le push :

- [ ] Ajouter la description et les topics du dépôt.
- [ ] Créer un tag `v0.4.0`.
- [ ] Joindre une ZIP du dossier à la release (sans `.git`, sans modèle `.onnx`).
- [ ] Mettre à jour le numéro de version dans le tag et dans le manifeste ensemble.

## Commandes de première publication

Depuis le dossier `sample-clone` :

```powershell
git init
git add .
git commit -m "Initial release: TrackSplit Studio 0.4.0"
git branch -M main
git remote add origin https://github.com/<USER>/tracksplit-studio.git
git push -u origin main
```

Pour une release versionnée :

```powershell
git tag v0.4.0
git push origin v0.4.0
```

Pour générer la ZIP à joindre à la release (PowerShell) :

```powershell
Compress-Archive -Path .\* -DestinationPath ..\tracksplit-studio-0.4.0.zip -Force
```
