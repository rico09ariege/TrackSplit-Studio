# TrackSplit Studio — index de la documentation

> Tout est regroupé dans ce seul dossier `docs/`. Les fichiers sont numérotés dans l’ordre de lecture.

**Version du projet :** `0.4.0`  
**Type :** extension Brave / Chrome Manifest V3  
**Fonction :** enregistrer l’audio d’un onglet, le couper, séparer 4 tiges, exporter en WAV.

## Aperçus

| En-tête | Enregistrement | Modèle |
|:---:|:---:|:---:|
| ![En-tête](screenshots/01-entete.jpg) | ![Enregistrement](screenshots/02-enregistrement.jpg) | ![Modèle](screenshots/03-modele.jpg) |

| Studio | Tiges | Export |
|:---:|:---:|:---:|
| ![Studio](screenshots/04-studio.jpg) | ![Tiges](screenshots/05-stems.jpg) | ![Export](screenshots/06-export.jpg) |

## Sommaire

| Fichier | Contenu |
|---|---|
| [01-INSTALLATION.md](01-INSTALLATION.md) | Prérequis, chargement de l’extension, rechargement. |
| [02-UTILISATION.md](02-UTILISATION.md) | Guide pas à pas : enregistrer, couper, séparer, exporter, widget. |
| [03-AIDE-ET-FAQ.md](03-AIDE-ET-FAQ.md) | Dépannage et questions fréquentes. |
| [04-SECURITE.md](04-SECURITE.md) | Sécurité, confidentialité, performances et cycle de vie. |
| [05-ARCHITECTURE.md](05-ARCHITECTURE.md) | Structure du projet, rôles des fichiers, DSP, modèle, dépendances. |
| [06-DEVELOPPEMENT.md](06-DEVELOPPEMENT.md) | Tests locaux, contribution, modèle de bug report. |
| [07-GITHUB.md](07-GITHUB.md) | Configuration du dépôt, checklist de publication, commandes git. |
| [08-MENTIONS-TIERS.md](08-MENTIONS-TIERS.md) | Licences des composants tiers : ONNX Runtime, modèle HuggingFace, assets. |
| [09-RELEASE-NOTES.md](09-RELEASE-NOTES.md) | Notes de la release 0.4.0 et instructions d’installation. |
| [LICENSE.md](LICENSE.md) | Licence MIT proposée pour le code du projet. |
| [gitignore-template.txt](gitignore-template.txt) | Modèle de `.gitignore` à copier à la racine. |

## En bref

- Aucun build, aucun `npm install` : ce sont des modules ES natifs.
- Le modèle (~172 Mo) n’est pas inclus dans le dépôt : il est téléchargé une fois puis vérifié avec son SHA-256.
- Les fichiers ONNX Runtime sont locaux dans `vendor/`.
- Aucune télémétrie, aucun serveur, aucun contrôle de licence.
- Le service worker MV3 et le document offscreen se suspendent/ferment quand ils sont inactifs.

Le fichier `README.md` à la racine du projet renvoie vers ce dossier.
