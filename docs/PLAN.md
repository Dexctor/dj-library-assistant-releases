# DJ Library Assistant — plan d’implémentation

Spécification : cahier des charges fourni le 17 novembre 2026. Exécution directe autorisée.

Architecture : interface React 19 / Vite 8 embarquée dans Tauri 2. Commandes Rust pour toutes les opérations privilégiées. SQLite locale, migration versionnée. Aucun serveur ni appel réseau en production. Dépendances gratuites ; aucune intégration de code des applications GPL de référence.

- [x] Fondations : configuration, SQLite, fenêtre Windows, thème sombre français.
- [x] Scanner : parcours sans liens, tags Lofty, cache taille/date, progression, annulation, erreurs par fichier.
- [x] Playlists : CSV à colonnes configurables, M3U, réimport différentiel, correspondances prudentes et décisions persistantes.
- [x] Organisation : aperçu conservé côté Rust, copie exclusive, empreintes BLAKE3 et M3U relatif, journal.
- [x] ZIP : aperçu, limites, refus traversées/liens/flux NTFS, extraction dans dossier neuf, scan commun.
- [x] Vérifications : fixtures synthétiques, tests Rust, compilation TS/Rust, audit dépendances, lancement natif.

Résultats détaillés : `VERIFICATION.md`. Relecture finale réalisée par l’auteur, faute d’outil de sous-agent dans la session. Limites fonctionnelles explicites dans README.md.

Fichiers : `src-tauri/src/{db,scanner,playlist,matching,organizer,archive}.rs`, `src/{App,api,types}.tsx/ts`, composants UI et feuilles de style.

Vigilances : remix/original, chemins Windows réservés, changement entre aperçu et exécution, réimport avec décisions manuelles, échec partiel ou annulation. Les tests doivent couvrir les opérations réelles sur fichiers temporaires et base SQLite temporaire.

Better Design : outils absents de la session et introuvables dans la recherche de plugins. lean-ctx : exécutable et fichier de règles indiqués absents. Utilisation des outils natifs disponibles.
