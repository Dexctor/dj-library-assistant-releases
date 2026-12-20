# DJ Library Assistant
## Guide utilisateur

Préparer sa bibliothèque musicale, étape par étape.

**Version de l’application : 0.1.0 — Édition du guide : 17 novembre 2026**

Ce guide s’adresse aux DJ qui souhaitent retrouver leurs morceaux locaux, préparer leurs playlists et créer un dossier musical organisé, sans modifier leurs fichiers d’origine.

### Votre parcours en cinq étapes

1. **Ajouter votre musique** : sélectionner les dossiers présents sur votre ordinateur.
2. **Importer votre sélection** : ouvrir une playlist CSV, M3U ou M3U8.
3. **Vérifier les correspondances** : distinguer les titres présents, incertains et manquants.
4. **Préparer l’export** : choisir les morceaux, l’organisation et la destination.
5. **Créer les copies** : récupérer un nouveau dossier avec sa playlist M3U8.

### Les engagements de cette version

- **Gratuit** : aucun compte, abonnement ou service payant nécessaire.
- **Local** : la bibliothèque et les décisions sont enregistrées sur votre PC.
- **Originaux préservés** : l’organisation crée des copies dans un nouveau dossier.
- **Choix explicites** : un aperçu précède la copie et l’extraction d’une archive.

> **À comprendre avant de commencer** : l’application organise la musique que vous possédez déjà. Elle ne télécharge pas les titres d’une playlist Spotify. Une playlist est une liste de morceaux ; elle ne contient pas nécessairement les fichiers audio correspondants.

### Dans ce guide

**Pages 2 à 8** — Installer et se repérer · Ajouter sa musique · Importer une playlist · Vérifier les correspondances · Organiser et exporter · Archives et sauvegardes · Résoudre un problème.

<!-- pagebreak -->

# 01 — Installer et se repérer

### Ce qu’il vous faut

Un ordinateur **Windows 10 ou 11 en 64 bits**, vos fichiers musicaux et suffisamment d’espace libre pour créer les copies. Aucun logiciel de développement ni ligne de commande n’est nécessaire.

### Deux façons de démarrer

**Avec l’installeur — conseillé pour une utilisation régulière**

1. Ouvrez **Installer DJ Library Assistant.exe**.
2. Suivez les indications affichées par l’assistant d’installation.
3. Lancez l’application installée.

**Avec l’exécutable direct**

1. Conservez le dossier de livraison avec ses fichiers de licence.
2. Double-cliquez sur **DJ Library Assistant.exe**.

L’application utilise le composant gratuit Microsoft WebView2. Si ce composant manque, l’installation peut nécessiter une connexion Internet pour le récupérer. Ensuite, les fonctions locales s’utilisent hors connexion.

### Comprendre la navigation

| Écran | À quoi sert-il ? |
|---|---|
| Tableau de bord | Voir les compteurs et les opérations récentes. |
| Ma bibliothèque | Scanner les dossiers, rechercher et sélectionner les fichiers. |
| Mes playlists | Importer une sélection et consulter ses titres. |
| Correspondances | Retrouver la vue de vérification des titres d’une playlist. |
| Organisation | Prévisualiser les copies et créer un export. |
| Paramètres | Consulter l’emplacement des données, le journal et les limites ZIP. |

### Pour un premier essai

Commencez avec un petit dossier de quelques morceaux et une courte playlist. Faites un premier export vers un dossier facile à retrouver, par exemple **Documents\Mes exports DJ**. Vous pourrez ensuite utiliser une bibliothèque plus importante.

<!-- pagebreak -->

# 02 — Ajouter sa musique

### Scanner vos dossiers

1. Ouvrez **Ma bibliothèque**.
2. Cliquez sur **Ajouter des dossiers**.
3. Sélectionnez un ou plusieurs dossiers contenant vos morceaux.
4. Validez la sélection dans la fenêtre Windows.
5. Laissez le scan se terminer. Les sous-dossiers sont parcourus automatiquement.

Les formats reconnus sont **MP3, WAV, FLAC et M4A**, lorsque leur structure est prise en charge par le lecteur de métadonnées. L’application affiche les informations disponibles dans les fichiers : titre, artiste, album, durée et qualité audio.

Le scan s’effectue en arrière-plan. Le bandeau indique son avancement et les éventuelles erreurs. Le bouton **Annuler** arrête le traitement ; les fichiers déjà enregistrés restent dans la bibliothèque.

