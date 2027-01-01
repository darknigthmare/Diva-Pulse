# Mesurer une partie et une scène dense

Ce protocole couvre PER-01, PER-02, MMD-15, MMD-16, QA-02 et QA-03. Les échantillons joints proviennent de Linux dans le cloud. Ils ne valident ni la fluidité sur GPU physique, ni les navigateurs mobiles Apple et Android.

## Relever les temps en jeu

1. Dans **Réglages → Mesurer une partie sur cet appareil**, indiquer les conditions réelles ou laisser « Non précisées ». Cocher **Mesurer la prochaine partie**.
2. Jouer, faire une pause, reprendre et terminer. Pour tester une déconnexion, utiliser une manette physique et la débrancher pendant un maintien. Répéter sur une scène simple et sur le même passage chargé.
3. Revenir aux réglages. **Exporter le relevé JSON** enregistre localement le dernier relevé. **Effacer le relevé** efface sa copie en mémoire. Un rechargement la supprime aussi.

Le rapport `diva-pulse.session` version 1 ne contient ni le titre, ni les fichiers, ni les codes de touche. La catégorie de matériel est déclarative. Chaque distribution conserve la médiane, le p95 et le p99 des 4 096 derniers intervalles, avec le maximum et le nombre d’intervalles au-delà de 50 ms pour toute la partie. Les pauses et passages en arrière-plan interrompent la mesure.

- **displayMs** mesure les intervalles entre rappels du navigateur. **sceneMs** mesure les intervalles entre demandes de rendu de la 3D.
- **animationMs** et **submissionMs** mesurent les temps CPU de préparation et d’envoi à WebGL. Ils ne mesurent pas la durée d’exécution des commandes sur la carte graphique.
- **gpu.milliseconds** mesure séparément les commandes de rendu de la scène avec `EXT_disjoint_timer_query_webgl2`, lorsque le pilote l’expose. Les résultats sont lus uniquement après disponibilité, sans attente synchrone. Huit requêtes au maximum restent en vol ; une requête étrangère est respectée. Un événement `disjoint` invalide les échantillons accumulés. Une extension absente, une perte de contexte ou une erreur du pilote produit une raison explicite et des percentiles `null`, jamais un temps GPU déduit du CPU. Ce périmètre exclut le HUD, le compositeur, la préparation audio et les attentes du navigateur.
- **hardware** indique les informations WebGL que le navigateur accepte de divulguer. SwiftShader/llvmpipe restent des rendus logiciels, même si la catégorie déclarée est « appareil physique ». `hardwareVerified` reste faux : une chaîne de pilote ne certifie pas un appareil observé. **backends** recense les moteurs effectivement rendus pendant la prise.
- **skippedSceneFrames** compte les images 3D reportées parce que le GPU travaille encore. Les entrées, le calcul du score et le HUD restent servis. Le contrôle utilise une attente WebGL de durée nulle, avec une seule barrière en vol.
- **audio** contient la différence entre les compteurs exposés par le navigateur au début et à la fin de la partie. Une valeur nulle au sens JSON (`null`) signifie que la mesure manque. **contextInterruptions** compte séparément les suspensions et interruptions du contexte. Un résultat nul sur ce dernier indicateur ne garantit pas une sortie sonore continue.
- **peakModelAndEffectBytes** estime les buffers des modèles, leurs textures, les cartes d’ombres et le post-traitement. Les allocations du pilote, le compositeur, les buffers audio et l’espace de travail transitoire du décodeur ne sont pas inclus.
- **peakThreeGeometryAndTextureBytes** estime séparément la géométrie et les textures Three.js. Les allocations natives et Three peuvent coexister ; la carte d’environnement, les ombres Three et le surcoût du pilote ne sont pas inclus dans ce champ. Il ne faut pas l’interpréter comme la VRAM totale.

Ces champs sont ajoutés au format version 1 sans changer les partitions, scores ou replays. La mesure reste volontaire et ses requêtes GPU sont détachées et supprimées à la fin de la prise. `tests/project/gpu_meter.cjs` contrôle les résultats non prêts, le plafond, les requêtes étrangères, le disjoint et la perte de contexte ; `tests/session_report.py` exerce l’export et le nettoyage dans le navigateur. Les essais cloud ne remplissent aucune case de la matrice physique : ordinateur avec GPU, téléphone Android, appareil Apple et contrôleur réel restent à relever avec le même passage et le même build.

