# Ajouter un titre avec les suggestions

Disponible à partir de la version 0.5.1 · Ajout direct depuis la version 0.5.2 · Sans connexion Spotify

Dans **Playlist → Créer une playlist**, commencez à saisir un **Artiste**, un **Titre**, ou les deux. Après une courte pause, les suggestions s’affichent sous les champs. Il faut au moins trois caractères au total.

Cliquez sur **Ajouter** dans la bonne proposition : le morceau est directement ajouté à votre playlist en cours, avec les noms du catalogue et ses métadonnées. Les champs sont vidés et le curseur revient dans **Artiste** pour saisir le morceau suivant. Au clavier, utilisez **↓ / ↑**, puis **Entrée** : le morceau est ajouté immédiatement. **Échap** masque les suggestions. Cliquez sur **Enregistrer ma playlist** lorsque votre liste est prête.

Exemple vérifié dans l’application Windows : **Daf Punk** et **Get Lcky** proposent **Get Lucky**, crédité à **Daft Punk, Pharrell Williams & Nile Rodgers**. Les suggestions peuvent retrouver certaines fautes de frappe ; vérifiez toujours le morceau et sa version avant de choisir. Elles ne garantissent pas la présence du fichier sur Soulseek.

Le catalogue public Apple/iTunes est interrogé en premier. MusicBrainz sert de secours si le premier catalogue ne renvoie pas de morceau ou ne répond pas. Aucun compte Apple, MusicBrainz ou Spotify ni aucune clé API n’est demandé. Les artistes, titres et durées sont utilisés ; aucun extrait audio ni aucune pochette ne sont téléchargés.

La case **Suggestions Apple / MusicBrainz** permet de désactiver la recherche en ligne. Ce choix est mémorisé sur le PC. Lorsqu’elle est activée, l’artiste et le titre saisis sont envoyés aux catalogues externes. Le nom de votre playlist, son contenu complet et vos comptes ne sont pas envoyés par cette fonction.

Si Internet ou les catalogues sont indisponibles, vous pouvez toujours saisir l’artiste et le titre puis utiliser **Ajouter le titre**. Pour remplacer un morceau ajouté, retirez-le de la liste et saisissez le titre voulu. Les requêtes sont espacées et les réponses récentes sont gardées temporairement en mémoire pour éviter de répéter les recherches.

Sources : [API Apple/iTunes](https://performance-partners.apple.com/search-api), [FAQ MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API/FAQ), [cadencement MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting).

## Vérifications de la version

En 0.5.2, l’ajout direct par clic et par clavier, le retour du focus dans Artiste, l’absence d’ajout en double et la conservation des métadonnées ont été vérifiés avec Playwright. Le test Windows utilise également un seul clic pour ajouter le résultat réel, puis enregistre la playlist dans une base isolée.

- 46 tests Rust réussis, dont analyse des métadonnées des deux catalogues, déduplication, préfixes/recherche approximative, limite de requêtes et cache.
- Compilation TypeScript/Vite, test Node de configuration et clippy sans avertissement réussis.
- Test Windows avec profil isolé : requête réelle comportant deux fautes, choix de la suggestion Apple/iTunes, enregistrement réel de la playlist sans fichiers et réutilisation du cache.
- Test d’interface sur données synthétiques : temporisation de la saisie, clavier, réponses anciennes ignorées, saisie manuelle hors ligne, désactivation mémorisée et métadonnées réinitialisées si la proposition est modifiée.
- Aucun débordement constaté à 1000, 1360 et 1920 pixels ; aucune violation axe sur les suggestions testées.

MusicBrainz a répondu 503 lors du contrôle réseau : sa disponibilité réelle n’est donc pas validée dans ce test. Apple/iTunes a répondu avec des résultats réels. Aucun compte personnel ni téléchargement audio n’a servi à ces vérifications.