### Lire et filtrer la bibliothèque

- Utilisez le champ de recherche pour retrouver un titre, un artiste, un album ou un nom de fichier.
- Le filtre permet d’afficher un format, les **Tags incomplets** ou les **Fichiers illisibles**.
- Cochez les lignes utiles pour créer une sélection. La case d’en-tête sélectionne tous les résultats du filtre, y compris ceux hors de l’écran.
- Cliquez sur **Organiser la sélection** pour préparer un export de ces fichiers.

### Pourquoi certaines informations manquent-elles ?

Les **tags**, ou métadonnées, sont les informations enregistrées à l’intérieur d’un fichier musical. Un fichier nommé « Artiste - Titre.wav » peut ne contenir aucun tag. L’application utilise alors son nom pour l’affichage, sans inventer d’artiste ou d’album.

L’édition des tags n’est pas disponible dans cette version. Vous pouvez les corriger dans un outil de votre choix, puis scanner à nouveau le dossier.

### Quand relancer un scan ?

Relancez le scan après avoir ajouté des morceaux ou modifié les tags. Les fichiers dont la taille et la date de modification n’ont pas changé sont réutilisés depuis le cache.

> **Disque externe** : branchez-le avant de scanner ou d’exporter. Si vous déplacez des fichiers, scannez leur nouvel emplacement. Les anciennes références peuvent rester visibles dans la bibliothèque ; les fichiers absents sont exclus des correspondances automatiques.

<!-- pagebreak -->

# 03 — Importer une playlist

Une playlist indique **ce que vous recherchez**. La bibliothèque décrit **les fichiers disponibles sur votre PC**. L’application compare les deux pour vous aider à préparer votre sélection.

### Importer un CSV

1. Ouvrez **Mes playlists**, puis **Importer une playlist**.
2. Choisissez votre fichier **.csv**.
3. Donnez un nom à la playlist.
4. Vérifiez les premières lignes dans l’aperçu.
5. Associez les colonnes **Artiste** et **Titre** aux colonnes du fichier.
6. Si vous les possédez, associez également **Durée** et **ISRC**. Sinon, choisissez **Non renseigné**.
7. Cliquez sur **Importer et comparer**.

**Exemple de CSV accepté** — en-têtes, séparateur point-virgule et encodage UTF-8 :

```text
Artiste;Titre;Duree
Studio Exemple;Lumière;3:24
Studio Exemple;Lumière (Club Remix);5:10
Autre Artiste;Nuit claire;242
```

Les noms et morceaux de cet exemple sont fictifs. Les séparateurs virgule, point-virgule et tabulation sont reconnus automatiquement. L’ordre des colonnes peut varier puisque vous les associez avant l’import.

> **Attention à la durée** : utilisez des secondes, comme « 242 », ou le format minutes:secondes, comme « 4:02 ». Les millisecondes ne sont pas prises en charge directement. Si votre export utilise cette unité, convertissez la colonne avant l’import ou laissez la durée non renseignée.

### Importer un M3U ou un M3U8

Choisissez le fichier dans le même menu d’import. Ces formats peuvent référencer des fichiers audio locaux. **Scannez d’abord les dossiers correspondants** pour que ces fichiers figurent dans la bibliothèque. Les liens de streaming ne sont pas acceptés.

### Mettre à jour une playlist

Réimportez **le même fichier source**, à son emplacement initial, après l’avoir mis à jour. L’application indique les titres ajoutés et retirés, conserve le nouvel ordre et retrouve les choix manuels des entrées inchangées. Importer un autre fichier ou un fichier déplacé peut créer une nouvelle playlist.

L’import direct depuis Spotify n’est pas disponible dans la version 0.1.0.

<!-- pagebreak -->

# 04 — Vérifier les correspondances

Sélectionnez votre playlist dans **Mes playlists** ou **Correspondances**. Les compteurs permettent de filtrer les résultats par catégorie.

| État | Signification | Que faire ? |
|---|---|---|
| Présent | Un fichier correspond de façon fiable, ou vous l’avez validé manuellement. | Vérifier au besoin, puis l’inclure dans l’export. |
| À vérifier | Une différence ou plusieurs candidats rendent le choix incertain. | Ouvrir la vérification et choisir le bon fichier. |
| Manquant | Aucun fichier suffisamment proche n’a été trouvé, ou vous avez signalé ce titre manquant. | Ajouter votre fichier local et relancer le scan, ou conserver cet état. |

