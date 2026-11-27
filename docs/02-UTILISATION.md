# Utilisation pas à pas

Les libellés ci-dessous correspondent exactement à l’interface française du popup.

## 1. Enregistrer un onglet

1. Ouvrir le popup via l’icône de la barre d’outils.
2. Cliquer sur **● Enregistrer cet onglet**.
3. Le statut passe par **Démarrage de la capture…** puis **Capture en cours — …**.
4. Cliquer sur **■ Arrêter l’enregistrement**.
5. L’enregistrement apparaît dans la section **Enregistrements**.

> L’autorisation de capture est demandée dans le geste de clic du popup : c’est indispensable sous Brave/Chrome MV3.

## 2. Éditer et couper

1. Cliquer sur **Éditer** à côté d’un enregistrement.
2. Modifier le nom dans le champ en haut de l’éditeur, puis valider avec `Entrée` ou en changeant de champ.
3. Ajuster la sélection :
   - glisser la **poignée orange gauche** pour le début ;
   - glisser la **poignée orange droite** pour la fin ;
   - ou saisir les valeurs dans **Début** et **Fin** (en secondes).
4. Cliquer sur **Appliquer**.

La forme d’onde est mise en cache : elle n’est décodée qu’une fois par enregistrement.

## 3. Télécharger le modèle

1. Dans **Modèle de séparation**, cliquer sur **Télécharger le modèle** si le statut indique `Modèle non téléchargé (~172 Mo)`.
2. La barre affiche la progression.
3. Le statut devient `Modèle prêt`, puis `Modèle prêt (webgpu)` ou `Modèle prêt (wasm)`.

Le fichier n’est téléchargé qu’une fois, puis vérifié et mis en cache dans Cache Storage sous `sample-stems`.

## 4. Séparer en 4 tiges

1. Dans l’éditeur, cliquer sur **Séparer en 4 tiges**.
2. Suivre la barre de progression.
3. Les tiges **Batterie**, **Basse**, **Autre**, **Voix** apparaissent avec :
   - un curseur de gain ;
   - **M** pour muet ;
   - **S** pour solo.

Selon la machine, la séparation prend quelques secondes à quelques minutes. Le backend utilisé est indiqué dans le statut du modèle.

## 5. Exporter

| Bouton | Résultat |
|---|---|
| **Original (coupe)** | WAV de l’enregistrement original, limité à la sélection. |
| **Tiges mixées** | WAV des tiges actives, avec gains / solo / mute appliqués. |
| **Original + tiges (remplace la sélection)** | Mélange de l’original et du mix des tiges sur la sélection. |

Le nom du fichier est nettoyé automatiquement. L’export passe par `chrome.downloads` si disponible, sinon par un lien `<a download>`.

## 6. Widget sur la page (facultatif)

- Raccourci : **Alt+Shift+S**.
- Permet de lancer/arrêter l’enregistrement, lancer une séparation et exporter depuis la page.
- Il n’y a plus de bouton « Afficher le widget sur la page » dans le popup.

## 7. Où sont les données ?

- Enregistrements : IndexedDB locale, base `sample-clone`, store `recordings`.
- Modèle : Cache Storage, clé `sample-stems`.
- Aucune donnée n’est envoyée à un serveur.