## Préserver la partie quand le décor est trop lent

En qualité Haute ou supérieure, une scène adaptative prépare une image à la taille du jeu avant le décompte. Sur un appareil encore inconnu, ce premier essai utilise le plus petit palier. Une barrière WebGL est interrogée sans attente bloquante entre les tâches du navigateur. La mesure comprend l’envoi, l’attente dans la file et le réveil de JavaScript. Cette durée sert à décider du prochain dessin. Elle ne donne pas le temps exact du GPU.

- Le champ `opening` récapitule les essais. Si la barrière reste en attente après une seconde, le jeu passe au palier 2. Le compteur `pending` signale alors une limite inférieure. Une seule image lente ne suffit jamais à figer le décor.
- Deux mesures d’au moins 160 ms, dont la seconde au palier 2, conservent la dernière image 3D pendant cette prise. Après le décompte, des retards sur des dessins distincts peuvent aussi déclencher le repli au palier 2. Deux blocages de 120 ms ou quatre de 65 ms suffisent. Douze intervalles sous 65 ms effacent cette pression. Une longue interruption d’onglet ou une pause ne crée pas de pénalité.
- Le champ `sceneHold` vaut `null` en l’absence de repli. Sinon `afterMs` mesure les millisecondes actives écoulées depuis le début de la prise, décompte compris. Zéro indique une décision avant la lecture. `stallMs` décrit le dernier intervalle incriminé et `stalls` le nombre de retards cumulés.
- Les commandes, les jugements, le HUD et les vidéos gardent leur fonctionnement. Le mode PV et le choix d’une qualité fixe restent disponibles. La prochaine prise refait la mesure. La bibliothèque peut descendre d’un palier sans s’immobiliser.
- Quand le décor est fixe ou au palier minimal, les six symboles du HUD moderne utilisent une planche de 18 motifs calculée à la densité du canevas. Une nouvelle taille ou un changement de contraste régénère la planche. Les effets animés continuent de suivre l’horloge et la présentation V37 conserve ses tracés vectoriels.

Le contrôle `python3 tests/opening_frame.py` interrompt réellement une préparation, puis impose les délais de deux images WebGL et vérifie le transport, le relevé et la reprise. `python3 tests/note_tiles.py` compare 324 tracés et leur couverture sur des centres alignés. L’alignement d’un motif mis en cache peut arrondir sa position d’un demi-pixel de canevas au maximum.

## Choix du niveau de détail

| Profil | Déclencheur | Textures | Côté maximum | Géométrie | Triangles | Corps |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Léger | Mémoire déclarée ≤ 2 Gio | 72 Mio | 1 024 | 28 Mio | 110 000 | 20 |
| Compact | Tactile ou mémoire déclarée ≤ 4 Gio | 128 Mio | 2 048 | 64 Mio | 220 000 | 42 |
| Bureau | Autres appareils | 384 Mio | 8 192 | 160 Mio | 620 000 | 96 |

Ces seuils sont des choix du moteur. Ils ne prétendent pas mesurer la VRAM. Avant validation d’un import, la sélection indique le nombre de triangles et une borne supérieure pour la géométrie des modèles et accessoires concernés. Les textures peuvent être réduites au chargement, en conservant leur rapport de forme et les originaux dans la bibliothèque. Le calcul inclut les niveaux de mipmap MMD. Une texture impossible à charger est signalée. La sélection d’un même modèle dans plusieurs pistes est comptée une fois par instance effectivement chargée.

En mode adaptatif, atteindre 85 % du plus fort ratio impose au moins le palier 1, atteindre 155 % impose le palier 2. La cadence mesurée peut encore réduire la définition. Désactiver l’adaptation récupère la géométrie originale. La limite mémoire des textures reste active.

Le [simplificateur](../src/mesh-lod.js) construit deux jeux d’indices pour les PMX et PMD d’au moins 45 000 triangles. Il travaille sur des zones rigides BDEF1, par matériau opaque, avec contrôle du voisinage, de l’orientation et de l’aire. Il protège les bords, les influences complexes, les points de tissu et les morphs de position et d’UV. Les contours et les ombres partagent le niveau de la passe couleur. Les alternatives utilisent les mêmes buffers de sommets, d’os et d’UV. Un modèle composé surtout de petites pièces déformables peut conserver tous ses triangles.

