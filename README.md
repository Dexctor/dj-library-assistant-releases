# DJ Library Assistant

**Version 0.6.0 — profil local et comptes liés, recherche des manquants dans les boutiques, reconnaissance automatique des téléchargements, interface allégée.**

**Version 0.5.2 — un clic sur une suggestion ajoute directement le morceau à la playlist en cours.** Les champs se vident et le curseur revient dans Artiste ; les flèches puis Entrée ajoutent aussi directement. La saisie manuelle conserve son bouton Ajouter le titre.

**Version 0.5.1 — suggestions musicales pendant la saisie.** Le catalogue Apple/iTunes propose les artistes et titres à partir de quelques lettres, avec MusicBrainz en secours. Choisissez une proposition à la souris ou avec les flèches et Entrée. Les suggestions peuvent corriger certaines fautes et fonctionnent sans connexion Spotify. [Utilisation et vérifications](docs/SUGGESTIONS_MUSICALES.md).

**Version 0.5.0 : créer une playlist sans fichiers → rechercher et télécharger sur Soulseek → exporter.** Saisissez les artistes et titres, ou choisissez vos morceaux likés Spotify. Le parcours principal se déroule dans trois étapes intégrées à la même page.

Lire le [guide du nouveau parcours](docs/PREPARER_UN_SET.md) et le [compte rendu des vérifications](docs/VERIFICATION_0.5.0.md). L’application et le connecteur sont gratuits ; Spotify et Soulseek utilisent leurs comptes respectifs pour les fonctions connectées.

Installeur local actuel : `release/Installer DJ Library Assistant.exe`. Exécutable portable actuel : `release/DJ Library Assistant 0.6.0.exe`. Pour recevoir les prochaines versions signées, utiliser le bouton **Vérifier les mises à jour** de l’application installée.

## Utiliser l’application

1. **Playlist** : créez une liste artiste/titre sans fichiers, ou choisissez vos likes Spotify.
2. **Compléter** : cherchez les manquants dans les boutiques (les fichiers téléchargés sont reconnus) ou sur Soulseek.
3. **Exporter** : choisissez une destination, vérifiez l’aperçu et confirmez les copies et le M3U8.

Les outils de bibliothèque, CSV/M3U, ZIP, correspondances locales et organisation avancée restent accessibles. Vos originaux sont conservés.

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
- `account.rs` : profil local `profil.json` ; jeton Spotify dans le Gestionnaire d’identification Windows.
- `shops.rs` : adresses de recherche des boutiques. `incoming.rs` : dossier de téléchargement surveillé.
- `soulseek.rs` : API locale slskd, recherches demandées par l’utilisateur, lots validés, historique et import des transferts terminés. La clé API reste en mémoire ; migration SQLite 002 pour l’historique.
- `archive.rs` : validation de toutes les entrées, tailles déclarées et réelles, refus des traversées, liens, noms Windows réservés et flux NTFS.
- `src/components/` : interface française, tableau virtualisé, dialogues natifs HTML et contrôles réutilisables selon les conventions shadcn/ui.

Les futures intégrations DJ doivent passer par des adaptateurs d’export séparés : le premier format est le dossier organisé + M3U8, sans accès aux bases des logiciels DJ. L’import Spotify direct (`spotify.rs`) utilise OAuth PKCE sans secret : chaque utilisateur colle son Client ID dans **Mon compte** (ou `src-tauri/spotify-client-id.txt` en fournit un par défaut), après avoir déclaré `http://127.0.0.1:8765/callback` comme Redirect URI. Le propriétaire de l’app Spotify doit avoir Premium ; les autres comptes sont à ajouter dans User Management (5 maximum).

## Limites connues

- La lecture Lofty vérifie la structure et les métadonnées reconnues ; elle ne décode pas intégralement chaque échantillon audio. Une corruption tardive peut donc échapper au scan. La vérification BLAKE3 garantit l’identité de la copie avec sa source, pas la validité musicale de la source.
- Le cache taille/date évite les lectures coûteuses ; un changement qui conserverait exactement ces attributs peut rester invisible.
- Les empreintes complètes sont calculées lors de l’export. « Doublons confirmés » ne couvre donc pas encore tous les fichiers scannés.
- Les fichiers absents restent dans la bibliothèque pour conserver l’historique. Ils sont exclus des correspondances automatiques et refusés à l’export.
- Les gros imports sont traités en arrière-plan mais le rapprochement approximatif compare les candidats locaux ; une très grande bibliothèque peut demander du temps. Les tableaux sont virtualisés.
- Une copie/extraction est exclusive et ne peut pas démarrer pendant un scan. La copie n’a pas encore de bouton d’annulation ni de progression par octets.
- Les paramètres ZIP sont conservés pour la session uniquement. Les CSV sont limités à 20 Mio et 100 000 entrées. Les archives chiffrées ne sont pas prises en charge.
- Pas encore d’édition des tags, écoute audio, analyse BPM/tonalité ou base USB propriétaire. Aucune compatibilité directe avec une platine n’est revendiquée.
- L’exécutable n’est pas signé avec un certificat commercial. La validation finale sur vos fichiers et dans votre logiciel DJ reste à faire.

Les recherches, licences, audits et résultats sont documentés dans `docs/`. Better Design et lean-ctx étaient indisponibles dans cette session ; leurs contrôles n’ont pas été exécutés. Les contrôles accessibles ont été réalisés avec TypeScript, Rust, WebView2, Playwright et axe-core.
