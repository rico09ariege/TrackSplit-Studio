# Aide et FAQ

## « Démarrage de la capture… » reste bloqué

- Vérifier que la page est un site normal, pas `chrome://`, `brave://` ni le Web Store.
- Fermer puis rouvrir le popup et réessayer.
- Si le blocage persiste : clic droit sur le popup → **Inspecter** → onglet **Console**, puis relever le message exact.

## « Aucun onglet actif »

- Le popup doit être ouvert depuis une fenêtre ayant un onglet web actif.
- Cliquer sur la page cible avant d’ouvrir le popup.

## « Capture a expiré »

- Brave n’a peut-être pas répondu à `getMediaStreamId`. Réessayer une fois.
- Vérifier que l’onglet n’est pas en cours de chargement ou protégé (Web Store, page interne).

## « Model checksum mismatch »

- Le fichier téléchargé est corrompu ou l’URL a changé.
- Supprimer l’entrée `sample-stems` dans Cache Storage (DevTools de l’extension → Application → Cache Storage), puis retélécharger.

## Téléchargement du modèle impossible / CORS

- L’URL HuggingFace renvoie bien `access-control-allow-origin: *` sur la redirection finale.
- Si un réseau d’entreprise bloque HuggingFace, le modèle doit être placé manuellement dans le cache ou l’URL doit être modifiée dans `stems-worker.js` **avec un nouveau SHA-256**.

## La séparation est très lente

- Vérifier le statut du modèle : `(webgpu)` est nettement plus rapide que `(wasm)`.
- En WASM, quelques minutes sont normales selon la durée audio et la machine.
- Couper l’enregistrement avant de séparer réduit fortement le temps de traitement.

## Aucun son enregistré

- Le popup affiche `Audio silencieux : rien n’a été enregistré`.
- Vérifier que l’onglet émet réellement du audio pendant la capture.
- Certains sites en lecture automatique muette doivent être lancés manuellement.

## L’export ne télécharge rien

- Le code essaie `chrome.downloads.download`, puis retombe sur `<a download>`.
- Vérifier les permissions du navigateur pour les téléchargements multiples.
- Regarder le toast / la console du popup pour le message exact.

## Le widget `Alt+Shift+S` n’apparaît pas

- Certains sites refusent l’injection de scripts (Web Store, pages internes).
- Ouvrir le widget depuis une page web ordinaire.
- Le widget est volontairement simplifié : pas de bouton dédié dans le popup.

## Réinitialiser complètement l’extension

1. `chrome://extensions` → supprimer l’extension.
2. Dans les données du site de l’extension (DevTools → Application) :
   - supprimer la base IndexedDB `sample-clone` ;
   - supprimer le cache `sample-stems`.
3. Recharger le dossier.

## Où sont mes enregistrements ?

Dans l’IndexedDB locale du navigateur, base `sample-clone`, store `recordings`. Ils ne quittent jamais la machine.