## Quatuor sur le rendu logiciel

Le [test](../tests/quartet.py) fabrique quatre exemplaires distincts du costume original Vela Parade, avec 48 segments par forme, quatre palettes, un PMM commun et une texture locale. Exécuter `PULSE_PERF_FRAMES=16 npm run test:quartet` après compilation. Les 377 712 sommets, 36 corps et huit nappes passent par le véritable import ZIP, le stockage et le rendu. Le test vérifie l’avertissement avant écriture, les ressources physiques, les trois profils, le retour au détail complet et la libération des buffers. Le [relevé complet](validation/quatuor.json) contient les temps de décodage, les compteurs et les mesures de mémoire V8.

| Palier | Triangles actifs des quatre modèles | Dessins par image | Médiane avec relecture GPU | p95 avec relecture GPU |
| --- | ---: | ---: | ---: | ---: |
| Fixe | 682 384 | 123 | 1 844,2 ms | 1 979,4 ms |
| Adaptatif bureau | 536 240 | 116 | 2 391,2 ms | 2 627,1 ms |
| Adaptatif compact | 343 480 | 78 | 1 249,1 ms | 1 367,0 ms |

Cette mesure force la lecture d’un pixel par image sur SwiftShader. Elle sérialise CPU et rendu logiciel. Le palier intermédiaire a ralenti dans cet essai malgré la réduction des triangles. Le dernier palier réduit la géométrie de 49,7 % et supprime la carte d’ombres. Aucun de ces profils n’atteint un temps réel fluide sur cette machine. Les trois jeux d’indices et les attributs utilisent ensemble 59 516 640 octets côté GPU. Ils restent stables entre paliers. Les tableaux CPU suivis représentent 68 082 960 octets. Les 16 échantillons par profil suffisent pour déceler une régression importante, pas pour établir une performance commerciale.

## Comparer les moteurs

Sur Linux, installer Firefox ESR avec WebDriver BiDi, WebKitGTK avec son MiniBrowser et WebKitWebDriver, Node 22 et Python 3. Exécuter `xvfb-run -a npm run test:engines` dans un environnement sans écran. Les variables `FIREFOX_BIN` et `WEBKIT_MINIBROWSER` permettent de spécifier les chemins des binaires. Le serveur écoute uniquement sur la boucle locale. Les profils et leurs données sont temporaires.

Les relevés [Firefox](validation/firefox.json) et [WebKitGTK](validation/webkitgtk.json) vérifient chacun la lecture et l’écriture IndexedDB, le rendu d’une impulsion isolée dans Web Audio, une partition de 58 notes en lecture automatique, deux personnages et un micro animés dans Orbite, les ombres, le HDR, le retour arrière et la réouverture. Les pixels sont comparés dans un même moteur. WebKitGTK sous Linux n’est pas Safari sur macOS ou iOS.

### Compatibilité des médias IndexedDB

Les enregistrements existants continuent d’utiliser les champs Blob natifs. Si le navigateur refuse précisément la préparation des Blob/File avec une erreur IndexedDB `UnknownError`, le magasin attend l’annulation de la transaction puis essaie le lot entier avec un champ interne `buffer-v1`. Les octets, le type et les métadonnées du fichier sont restitués à la lecture. Les appels suivants attendent la fin de cette conversion et le droit d’écriture est revérifié. Les quotas, refus de droit et autres erreurs ne déclenchent pas ce repli. La base conserve la version 2 et les sauvegardes exportées conservent le format de la bibliothèque. Le champ interne de secours nécessite cette version du lecteur. Sur un profil éphémère, exporter avant la fermeture du navigateur.

## Endurance de l’éditeur et du transport

Le [relevé de 600 cycles](validation/long-session.json) concerne le build identifié par son SHA-256 dans le fichier, sous Linux et Chromium 156.0.8078.79. La session utilise le fond fixe, la réduction des mouvements et l’audio spatial. Chaque cycle importe le témoin WAV local, modifie et enregistre la première cible, joue en boucle en entraînement, déclenche un son de jugement, passe par pause et reprise, quitte la partie puis exporte et relit une archive dans le stockage privé du navigateur. Les cinq passages d’échauffement sont inclus dans les compteurs d’activité.

