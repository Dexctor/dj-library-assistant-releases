# Soulseek dans DJ Library Assistant 0.4.0

## Démarrage simplifié — version 0.4.1

Dans **Mes playlists → Soulseek**, renseignez votre identifiant et votre mot de passe puis cliquez sur **Démarrer automatiquement**. DJ Assistant télécharge la publication gratuite slskd, vérifie son empreinte, l’installe localement, prépare sa configuration, le lance en arrière-plan et renseigne lui-même la connexion et le dossier de téléchargement. Aucun script, clé API ou chemin à recopier dans le parcours normal. Si ce connecteur tourne déjà, le même bouton peut le retrouver avec les champs vides. Les réglages manuels ci-dessous restent disponibles dans **Réglages avancés**.

L’installation automatique utilise **%LOCALAPPDATA%\DJLibraryAssistant-slskd** et son sous-dossier **downloads**. Le mot de passe Soulseek est transmis au processus pour ce lancement, sans être enregistré par DJ Assistant. Les fichiers de configuration contiennent une clé API locale : gardez ce dossier privé.

Le bouton **Vérifier les mises à jour**, dans la barre supérieure de DJ Assistant, indique si la version est à jour, propose une mise à jour disponible ou affiche un message en cas de problème de connexion. L’installation reste à confirmer et conserve la vérification des signatures existante.

Les sections suivantes décrivent le fonctionnement et le parcours manuel facultatif. La recherche et les téléchargements entre pairs nécessitent un compte Soulseek connecté et restent soumis aux règles du réseau ; les téléchargements sont toujours confirmés après choix des fichiers.

## Ce qui est disponible

Depuis **Mes playlists → Soulseek**, recherchez les titres manquants, consultez les résultats, choisissez un fichier par titre et confirmez le lot. Les transferts sont confiés à **slskd**, un client tiers gratuit installé séparément. DJ Assistant suit leur avancement et ajoute les fichiers audio reçus dans la bibliothèque. Le choix du fichier est alors conservé comme correspondance manuelle pour le titre concerné.

Le compte Soulseek est distinct de Spotify. Un abonnement Spotify Premium n’est pas nécessaire au connecteur et ne fournit aucun fichier audio à télécharger par son intermédiaire.

## 1. Préparer le connecteur gratuit

Vous devez disposer de vos propres identifiants Soulseek. Ne les envoyez pas dans le chat.

1. Dans le dossier de livraison, faites un clic droit sur **Demarrer-connecteur-Soulseek.ps1**, puis choisissez **Exécuter avec PowerShell**, si cette option est autorisée sur votre poste.
2. Le script télécharge slskd **0.26.2 pour Windows x64** depuis la publication officielle. Il vérifie l’empreinte SHA-256 de l’archive avant de la décompresser.
3. Renseignez votre identifiant et votre mot de passe Soulseek dans la fenêtre locale. Le mot de passe est masqué et n’est pas enregistré dans le fichier de configuration ; il est transmis au processus slskd pour ce lancement.
4. Le script affiche l’adresse locale, le chemin du fichier contenant la clé API et le dossier de téléchargement à sélectionner dans DJ Assistant.
5. Attendez le démarrage du connecteur. Un échec de connexion au compte, un autre logiciel occupant le port ou une restriction du réseau peuvent empêcher son utilisation.

Le script ne crée pas de service Windows et ne démarre pas automatiquement avec Windows. Pour arrêter le connecteur, terminez **slskd.exe** dans le Gestionnaire des tâches. Relancez le script quand vous souhaitez le réutiliser ; le logiciel n’est pas retéléchargé à chaque lancement.

Les données du connecteur sont placées dans **%LOCALAPPDATA%\DJLibraryAssistant-slskd**. Ce dossier contient une clé API locale et la configuration de slskd : **ne le transmettez pas à vos amis**. L’adresse HTTP de contrôle écoute uniquement sur 127.0.0.1. La clé générée utilise le rôle Administrator, vérifié avec l’API de cette version ; elle doit rester privée.

Le script ne configure aucun dossier partagé à votre place. Configurez vos partages autorisés et les éventuels paramètres réseau dans slskd selon sa documentation. Les connexions P2P sont gérées par slskd, indépendamment de son interface de contrôle locale.

### Si slskd est déjà installé

