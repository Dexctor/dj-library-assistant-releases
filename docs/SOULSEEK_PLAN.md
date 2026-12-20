# Connecteur Soulseek facultatif — plan

Demande : rechercher les titres manquants d’une playlist puis télécharger un lot explicitement validé, uniquement avec des outils gratuits. Exécution directe demandée ; conservation des ajouts locaux 0.3.0.

Décision : adaptateur HTTP Rust pour une instance slskd séparée, limitée à l’ordinateur local. Pas de code AGPL repris ou binaire tiers redistribué. Le client slskd, ses identifiants Soulseek, ses dossiers partagés et sa conformité aux règles réseau restent configurés séparément. Gratuité ne signifie pas approbation par Soulseek ; ses règles restrictives sur robots/clients alternatifs sont indiquées dans le guide.

- [x] Tests de validation : connexion locale uniquement, chemins/audio sûrs, secret non persisté, requêtes absentes sans clic, lot refusé sans validation.
- [x] Moteur : connexion avec clé API conservée en mémoire, recherches séquentielles des manquants, annulation et bornes de résultats, catalogue de candidats conservé côté Rust.
- [x] Lot : uniquement candidats reçus de slskd, un fichier par titre, confirmation finale, destinations neuves, suivi et annulation individuels, import des fichiers réellement terminés.
- [x] Interface française : bouton depuis la playlist, configuration locale, progression, choix manuel, aperçu du lot, transferts et erreurs utiles.
- [x] Validation finale : builds TypeScript/Rust, 38 tests, Clippy, exécutable 0.4.0 et installeur NSIS locaux. Contrat réel slskd vérifié hors réseau ; aucun téléchargement réseau réel sans compte fourni par l’utilisateur dans slskd.

La configuration de publication et les clés de signature de mise à jour n’ont pas été modifiées. La construction locale a utilisé une surcharge `createUpdaterArtifacts=false` : aucun paquet n’a été publié sur GitHub, aucun manifeste de mise à jour existant n’a été remplacé. L’ancienne bibliothèque est migrée avec ajout de la table d’historique ; les essais natifs ont utilisé un identifiant d’application de test distinct, sans modifier la bibliothèque installée de l’utilisateur.

Relecture effectuée par l’auteur, sans outil de sous-agent disponible. Le script de démarrage n’a pas été exécuté avec un compte réel ; le moteur et l’interface ont été testés sur HTTP local et WAV synthétique. Le rôle API Administrator a été nécessaire pour le contrat slskd 0.26.2 vérifié. Les avis informatifs de maintenance et les versions retirées du registre Cargo sont consignés dans `soulseek-rust-audit.json` ; aucune vulnérabilité n’y est signalée.

Sources primaires : https://github.com/slskd/slskd/tree/0.26.2 (licence, configuration, contrôleurs et DTO API), https://www.slsknet.org/news/node/681 (règles Soulseek).

Better Design et lean-ctx non disponibles dans les outils de la session ; interface basée sur les composants existants.