- La phase de mesure dure 67 min 04 s. L’horloge Web Audio a avancé de 60 min 14,6 s en lecture cumulée, avec 600 retours de boucle. Les 605 réouvertures d’archives ont restitué la position attendue et l’audio.
- Les 2 415 sources démarrées ont toutes signalé leur arrêt. Les 61 points de contrôle indiquent un document, 411 écouteurs, quatre abonnements au stockage, au plus 3 982 nœuds, 66 tampons d’effets et un tampon de morceau. Aucun lecteur actif ni touche maintenue à ces points.
- Après collecte du ramasse-miettes, le tas JavaScript passe de 4,92 à 6,60 Mio, et les tampons passent de 2,99 à 2,96 Mio. Sur 3 869 mesures Linux, la mémoire PSS cumulée des processus initiaux de Chromium atteint 505,05 Mio au maximum et 451,44 Mio en médiane. Le relevé montre une hausse du tas de 1,68 Mio sur cette durée. Il ne garantit pas une consommation constante sur plusieurs jours.
- Le plus long délai observé pour avancer de 50 ms a été de 1 517 ms sous charge partagée. Ce test contrôle les ressources, la reprise et la progression. La cadence, les interruptions audibles et les performances d’une scène 3D doivent être mesurées à part.

Pour reproduire sur Linux, lance `PULSE_CYCLES=600 PULSE_PLAY_SECONDS=6 npm run test:endurance` dans le projet reconstruit. Le navigateur a un profil temporaire distinct. La durée varie avec la machine. Le rapport est écrit dans `PULSE_QA_DIR` si cette variable est définie.

## Latence des rappels avec rendu logiciel

Le [journal de cadence](validation/cadence.json) conserve un passage sur `6ef7d34` et trois passages sur `991d488`, avant le correctif qui attend la fin de la dernière image du menu sur fond fixe. Chromium Linux, ANGLE SwiftShader, budget de quatre cœurs. Parhélie en HARD, 21 secondes en lecture automatique, mêmes 62 notes attendues avant 20,9 secondes, jugements COOL sur 744/744 événements attendus dans les douze passages du second build.

Le délai indiqué est l’écart entre l’heure de jugement de la note et l’heure audio lue au premier rappel du jeu qui inclut son résultat. La mesure n’inclut ni l’affichage physique des pixels, ni le temps d’un périphérique d’entrée, ni le trajet du son jusqu’à l’oreille. Un intervalle désigne le minimum et le maximum des trois relevés.

| Format émulé | Médiane initiale (ms) | Médiane après adaptation (ms) | 95ᵉ percentile après adaptation (ms) | Incidents audio après adaptation |
| --- | ---: | ---: | ---: | ---: |
| 800 × 520 | 834,15 | 12,33 à 16,31 | 32,65 à 47,23 | 0 / 0 / 0 |
| 1 140 × 720 | 853,81 | 14,62 à 18,37 | 38,27 à 55,28 | 0 / 0 / 0 |
| 390 × 844 | 538,17 | 12,33 à 14,62 | 38,89 à 48,60 | 0 / 0 / 0 |
| 800 × 520, fond fixe | 13,71 | 10,94 à 17,22 | 31,60 à 40,26 | 2 / 0 / 4 |

Dans les neuf essais avec scène 3D, deux images d’ouverture trop lentes ont déclenché le maintien du premier décor pendant la prise. La préparation a pris de 1,75 à 3,21 secondes avant le décompte. Les chiffres établissent que le HUD peut reprendre son rythme dans ce cas. Ils ne mesurent pas la cadence d’une scène 3D animée. Deux passages sur fond fixe ont échoué au contrôle d’absence de coupure, avec six interruptions de 10 ms au total. Le journal conserve ces résultats négatifs.

Sur le fond fixe, la préparation adaptative attend désormais la fin des commandes déjà émises par le menu, dans la même limite d’une seconde. Elle ne charge aucun décor, n’ajoute aucune image 3D et respecte l’annulation par navigation avant le lancement audio. La commande `npm run test:cadence` fournit aussi les instants de détection des incidents de sortie quand le navigateur les expose. Le relevé mémoire et la latence native de sortie varient selon le système.

