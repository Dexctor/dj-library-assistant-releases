# Parcours 0.5.0 — préparer un set dans un seul espace

Demande : réduire les fenêtres et les manipulations sans perdre les fonctions avancées. Exécution directe selon les instructions du projet.

Choix : espace principal en trois étapes Playlist, Compléter, Exporter. Import de fichier/Spotify, contrôle des correspondances, connexion/recherche Soulseek et aperçu d’export intégrés à la page. Les fenêtres système de sélection de fichiers et l’autorisation Spotify restent nécessaires ; l’installation d’une mise à jour conserve sa confirmation.

- [x] Navigation centrée sur la préparation, résumé permanent et raccourcis vers l’action suivante.
- [x] Panneaux intégrés avec titres et focus accessibles ; outils experts conservés.
- [x] Soulseek progressif : connexion affichée au besoin, sélection de titres facultative, choix explicites et validation du lot regroupés.
- [x] Vérification locale dans un panneau à côté du tableau ; export et son aperçu dans la même étape.
- [x] Contrôle des parcours vide/import/revue/complétion/export, transitions sans perte de sélection, clavier, accessibilité et largeur 1000–1920 px. Builds TypeScript/Rust, test natif et version de livraison.

Better Design n’est disponible ni parmi les outils connectés ni dans la recherche du catalogue. Utilisation des composants locaux, mesures DOM et axe ; aucune vérification Better Design revendiquée.

Correction du besoin : la playlist de souhaits sans fichiers est le point de départ. Saisie artiste/titre et choix des likes Spotify ajoutés. Recherche puis téléchargements validés, enfin export.
