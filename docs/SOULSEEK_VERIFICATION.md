# Soulseek 0.4.0 — rapport de livraison

## Fonctionnement livré

Connecteur HTTP Rust vers slskd local. Connexion explicite ; clé API en mémoire. Recherche séquentielle des titres manquants de la playlist ; arrêt possible ; résultats limités et filtrés. Aucun choix automatique. Un fichier par titre, aperçu du lot et confirmation obligatoire avant mise en file. Destination neuve par fichier, suivi des quantités reçues, annulation après attribution d’un identifiant de transfert. Historique SQLite conservé entre sessions. Import uniquement après annonce de succès, contrôle du chemin et de la taille, puis lecture audio/métadonnées. Le choix devient une décision manuelle si l’entrée d’origine est inchangée.

## Vérifications réalisées

- `npm run build` : TypeScript strict et Vite réussis.
- `npm test` : 1 test de configuration réussi.
- `cargo test --manifest-path src-tauri/Cargo.toml` : 38 tests réussis.
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` : réussi.
- `npm audit` et `cargo audit` : aucune vulnérabilité signalée. Des avis informatifs de maintenance et quatre versions Cargo retirées du registre restent présents dans le verrouillage existant ; voir `soulseek-rust-audit.json`. Ils ne constituent pas un audit sans réserves de toutes les dépendances.
- Installeur Windows x64 et exécutable optimisé 0.4.0 construits avec une surcharge locale désactivant la production d’artefacts de mise à jour signés. La configuration publique de mise à jour reste intacte ; aucun envoi ni publication n’a été effectué.
- Publication slskd 0.26.2 Windows x64 téléchargée pour essais. SHA-256 comparé au digest de la publication officielle : `ffe186ecbedce15bf19b6a690c6213c669f34acc793ef53aa92390a5cd9c48f0`.
- Connexion au véritable serveur HTTP slskd 0.26.2 démarré avec `no_connect=true`, uniquement sur les ports locaux de test. L’état `isConnected=false`, `isLoggedIn=false` a été obtenu avec une clé autorisée. Le rôle Administrator a été nécessaire dans ce contrat vérifié.
- Parcours HTTP de bout en bout avec une API locale d’essai, de vrais fichiers WAV synthétiques et SQLite : recherche, catalogue, refus sans confirmation, refus de token forgé, mise en file, succès, import, correspondance manuelle, relecture de l’historique sans secret persistant et migration depuis une bibliothèque existante.
- Parcours d’interface dans un WebView Windows utilisant un identifiant d’application de test : recherche manquante, absence de présélection, validation obligatoire, réception synthétique et ajout. Aucun compte réel, fichier commercial ou téléchargement Soulseek utilisé. Aucune erreur JavaScript, aucune violation axe détectée dans le panneau testé. Capture et rapport dans `.verification/soulseek-ui.png` et `soulseek-report.json`.
- Script de démarrage PowerShell : syntaxe vérifiée. Le script n’a pas été exécuté avec les identifiants de l’utilisateur et son installation complète reste à essayer sur le poste destinataire.
- Guide complémentaire PDF généré avec les outils locaux gratuits ; texte, nombre de pages et identité de la copie de livraison vérifiés.

## Fichiers principaux

`src-tauri/src/soulseek.rs`, `soulseek_tests.rs`, `migrations/002_soulseek.sql`, commandes Tauri dans `commands.rs`, panneau `src/components/SoulseekDialog.tsx`, raccordement à `Playlists.tsx` et `App.tsx`, types et API TypeScript. `scripts/Demarrer-connecteur-Soulseek.ps1`, `docs/SOULSEEK.md` et le PDF complémentaire accompagnent la livraison.

## Limites à conserver dans les communications

L’intégration est locale et facultative ; le client tiers slskd et un compte Soulseek sont nécessaires. Les règles Soulseek sont restrictives à l’égard des robots et clients alternatifs ; cette intégration n’est pas présentée comme approuvée par le service. Usage personnel et gratuité ne remplacent pas les permissions requises pour les fichiers et le réseau.

Aucune recherche ni réception réelle entre pairs n’a été vérifiée. Les limites réseau, files d’attente, partages, routeur et authentification du compte restent à valider avec l’utilisateur. Le connecteur gère ses transferts même si DJ Assistant est fermé. Sa clé API doit être saisie à nouveau dans DJ Assistant après redémarrage. En cas de mise en file incertaine, le logiciel garde un état explicite et ne réessaie pas automatiquement le téléchargement.

Relecture effectuée par l’auteur faute d’outil de sous-agent disponible. Better Design et lean-ctx étaient absents ; aucun contrôle de ces outils n’est revendiqué. Aucun fichier de la bibliothèque installée n’a été utilisé pour les essais.