### Contrôle après attente du menu

Le même [journal](validation/cadence.json), section `menuFollowup`, contient les douze passages du commit `4f6a778`. Les 744 notes attendues ont reçu COOL. Sur le fond fixe l’intervalle maximal entre rappels, décompte compris, passe de 1 166,7 à 1 233,3 ms à une plage de 200 à 266,7 ms. La médiane de retour y est comprise entre 10,32 et 12,38 ms.

Le contrôle audio de cette série a réussi sur 9 passages sur 12. Le premier passage de bureau signale 12 interruptions de 10 ms détectées ensemble à 1,04 s. Le fond fixe en compte deux détectées à 0,93 s, puis une à 20,44 s sur deux passages différents. Aucun incident sur les six passages mobiles avec adaptation. La notification d’un compteur est postérieure à une interruption et ne permet pas à elle seule d’identifier la cause. Les résultats incluent les échecs du contrôle audio, qui reste obligatoire quand le navigateur fournit ces compteurs.

## Réserve audio et horodatage de sortie

Le [rapport complet des 64 passages](validation/reserve.json) porte sur le build `8e313f69e972750e15249e072c0ac0d783b8d947229ee6fecdd1f72d97420b0e`. Chromium 156 sous Linux utilise SwiftShader, une sortie stéréo à 44,1 kHz et quatre configurations émulées. Bureau, paysage et portrait utilisent la scène adaptative. Le quatrième passage utilise le fond fixe en paysage. Chaque configuration joue quatre fois les 21 premières secondes de **Parhélie** en HARD pour chacun des quatre réglages. L’ordre de passage change à chaque série.

| Réglage | Base annoncée (ms) | Sans incident audio | Incidents | Retour médian (ms) | Plus haut p95 du retour (ms) | Plus haut p99 des rappels (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Par défaut | 10,00 | 12/16 | 12 | 10,28 | 46,66 | 83,30 |
| Horodatage de sortie | 10,00 | 12/16 | 7 | 9,77 | 42,69 | 83,30 |
| Réserve de 40 ms | 40,60 | 16/16 | 0 | 20,97 | 40,31 | 66,70 |
| Réserve et horodatage de sortie | 40,60 | 16/16 | 0 | 9,53 | 39,77 | 66,80 |

Les 3 968 notes attendues ont reçu COOL en lecture automatique. Le retour est mesuré entre l’heure de jugement de la note et le premier rappel du jeu qui inclut son résultat. La colonne médiane donne la médiane des 16 médianes de chaque réglage. Les percentiles indiquent la valeur la plus élevée parmi les 16 passages. Les compteurs audio viennent de Web Audio. Un passage avec plusieurs incidents échoue une seule fois. La mesure exclut le temps de réaction du clavier, l’affichage physique et la diffusion acoustique.

Le contrôle audio échoue sur 8 prises sans réserve, pour 19 incidents cumulés. Aucun incident n’a été signalé sur les 32 prises avec réserve. La base annoncée passe de 10 à 40,6 ms. En cas de coupures, voir [comment essayer la réserve et refaire le calibrage](PRISES_ET_CALIBRATION.md). L’horodatage de sortie réduit ici le délai observé avec réserve, sans réduire la durée du tampon de sortie.

Sur les 48 prises qui utilisaient la scène adaptative, le moteur a conservé une image du décor pour préserver le jeu. Les 16 autres prises utilisaient le fond fixe demandé. Ces résultats mesurent la réactivité du jeu sur cette machine. La cadence d’une scène animée sur GPU physique et la qualité d’écoute sur haut-parleurs demandent des essais séparés.

Pour reproduire la série sur un poste disponible, choisir un dossier neuf et lancer les commandes suivantes depuis le dépôt.

```sh
python3 build.py
python3 tools/cadence_summary.py --measure ../mesure-audio > ../bilan-audio.json
```

Le banc écrit les relevés bruts et les journaux dans le dossier choisi. Un incident, un compteur indisponible ou un jugement manquant fait sortir le programme avec le code 1 après écriture du bilan. Pour comparer à nouveau les relevés, passer les fichiers `frame-recovery.json` à la commande à la place de `--measure` et du dossier. Les essais dupliqués et les changements de build, de durée, de navigateur ou de configuration sont rejetés.