Vous pouvez conserver votre instance existante. Il faut une version **0.26.2 ou compatible** avec l’API de téléchargement par lots, une clé API autorisée à utiliser les opérations nécessaires, et un dossier downloads local accessible. Le connecteur de DJ Assistant accepte uniquement les adresses HTTP de bouclage **127.0.0.1, localhost ou [::1]**. Il ne se connecte pas à un serveur externe, à un NAS ou à une instance distante.

## 2. Connecter DJ Assistant

1. Ouvrez **Mes playlists**, puis la playlist à compléter.
2. Cliquez sur **Soulseek · … manquant(s)**.
3. Dépliez **Connexion locale** si nécessaire.
4. Renseignez l’adresse, généralement **http://127.0.0.1:5030**.
5. Copiez la clé API depuis le fichier indiqué par le script. Il s’agit d’une clé d’accès locale gratuite, sans abonnement.
6. Cliquez sur le choix du dossier et sélectionnez **exactement le dossier downloads configuré dans slskd**. Avec le script fourni, il se trouve normalement dans **Musique\DJ Assistant - Soulseek**.
7. Cliquez sur **Tester et connecter**.

Si le message indique que slskd répond mais n’est pas connecté au réseau Soulseek, vérifiez les identifiants et les journaux du connecteur avant de lancer une recherche. DJ Assistant n’enregistre pas votre clé API : elle reste en mémoire pendant la session. Le bouton **Oublier la clé de session** efface cette connexion dans DJ Assistant, sans arrêter slskd ni les transferts qu’il gère.

## 3. Rechercher les morceaux manquants

1. Cochez les titres à rechercher. Le bouton **Sélectionner … titre(s)** permet de préparer une recherche de plusieurs titres.
2. Cliquez sur **Rechercher … titre(s)**.
3. Les recherches sont exécutées l’une après l’autre. L’avancement et le titre en cours sont affichés.
4. Vous pouvez cliquer sur **Arrêter la recherche**. L’arrêt attend la fin de la requête locale éventuellement en cours ; les résultats déjà reçus restent consultables.

Seuls les titres actuellement **manquants** de la playlist sont acceptés par le moteur. Les titres « À vérifier » doivent d’abord être examinés dans la vue habituelle des correspondances. Jusqu’à **500 titres** peuvent être recherchés par opération, avec au plus **30 fichiers présentés par titre**. Pour une grande liste, cela peut prendre plusieurs minutes.

Les résultats peuvent être absents, incomplets ou indisponibles selon les utilisateurs connectés, leurs files d’attente et les restrictions du réseau. L’absence de résultat ne prouve pas qu’un morceau n’existe pas.

## 4. Choisir les fichiers et confirmer le lot

1. À côté du titre, cliquez sur le bouton indiquant le nombre de résultats.
2. Comparez les noms, la version originale/remix/live, la durée annoncée, le format, la taille et la source.
3. Choisissez **un seul fichier par titre**. Aucun fichier n’est sélectionné automatiquement.
4. Répétez pour les autres titres, puis cliquez sur **Vérifier le lot avant téléchargement**.
5. Consultez le récapitulatif du lot et sa taille.
6. Confirmez que vous validez ces fichiers et disposez de l’autorisation de les télécharger.
7. Cliquez sur **Confirmer et télécharger le lot**.

Un lot peut contenir de **1 à 100 fichiers**, limités à **1 Gio par fichier**. Les formats acceptés sont MP3, WAV, FLAC et M4A. Les fichiers verrouillés, exécutables ou portant des chemins incompatibles ou dangereux sont écartés. Les informations fournies par les pairs ne sont pas une preuve de qualité : vérifiez la version et écoutez le fichier dans votre lecteur après réception.

Les téléchargements sont placés dans des sous-dossiers neufs nommés **DJ-Assistant-…**, sous le dossier downloads. Cette organisation évite de réutiliser les fichiers d’un ancien lot. DJ Assistant ne remplace ni ne supprime vos originaux.

## 5. Suivre les transferts

Le panneau indique la mise en file, l’attente, la quantité reçue, le téléchargement, la vérification ou l’échec. Vous pouvez **Actualiser** et annuler un transfert identifié. Pendant la toute première mise en file, attendez que son identifiant soit disponible avant de demander l’annulation.

**Fermer le panneau ou DJ Assistant n’arrête pas les transferts gérés par slskd.** L’historique est conservé dans la base locale de DJ Assistant. Après une réouverture, reconnectez le même connecteur et le même dossier puis actualisez pour retrouver leur état. Il n’y a pas de nouvelle recherche réseau automatique au démarrage.

