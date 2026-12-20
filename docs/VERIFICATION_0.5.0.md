# Vérifications — version 0.5.0

Le nouveau parcours part d’une playlist de souhaits, sans fichiers : saisie artiste/titre ou sélection des likes Spotify, recherche Soulseek, choix des versions et confirmation du lot, export des fichiers reçus.

## Vérifications réalisées

- Construction TypeScript/Vite de production réussie.
- 42 tests Rust réussis, dont création d’une playlist sans fichiers, réorganisation conservant les identifiants et décisions, suppression de titres et analyse des pages Spotify.
- `cargo clippy --all-targets -- -D warnings` réussi.
- Test de configuration Node réussi.
- Parcours natif Windows avec profil SQLite isolé : saisie d’un titre et de son artiste dans l’interface, sauvegarde sans aucun fichier, recherche via serveur HTTP local simulant slskd, choix manuel, absence de téléchargement avant la confirmation du lot, réception d’un WAV synthétique, ajout réel à la bibliothèque, aperçu et export réel avec M3U8.
- Test de l’écran des likes sur métadonnées synthétiques : sélection, chargement de toutes les pages, filtre, conservation de la sélection, création d’une playlist de souhaits sans chemins de fichiers.
- Contrôles de débordement à 1000, 1360 et 1920 pixels et contrôles axe sans violation sur les écrans testés.
- Connexion Soulseek accessible avant la création d’une playlist ; les étapes du nouveau parcours n’ouvrent pas de fenêtre modale.
- Revue locale d’un titre dans le panneau intégré : affichage, absence de violation axe et fermeture avec Échap vérifiés dans la fenêtre Windows.

Scripts : `scripts/verify-preparation.mjs`, `scripts/verify-spotify-likes.mjs`, `scripts/verify-ui.mjs`, `scripts/verify-soulseek-access.mjs`. Le test natif exige une installation de test isolée neuve, un port CDP explicite et ne s’exécute pas chez l’utilisateur. Les rapports et captures de développement restent dans `.verification/` et ne sont pas publiés avec les données locales.

## Limites

Aucune connexion à un compte personnel Spotify/Soulseek ni aucun transfert entre utilisateurs Soulseek n’a été réalisé. Les fenêtres système de sélection de dossiers et la connexion OAuth réelle nécessitent une vérification par l’utilisateur. Le connecteur automatique conserve les correctifs 0.4.3 ; il n’a pas été réinstallé avec un compte réel pour cette modification d’interface.

Better Design n’était disponible ni dans les outils connectés ni dans la recherche du catalogue. Aucun contrôle Better Design n’est revendiqué ; les vérifications utilisent Playwright, axe et les mesures de débordement du DOM.
