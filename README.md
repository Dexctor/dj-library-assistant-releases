# DJ Library Assistant

**Correction 0.4.3 :** création du dossier des téléchargements incomplets avant le démarrage de slskd. Les sorties de démarrage sont conservées dans les journaux locaux pour faciliter le diagnostic.

**Correction 0.4.2 :** le bouton **Connecter Soulseek** est accessible dès la première ouverture de Mes playlists, avant tout import. Les champs du compte s’ouvrent même avec une bibliothèque vide.

**Version 0.4.1 — Soulseek en un clic.** Depuis Mes playlists → Soulseek, saisissez votre compte puis cliquez sur **Démarrer automatiquement** : DJ Assistant installe, configure et connecte le client tiers slskd. Les réglages manuels restent facultatifs. Choisissez ensuite les fichiers recherchés et confirmez le lot. Le [guide Soulseek](docs/SOULSEEK.md) précise les règles du réseau et les limites des vérifications. Le bouton **Vérifier les mises à jour** est visible dans la barre du haut ; l’installation conserve la vérification des signatures existante.

Application Windows 10/11 de préparation musicale DJ. **Gratuite, locale et sans abonnement, API payante, compte, IA ou serveur distant.** React est embarqué dans la fenêtre Tauri ; Node et Vite ne sont nécessaires que pour développer et construire.

## Utiliser l’application

Consulter le [guide utilisateur PDF](docs/DJ%20Library%20Assistant%20-%20Guide%20utilisateur.pdf) pour la prise en main complète, les exemples et le dépannage. Une copie prête à partager se trouve dans le dossier `release/`, avec sa [version modifiable](docs/GUIDE_UTILISATEUR.md).

Double-cliquer sur `release/DJ Library Assistant.exe`, ou lancer `release/Installer DJ Library Assistant.exe` pour installer l’application. Les mêmes fichiers de construction sont également dans `src-tauri/target/release/`.

1. **Ma bibliothèque → Ajouter des dossiers** : sélectionner un ou plusieurs dossiers. Scan récursif MP3, WAV, FLAC et M4A, tags réels, cache taille/date, progression et annulation. Les erreurs sont conservées par fichier.
2. **Mes playlists → Importer une playlist** : CSV UTF-8 avec en-têtes (virgule, point-virgule ou tabulation), correspondance de colonnes ; M3U/M3U8 UTF-8 avec chemins locaux. Durées CSV en secondes ou mm:ss, pas en millisecondes.
3. **Correspondances → Vérifier** : consulter les raisons, choisir un autre fichier local ou signaler un titre manquant. Les décisions sont conservées et suivies lors du réimport du même fichier source, y compris les occurrences répétées.
4. **Organisation** : choisir une playlist (titres présents et validés) ou la sélection de fichiers, un mode et un dossier de destination. Vérifier l’aperçu puis confirmer. Chaque export crée un **nouveau** sous-dossier, copie sans écrasement, vérifie BLAKE3 et écrit `playlist.m3u8`. L’ordre et les occurrences sont préservés dans la playlist ; les copies binaires identiques sont partagées.
5. **Ma bibliothèque → Importer un ZIP** : vérifier l’aperçu puis choisir une destination. Seuls les fichiers audio sont extraits dans un nouveau dossier, puis scannés. Les limites sont réglables dans Paramètres pour la session.

Les originaux ne sont ni modifiés ni supprimés. Un export interrompu reste dans son dossier avec `EXPORT_INCOMPLET.txt` ; une extraction incomplète porte `IMPORT_INCOMPLET.txt`. Le message d’erreur indique le problème. Aucun retour arrière ne supprime automatiquement les fichiers.

## Développement et construction

Prérequis gratuits : Node.js compatible Vite 8, Rust stable MSVC, outils C++ de Visual Studio, WebView2 Runtime Microsoft. Ces composants ont été vérifiés ou installés sur ce poste. Sur un autre Windows, WebView2 doit être présent ; l’installeur peut proposer son téléchargement s’il manque. Aucun accès Internet n’est nécessaire ensuite pour les fonctions locales.

Depuis PowerShell dans ce dossier :

```powershell
npm ci
npm run desktop
```

Construction Windows :

```powershell
npm run desktop:build
```

Exécutable : `src-tauri/target/release/dj-library-assistant.exe`.
Installeur : `src-tauri/target/release/bundle/nsis/`.

Si le terminal a été ouvert avant l’installation de Rust :

```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;" + $env:Path
```

Vérifications :

```powershell
npm run build
npm test
npm run test:rust
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npm audit
cargo audit --file src-tauri/Cargo.lock
```

`cargo audit` nécessite l’outil gratuit `cargo install cargo-audit --locked`. `scripts/verify-native.mjs` est un contrôle de développement, utilisable uniquement avec les fixtures de `.verification/fixtures` et un port de débogage WebView2 explicitement ouvert. Il n’est jamais exécuté ni embarqué par l’application. `npm run dev` donne seulement un aperçu navigateur ; il n’accède pas au disque et ne simule aucune bibliothèque.

## Mises à jour automatiques