### Valider un fichier

1. Cliquez sur **Vérifier** dans la ligne du morceau.
2. Lisez les raisons du résultat : titre, artiste, durée ou version différente.
3. Consultez les fichiers proposés. Vous pouvez rechercher un autre fichier local.
4. Sélectionnez le bon candidat.
5. Cliquez sur **Valider ce fichier**.

Vous pouvez aussi cliquer sur **Signaler manquant**. Le bouton **Réinitialiser**, disponible après un choix manuel, efface ce choix pour revenir au rapprochement automatique.

Les décisions sont enregistrées sur votre ordinateur. Une validation manuelle exprime votre choix : vérifiez donc le chemin, la durée et la version avant de confirmer.

### Original, remix et version live

| Morceau recherché | Fichier local | Interprétation |
|---|---|---|
| Lumière | Lumière | Peut être fiable si les autres critères concordent. |
| Lumière | Lumière (Club Remix) | Version différente : vérification nécessaire. |
| Lumière (Club Remix) | Lumière (Festival Remix) | Deux remixes différents : choix manuel nécessaire. |

L’application tient compte notamment de l’artiste, du titre, de la durée et de l’ISRC lorsqu’il existe. Les accents et différences de casse sont normalisés. Plusieurs fichiers candidats peuvent néanmoins demander votre intervention.

> **Important** : cette version ne permet pas d’écouter le morceau dans l’application. En cas de doute, écoutez le fichier dans votre lecteur ou votre logiciel DJ avant de valider.

<!-- pagebreak -->

# 05 — Organiser et exporter

L’export crée un **nouveau dossier** avec les copies de vos morceaux et un fichier **playlist.m3u8**. Vos fichiers de départ conservent leur nom et leur emplacement.

### Préparer l’export

1. Ouvrez **Organisation**, ou utilisez **Organiser les présents** depuis une playlist.
2. Choisissez votre source : une playlist ou la sélection de la bibliothèque.
3. Choisissez l’organisation : **Par playlist / sélection**, **Par artiste** ou **Par genre**.
4. Pour une sélection libre, renseignez le nom de l’export.
5. Choisissez un **Dossier de destination** existant et disposant d’assez d’espace libre.
6. Cliquez sur **Prévisualiser l’export**.
7. Vérifiez les noms, les chemins proposés et les éventuelles collisions résolues.
8. Cliquez sur **Confirmer la copie et créer le M3U8**.

**Depuis une playlist, seuls les titres présents et validés sont exportés.** Traitez les titres « À vérifier » avant l’export si vous souhaitez les inclure. Les titres manquants sont laissés de côté.

### Ce que fait l’application

Chaque export reçoit un nouveau sous-dossier. Les collisions de noms sont résolues avec un suffixe. Les fichiers de contenu binaire identique ne sont copiés qu’une fois dans cet export ; la playlist conserve néanmoins leur ordre et leurs occurrences.

L’application compare une empreinte **BLAKE3** de la source et de sa copie. Ce contrôle vérifie que les deux fichiers sont identiques. Il ne garantit pas qu’un fichier source soit musicalement exploitable : contrôlez vos morceaux dans votre logiciel DJ.

### Utiliser ou déplacer le résultat

Ouvrez ou importez **playlist.m3u8** depuis votre logiciel DJ, selon ses possibilités d’import. Les fichiers audio se trouvent dans le même dossier d’export ou ses sous-dossiers.

> **Déplacez toujours le dossier complet** : le M3U8 contient des chemins relatifs. Envoyer seulement ce fichier ne transmet pas la musique. Conservez l’organisation des sous-dossiers pour que les liens restent utilisables.

Vous pouvez copier ce dossier sur un autre disque ou une clé USB. Cela ne crée pas une base propriétaire Rekordbox, Serato, Engine DJ ou VirtualDJ, et ne garantit pas une lecture directe sur une platine.

<!-- pagebreak -->

# 06 — Archives et sauvegardes

### Récupérer les morceaux d’un ZIP

1. Dans **Ma bibliothèque**, cliquez sur **Importer un ZIP**.
2. Choisissez votre archive.
3. Consultez l’aperçu des fichiers audio et leur taille.
4. Choisissez un dossier de destination.
5. Cliquez sur **Extraire et scanner**.

L’extraction crée un nouveau sous-dossier et conserve l’archive d’origine. Seuls les fichiers audio reconnus sont extraits, puis le scanner les ajoute à la bibliothèque.

