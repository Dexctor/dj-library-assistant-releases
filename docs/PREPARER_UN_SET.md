# DJ Library Assistant — préparer un set

Guide de la version 0.6.0 · Windows 10/11 · Application gratuite

## Le parcours en trois étapes

Vous pouvez commencer sans aucun fichier musical. La playlist contient d’abord les **titres que vous souhaitez obtenir**. Les fichiers reçus et vérifiés seront ensuite associés à cette liste.

### 1. Playlist : choisir les morceaux

Les champs Artiste et Titre proposent des suggestions des catalogues Apple/iTunes et MusicBrainz après une courte pause. Cliquez sur une proposition pour ajouter directement le morceau à la liste ; les champs se vident et le curseur revient dans Artiste. Au clavier, utilisez les flèches puis Entrée. Cette fonction ne demande pas de compte Spotify ; vous pouvez la désactiver avec la case sous les champs. [Guide des suggestions](SUGGESTIONS_MUSICALES.md).

À l’ouverture, utilisez **Créer une playlist**. Donnez-lui un nom, saisissez un **artiste** et un **titre**, puis cliquez sur **Ajouter le titre**. La touche Entrée ajoute aussi la saisie en cours. Répétez pour les autres morceaux.

Les flèches changent l’ordre ; la corbeille retire un titre de la liste. Cliquez sur **Enregistrer ma playlist**. Aucun fichier audio n’est nécessaire. Vous pouvez reprendre la liste avec **Modifier les titres**.

Pour partir de Spotify, liez d’abord votre compte (voir **Mon compte** plus bas). Cliquez ensuite sur **Mes likes Spotify**, puis **Se connecter et voir mes likes**. Cochez les morceaux voulus et cliquez sur **Créer avec … titre(s)**.

Les likes sont chargés par pages de 50. Utilisez **Charger tous mes likes** pour récupérer la liste complète en une action ; vous pouvez arrêter ce chargement. Le filtre recherche parmi les titres déjà chargés. **Sélectionner les titres chargés** les coche tous, y compris ceux masqués par le filtre. Les playlists Spotify classiques restent accessibles avec **Mes playlists Spotify**.

Spotify fournit ici les noms, artistes et métadonnées. Sa connexion utilise l’autorisation officielle de lecture de la bibliothèque, `user-library-read`. Elle ne fournit pas les fichiers audio. Référence : [API Spotify des morceaux sauvegardés](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-saved-tracks).

Si Spotify refuse l’accès, reconnectez le compte et vérifiez qu’il est autorisé pour l’application Spotify configurée. Un abonnement Premium ne remplace pas cette autorisation. Les mots de passe Spotify se saisissent dans le navigateur Spotify.

**Autres sources** conserve l’import CSV/M3U et l’ajout de dossiers locaux. Ces fonctions sont facultatives pour commencer une playlist de souhaits.

### 2. Compléter : rechercher et télécharger

L’onglet **Boutiques** affiche les titres manquants un par un. Cliquez sur Beatport, Bandcamp, Qobuz, Amazon Music, SoundCloud ou Jamendo : la recherche s’ouvre dans votre navigateur. Téléchargez le fichier, puis cliquez sur **Suivant**. Si le dossier de téléchargement est surveillé, l’application reconnaît le morceau et le coche. Les fichiers ZIP doivent d’abord être extraits.

Pour Soulseek, ouvrez l’onglet **Soulseek**. À la première utilisation, saisissez votre **identifiant Soulseek** et votre **mot de passe Soulseek**, puis **Démarrer automatiquement**. Le connecteur gratuit slskd est installé et configuré sur le PC. Premier téléchargement : environ 56 Mo. Si le connecteur est déjà démarré, laissez les champs vides pour le retrouver.

Cliquez sur **Rechercher … titre(s)**. Tous les manquants de la playlist sont recherchés par défaut, jusqu’à 500 par recherche. Pour un sous-ensemble, ouvrez **Choisir certains titres uniquement**.