Au lancement, l’application lit `latest.json` sur GitHub Releases (`Dexctor/dj-library-assistant-releases`, dépôt **public**) et propose la nouvelle version si elle existe. Le paquet est vérifié avec la clé publique de `tauri.conf.json` ; hors ligne, rien ne s’affiche.

Publier une version :

```powershell
.\scripts\publier-mise-a-jour.ps1 -Version 0.3.0 -Notes "Ce qui change"
```

La clé privée est dans `%USERPROFILE%\.tauri\dj-library-assistant.key`. **À sauvegarder et ne jamais partager** : sans elle, les installations existantes ne pourront plus être mises à jour.

## Remarques des utilisateurs

L’onglet **Remarques** crée une issue dans le dépôt **privé** `Dexctor/dj-library-assistant-remarques`. Le jeton GitHub (fine-grained, uniquement « Issues : lecture et écriture » sur ce dépôt) est lu depuis `%USERPROFILE%\.tauri\feedback-token.txt` par le script de publication et intégré à la compilation : il n’est jamais dans le code. Sans connexion, la remarque est gardée et renvoyée au lancement suivant. La liste « Remarques reçues » n’apparaît que si le fichier `proprietaire.txt` existe dans le dossier de données.

## Données et architecture

SQLite : `%APPDATA%\fr.local.djlibraryassistant\library.sqlite3`, emplacement aussi affiché dans Paramètres. Fermer l’application et sauvegarder son dossier de données complet pour une copie cohérente. Migration versionnée `src-tauri/migrations/001_initial.sql` : fichiers/métadonnées, playlists, entrées ordonnées, décisions, scans et journal. Un fichier peut appartenir à plusieurs playlists sans dupliquer sa ligne en base.

- `src-tauri/src/commands.rs` : commandes Tauri et traitements hors du thread de l’interface.
- `scanner.rs`, `db.rs` : fichiers, tags et cache, opérations SQLite.
- `playlist.rs`, `matching.rs` : imports et rapprochement prudent des versions.
- `organizer.rs` : plans conservés côté Rust, copies exclusives et intégrité.
- `export.rs` : interface d’adaptateurs DJ et export M3U8 générique.
- `soulseek.rs` : API locale slskd, recherches demandées par l’utilisateur, lots validés, historique et import des transferts terminés. La clé API reste en mémoire ; migration SQLite 002 pour l’historique.
- `archive.rs` : validation de toutes les entrées, tailles déclarées et réelles, refus des traversées, liens, noms Windows réservés et flux NTFS.
- `src/components/` : interface française, tableau virtualisé, dialogues natifs HTML et contrôles réutilisables selon les conventions shadcn/ui.

Les futures intégrations DJ doivent passer par des adaptateurs d’export séparés : le premier format est le dossier organisé + M3U8, sans accès aux bases des logiciels DJ. L’import Spotify direct (`spotify.rs`) utilise OAuth PKCE sans secret : mettre le Client ID dans `src-tauri/spotify-client-id.txt` (vide = bouton masqué) et déclarer `http://127.0.0.1:8765/callback` comme Redirect URI. Le propriétaire de l’app Spotify doit avoir Premium ; les autres comptes sont à ajouter dans User Management (5 maximum).

## Limites connues

- La lecture Lofty vérifie la structure et les métadonnées reconnues ; elle ne décode pas intégralement chaque échantillon audio. Une corruption tardive peut donc échapper au scan. La vérification BLAKE3 garantit l’identité de la copie avec sa source, pas la validité musicale de la source.
- Le cache taille/date évite les lectures coûteuses ; un changement qui conserverait exactement ces attributs peut rester invisible.
- Les empreintes complètes sont calculées lors de l’export. « Doublons confirmés » ne couvre donc pas encore tous les fichiers scannés.
- Les fichiers absents restent dans la bibliothèque pour conserver l’historique. Ils sont exclus des correspondances automatiques et refusés à l’export.
- Les gros imports sont traités en arrière-plan mais le rapprochement approximatif compare les candidats locaux ; une très grande bibliothèque peut demander du temps. Les tableaux sont virtualisés.
- Une copie/extraction est exclusive et ne peut pas démarrer pendant un scan. La copie n’a pas encore de bouton d’annulation ni de progression par octets.
- Les paramètres ZIP sont conservés pour la session uniquement. Les CSV sont limités à 20 Mio et 100 000 entrées. Les archives chiffrées ne sont pas prises en charge.
- Pas encore de suppression/édition de playlists, édition des tags, écoute audio, analyse BPM/tonalité ou base USB propriétaire. Aucune compatibilité directe avec une platine n’est revendiquée.
- L’exécutable n’est pas signé avec un certificat commercial. La validation finale sur vos fichiers et dans votre logiciel DJ reste à faire.

Les recherches, licences, audits et résultats sont documentés dans `docs/`. Better Design et lean-ctx étaient indisponibles dans cette session ; leurs contrôles n’ont pas été exécutés. Les contrôles accessibles ont été réalisés avec TypeScript, Rust, WebView2, Playwright et axe-core.
