# Publie une nouvelle version : l'application de ton ami la proposera au prochain lancement.
#
# Utilisation (depuis le dossier du projet) :
#   .\scripts\publier-mise-a-jour.ps1 -Version 0.3.0 -Notes "Correction du scan`nNouveau filtre"
#
# Prérequis : gh connecté (gh auth login) et la clé privée dans %USERPROFILE%\.tauri\.
# NE JAMAIS partager ni perdre dj-library-assistant.key : sans elle, plus aucune mise à jour possible.

param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$Notes = "Améliorations et corrections.",
  [string]$Repo = "Dexctor/dj-library-assistant-releases",
  [switch]$Brouillon,
  [switch]$SansPublier  # construit l'installeur sans le mettre en ligne
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version attendue au format 1.2.3" }

$keyPath = Join-Path $env:USERPROFILE ".tauri\dj-library-assistant.key"
if (-not (Test-Path $keyPath)) { throw "Clé de signature introuvable : $keyPath" }

# Écriture UTF-8 sans BOM (un BOM casserait la lecture des JSON)
function Write-Utf8([string]$Path, [string]$Text) {
  [IO.File]::WriteAllText((Join-Path $root $Path), $Text, [Text.UTF8Encoding]::new($false))
}

# 1. Numéro de version partout
$conf = "src-tauri\tauri.conf.json"
Write-Utf8 $conf ((Get-Content $conf -Raw) -replace '"version":\s*"[^"]+"', "`"version`": `"$Version`"")
$cargo = "src-tauri\Cargo.toml"
Write-Utf8 $cargo ((Get-Content $cargo -Raw) -replace '(?m)^version = "[^"]+"', "version = `"$Version`"")
$pkg = "package.json"
Write-Utf8 $pkg ((Get-Content $pkg -Raw) -replace '"version":\s*"[^"]+"', "`"version`": `"$Version`"")

# 2. Construction signée
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content $keyPath -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""

# Jeton GitHub des remarques (fine-grained, Issues lecture/écriture sur le dépôt des remarques)
$feedbackToken = Join-Path $env:USERPROFILE ".tauri\feedback-token.txt"
if (Test-Path $feedbackToken) {
  $env:DJLA_FEEDBACK_TOKEN = (Get-Content $feedbackToken -Raw).Trim()
} else {
  Write-Warning "Pas de $feedbackToken : l'onglet Remarques gardera les messages en local sans les envoyer."
}

npm run desktop:build
if ($LASTEXITCODE -ne 0) { throw "La construction a échoué." }

# 3. Fichiers produits (GitHub n'aime pas les espaces dans les noms)
$nsis = "src-tauri\target\release\bundle\nsis"
$setup = Get-ChildItem $nsis -Filter "*_${Version}_x64-setup.exe" | Select-Object -First 1
if (-not $setup) { throw "Installeur $Version introuvable dans $nsis" }
$sig = Get-Content "$($setup.FullName).sig" -Raw

$out = Join-Path $root "release\mise-a-jour-$Version"
New-Item -ItemType Directory -Force $out | Out-Null
$assetName = "DJ-Library-Assistant_${Version}_x64-setup.exe"
Copy-Item $setup.FullName (Join-Path $out $assetName) -Force

# 4. Manifeste lu par l'application au lancement
$manifest = [ordered]@{
  version   = $Version
  notes     = $Notes
  pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $sig.Trim()
      url       = "https://github.com/$Repo/releases/download/v$Version/$assetName"
    }
  }
}
$latest = Join-Path $out "latest.json"
[IO.File]::WriteAllText($latest, ($manifest | ConvertTo-Json -Depth 5), [Text.UTF8Encoding]::new($false))

if ($SansPublier) {
  Write-Host "Installeur prêt (non publié) : $out\$assetName" -ForegroundColor Green
  return
}

# 5. Publication sur GitHub Releases
$notesFile = Join-Path $out "notes.md"
[IO.File]::WriteAllText($notesFile, $Notes, [Text.UTF8Encoding]::new($false))
$ghArgs = @("release", "create", "v$Version", (Join-Path $out $assetName), $latest,
  "--repo", $Repo, "--title", "Version $Version", "--notes-file", $notesFile)
if ($Brouillon) { $ghArgs += "--draft" }
gh @ghArgs
if ($LASTEXITCODE -ne 0) { throw "La publication GitHub a échoué." }

Write-Host ""
Write-Host "Version $Version publiée. Ton ami la verra au prochain lancement." -ForegroundColor Green
