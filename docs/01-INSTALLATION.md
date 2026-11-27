# Installation et chargement

## Prérequis

- Brave ou Chrome **127+**.
- Mode développeur activé.
- Connexion Internet **une seule fois** pour télécharger le modèle (~172 Mo). Les fichiers ORT/WASM sont déjà inclus dans `vendor/`.
- Une page web normale avec audio pour tester.

> Ne pas tester sur `chrome://`, `brave://` ni le Web Store : la capture d’onglet y est refusée par le navigateur.

## Chargement depuis les sources

1. Cloner ou télécharger le dépôt.
2. Ouvrir `chrome://extensions` (ou `brave://extensions`).
3. Activer **Mode développeur**.
4. Cliquer sur **Charger l’extension non empaquetée**.
5. Sélectionner le dossier qui contient `manifest.json`.
6. La carte doit afficher **TrackSplit Studio 0.4.0** avec l'icône néon.

## Rechargement après modification

- Pour un simple changement de JS/CSS/HTML : `chrome://extensions` → bouton `⟳` sur la carte.
- Si `manifest.json` a changé (permissions, CSP, COOP/COEP, icônes, version) : **supprimer puis recharger** le dossier.

## Vérification rapide

Après chargement :

1. Ouvrir le popup via l’icône.
2. Le statut du modèle doit afficher `Vérification…` puis `Modèle non téléchargé (~172 Mo)` ou `Modèle prêt`.
3. Cliquer sur **● Enregistrer cet onglet** sur une page avec audio.
4. Le statut doit passer par **Démarrage de la capture…** puis **Capture en cours**.

Si le statut reste bloqué, voir [03-AIDE-ET-FAQ.md](03-AIDE-ET-FAQ.md).