### Comprendre un refus d’archive

Une archive peut être refusée si ses chemins sont dangereux, si elle contient des liens ou des noms incompatibles avec Windows, ou si elle dépasse les limites de sécurité. Les archives chiffrées ne sont pas prises en charge.

Dans **Paramètres**, vous pouvez régler le nombre maximal d’entrées, les tailles maximales et le ratio de compression. Ces réglages valent pour la session ; ils reviennent aux valeurs initiales au prochain lancement. Si une archive légitime est trop volumineuse, privilégiez plusieurs archives plus petites.

### Sauvegarder votre travail

Vos playlists importées, votre bibliothèque, vos décisions et le journal sont conservés sur ce PC. L’emplacement du dossier de données figure dans **Paramètres**.

1. Relevez cet emplacement.
2. Fermez complètement DJ Library Assistant.
3. Copiez **le dossier de données complet** vers votre sauvegarde.
4. Sauvegardez séparément vos dossiers musicaux et vos exports.

La base locale contient des références aux morceaux ; **elle ne remplace pas une sauvegarde des fichiers audio**. Le dossier de données est généralement :

```text
%APPDATA%\fr.local.djlibraryassistant
```

### Partager l’application avec un ami

Envoyez-lui **Installer DJ Library Assistant.exe** et ce guide PDF. Chaque utilisateur crée sa propre bibliothèque sur son PC. Envoyer l’installeur ne transmet ni vos playlists enregistrées ni votre musique. Pour transmettre un export musical, conservez le dossier complet avec ses fichiers audio et son M3U8.

<!-- pagebreak -->

# 07 — Résoudre un problème

### Aucun morceau n’apparaît après le scan

Vérifiez le dossier sélectionné et les extensions MP3, WAV, FLAC ou M4A. Si les fichiers sont encore dans un ZIP, utilisez d’abord **Importer un ZIP**. Consultez le filtre **Fichiers illisibles** et le journal dans **Paramètres**.

### Un titre ou un artiste est absent

Le fichier peut ne pas contenir ces tags. Corrigez-les dans un outil adapté, puis scannez à nouveau son dossier. Le nom du fichier et ses tags sont deux informations différentes.

### Un morceau reste « À vérifier »

Consultez les raisons : version différente, durée éloignée ou plusieurs fichiers possibles. Ouvrez **Vérifier**, choisissez le bon fichier et validez. Une suggestion n’est pas une preuve qu’un original et un remix sont équivalents.

### L’import CSV échoue ou affiche mal les accents

Vérifiez les en-têtes et les colonnes associées, puis réenregistrez le fichier en **UTF-8**. Chaque ligne doit contenir un titre. Vérifiez également l’unité des durées. L’import CSV est limité à 20 Mio et 100 000 entrées.

### L’export refuse un fichier ou ne peut pas démarrer

Attendez la fin du scan. Vérifiez que le disque source est branché et que le fichier existe toujours. S’il a été modifié, relancez un scan puis recréez l’aperçu. Vérifiez aussi l’espace disponible et votre droit d’écriture dans le dossier de destination.

### La copie ou l’extraction s’est arrêtée

Le dossier partiel peut contenir **EXPORT_INCOMPLET.txt** ou **IMPORT_INCOMPLET.txt**, avec le motif de l’échec. Ne considérez pas ce dossier comme un résultat terminé. Corrigez le problème, puis recommencez dans un nouveau dossier. Les originaux restent préservés.

### Le logiciel DJ ne retrouve pas les morceaux

Vérifiez que le dossier d’export est complet et que ses sous-dossiers n’ont pas été renommés ou déplacés séparément. Importez le M3U8 depuis son emplacement actuel. La compatibilité des fonctions d’import dépend du logiciel DJ ; les formats USB propriétaires ne sont pas générés.

### Avant votre prochain set

- Les disques nécessaires sont branchés et le scan est terminé.
- Les versions ambiguës ont été vérifiées ; les morceaux manquants sont connus.
- L’export s’est terminé sans erreur et son dossier complet a été conservé.
- Les morceaux ont été ouverts et contrôlés dans votre logiciel DJ.

**Périmètre de la version 0.1.0** : pas d’import Spotify direct, de téléchargement musical, d’écoute intégrée, d’édition des tags, d’analyse BPM/tonalité ni d’export de base DJ propriétaire. La lecture des métadonnées ne constitue pas un décodage intégral de l’audio.
