# Trouver la pulsation et comparer deux enregistrements

## Corriger une grille sans déplacer les notes

Dans le **Studio**, ouvre **Carte de tempo**, puis **Corriger la pulsation**. L’instant indiqué est celui de la partition, avant son décalage audio.

1. Clique sur une ligne de la carte pour choisir un passage. Les pourcentages accompagnent les points d’origine encore inchangés. Ils renseignent sur la qualité de l’estimation, sans garantir le bon tempo.
2. Si le jeu hésite entre un tempo et son double, écoute le métronome. Utilise **BPM ÷ 2**, **BPM × 2** ou **Battre le tempo** au moins quatre fois. Le champ BPM reprend la médiane des intervalles entre les douze dernières frappes au maximum. Seul **Ajouter / remplacer** confirme cette proposition.
3. Pour une note de musique légèrement en avance sur la grille, entre son instant dans **À (s)** ou reprends la tête de lecture. Choisis une portée de un à huit temps de chaque côté. Utilise **Caler sur le temps saisi** ou déplace la pulsation par pas de 10 ms.
4. Écoute à nouveau le passage. Tu peux annuler chaque déplacement avant d’enregistrer.

La correction locale conserve les numéros des temps aux deux bornes du passage. Elle ajuste la vitesse des intervalles intermédiaires et préserve chaque changement de tempo. Le repère de départ a son propre champ. Une correction qui franchit une borne, dépasse 250 ms ou sort de la plage de 20 à 400 BPM est refusée. Les notes, y compris les notes verrouillées, ne sont jamais recalées par ce geste.

## Comprendre l’analyse

Le moteur compare les attaques sur trois bandes, estime une pulsation par corrélation puis suit les accents. Quand il perd le rythme, il compare jusqu’à seize suites plausibles d’attaques. Un temps masqué par une voix ou un silence peut prolonger la grille sans ajouter une note. La recherche d’un tempo variable exige plusieurs temps consécutifs. Les segments partagent leurs bornes, ce qui évite de cumuler un saut de phase à chaque changement.

Une alternance longue et brève peut indiquer du swing. Le suivi vérifie aussi la présence du premier tiers pour distinguer cette alternance d’un passage à trois subdivisions régulières. Une hésitation entre deux vitesses apparaît à l’import et dans le Studio. Si l’analyse a changé d’octave rythmique, le recalage automatique est suspendu tant que l’auteur n’a pas imposé de tempo.

Les familles générées conservent leurs notes complètes. En complément de la [structure V6](FORMAT_AUTOMAP_V6.md), la révision 20 inscrit dans `generator.timing` la méthode, les ambiguïtés et la confiance initiale des segments. Une partition antérieure reste jouable. L’éditeur y affiche l’absence d’estimation au lieu d’attribuer un pourcentage arbitraire.

## Écouter avant de copier

L’index local est facultatif. Pour mettre un ancien morceau à jour, relance l’indexation acoustique depuis les réglages. Le lecteur accepte encore les empreintes V26 sans les informations supplémentaires.

Le premier tri compare le rythme et douze bandes de fréquences sur une grille de 50 ms. Une comparaison plus fine cherche des décalages entre les passages. Quand la pulsation se répète, jusqu’à quatre décalages concurrents sont évalués. Sept passages au maximum et l’enveloppe du fichier entier permettent de confirmer ou de rejeter l’alignement. Le pas de cette enveloppe est de 5 ms. Une interpolation locale peut affiner le résultat à la milliseconde si le sommet est net. La copie est refusée en cas d’écart de plus de 30 ms entre les repères fiables.

La nouvelle empreinte ajoute douze classes de hauteurs sur des fenêtres de 50 ms. Coût maximal de cette extension pour dix minutes de son, hors métadonnées et hors échappement JSON, 144 000 caractères ASCII. Le moteur vérifie l’accord moyen et les fenêtres glissantes de deux secondes. Un couplet remplacé peut ainsi écarter un candidat dont les percussions et la durée sont identiques. Une modification faible ou très brève peut passer inaperçue. L’indice de ressemblance ne certifie jamais l’identité d’un fichier.

Dans la fenêtre de comparaison, sélectionne une partition. Teste **Écouter la source** puis **Écouter ces frappes sur le nouvel audio**. Les deux commandes tiennent compte du décalage proposé. Ajuste celui-ci au besoin et réécoute le début, le milieu et la fin. Un décalage positif retarde les frappes sur la nouvelle version. Modifier une case ou un décalage annule la confirmation préalable. Les copies conservent la mesure, la correction acceptée, la provenance et le statut non vérifié. Elles s’ajoutent aux niveaux présents sans toucher aux deux spectacles.

