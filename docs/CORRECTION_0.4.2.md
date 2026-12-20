# Correction 0.4.2 — accès Soulseek après installation

Le bouton Soulseek de Mes playlists était désactivé si aucune playlist n’était sélectionnée ou si ses correspondances étaient en cours de chargement. Cela empêchait de configurer le compte sur une installation neuve.

Le bouton est maintenant toujours accessible. Sans playlist, il porte le libellé « Connecter Soulseek ». Le panneau indique que l’import d’une playlist peut être effectué après la connexion. La recherche reste désactivée tant qu’aucun titre n’est sélectionné.

Vérification : `node scripts/verify-soulseek-access.mjs`. Le test reproduisait le bouton désactivé avant correction ; il réussit après correction, vérifie les deux champs du compte, le démarrage automatique accessible et la recherche sans titre désactivée. Build TypeScript/Vite et test de configuration réussis.