Un fichier entre dans la bibliothèque uniquement après les vérifications suivantes : transfert annoncé terminé avec succès par slskd, présence du fichier sous le dossier autorisé, taille cohérente et lecture audio/métadonnées réussie. La lecture n’est pas un décodage intégral de chaque échantillon audio et ne constitue pas une analyse antivirus. Les fichiers partiels ne sont pas ajoutés.

Si l’entrée d’origine de la playlist existe toujours avec le même artiste et le même titre, le fichier choisi devient sa correspondance manuelle. Sinon, le fichier reste dans la bibliothèque pour être rapproché à nouveau. Vous pouvez ensuite l’utiliser dans un export classique de DJ Assistant.

## Dépannage

| Message ou situation | Action |
|---|---|
| slskd ne répond pas | Démarrez le connecteur et vérifiez son adresse ainsi que le port utilisé. |
| Clé refusée, HTTP 401/403 | Vérifiez la clé, son rôle et les restrictions d’adresse dans slskd. Avec la version vérifiée, la clé Administrator permet les opérations nécessaires. |
| Compte Soulseek non connecté | Vérifiez les identifiants et les journaux de slskd. Un compte Spotify n’est pas un compte Soulseek. |
| Aucun résultat | Vérifiez artiste et titre, puis réessayez plus tard. Les sources peuvent être hors ligne. |
| Réponse limitée, HTTP 429 | Patientez avant de lancer une autre recherche. |
| Mise en file non confirmée | Actualisez le suivi et contrôlez slskd avant de recommencer : la demande peut avoir été reçue malgré une interruption de réponse. |
| Fichier terminé introuvable | Vérifiez que le dossier sélectionné est exactement le dossier downloads de slskd et que ses réglages de destination n’ont pas été changés. |
| Taille incohérente ou fichier illisible | Ne validez pas ce fichier pour un export. Consultez slskd, puis choisissez éventuellement une autre source. |
| Script bloqué par Windows ou la politique du poste | N’affaiblissez pas les règles du poste. Configurez slskd séparément selon sa documentation ou demandez l’aide de son administrateur. |

## Gratuité, règles du réseau et distribution

slskd est un logiciel libre sous **AGPL-3.0 avec conditions supplémentaires**, distinct de DJ Assistant. Aucun de ses fichiers sources ou binaires n’est incorporé au moteur de DJ Assistant ; le script le télécharge depuis sa publication officielle. Consultez sa licence avant toute redistribution ou modification de slskd.

La disponibilité technique ne vaut pas autorisation du service Soulseek. Ses règles publiées sont restrictives concernant les robots et clients alternatifs, et ne déclarent pas slskd approuvé pour Windows. Un usage personnel ne dispense pas de ces règles ni de l’autorisation de télécharger et partager les fichiers concernés. L’intégration n’est ni affiliée ni approuvée par Soulseek.

Sources primaires : [slskd 0.26.2](https://github.com/slskd/slskd/releases/tag/0.26.2), [configuration slskd](https://github.com/slskd/slskd/blob/0.26.2/docs/config.md), [licence slskd](https://github.com/slskd/slskd/blob/0.26.2/LICENSE), [règles Soulseek](https://www.slsknet.org/news/node/681).

## Ce qui a été vérifié

- 38 tests Rust réussis, dont le parcours HTTP local recherche → choix → confirmation → lot → fichier WAV synthétique reçu → import et correspondance manuelle, ainsi que la migration de la bibliothèque existante.
- Parcours confirmé dans une fenêtre Windows de test isolée : aucun candidat présélectionné, confirmation obligatoire, transfert synthétique ajouté, aucune erreur JavaScript ni violation axe détectée dans le panneau testé.
- Connexion vérifiée à une vraie instance slskd 0.26.2 en mode **no-connect**, sans connexion au réseau Soulseek.
- Le script de démarrage a été vérifié syntaxiquement ; son téléchargement officiel a été comparé à l’empreinte publiée. Le lancement avec vos identifiants reste à effectuer par vous.

**Non vérifié ici :** recherche réelle entre pairs, connexion avec votre compte, configuration de votre routeur, débit et reprise d’un téléchargement réel. Aucun fichier musical n’a été téléchargé sur Soulseek pendant le développement. Les résultats d’essai utilisent exclusivement un fichier audio synthétique local.
