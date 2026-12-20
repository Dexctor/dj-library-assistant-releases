# Choix techniques et licences — 17 novembre 2026

La contrainte de gratuité exclut tout abonnement, API payante et service IA. L’application n’utilise aucun service externe à l’exécution. Les téléchargements de dépendances sont limités au développement et à la construction.

Les versions réellement résolues sont verrouillées dans `package-lock.json` et `src-tauri/Cargo.lock`. Leur inventaire est dans `npm-licenses.json` et `rust-licenses.json`. Tauri 2.12.6, React 19.3.1, Vite 8.3.8, Tailwind 4.3.5, Lofty 0.25.5, rusqlite 0.43.0 et zip 9.6.1 ont été construits pour Windows x64. Les dépendances directes sont sous licences MIT, Apache-2.0, ISC ou équivalentes permissives ; SQLite est embarquée.

Les dépendances transitives MPL-2.0 du socle Tauri sont inventoriées. Leurs fichiers ne sont pas modifiés. Les sources et textes de licences doivent accompagner l’information de distribution ; voir `THIRD_PARTY_NOTICES.txt`. Aucun code de référence GPL n’a été intégré.

| Référence | Vérification / décision |
|---|---|
| [Surco](https://github.com/surco-app/surco) | Organisation et rapprochement prudents intéressants. Le fichier LICENSE confirme GPL-3.0-or-later malgré le champ SPDX non reconnu de l’API GitHub. Aucun code repris. |
| [OneTagger](https://github.com/Marekkon5/onetagger) | Tagger multiplateforme GPL-3.0. Référence fonctionnelle uniquement ; pas de dépendance. |
| [DJMusicManager](https://github.com/tommeng/DJMusicManager) | Référence d’organisation locale, architecture web différente du besoin natif. Licence non déclarée dans les métadonnées consultées : aucun code repris. |
| [Symphonia](https://github.com/pdeljanov/Symphonia) | Décodeur Rust, MPL-2.0, pistes Windows et formats audio documentés. Réservé au futur décodage intégral ; aucune dépendance audio avancée ajoutée prématurément. |
| [Lofty](https://github.com/Serial-ATA/lofty-rs) | Apache-2.0, formats MP3/WAV/FLAC/MP4 documentés. Retenu pour la lecture des tags et propriétés ; testé sur WAV synthétique avec/sans tags et MP3 invalide. |
| [Stratum DSP](https://github.com/HLLMR-VENTURES/stratum-dsp) | Le fichier LICENSE commence par Apache-2.0 malgré SPDX non reconnu. Moteur DSP à étudier sur un corpus de validation BPM/tonalité avant toute intégration. Pas de mesure de qualité réalisée ici. |
| [bpm-key](https://github.com/RootInit/bpm-key) | Apache-2.0/MIT, analyse Rust locale avec Symphonia. Le README traite les silences comme des mesures absentes. Candidat pour une prochaine étude comparative, non intégré. |
| [Chromaprint](https://github.com/acoustid/chromaprint) | Empreintes acoustiques, distinctes du hash binaire BLAKE3. LICENSE.md indique LGPL-2.1 pour l’ensemble, avec obligations dépendant aussi du backend FFT. Non intégré. |

Les dates d’activité remontées par GitHub sont enregistrées dans `references.json`. Une activité récente ne démontre pas, à elle seule, la qualité d’une bibliothèque. Les compilations Windows et les tests locaux constituent la vérification de compatibilité de cette version.

## Audits

- `npm audit` : aucune vulnérabilité sur l’arbre installé, développement inclus, résultat dans `npm-audit.json`.
- `cargo audit` : aucune vulnérabilité après mise à jour de rusqlite/SQLite, résultat dans `rust-audit.json`.
- L’audit initial détectait RUSTSEC-2026-0459 sur SQLite embarquée ; résolu par passage à rusqlite 0.43.0 et libsqlite3-sys 0.40.0.
- Avis informatifs du fichier Cargo.lock multiplateforme : chrono, proc-macro-error et glib sont absents de l’arbre Windows x64 vérifié avec `cargo tree --target x86_64-pc-windows-msvc -i NOM`. L’avis de non-maintenance de `paste` concerne une dépendance macro de Lofty présente à la compilation Windows ; ce n’est pas une vulnérabilité signalée par l’audit. À suivre lors des mises à jour Lofty.

Sources : [prérequis Tauri](https://v2.tauri.app/start/prerequisites/), [guide Vite](https://vite.dev/guide/), [formats Lofty](https://docs.rs/lofty/0.25.5/lofty/), [zip 9.6.1](https://docs.rs/zip/9.6.1/zip/). Les métadonnées des registres npm/crates et fichiers de licence locaux ont également été consultés.
