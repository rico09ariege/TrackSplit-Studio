# Développement local et contribution

## Développement

- Aucun build, aucun `npm install`, aucun bundler.
- Les fichiers JS sont des modules ES natifs.
- Après modification : `chrome://extensions` → `⟳`.
- Après modification du manifeste : supprimer puis recharger.

Vérification syntaxique rapide (PowerShell) :

```powershell
$root = "C:\chemin\vers\sample-clone"
$tmp = "$env:TEMP\tracksplit-check"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

@(
  "service-worker.js","offscreen.js","popup.js","stems-worker.js",
  "island.js","island-frame.js","pcm-worklet.js","lib\db.js","lib\wav.js"
) | ForEach-Object {
  $dst = Join-Path $tmp (($_ -replace '\\','_') + '.mjs')
  Copy-Item (Join-Path $root $_) $dst -Force
  node --check $dst
}

Get-Content (Join-Path $root "manifest.json") -Raw | ConvertFrom-Json
```

## Contribuer

1. Forker le dépôt.
2. Créer une branche : `git checkout -b feature/ma-modification`.
3. Garder l’interface en français et respecter le style existant.
4. Vérifier la syntaxe des JS et le manifeste.
5. Tester sur Brave **et** Chrome si possible.
6. Ouvrir une PR en décrivant :
   - le comportement avant ;
   - le comportement après ;
   - la page utilisée pour tester ;
   - le backend affiché (webgpu / wasm).

## Modèle de rapport de bug

```markdown
**Version de l’extension :** 0.4.0
**Navigateur :** Brave 1.x / Chrome 1.x
**Système :** Windows / macOS / Linux
**Page utilisée :** (URL normale, sans données privées)

**Étapes :**
1. …
2. …

**Résultat attendu :** …
**Résultat observé :** …
**Message exact dans le popup / la console :** …
```

## Règles simples

- Ne pas ajouter de dépendance distante exécutée à runtime.
- Ne pas committer le modèle `.onnx` ni des enregistrements `.wav`.
- Toute modification du manifeste doit être testée par suppression/rechargement de l’extension.
- Toute modification du widget doit conserver le nonce dans les `postMessage`.