Pour chaque morceau, choisissez la version voulue parmi les résultats. Comparez le nom, la durée et le format. Aucun fichier n’est choisi automatiquement. Cliquez sur **Vérifier le lot avant téléchargement**, relisez la liste puis **Confirmer et télécharger le lot**. Un lot contient au plus 100 fichiers.

Le suivi reste dans cette étape. Un téléchargement terminé est vérifié puis ajouté à la bibliothèque et associé au titre souhaité. Les compteurs de la playlist se mettent à jour. Vous pouvez revenir aux titres ou à l’export pendant le suivi. Attendez la fin des recherches et des téléchargements avant de modifier le contenu d’une playlist existante.

Un résultat absent ou une source hors ligne peut empêcher un téléchargement. Revenez plus tard, corrigez le nom du morceau ou choisissez une autre source. Les réglages manuels du connecteur et le dépannage restent décrits dans [SOULSEEK.md](SOULSEEK.md).

### 3. Exporter : préparer les fichiers pour le logiciel DJ

Cliquez sur **Exporter**, choisissez le dossier de destination puis **Prévisualiser l’export**. Le dernier dossier choisi est mémorisé sur ce PC.

Vérifiez les fichiers et les chemins, puis cliquez sur **Confirmer la copie et créer le M3U8**. L’application crée un nouveau sous-dossier, vérifie les copies et écrit `playlist.m3u8`. Ouvrez cette playlist dans votre logiciel DJ.

Seuls les titres présents et validés sont exportés. Un message signale les titres encore manquants ou à vérifier. L’application conserve vos fichiers d’origine ; elle ne génère pas les bases propriétaires des logiciels DJ.

## Mon compte

Au premier lancement, l’application demande un nom. Ce profil reste sur le PC : il n’y a ni inscription ni mot de passe. Le nom accompagne les remarques envoyées.

- **Spotify** : suivez les quatre étapes affichées pour obtenir un Client ID (une seule fois, compte Premium nécessaire), puis cliquez sur **Lier mon compte Spotify**. La connexion est mémorisée par Windows. **Délier** l’efface.
- **Soulseek** : facultatif. Le mot de passe n’est pas enregistré. Le connecteur s’arrête à la fermeture de l’application, ou avec **Arrêter**. Les téléchargements en cours s’arrêtent aussi.
- **Dossier de téléchargement** : activez la surveillance ou choisissez un autre dossier. Seuls les morceaux présents dans vos playlists sont ajoutés.

## Retrouver ses playlists et mettre à jour

Une playlist en cours de saisie est gardée automatiquement, même si vous fermez l’application. **Supprimer la playlist** efface la liste, jamais les fichiers.

Les playlists enregistrées restent sur le PC. Dans **Playlist**, cliquez sur le nom d’une liste pour la reprendre. Les trois étapes gardent le contexte de la playlist active. Les vérifications locales s’affichent dans un panneau intégré ; Échap le ferme.

Le bouton **Vérifier les mises à jour** se trouve dans **Paramètres**. Lorsqu’une version est publiée, cliquez dessus puis acceptez l’installation proposée. Une vérification a aussi lieu au lancement. Les mises à jour sont signées ; une connexion Internet est nécessaire pour les récupérer.

Votre ami peut utiliser le même bouton dans son application installée. Une ancienne copie portable doit être remplacée par la nouvelle version, ou par l’application installée avec l’installeur fourni.

## Limites des vérifications de cette version

Le parcours Windows a été testé avec une playlist créée sans fichiers, une source HTTP locale simulant slskd, un WAV synthétique et un véritable export vérifié. La sélection des likes, les pages et le filtrage Spotify ont été testés sur des métadonnées synthétiques. Aucune connexion à un compte personnel Spotify/Soulseek ni aucun transfert entre utilisateurs du réseau Soulseek n’a été réalisé lors de ces tests.
