# Vérifications — 17 novembre 2026

## Livraison

- `release/DJ Library Assistant.exe` : exécutable Windows x64, interface embarquée, ne nécessite ni Node ni serveur Vite.
- `release/Installer DJ Library Assistant.exe` : installeur NSIS Windows x64 construit avec succès, environ 3,26 Mio. L’installeur n’a pas été exécuté sur ce poste.
- `release/THIRD_PARTY_NOTICES.txt` et `release/LICENSE.txt` : licences de distribution.
- Sources TypeScript/React dans `src/`, moteur Rust et migrations dans `src-tauri/`.

L’application nécessite WebView2 Runtime. Les opérations locales ne nécessitent pas Internet. L’installation sur un Windows sans ce composant peut demander son téléchargement gratuit auprès de Microsoft.

## Résultats observés

| Contrôle | Résultat |
|---|---|
| `npm run build` | TypeScript strict et Vite 8 : succès. |
| `npm test` | 1 contrôle de configuration réussi. |
| `cargo test --manifest-path src-tauri/Cargo.toml` | 22 tests Rust réussis, aucun échec. |
| `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | Succès, aucun avertissement. |
| `npm audit` | 0 vulnérabilité signalée. |
| `cargo audit --file src-tauri/Cargo.lock` | 0 vulnérabilité signalée ; avis informatifs analysés dans RECHERCHE.md. |
| `npm run desktop:build` | Exécutable optimisé et installeur NSIS construits. |
| Fenêtre Windows | Démarrage natif et interface embarquée vérifiés via WebView2/CDP. |
| Parcours natif réel | Scan, tags, CSV, correspondances, décisions, réimport, copies, déduplication, M3U8, refus ZIP malveillant et extraction ZIP réussis. |
| Persistance | Fermeture de la version debug puis ouverture de la version release : bibliothèque et décisions manuelles retrouvées. |
| 5 000 fichiers | Scan de 5 000 WAV synthétiques en environ 33 s sur ce poste, aucune erreur. 21 lignes rendues pour 5 005 fichiers en base. Défilement jusqu’au dernier titre et recherche testés. |
| Accessibilité | axe-core : aucune violation détectée sur les six pages en état initial et sur la bibliothèque native remplie. Cela ne remplace pas une revue humaine complète. |
| Mise en page | Absence de débordement horizontal vérifiée à 1 000, 1 360 et 1 920 px dans le navigateur ; mesures du rendu natif à 1 360 px également enregistrées. |
| JavaScript | Aucune erreur de page observée dans les parcours automatisés. |

Les fixtures sont exclusivement des sons synthétiques ou des octets invalides. Aucun morceau commercial utilisé. Les fixtures et captures sont dans `.verification/` ; elles ne sont pas embarquées dans l’application. La base créée pour les essais a été archivée dans `.verification/native-verified-5000.sqlite3` après vérification qu’elle contenait uniquement ces fixtures. L’application livrée démarre avec une base vide.

## Couverture Rust

Métadonnées sans tags, WAV synthétique et fichier invalide ; dossier vide ; chemins accentués ; cache et changement de taille/date ; annulation ; SQLite après réouverture ; CSV avec colonnes réordonnées ; M3U local et refus réseau ; occurrences répétées, relations entre plusieurs playlists et réimport avec choix conservés ; original/remix/live, noms de remix distincts, ISRC avec conflit de version, écarts de durée ; fichier local disparu ; collisions de noms, copies vérifiées et refus d’écrasement ; changement de source après aperçu ; doublons binaires et noms de playlist commençant par # ; chemins ZIP dangereux, noms Windows réservés, archive malformée, limite de taille et ratio de compression ; ordre et sécurité du rendu M3U8 générique.

## Relecture et limites

Relecture finale par l’auteur, sans sous-agent disponible. Corrections vérifiées : absence de fichier dans les correspondances automatiques, export d’un dossier commençant par #, enregistrement des hashes des doublons, actualisation après un scan très court, nom accessible stable de la navigation, erreurs de validation visibles dans le dialogue, contrastes et repères accessibles distincts.

Les dialogues système Windows de choix de fichiers sont fournis par le plugin Tauri officiel ; leur utilisation manuelle n’a pas été automatisée. Les opérations réelles ont été testées à travers les commandes Tauri depuis le WebView natif. Tests audio de métadonnées sur WAV, pas de corpus MP3/FLAC/M4A exhaustif. Pas de décodeur intégral de corruption audio ni de validation sur platine/logiciel DJ propriétaire. La copie est vérifiée par hash, sans promesse de validité de la source.

Better Design et lean-ctx n’étaient pas disponibles : aucun résultat de ces outils n’est revendiqué. L’interface utilise les primitives locales selon les conventions shadcn/ui et les mesures Playwright disponibles. Spotify, BPM/tonalité, écoute audio, édition des tags et exports propriétaires restent hors de cette première version.

## Commandes

```powershell
cd "D:\Coding project\logicciel musique"
npm run desktop
npm run desktop:build
```

Les scripts `scripts/verify-native.mjs`, `verify-stress.mjs` et `verify-ui.mjs` et les rapports JSON dans `.verification/` documentent les parcours. Le port de débogage 9223 a été activé explicitement pour les essais et n’est pas activé dans le lancement normal livré.
