# Mentions tierces

Le code de **TrackSplit Studio** est distribué sous licence **MIT** ([LICENSE.md](LICENSE.md)). Les composants tiers conservent leur propre licence : ils ne sont pas relicenciés par ce projet.

## Résumé

| Composant | Version / source | Licence | Présent dans le dépôt ? |
|---|---|---|---|
| Code TrackSplit Studio | 0.4.0 | MIT | Oui |
| ONNX Runtime Web | 1.31.1 — `vendor/` | MIT, avec notices Apache-2.0 intégrées | Oui |
| Modèle Demucs ONNX | HuggingFace `timcsy/demucs-web-onnx` | Aucune licence déclarée sur la page du modèle | Non |
| Icône TrackSplit Studio | Générée localement | MIT | Oui |
| Sample / Sample+ | Inspiration fonctionnelle uniquement | Aucun code ni logo réutilisé | Non |

---

## 1. ONNX Runtime Web 1.31.1

Fichiers concernés :

```text
vendor/ort.all.min.mjs
vendor/ort-wasm-simd-threaded.asyncify.mjs
vendor/ort-wasm-simd-threaded.asyncify.wasm
```

ONNX Runtime est développé par Microsoft et distribué sous licence **MIT**. Le texte complet est conservé ci-dessous.

```text
MIT License

Copyright (c) Microsoft Corporation. All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Notices Apache-2.0 intégrées

Le fichier `vendor/ort.all.min.mjs` contient également des portions de code de tiers (notamment Google LLC, 2019-2021) sous licence **Apache License 2.0**. Les en-têtes d’origine sont conservés dans le fichier et ne doivent pas être supprimés lors d’une mise à jour de `vendor/`.

Référence : <https://www.apache.org/licenses/LICENSE-2.0>

Vérification rapide des en-têtes :

```powershell
Select-String -Path "vendor\ort.all.min.mjs" -Pattern "MIT License|Apache License" | Select-Object -First 10
```

---

## 2. Modèle de séparation Demucs ONNX

- **Source :** <https://huggingface.co/timcsy/demucs-web-onnx>
- **Fichier :** `htdemucs_embedded.onnx` (~172 Mo)
- **SHA-256 attendu :** `e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077`

La page HuggingFace ne déclare pas de licence de modèle. Par conséquent :

- le fichier `.onnx` **n’est pas inclus** dans le dépôt ;
- il est téléchargé directement par l’utilisateur depuis l’URL ci-dessus ;
- il est vérifié par SHA-256 avant d’être mis en cache localement ;
- ce projet ne revendique aucun droit sur ce modèle.

Si tu souhaites un jour redistribuer le modèle dans une release, contacte d’abord l’auteur du dépôt HuggingFace ou vérifie la licence appliquée.

---

## 3. Autres éléments

- **Icône** : dessinée localement pour ce projet (onde se scindant en 4 tiges). Aucun asset tiers n’est utilisé.
- **Sample / Sample+** : l’extension est une réimplémentation fonctionnelle inspirée du comportement observé. Aucun code de l’extension d’origine n’est exécuté au runtime, aucun logo ni dénomination commerciale n’est réutilisé.
- **API navigateur** : `chrome.tabCapture`, `AudioWorklet`, `IndexedDB`, `Cache Storage` et `chrome.downloads` sont des API natives, sans licence à redistribuer.

---

## Avant de publier

- [ ] Conserver les en-têtes MIT / Apache-2.0 dans `vendor/ort.all.min.mjs`.
- [ ] Ne pas ajouter le fichier `.onnx` au dépôt ni à la ZIP de release.
- [ ] Garder `LICENSE.md` (MIT) et ce fichier dans `docs/`.
- [ ] Copier `LICENSE.md` à la racine sous le nom `LICENSE` si GitHub doit le détecter automatiquement.
