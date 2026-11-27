# Sécurité, confidentialité et performances

## Sécurité

- **Aucun code distant exécuté.** Le modèle est un fichier de données vérifié par SHA-256 ; les fichiers ORT/WASM sont locaux.
- **Pas de télémétrie.** Les enregistrements restent dans l’IndexedDB du navigateur. Aucun upload, aucun analytics, aucune licence en ligne.
- **`web_accessible_resources` minimal.** Seuls `island.html` et `island-frame.js` sont exposés aux pages web. Le worker, le worklet et `vendor/*` ne le sont pas.
- **Validation des messages.**
  - Le popup n’envoie que ses commandes connues.
  - Le widget ne peut capturer que l’onglet dans lequel il est injecté.
  - Un script de page ne peut pas parler directement à l’offscreen : il passe par le service worker.
  - Les événements broadcast ne sont acceptés que s’ils viennent de l’offscreen.
- **Nonce du widget.** Chaque session `Alt+Shift+S` génère un nonce aléatoire ; l’iframe et le script injecté l’exigent dans tous leurs `postMessage`. Une page tiers ne peut pas imiter le widget.
- **Pas de contournement de licence.** Toutes les fonctionnalités sont exposées en permanence ; le badge indique `4 tiges · libre`.

> Aucune extension ne peut garantir une sécurité absolue si l’utilisateur installe par ailleurs une extension malveillante disposant du même privilège. Ce modèle de sécurité couvre les attaques depuis une page web ordinaire.

## Confidentialité

- Aucun enregistrement, aucun modèle et aucun métadonnée ne sont envoyés sur un serveur.
- Le seul accès réseau est le téléchargement initial du modèle depuis HuggingFace.
- Le modèle est mis en cache localement après vérification d’intégrité.

## Performances

- Progression du téléchargement throttlée à ~150 ms pour éviter de saturer le service worker.
- Forme d’onde décodée une seule fois puis mise en cache (`waveformCache`).
- `cross_origin_embedder_policy: require-corp` et `cross_origin_opener_policy: same-origin` activent `crossOriginIsolated`, donc 4 threads ORT quand le navigateur le permet.
- Le backend utilisé est affiché dans le popup : `webgpu` si disponible, sinon `wasm`.
- Aucun ffmpeg.wasm : les exports sont des WAV PCM 16 bits générés en JavaScript.

## Cycle de vie / mémoire

- Le service worker MV3 se suspend automatiquement quand il est inactif.
- **Le document offscreen se ferme après 60 s sans activité.**
  - Restent actifs : enregistrement en cours, séparation en cours, téléchargement du modèle, export en cours.
  - À la prochaine action, l’offscreen se rouvre automatiquement.
  - Le modèle reste en cache : pas de nouveau téléchargement, seulement une réinitialisation de la session ONNX.
- Aucune interface n’a été modifiée par ce comportement.
