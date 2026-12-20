# Correction 0.4.3 — démarrage du connecteur slskd

La configuration automatique désignait un dossier `automatique/incomplets` qui n’était pas créé. slskd 0.26.2 refuse de démarrer lorsqu’un dossier téléchargements/incomplets explicitement configuré n’existe pas. Son message de validation était perdu, car les sorties du processus étaient supprimées.

Correction : création des dossiers avant démarrage, dans le parcours intégré et dans le script manuel ; capture des sorties dans `demarrage.log` et `demarrage-erreur.log` ; indication du code de sortie et du chemin des journaux dans l’erreur.

Validation : le test `creates_incomplete_directory_before_starting_slskd` reproduit le défaut avant correction. Le véritable exécutable slskd installé a reproduit la validation « Incomplete field specifies a non-existent directory » dans un environnement de diagnostic avec identifiants fictifs. Après création des dossiers configurés, son API répond HTTP 200. Le réseau Soulseek est désactivé pendant ce contrôle ; aucun identifiant réel ni fichier musical n’est utilisé.

Le lancement Windows masqué (`CREATE_NO_WINDOW`), avec les sorties redirigées vers les fichiers de diagnostic, a également été vérifié avec succès. Les 40 tests Rust passent. Le dossier manquant de l’installation locale a été créé sans lecture ni modification des identifiants de l’utilisateur.