## Reproduire les mesures

Il faut Node 22 et FFmpeg avec les encodeurs MP3, AAC et Opus. Aucune musique externe n’est téléchargée. Les annotations proviennent des événements écrits dans les trois démos et les trois titres de [Cartes de nuit](CARTES_DE_NUIT.md), avant analyse du signal. Le jeu se contente du PCM décodé. Le protocole ne lui communique ni tempo, ni titre pour choisir une vitesse.

```sh
npm run test:music
node --test tests/project/music.cjs tests/project/pulses.cjs
python3 tests/music_listen.py
python3 tests/pulse_studio.py
```

[Le générateur du corpus](../tools/music-set.cjs) permet aussi d’examiner les WAV et leurs annotations. Indique un dossier vide pour préserver les prises existantes. L’essai vocal est facultatif. Il demande les cinq [extraits parlés de référence](validation/voix.json) déjà disponibles en local, sous les noms `0870.wav`, `0880.wav`, `0890.wav`, `0920.wav` et `0930.wav`. Le test vérifie les empreintes et travaille en mémoire. Les enregistrements restent hors du dépôt.

```sh
node tools/music-set.cjs /tmp/partitions-originales
PULSE_MUSIC_SET=/tmp/partitions-originales PULSE_SPEECH_CORPUS=/chemin/parole node tests/spoken_mix.cjs
```

Le [parcours de correction](../tests/pulse_studio.py) couvre les contrôles clavier et tactiles, trois opérations d’annulation et de rétablissement, puis la relecture depuis IndexedDB. Le [parcours de comparaison](../tests/music_listen.py) utilise deux WAV importés par le sélecteur. Il vérifie la source à 4,5 s et la cible à 5 s, le refus sans accord, puis l’enregistrement de 504 ms après une estimation à 500 ms.

## Résultats sur les morceaux fournis

Les [mesures de chaque titre et des 138 comparaisons](validation/music-corpus.json) et le [relevé avec voix parlée](validation/spoken-mix.json) identifient les sources et les fichiers par SHA-256. Build correspondant `b929980508316203204370fecfc53f2e7be1f5c271c1982d1341bb4736d47070`.

| Morceau | Temps à ±40 ms | Écart p95 | Précision des attaques | Rappel des attaques | Temps à ±40 ms avec voix | Dont pendant la voix |
|---|---:|---:|---:|---:|---:|---:|
| Dernier quai | 96/96 | 5,19 ms | 86,9 % | 84,0 % | 96/96 | 38/38 |
| Parhélie | 128/128 | 11,55 ms | 95,0 % | 79,9 % | 128/128 | 56/56 |
| Verre filé | 106/108 | 26,01 ms | 71,0 % | 75,1 % | 105/108 | 40/41 |
| NEON PROMISE | 128/128 | 1,39 ms | 58,1 % | 100,0 % | 128/128 | 53/53 |
| GLASS ORBIT | 112/112 | 1,39 ms | 55,9 % | 100,0 % | 112/112 | 44/44 |
| SAKURA VOLTAGE | 160/160 | 5,76 ms | 98,0 % | 85,7 % | 160/160 | 63/63 |

Les repères de pulsation évaluent la grille, même en l’absence d’attaque. Les deux derniers temps de **Verre filé** se trouvent dans un accord tenu qui masque le ralentissement. Le fichier sans parole garde deux écarts supérieurs à 40 ms. La version avec voix en garde trois. Aucune répétition ni aucun saut de pulsation sur les six grilles originales.

Les attaques sont mesurées séparément. Chaque son détecté peut expliquer au plus une attaque écrite dans une fenêtre de ±45 ms. Plusieurs instruments simultanés comptent pour une attaque. Les reprises de délai audibles dans les démos historiques peuvent déclencher une détection sans nouvelle note écrite, ce qui explique en partie les précisions plus basses. L’analyse conserve ces mesures et les fichiers individuels, y compris les résultats moins bons.

Les 72 correspondances positives couvrent MP3, Opus, AAC, FLAC, conversion mono, changement de gain, ajout de silence et coupe du début. Le jeu retrouve les 72 variantes, avec un écart maximal de 1 ms entre décalage connu et estimation. Il écarte les 66 cas négatifs, dont les tempos et hauteurs modifiés, des montages mélodiques très proches et des extraits de trente secondes sans rapport. La courbe fournie compare le seul indice brut à plusieurs seuils, puis la décision complète qui vérifie aussi le délai, la stabilité et les hauteurs.

Ces tests utilisent six compositions locales et cinq extraits de parole. Ils ne mesurent ni la généralisation à une discothèque commerciale, ni le chant isolé par séparation de sources, ni la préférence de joueurs humains.
