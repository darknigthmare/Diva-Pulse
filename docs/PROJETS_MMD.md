# Projets MMD dans Diva Pulse

## Faire danser un modèle sans VMD

1. Choisis un morceau et ajoute un ou plusieurs PMX ou PMD avec leurs textures. Pour essayer les deux silhouettes du dépôt, sélectionne [Vela](../examples/orbite/Vela.pmx), [Aube](../examples/relais/Aube.pmx) et [Tissu.tga](../examples/orbite/Tissu.tga).
2. Ouvre **Auto Show**, puis **Répétition**. Un spectacle automatique prépare ses mouvements à l’import. Pour les gestes déjà écrits d’un spectacle figé, comme ceux de *Cartes de nuit*, choisis **Confier les gestes aux modèles MMD**. Chaque place conserve son geste. Les modèles reviennent dans l’ordre du pack si nécessaire. Les interprètes supplémentaires restent en réserve.
3. Sélectionne une phrase et un interprète. **Essayer le geste** ouvre une vue silencieuse. Les flèches du curseur permettent de vérifier chaque image. **Lire une fois** s’arrête en fin de cycle. Modifie le geste, son intensité et son retard en temps. Une valeur négative avance le geste. Après une interruption graphique, relance l’essai sur la même image.
4. **Télécharger le geste VMD** livre deux mesures à 120 BPM. Le fichier contient les clés natives à 30 images/s avec le décalage choisi. Tu peux l’ajouter au modèle et reprendre ces clés dans l’atelier de mouvement. Le cycle isolé ne contient ni le mouvement de caméra, ni la formation, ni le fondu vers la phrase suivante.
5. Pour garder la nouvelle distribution ou le geste dans ce morceau, utilise **Enregistrer**. Quitter sans enregistrer laisse la scène précédente intacte. Une piste de danse déjà confiée à Director ou à un VMD se modifie dans ces outils.

### Portée des gestes et des essais

Les sept gestes originaux utilisent les bras, les coudes, les poignets, le haut du corps, la tête, les jambes et les appuis reconnus. Une mesure à trois temps utilise un cycle de six temps, les autres cycles en comptent huit. Le swing reporte le contretemps aux deux tiers du temps. Le canon suit la grille musicale, y compris au retour en arrière. Un fondu transfère l’appui entre les jambes avant le calcul des rotations. Les chaînes de jambe PMD conservent le sens de flexion du genou. Les pas sont relatifs au modèle en mouvement sur le plateau.

Pour une nouvelle troupe sans VMD, l’échelle initiale de chaque modèle vaut 86 % de la hauteur standard. Si le squelette le permet, les épaules et le bassin définissent son orientation face au public. Les bras s’ouvrent davantage vers l’avant. Les anciens clips sans champ `danceCycle` gardent le comportement antérieur. Modifier l’intensité ou le retard d’un ancien geste MMD active le cycle version 1 sur cette phrase. Un cycle inconnu est refusé. Les modèles qui ne présentent aucun membre reconnu conservent leur pose.

Le [relevé ANI-10](validation/dance-matrix.json) suit les trois morceaux de *Cartes de nuit* à 30 Hz, avec Vela, Aube, Kilo et une seconde Vela. Le test relève 22 953 poses visibles sur 5 883 images, dont 1 132 poses en transition. Chaque pose conserve au moins un appui. Les enveloppes des bras, des mains, des têtes et des torses restent séparées, avec au moins 0,0255 unité de scène entre elles. Ce sont des volumes de contrôle sur cette distribution. Les costumes, accessoires, proportions et gestes personnalisés demandent une vérification dans leur propre scène.

```sh
node --test tests/project/dance.cjs
node tests/choreography_matrix.cjs
python3 tests/dance_show.py
```

## Essayer le duo Relais hors ligne

Dans le panneau MMD d’un morceau, sélectionne **Essayer le duo**. Le jeu ouvre un aperçu de Vela et Aube avec un seul VMD. L’archive est intégrée aux deux fichiers HTML. **Télécharger le ZIP** extrait cette même archive. Tu peux examiner la distribution et les mouvements, puis annuler sans remplacer le pack actuel.

Le [fichier Relais.zip](../examples/relais/Relais.zip) contient deux PMX 2.1, une texture, un VMD et le [manifeste de provenance](../examples/relais/ORIGINE.json). La chorégraphie dure huit secondes et répète un cycle de deux secondes. L’analyse conserve les trois interprétations de 60, 120 et 240 BPM jusqu’à ton choix. Aube est tournée de 28° au repos. Son corps mesure 72 % de celui de Vela et ses bras 103 % de ceux de Vela en unités de fichier.

Pour tes propres fichiers, sélectionne deux à quatre modèles et un VMD dans le contrôle d’import, puis coche **Jouer la même danse sur les modèles choisis**. Si le nom source est ambigu, choisis le modèle de référence. Le contrôle vérifie les os, les commandes IK, les expressions et les doublons. Une correspondance manquante bloque cette distribution. Tu peux toujours décocher l’option pour retravailler les associations dans l’atelier. Les projets PMM et les accessoires déjà mis en scène gardent leur distribution d’origine.

**Aligner les orientations de repos** règle séparément la rotation horizontale de chaque emplacement Director. Quand les repères du squelette sont insuffisants, le contrôle mentionne « axe inconnu » et garde la rotation d’origine. La prévisualisation et la lecture utilisent les mêmes associations. La validation ajoute un clip en boucle par danseur. Les clips partagent les mêmes octets VMD. Les deux pistes Director peuvent ensuite être modifiées indépendamment.

## Essayer la scène Orbite

1. Choisir un morceau dans la bibliothèque. Ouvrir les outils MMD.
2. Choisir « Importer un ZIP MMD », puis [Orbite.zip](../examples/orbite/Orbite.zip).
3. Vérifier les deux modèles dans le contrôle d’import. Le micro suit la main droite de Vela. Le fichier EMM propose deux effets natifs que l’on peut décocher.
4. Confirmer pour enregistrer. Director reçoit deux pistes du même projet et une caméra commune. Lire ou déplacer la tête de lecture entre 0 et 8 s.
5. Exporter le morceau avec ses médias pour conserver les liaisons. Une copie contient les fichiers de lecture convertis et les noms de pistes. Conserver séparément le PMM et les sources DirectX pour les reprendre dans le logiciel de création.

L’import se fait dans le navigateur. En cas de modèle absent, sélectionner ensemble le projet, les PMX ou PMD, les accessoires et les textures. Les références du PMM utilisent les seuls noms terminaux. Deux modèles de même nom dans deux dossiers rendent cette sélection ambiguë. Une URL ou un chemin disque du projet ne déclenche aucun accès à la machine ni au réseau.

## Périmètre de lecture

| Entrée | Lecture | Limites vérifiables |
|---|---|---|
| PMM 1 | Noms et pistes déduits du PMD fourni, y compris la forme de base du visage | Le squelette PMD doit correspondre à celui du projet. |
| PMM 2 | Pistes os, morphs, visibilité, commandes IK, caméra, lumière, ombres et accessoires | 4 danseurs, 16 accessoires, 48 Mio, 250 000 clés. L’état de l’interface, l’audio et les fonds externes restent séparés. Les parents externes entre squelettes, l’attache de la caméra, la gravité animée et la bascule de physique par clé sont signalés et ignorés. |
| DirectX X 3.2 et 3.3 | Texte ou binaire sans compression, flottants 32/64 bits, cadres imbriqués, coordonnées UV, normales et matériaux | 24 Mio par objet. Conversion en PMX à un os. Skin et animations X ignorés. Les polygones concaves demandent une triangulation préalable. Le groupe d’accessoires est limité à 180 000 sommets et 250 000 triangles. |
| VMD | Écriture en version 2, rotations, courbes, expressions, caméra, visibilité, lumière, ombres et IK | Encodage japonais Shift-JIS. Alias réversibles pour les noms de pistes PMM dépassant 15 octets, à garder dans le pack. L’export direct signale les noms non représentables. |
| EMM | Noms d’effets reconnus dans les déclarations, sans exécuter de code | Le rendu cinéma et les détails de concert doivent être actifs. Les paramètres du shader original et les sélections par matériau sont ignorés. |

Les seuls noms lus dans les déclarations EMM sont Bloom, Diffusion, AutoLuminous, SSAO, Toon et Shadow avec l’extension .fx. Ils commandent respectivement le halo, sa diffusion, l’émission des surfaces claires, l’occlusion ambiante, les paliers d’éclairage et l’accentuation des ombres de proximité. Ces équivalents utilisent le moteur du jeu et ses limites de rendu. Ils ne chargent aucun fichier .fx. Les noms inconnus sont listés dans le diagnostic. Les réglages de réduction des effets et les limites de qualité ont priorité.

## Corpus original et contrôles

[Le générateur](../tools/orbit_pack.py) produit l’ensemble des géométries, matériaux, commandes de mouvement, lumières et textures du [pack Orbite](../examples/orbite/ORIGINE.json). Il ne lit aucun média externe. L’inventaire contient les empreintes des fichiers et leur dédicace CC0-1.0. Les deux robots ont des proportions différentes et un geste de salut commun.

| Fichier | Géométrie | Animation et physique | Limites du contrôle |
|---|---:|---|---|
| Vela.pmx | 11 920 sommets | 25 os, 7 morphs, 2 IK limités, SDEF aux coudes et QDEF aux genoux | 2 corps et une articulation pour l’antenne. Les mains sont rigides. |
| Kilo.pmd | 4 266 sommets | 25 os, 7 morphs, 2 IK et poids PMD | 2 corps et une articulation. Le PMD ne transporte pas les limites angulaires PMX. |
| Signal.x | 140 sommets | Micro attaché au poignet droit, piste de rotation et d’opacité | Transformation rigide et deux matériaux. |
| Orbite.pmm | 240 images à 30 i/s | 169 clés d’os et 17 clés de morphs par robot | 8 secondes sans audio. La répétition obéit au réglage de la scène. |

Dans une copie de travail, lancer `python3 tools/orbit_pack.py`, `python3 build.py`, `node --test tests/project/formats.cjs` puis `python3 tests/orbit_stage.py`. Le test navigateur contrôle les pixels des deux silhouettes, la position du micro par rapport au poignet, le retour arrière, le rechargement, les réglages EMM et les médias dans la sauvegarde. Ces contrôles s’ajoutent aux tests de transparence, de contours et de gestion du contexte WebGL. Un import valide ne garantit aucune équivalence visuelle sur des modèles tiers.

### Sept modèles originaux après import et réouverture

Le [relevé par modèle](validation/model-corpus.json) relie chaque PMX ou PMD à son générateur, à sa licence CC0-1.0, à l’empreinte SHA-256 du fichier relu dans IndexedDB, aux avertissements et aux deux images observées. Les 27 contrôles de `python3 tests/model_corpus.py` parcourent le contrôle d’import et le rendu réel dans Chromium. Chaque comparaison de pixels se fait avec la même carte graphique logicielle au sein du même essai. Les sept fichiers distincts occupent huit rôles, car Vela danse aussi dans Relais.

| Rôle | Triangles dessinés | Pistes d’os avec mouvement | Pistes d’expression avec mouvement | Dynamique observée |
|---|---:|---:|---:|---|
| Vela dans Orbite | 18 212 | 9 | 2 | Antenne articulée |
| Kilo dans Orbite | 5 248 | 9 | 2 | Antenne articulée PMD |
| Vela dans Relais | 18 212 | 12 | 2 | Antenne articulée |
| Aube dans Relais | 17 256 | 12 | 2 | Aucun corps secondaire déclaré |
| Vela dans Défilé | 22 468 | 9 | 1 | Neuf corps et deux nappes déformées |
| Lumi | 20 708 | 7 | 0 | Antenne articulée |
| Verrière SDEF | 1 728 | 1 | 0 | Sculpture sans corps secondaires |
| Verrière QDEF | 1 728 | 1 | 0 | Sculpture sans corps secondaires |

Les chiffres de mouvement comptent les pistes liées dont les clés changent. Le rendu avance de 0 à 0,75 seconde en 45 pas. Le VMD livré avec Lumi anime le haut du corps. Son [étude faciale séparée](VISAGE_ET_VOIX.md) utilise les 21 morphs. Les deux sculptures de [Verrière](../examples/torsion/ORIGINE.json) isolent la déformation des sommets. Ce corpus couvre les fonctions et limites de ces modèles. Il ne garantit pas la lecture d’autres productions.

### Changement de scène et perte du contexte graphique

Le [relevé MMD-15](validation/gpu-recovery.json) accompagne `python3 tests/gpu_recovery.py`. Le test intercepte les créations et suppressions de ressources WebGL 2 sur le canevas principal. Après préchauffage, huit rotations entre Orbite, Défilé, Lumi et la scène initiale retrouvent les mêmes nombres de tampons, de textures et de tableaux de sommets à chaque passage. Ces décomptes mesurent des objets, sans estimation de la mémoire privée du pilote.

Sept changements rapides retardent l’arrivée d’un acteur MMD, d’une troupe ou d’un GLB après la nouvelle sélection. Seule la dernière sélection peut remplacer le rendu. Le test provoque ensuite quatre interruptions avec l’extension WebGL de perte de contexte, dont une pendant l’enregistrement d’un GLB. Les anciens objets disparaissent avec le contexte. Un objet chargé en retard ne peut pas servir dans le contexte restauré.

Si la scène s’interrompt en jeu, la musique se met en pause et la fenêtre précise la cause. **Reprendre** permet de continuer sur fond fixe avec les notes et les jugements. Une scène restaurée pendant la pause attend cette commande. Si la partie a déjà repris sur fond fixe, la scène revient sans couper la musique. Le contrôle vérifie la même prise, le temps musical, le score, une frappe sur fond fixe et le retour des deux modèles avec leur micro. Il ne reproduit pas une panne physique de carte graphique.

Le scénario complémentaire `python3 tests/gpu_workshops.py` provoque cinq pertes de contexte dans les outils. Director reprend l’espacement du brouillon et le curseur. Une préparation audio en retard ne lance pas l’écoute. L’atelier VMD redessine l’image 37 avec son accessoire et conserve le texte du champ en cours de saisie, le focus et l’historique d’annulation. Le portrait au même instant retrouve aussi ses pixels, y compris les reflets translucides. Pour un aperçu temporaire d’import, le panneau invite à relancer le test sur la sélection conservée. Aucun de ces parcours ne publie de brouillon.

L’écoute d’un morceau ne doit pas régénérer son spectacle à cause d’un arrondi de durée PCM. La durée déclarée reste la référence si l’écart du tampon audio ne dépasse pas une milliseconde. Le transport continue d’utiliser l’horloge audio. `node --test tests/project/audition.cjs` contrôle ce seuil et les changements de morceau pendant l’ouverture, la lecture et le décodage.

### Contrôle croisé des formats

Le [lecteur indépendant de test](../tools/crosscheck_mmd.c) utilise les en-têtes et objets compilés hors du dépôt de [nanoem, révision 30acffaa](https://github.com/hkrn/nanoem/tree/30acffaa29f5d2eb9e997d69418f2e4b97b5894f/nanoem) sous licence MIT. Cette révision sert de référence pour la structure PMM. Pour la disposition des courbes caméra VMD, les octets sont groupés par canal dans l’ordre x₀, x₁, y₀, y₁ décrit par [l’export de Blender MMD Tools](https://github.com/MMD-Blender/blender_mmd_tools/blob/6ec6f0ee4f33b548b92528f9d8d797705c89fbf2/mmd_tools/core/vmd/exporter.py#L452-L459). Un PMM les stocke dans l’ordre x₀, y₀, x₁, y₁.

Pour reproduire le contrôle optionnel avec le répertoire des sources nanoem dans `NANOEM`, compiler depuis la racine du jeu.

```sh
cc -std=c99 -O1 -I"$NANOEM" tools/crosscheck_mmd.c "$NANOEM/nanoem.c" \
    "$NANOEM/ext/mutable.c" "$NANOEM/ext/document.c" -lm -o /tmp/orbite-check
/tmp/orbite-check examples/orbite/*pm?
```

La vérification mesure le nombre de sommets ou clés et la consommation de tous les octets. Le callback PMM 1 est réservé au modèle Kilo du corpus. L’outil est indépendant du jeu distribué.

Suivi concerné dans la bible du projet · MMD-07 à MMD-14, ART-01, ART-03, ANI-01 et DIR-09.

## Éditer une motion

Depuis la fiche MMD du morceau, ouvre **Atelier de mouvement · VMD**. Sélectionne le modèle, la danse et, si nécessaire, le VMD de scène. Charge les pistes puis place le curseur à une image précise (30 images par seconde). Six pistes partagent le même axe temporel.

- Sur **Os**, règle la position et les trois angles en degrés. La courbe représente l’arrivée sur la clé choisie. Pour les rotations, la lecture interpole les quaternions.
- Sur **Visage**, modifie le poids du morph. Les pistes **Caméra**, **Lumière**, **Ombres** et **Visibilité et IK** servent à synchroniser les autres changements.
- Pour chaque piste, inscris la clé avant de changer de cible. Tu peux déplacer, copier, coller, supprimer, annuler, rétablir et télécharger le VMD. L’aperçu permet aussi de vérifier la pose de repos.
- **Enregistrer une copie** écrit les nouvelles motions et les changements de références dans la même transaction. Les sources restent disponibles. La nouvelle caméra VMD prend la priorité sur la précédente. Les commandes manuelles de Director gardent la priorité sur les caméras VMD. Avant d’abandonner un brouillon modifié, confirme sa fermeture.

### Transférer un geste

Les noms et alias japonais et anglais, y compris les formes normalisées de plusieurs os Mixamo, permettent de proposer des associations. Le rapport sépare les correspondances exactes des alias. Deux pistes vers le même os bloquent la conversion automatique. Choisis alors un autre os cible ou décide explicitement des pistes à ignorer.

Le VMD contient des clés relatives. Pour adapter les longueurs et orientations, sélectionne aussi le squelette source dans le pack. L’atelier compare les membres au repos et ajuste les positions et rotations. Une correction par os est possible. Vérifie le résultat sur le modèle de destination puis applique-le au brouillon. Sans squelette source, seuls les noms sont rapprochés. Une chaîne d’os supplémentaire ou une convention d’axes inconnue peut nécessiter un réglage manuel.

Dans Director, un collage entre deux modèles différents exige deux profils de repos, une association injective des pistes osseuses et la présence de chaque morph utilisé. Pour les anciens packs dépourvus de profils, réimporte les modèles ou enregistre une copie avec l’atelier. L’outil de contact immobilise une cible IK sur un intervalle choisi et compense une partie du déplacement du bassin. Contrôle les appuis à la lecture. La détection utilise les clés du pied et ne connaît pas la géométrie des décors. Les modes sur place et boucle agissent sur les pistes de déplacement.

Un seul axe longitudinal ne suffit pas à définir la direction d’un corps. Le reciblage cherche la tête, le bassin et une paire gauche/droite parmi les hanches, les épaules, les bras ou les chevilles. La rotation entre ces repères corrige d’abord l’orientation générale. Pour les autres os, deux repères PMX explicites priment. À défaut, l’outil affine la direction avec le segment au repos. Les translations de la racine et des contrôleurs IK utilisent l’échelle du corps. Les membres utilisent leurs propres longueurs disponibles.

Le [relevé de Relais](validation/relay.json) compare 19 repères de chaque pose à une transformation indépendante fondée sur les dimensions du générateur. Sur 961 poses à 120 Hz, les erreurs maximales de position du corps, des bras et des pieds restent chacune sous 0,000002 unité, à la lecture et après export puis réimport VMD. L’essai couvre les mouvements du duo et les axes qui lui sont propres. Une anatomie, des contraintes et des conventions de noms différentes demandent leur propre contrôle. Le lecteur nanoem accepte aussi le PMX d’Aube et les deux VMD de 588 clés osseuses.

Pour reproduire, lance `python3 tools/relay.py --dest /tmp/relais`, `PULSE_IK_DIR=/tmp node --test tests/project/relay.cjs` et `python3 tests/relay_stage.py`. Le dernier parcours vérifie aussi le choix des orientations, l’aperçu en ligne et sans connexion, puis l’identité de l’image après rechargement.

Le [relevé Firefox et WebKitGTK](validation/standalone.json) porte sur les deux moteurs de bureau sous Linux. Pour le reproduire, lance `python3 tests/other_engines.py` dans une session graphique avec Firefox ESR et WebKitWebDriver. Chaque moteur charge Orbite sur une origine locale, joue 58 notes en simulation puis vérifie la même image après retour arrière et rechargement. Il ouvre ensuite le HTML directement depuis le disque et essaie Relais avant d’annuler. Sous Chromium géré, la navigation `file:` est désactivée sur la machine de contrôle. Le test Chromium isole le HTML sur une nouvelle origine sans autre fichier, bloque les requêtes annexes et coupe la connexion avant l’essai. Ces trois essais ne couvrent pas les permissions d’un téléphone.

### Courbes, formations et accessoires

Dans Director, glisse les poignées de Bézier ou règle-les avec les flèches. L’aperçu des formations permet d’ajuster le sol et la hauteur. En cas de croisement, sélectionne la clé d’arrivée, repère la paire signalée et demande une séparation des trajectoires. Les détours sont stockés avec cette clé. Le bouton **Voir D1 et D2** indique la paire la plus proche et l’instant du minimum. Il met l’écoute en pause et affiche cette pose dans l’aperçu 3D. Le calcul porte sur la distance entre les centres au sol. Deux vêtements amples peuvent encore se toucher.

Le lecteur suit l’horloge de Web Audio. Une pose en pause reste dans le canevas de l’aperçu. Le moteur redessine la scène à la demande lors d’un déplacement du curseur ou d’une reprise. `tests/preview_clock.py` vérifie les deux vues, l’horloge, l’absence de rendu répété et le retour à l’écran précédent.

L’atelier permet de modifier le parent d’un accessoire, son décalage, sa rotation, son échelle et sa visibilité. Le modèle parent doit rester dans le pack. La sauvegarde du morceau et l’archive conservent le lien.

Contrôles reproductibles pour DIR-05, DIR-07, DIR-09, DIR-12, MMD-13, ANI-01 à ANI-04 et ART-03.

```sh
python3 build.py
node --test tests/project/paths.cjs tests/project/rig.cjs
python3 tests/director_paths.py
python3 tests/motion_desk.py
```

## Répéter un spectacle

Dans **Auto Show**, déplie **Répétition · déplacements et soliste**. Choisis la phrase puis parcours son entrée avec le curseur. Le plan du dessus place le public en bas. Le cercle blanc repère le soliste. La distance affichée sépare les centres des danseurs visibles à l’instant choisi. **Voir le minimum** amène le curseur au passage le plus serré de l’entrée. Le champ **Soliste à l’arrivée** règle la destination. Durant l’échange, le cercle suit le danseur visible le plus proche de l’axe central. Avec des formations manuelles prioritaires, tu retrouves chaque clé de Director et le soliste indiqué. Le texte précise qui passe au centre.

L’outil examine les extrémités et les points stationnaires du carré de la distance relative sur chaque arc. Il convertit ensuite la position la plus proche en secondes avec la même accélération que la lecture. Le seuil d’alerte est de 1,02 unité au sol. `tests/project/clearance.cjs` couvre 1 000 minima connus, 2 048 paires de courbes dans les deux sens et 14 544 observations du soliste visible.

Sur une proposition automatique, change le soliste ou le geste d’un interprète puis enregistre le spectacle. Les pistes ainsi modifiées se verrouillent. Déverrouille-les lors d’une génération ultérieure si tu veux de nouvelles propositions. Les pistes manuelles gardent la priorité. Pour les VMD, utilise Director et l’atelier.

- Les formations générées placent le soliste au centre et réservent des couloirs aux changements de place. Le cadrage automatique tient compte des dimensions de l’écran et des positions, y compris les déplacements sur les arcs en mode calme. En lecture Auto Show, chaque os entraîne une enveloppe issue des sommets qu’il influence. La caméra suit le groupe après les corrections de pose, se décale sur une traversée et recule si un accessoire visible atteint l’objectif. Une caméra manuelle garde la priorité en lecture normale.
- Le mouvement réduit calcule une vue fixe pour le format choisi. Cette vue inclut les arcs, les translations de la racine, du centre et du bassin, les changements d’orientation et une marge pour les accessoires. Elle reste identique après un retour en arrière. Dans ce mode, on estime l’amplitude des membres à partir de la pose de repos. Les mouvements extrêmes, les vêtements déformés et les déformations non linéaires SDEF ou QDEF peuvent dépasser cette estimation. Un accessoire situé entre l’objectif et une personne peut aussi la masquer.
- La commande **Raccorder les poses** remplace les dernières images choisies par un fondu vers la pose initiale. La courbe d’arrivée est subdivisée avec la précision des coordonnées VMD sur 7 bits. Vérifie aussi les changements discrets de visibilité et d’IK. Ils sont conservés tels quels. Une caméra dans un fichier séparé possède sa propre durée. La musique fournit son horloge dans Director.
- Un glisser sur la chronologie ou sur une poignée peut être interrompu avec Échap. Une perte de capture, la sortie de la fenêtre active ou l’arrivée d’un second pointeur annulent le déplacement. Le parcours avec Orca est détaillé dans [Accessibilité](ACCESSIBILITE.md). La validation sur appareil physique au doigt et au stylet reste à mener.

Les scénarios de DIR-05, DIR-12 à DIR-14, ANI-04, ANI-05 et ANI-09 à ANI-12 s’exécutent avec `npm run test:project`. Le test de cadrage projette les enveloppes aux formats 9:21, carré et 21:9 sur trois séquences. En complément, `tests/camera_stage.py` relit les matrices WebGL de quatre danseurs PMX et PMD d’Orbite, avec des déplacements VMD ajoutés, et recalcule leurs sommets par pondération linéaire indépendante. Les six instants incluent un retour à 3 s. Sur 1 165 392 projections en 800 × 450, 390 × 844 et 480 × 480 avec et sans mouvement réduit, les sorties de champ passent de 345 498 à zéro. L’essai place aussi l’accessoire Signal devant l’objectif et vérifie le recul, le masquage et la priorité du cadrage manuel. Voir les [mesures par format](validation/camera-stage.json). Les essais tactiles injectent les événements dans Chromium sur un écran émulé de 390 × 844. Les 32 combinaisons de protection traversent IndexedDB et une restauration complète du projet **Orbite**. Pour chaque sauvegarde, `tests/rehearsal.py` vérifie les nouveaux identifiants, les réglages de Director, les pistes actives, les protections et l’empreinte de la scène après redémarrage. Les 80 essais de déverrouillage d’une seule piste préservent les autres protections et les clés manuelles d’origine.

## Articulations, ordre de calcul et contrôle des surfaces

Pour MMD-03 et MMD-04, la pose, les clés VMD et les morphs d’os précèdent le traitement du squelette. Les contraintes fixes conservent la torsion autour de l’axe indiqué. Les limites IK utilisent le repère local orthonormalisé. Un repère nul ou dégénéré est signalé à l’import. En PMD, les genoux reconnus reçoivent une limite de flexion lorsque la chaîne ne fournit aucun intervalle.

L’héritage standard recopie l’écart local de l’os source. Le drapeau PMX 0x80 utilise sa rotation dans le modèle et son déplacement depuis la pose de repos. Les couches ordonnent les opérations, avec priorité aux dépendances. Les os marqués 0x1000 passent après la simulation secondaire. Un héritage en coordonnées du modèle attend aussi les transformations de tous les ascendants de sa source, y compris les interventions IK et la phase tardive. Un cycle qui mêle un parent et un héritage en coordonnées du modèle est refusé au contrôle. Un parent externe 0x2000 reste signalé et ne pilote pas le modèle. Conventions vérifiées dans [nanoem, axes de l’os](https://github.com/hkrn/nanoem/blob/30acffaa29f5d2eb9e997d69418f2e4b97b5894f/emapp/src/model/Bone.cc) et [Babylon MMD, héritages](https://github.com/noname0310/babylon-mmd/blob/6ee0f5d1e2fd293901b916d618655b64ceddc2db/src/Runtime/appendTransformSolver.ts). Le moteur livré reste autonome.

Le solveur IK rapproche l’extrémité de la cible par rotations successives des articulations. Il retient la meilleure pose admissible rencontrée. Une jambe initialement droite peut se plier du côté autorisé. Une cible hors de portée ou le budget de calcul peuvent laisser une erreur résiduelle. Les diagnostics de scène exposent `ik` (résidu, convergence et nombre de passes) et `nonRigidPalettes`. Le budget atteint au plus 64 passes par chaîne et 4 096 essais de correction par pose. Une absence de convergence n’arrête pas la musique.

Une rotation XYZ a deux représentations possibles, voire une infinité à ±90°. Le contrôle des intervalles conserve une pose déjà autorisée dans une autre représentation. Si un axe fixe et des limites angulaires sont définis ensemble, l’import calcule les arcs compatibles autour de cet axe. Lorsque leur intersection est vide, le contrôle signale le nom de la chaîne IK désactivée et celui de l’os en conflit. Les autres chaînes restent actives.

`node --test tests/project/hierarchy.cjs` vérifie les deux phases de calcul sur un poignet et sur une chaîne IK, un squelette de 1 024 os, les cycles entre catégories de dépendances, 4 096 orientations valides dans des intervalles décentrés et 512 articulations obliques. Les rotations sont comparées en tenant compte des deux signes possibles d’un même quaternion.

### Reproduire le contrôle des torsions

Dans le dossier [torsion](../examples/torsion), associe alternativement **Verriere-SDEF.pmx** et **Verriere-QDEF.pmx** à **Torsion.vmd**. Ces deux sculptures et leur geste de six secondes sont originaux. Leur générateur est [tools/torsion.py](../tools/torsion.py). Chaque surface comprend 888 sommets répartis sur quatre os avec des poids allant de zéro à un. Les deux modèles couvrent les héritages, les axes fixes et la phase après physique.

Le test MMD-05/MMD-06 réutilise le programme de sommets actif de la scène WebGL et lit les positions et normales par retour de transformation. Le contrôle Python indépendant projette les sections dans le plan complexe XZ, interpole les torsions SDEF et calcule la translation axiale QDEF par somme de demi-angles. Il teste la pose au repos, deux torsions opposées, un retour arrière, une échelle non uniforme et une réflexion. L’écart maximal admis est de 0,00002 en unités du modèle ou sur les normales unitaires. Les sommets liés à des transformations non rigides utilisent un mélange de matrices avec correction des normales par cofacteurs. Les os réduits à une dimension peuvent perdre l’information de normale.

```sh
python3 tools/torsion.py
python3 build.py
node --test tests/project/articulation.cjs
python3 tests/twist_gpu.py
python3 tests/skin_ensemble.py
```

Le second contrôle suit les coudes, les genoux et des sommets BDEF sur deux squelettes de 25 os. Vela et Aube jouent [Relais](../examples/relais/Relais.vmd) avec deux chaînes IK. Le test lit les poids des PMX d’origine dans Python, puis fait varier les centres et les poids dans deux copies en mémoire. Il recompose chaque hiérarchie depuis les rotations, positions et échelles locales résolues dans le navigateur. Les rotations SDEF utilisent l’axe relatif des deux articulations et les translations QDEF utilisent un développement du produit entre paires de rotations. Le calcul de référence se passe de la palette et des fonctions de déformation du jeu.

Le [relevé des 32 poses](validation/skin-ensemble.json) compare 23 392 positions à la fois sur processeur et dans WebGL. L’écart maximal est de 0,00000347 en unités du modèle. Pour les normales définies, la distance entre deux vecteurs unitaires atteint au plus 0,00000495. Sur 4 250 sommets soumis à une transformation non rigide, 1 264 perdent une dimension dans le test d’aplatissement volontaire. Dans ce cas, le contrôle vérifie que les valeurs restent finies et que le bilan signale les os aplatis. Il ne leur attribue aucune normale de référence. Les captures des deux modèles à trois instants et leur retour à la première pose sont vérifiés dans la même exécution.

La comparaison porte sur ces déformations et sur le moteur graphique exécutant les tests. Elle ne certifie pas tous les squelettes ou tous les GPU.

## Défilé et mouvements secondaires

1. Importer [Défilé](../examples/couture/Defile.zip) comme ZIP MMD sur un morceau. Le mouvement de huit secondes et la texture locale accompagnent Vela Parade.
2. Ouvrir « Dynamique secondaire · expérimentale », cocher l’activation et lancer l’aperçu. Vérifier les tresses aux épaules et les deux pans à la ceinture. Enregistrer pour appliquer au morceau. Désactiver pour revenir au mouvement source.
3. En cas de saccades, réduire d’abord les itérations. Le compteur détaille les contacts, les retards, les limites de calcul et les remises à zéro. Un retour arrière annule les vitesses. Une pause conserve la pose et le retard en attente.

Le générateur `python3 tools/couture.py` produit le PMX 2.1, le VMD, le TGA et le manifeste CC0 avec les empreintes des trois fichiers. La construction reprend la géométrie originale d’Orbite. Le contrôle indépendant nanoem a consommé 902 876 octets de modèle et 41 976 octets de mouvement sans erreur. Vela Parade comporte 14 724 sommets, neuf corps dont quatre mobiles, quatre liaisons et 369 clés d’os. Deux nappes de 72 sommets, 112 triangles chacune et neuf épingles par pan utilisent B-Link aux distances 2 et 3.

### Interrompre et reprendre la simulation

L’atelier utilise une seule horloge silencieuse. En pause, le canevas conserve la dernière image et la simulation garde sa file de poses. Déplacer le curseur repart de la pose choisie et dessine une fois. Le départ de l’onglet suspend la lecture. Au retour, utilise **Lire l’aperçu silencieux**. La perte du contexte WebGL conserve les réglages non publiés et la position. La 3D rétablie repart de cette position sans simuler l’intervalle manquant. Les messages précisent la cause d’une remise à zéro. Le rapport téléchargeable reprend les mêmes données.

`python3 tests/dynamics_preview.py` utilise le [costume Défilé](../examples/couture/Defile.zip), les événements natifs de gel et de reprise du cache de navigation de Chromium et une perte du contexte par l’extension WebGL. Il contrôle l’image, les vitesses, la file d’attente, les positions des 144 sommets et les réglages, puis teste l’abandon et la reprise du brouillon. Une suspension conserve la pose exacte. Une perte du contexte redessine la pose au curseur avec des vitesses initiales nulles.

### Cadence variable et rattrapage

Le temps des notes et la cadence d’affichage restent distincts. Entre deux dessins, le solveur peut relire les clés VMD au temps exact de chaque pas physique. Il tient compte des fondus, des changements de tempo, des phases de boucle, des morphs d’os et des IK avant simulation. Ces poses intermédiaires ne soumettent aucune image au GPU. Elles partagent un budget par image et par modèle de 4 096 corrections IK et 32 768 transformations de la hiérarchie. Une pose indisponible ou trop coûteuse utilise l’interpolation entre les deux poses voisines. Le diagnostic compte ces replis. Si une discontinuité de position est détectée entre deux images pourtant semblables, la simulation repart de la pose affichée.

Dans [le relevé de Défilé](validation/dynamics-cadence.json), les six séries atteignent 120 pas de simulation en deux secondes. On compare chaque coordonnée des neuf corps et des 144 points des tissus à la lecture à 60 Hz du même solveur, en unités du modèle.

| Intervalles d’affichage simulés | Écart maximal avant | Écart maximal après | Poses intermédiaires relues |
|---|---:|---:|---:|
| 30 Hz | 0,0965 | 1,56 × 10⁻¹³ | 60 |
| 59,94 Hz | 0,0329 | 9,44 × 10⁻¹⁴ | 119 |
| 144 Hz | 0,3636 | 1,87 × 10⁻¹³ | 96 |
| Alternance de 12 à 240 Hz | 0,0931 | 9,44 × 10⁻¹⁴ | 118 |
| Première image retardée de 840 ms | 1,6286 | 9,44 × 10⁻¹⁴ | 119 |

Aucune série ne dépasse le budget de contacts ou n’emploie l’interpolation de secours. Les 2 076 contacts d’arêtes sont retrouvés à chaque cadence. Le retard de 640 ms après les douze premiers pas reste constant pendant 72 demandes en pause. Il descend à 460 ms lors de la reprise du scénario de surcharge. Au-delà d’une seconde de retard ou de 128 poses en file, le solveur explique la remise à zéro. Les mesures portent sur les instants simulés. Le débit réel d’un appareil se mesure séparément.

Pour reproduire, lance `python3 tests/dynamics_cadence.py` et `node --test tests/project/pose-sampling.cjs`. Le premier suit la chorégraphie importée et ses collisions. Le second contrôle aussi des sauts invisibles entre les images, des transitions, des boucles et le repli en l’absence de pose utilisable.

### Référence de mouvement et budgets

Le solveur local utilise Verlet en vitesse, les inerties des sphères, boîtes et capsules et la projection des contraintes de position et de vitesse. L’impulsion des ressorts se répartit sur deux demi-pas, indépendamment du nombre d’itérations. Les axes très raides utilisent une intégration implicite. La dynamique reste facultative. Ce modèle omet le terme gyroscopique et ne cherche pas à reproduire tous les comportements de Bullet.

Pour MMD-01 et PER-05, `python3 tests/dynamics_reference.py` fixe le parent de chaque articulation, isole la rotation dans le plan XY puis compare 180 poses sur trois secondes à une intégration indépendante de l’équation du couple à 960 Hz par Runge-Kutta. Le calcul de référence mesure l’inertie des capsules sur 4 096 disques. Les frottements du modèle sont actifs, les collisions et l’amortissement global sont coupés. Les poses communes sont identiques à 15, 30, 60 et 120 images/s. Le seuil des huit pivots est de 0,035° d’erreur quadratique moyenne, 0,055° au pic et 0,000 001 unité pour la fermeture de l’articulation.

| Modèle | Articulation isolée | Excursion | Erreur quadratique moyenne | Pic |
|---|---|---:|---:|---:|
| PENDULE.pmx | hinge | 105,355° | 0,0200° | 0,0411° |
| PHYSIQUE_PMD.pmd | hinge | 42,561° | 0,0033° | 0,0064° |
| Vela.pmx | Antenne | 4,727° | 0,0256° | 0,0423° |
| Kilo.pmd | Antenne | 4,727° | 0,0256° | 0,0423° |
| Parade.pmx | 左髪0, 左髪1, 右髪0, 右髪1, chacune | 5,043° | 0,0080° | 0,0153° |

Sur Node 22.24 dans le cloud, les 60 pas de `node tests/v27_benchmark.cjs` donnent les temps suivants sur des assemblages synthétiques. Le pendule de contrôle reste stable pendant 3 600 pas. Ces valeurs mesurent le solveur CPU seul.

| Corps | Articulations | Médiane | 95e centile |
|---:|---:|---:|---:|
| 2 | 1 | 0,22 ms | 1,04 ms |
| 16 | 8 | 0,52 ms | 1,51 ms |
| 64 | 32 | 1,92 ms | 4,41 ms |
| 128 | 64 | 2,56 ms | 5,83 ms |

Pour MMD-02, `python3 tests/parade.py` charge le ZIP dans le jeu, joue les deux premières secondes du VMD et vérifie la pause et le retour. Sous Chromium et SwiftShader, 120 pas ont donné 3 385 résolutions de contact dont 2 076 sur les arêtes, un rapport longueur/repos maximal de 1,113 et aucun dépassement des plafonds. Le pic atteint 130 balayages d’arêtes sur 256. Une même paire peut être corrigée plusieurs fois. Sur la construction `dc377fea985e`, l’animation avec la mise à jour des tampons a pris 16,1 ms en médiane et 66,1 ms au 95e centile dans cet essai. Les variations de charge du cloud limitent la portée de cette mesure. Les essais de lecture réelle sur téléphone restent distincts.

- Chaque modèle accepte 128 corps et 256 articulations rigides. Le calcul des tissus est limité à 32 corps, quatre nappes disjointes, 192 sommets et 384 triangles en tout. Une nappe a au maximum 96 sommets, 192 triangles, 16 os et 384 liens de flexion de portée 2 à 4. Les nappes hors limites conservent le skinning et un diagnostic. Les câbles souples PMX, clusters et ancrages de proximité restent à part.
- Les collisions utilisent les masques réciproques. Une intersection des intervalles balayés sur trois axes restreint les tests entre arêtes. Un plan séparateur rejette les arêtes trop éloignées pour se rencontrer pendant ce pas et réserve les balayages aux rapprochements possibles. Les bords voisins de la même nappe sont exclus. Les capsules peuvent toucher une autre capsule, une sphère, une boîte orientée ou une arête de vêtement. Les arêtes des vêtements utilisent les sphères et capsules directement. Les boîtes de décor utilisent les sommets du tissu. Le balayage interpole linéairement les extrémités, avec une approximation en cas de rotation rapide.
- Par pas de 1/60 s, le solveur plafonne le travail à 12 288 paires d’arêtes, 2 048 tests fins d’arêtes dont 256 balayages, 4 096 tests sommet-face et 512 autres balayages. Une limite atteinte peut laisser une intersection. Le rattrapage est limité à 12 pas par image, 128 poses et une seconde de retard. Une surcharge, un saut ou une discontinuité de pose réinitialise la simulation en indiquant le motif.

## Lecture des pistes et portée des ombres

Dans **Studio VMD → Ombres**, le mode 0 coupe la carte d’ombres, le mode 1 couvre une zone large et le mode 2 concentre la carte sur les artistes. L’option **Éclairage cinéma** et les lumières doivent être activées. Le palier minimal de rendu économise cette passe. Les ombres de contact calculées en espace écran ont leur propre interrupteur.

La valeur affichée est celle du fichier VMD, de 0 à 0,1. Quand elle augmente, la zone couverte se resserre. Le mode change exactement sur la clé, la distance varie linéairement entre les clés. Réduire les mouvements fixe cette piste à l’image zéro. En l’absence de piste, la largeur vaut dix unités. La couverture est une adaptation orthographique à la taille de la scène, avec un biais de profondeur corrigé selon la largeur. Le projecteur de MMD peut produire une autre empreinte. La [caméra de référence de nanoem](https://github.com/hkrn/nanoem/blob/30acffaa29f5d2eb9e997d69418f2e4b97b5894f/emapp/src/ShadowCamera.cc) documente la conversion vers le curseur MMD et le rapport des deux modes.

Pour une même piste et une même image, la dernière ligne lue l’emporte en lecture. Les commandes IK sont indépendantes par nom d’os. Le fichier d’origine est conservé. Le studio refuse de remplacer une clé ambiguë. Les rotations sont normalisées au décodage pour éviter un étirement entre les clés.

### Vérifications MMD-07

- `python3 tests/vmd_sampling.py` produit deux fichiers binaires sans utiliser l’encodeur du jeu. Les 640 positions de lecture, dont les retours arrière, couvrent douze jeux de tangentes, les dix canaux Bézier, les rotations de signes opposés, les expressions, les angles de caméra, la lumière, les ombres et 3 200 valeurs discrètes. Le calcul Python utilise des subdivisions de de Casteljau en décimal, des puissances de quaternions et des rotations planes. [Erreurs maximales mesurées](validation/vmd-trajectory.json) inférieures à 3 × 10⁻¹⁰ pour une tolérance de 10⁻⁶.
- Avec `PULSE_VMD_SAMPLES` pointant sur un répertoire existant, le même test y écrit les VMD 1 et 2. Le lecteur nanoem de contrôle a lu 3 470 et 3 480 octets, jusqu’au dernier dans les deux cas.
- `python3 tests/orbit_stage.py` rejoue la même scène dans Chromium. Dans la révision `221fb7e`, le changement de mode a modifié 5 571 pixels, celui de distance 6 220. Avec les matières actives sur cette même machine, ces valeurs sont passées à 6 956 et 7 768. Le retour à la même pose retrouve les pixels initiaux. La carte reste allouée entre les deux modes et est libérée à la désactivation.

## Matières, textures et contours

**Éclairage cinéma** utilise la couleur diffuse du matériau et sa texture, la lumière ambiante, la couleur et l’exposant du reflet, la rampe toon et les masques de contour. Pour adapter une rampe partagée, ajoute le fichier local correspondant, de `toon01.bmp` à `toon10.bmp`, dans le dossier du modèle. En son absence, le jeu emploie une des dix courbes de lumière originales. La lecture PMD tient compte de la table des noms de rampes. Les images de dégradé personnalisées sont lues du haut éclairé au bas sombre.

| Fonction | Rendu et limites |
|---|---|
| Texture diffuse et découpe | La première rangée de la texture correspond au haut du modèle. Les pixels opaques écrivent la profondeur avant les surfaces translucides. |
| Sphères | Multiplication, addition ou sous-texture en UV1. Les morphs de coordonnées UV0 et UV1 déplacent les textures séparément. UV2 à UV4 restent ignorés. |
| Morphs de matériau | Les 28 coefficients PMX modulent la surface, les reflets, le contour et les trois teintes. Les modifications globales et locales s’additionnent après combinaison des facteurs multiplicatifs. |
| Faces | En cinéma, la face arrière est éliminée pour les matériaux PMX simple face. Le PMD reste double face. |
| Ombres | Les bits de projection et de réception sont indépendants. Si aucun matériau du PMX ne définit ces deux fonctions, le projecteur général prend le relais et le diagnostic le mentionne. |
| Contour | Couleur, largeur et masque par sommet PMX ou masque PMD sur les parties opaques. La largeur décroît avec la distance et reste limitée à 5 pixels CSS. |
| Transparence | Le tri suit la profondeur du centre animé de chaque matériau. Deux triangles translucides qui se traversent dans une même surface peuvent encore présenter un défaut de tri. |
| Options ignorées | Les modes point et ligne restent triangulés. Les couleurs de sommet PMX et les modes de sphère inconnus sont signalés au contrôle. |

### Contrôles sur fichiers générés localement

- `python3 tests/surface_book.py` vérifie dans WebGL les couleurs obtenues sur quatorze panneaux PMX et PMD. Il couvre l’orientation des rangées, les changements UV, les trois modes de sphère, l’éclairage, les rampes et la remise à zéro après animation.
- `python3 tests/mmd_materials.py` inverse les surfaces, la caméra et les transparences et vérifie aussi la restauration des normales après simulation.
- `python3 tests/mmd_contours.py` contrôle les masques, la combinaison des morphs, le recul de caméra, le changement de définition, les ressources et la perte du contexte WebGL.
- `node --test tests/project/surfaces.cjs` contrôle notamment que 4 000 modifications globales restent évaluées 4 000 fois pour 4 096 matériaux. Le jeu réutilise leur résultat pour chaque matériau.

## Contrôle d’un dossier ou d’une archive

Les noms japonais, les espaces et les chemins relatifs sont conservés. Une fois les séparateurs harmonisés, le lecteur compare les noms en Unicode NFC sans distinction de casse. Il cherche d’abord la texture par rapport au fichier du modèle puis à la racine du dossier. Une recherche par nom seul n’aboutit que si le résultat est unique et laisse un avertissement. En cas d’ambiguïté, place la texture dans le dossier attendu par le modèle ou corrige la référence avant de recommencer.

Un champ Unicode Info-ZIP valide permet de lire un nom ancien même si ses octets ne peuvent pas être décodés en japonais. Le contrôle vérifie la somme du nom d’origine. Des noms contradictoires, des doublons ou des chemins sortant du dossier sont refusés. Les limites sont de 200 fichiers utiles, 80 Mio par fichier et 180 Mio au total. **Annuler le contrôle** interrompt la lecture entre deux opérations. Le projet en cours reste en place.

Avant de demander au navigateur une image PNG, BMP, WebP ou JPEG, le jeu vérifie les dimensions déclarées dans le premier Mio du fichier. Les TGA ont leur propre lecteur. Un côté est limité à 8 192 pixels et la surface à 16 777 216 pixels. Une image illisible n’entre pas dans le pack. L’utilisation d’un matériau de secours pour cette texture exige un choix explicite. Les groupes de morphs sont validés avant affichage, y compris les sommes de poids lorsque des groupes partagent les mêmes cibles.

Pour vérifier le parcours, lance `python3 tests/texture_paths.py` et `node --test tests/project/imports.cjs`. Le premier contrôle une archive avec des dossiers japonais, un doublon de nom dans un autre dossier, l’annulation, la persistance et la présence de la texture sur le GPU après rechargement. Le second contrôle aussi la structure des en-têtes et les fichiers tronqués.

## Lire le diagnostic sur scène

Dans le panneau MMD, ouvre **Diagnostic du pack actuel**. Le contrôle fait à l’import indique les ressources lues et les limites identifiées dans les fichiers. Le relevé du lecteur décrit la dernière image évaluée. **Actualiser le relevé** refait la mesure. **Exporter le relevé JSON** enregistre les deux vues sans joindre les données binaires. Les noms de fichiers et d’os restent présents. Relis le document avant de le partager.

Chaque emplacement de danseur ou d’accessoire a sa propre fiche. Un modèle en réserve, masqué ou privé de contexte graphique reste distinct d’un modèle dessiné. Le compteur indique les triangles envoyés pour la couleur, sans compter une seconde fois les passes d’ombre, de contour ou d’alpha mixte. Une commande de dessin peut viser un objet caché par le décor ou hors champ. Le cadrage reste à contrôler visuellement. Le nombre de pistes nommées, leurs correspondances et leurs variations distinguent une pose fixe d’une motion. Le relevé donne séparément les cibles IK, les expressions appliquées, les matériaux, les attaches, la dynamique et les effets observés. La partie sur les effets signale aussi les demandes désactivées ou ignorées. Dans un pack EMM, l’effet natif Shadow agit sur les ombres de contact indépendamment de l’occlusion ambiante.

`python3 tests/pack_report.py` observe les deux modèles et l’accessoire d’Orbite, change la visibilité et les effets puis vérifie la restitution de la scène, le téléchargement et la navigation au clavier. `python3 tests/hdr_stage.py` vérifie les différences d’image à éclairage et cadrage constants.

## Portée des bras et des jambes

Pour une chaîne de deux segments dont le premier pivote librement et dont le second est guidé par une charnière, le solveur calcule la flexion qui rapproche le mieux l’extrémité de sa cible. Il utilise la longueur et la direction des deux segments au repos, même si l’axe du coude ou du genou est oblique. Il applique les limites de flexion et de rotation par itération du fichier. Les autres chaînes gardent le solveur itératif. Une cible hors de portée est signalée dans le diagnostic avec son écart en unités du modèle.

`node --test tests/project/limbs.cjs` vérifie 2 048 poses atteignables avec des axes, longueurs et sens de rotation différents, puis deux chevilles sur 240 images de chaque danseur d’Orbite. Le contrôle indépendant balaie 4 097 angles et affine le minimum de distance dans le domaine autorisé. Le [relevé des appuis](validation/limb-poses.json) conserve les empreintes des modèles et les écarts. Le seuil de réussite vaut 0,0001 unité.

| Modèle | Cibles atteintes parmi les accessibles | Hors de portée | Écart moyen sur 480 cibles | Écart maximal |
|---|---:|---:|---:|---:|
| Vela PMX | 440 / 440 | 40 | 0,00326 | 0,09416 |
| Kilo PMD | 448 / 448 | 32 | 0,00300 | 0,09108 |

Sur ces 960 mesures, l’écart à la meilleure distance permise reste inférieur à 0,000001 unité. Une cible inaccessible peut donc encore produire un défaut visible. La source conserve ses déplacements, ses angles et ses hauteurs de bassin.

## Corriger un appui dans l’atelier VMD

1. Dans **Appuis et correction des pieds**, choisis une proposition ou indique un pied, une image de début et une image de fin. Les bornes sont incluses. L’outil accepte jusqu’à 450 images par opération. Les propositions reposent sur la vitesse et la hauteur locales du contrôleur.
2. Coche **Les deux pieds** pour une pose immobile. **Garder l’angle de la cheville** maintient l’orientation de la première image. **Ajuster le bassin** cherche la plus petite correction verticale permise pour atteindre les pieds. La correction est plafonnée à 0,35 unité MMD sur chaque image.
3. Choisis **Essayer et mesurer**. La courbe donne, pour chaque image, la plus grande distance entre une cheville et son objectif fixé au début de la plage. La ligne pointillée décrit la source. La ligne continue décrit le résultat. Utilise les flèches du curseur puis **Voir la pose** pour examiner un instant. Le bouton **Revenir au brouillon** retire l’essai.
4. Si le relevé indique un appui partiel, examine la première image signalée. Raccourcis la plage, rapproche la racine ou modifie la hauteur du centre. Une commande manuelle qui désactive l’IK interrompt toute l’opération. L’autre choix, **Figer la piste locale**, agit uniquement sur les translations du contrôleur.
5. **Fixer l’appui** crée les clés dans le brouillon. Une seule annulation restaure toutes les pistes. **Télécharger le VMD** et **Enregistrer une copie** utilisent ce brouillon. Un essai encore à l’écran ne s’applique jamais à l’export.

La cible reste fixe dans le repère du modèle, même lorsque son os racine tourne ou avance. Une formation Director qui déplace tout le modèle continue de le faire. L’outil traite les os avant dynamique secondaire et ignore la géométrie des décors. Aux limites, des clés de garde préservent les positions juste avant et juste après l’intervalle. La courbe entrante ou sortante peut être scindée et arrondie selon la précision de sept bits du VMD. Un mouvement brusque de reprise reste possible. Vérifie le pas suivant.

### Retrouver les repères

Dans **Repères d’appui**, nomme la plage et choisis **Marquer la plage**. Le repère mémorise les deux bornes, le pied et les options de correction. Il reste modifiable et supprimable. La touche **Annuler** restaure le dernier changement. Changer les os ou le modèle peut modifier le résultat du geste. Mesure-le à nouveau avant de fixer l’appui.

La copie conserve jusqu’à 128 repères, chacun avec un nom de 48 caractères au maximum. Ils accompagnent le projet et ses archives `.pulsebundle`. Aucun champ privé n’est ajouté au VMD natif. Une copie reprend aussi le calage musical validé de la motion. Si une coupe laisse une partie de la boucle hors de sa durée, l’enregistrement est interrompu avant écriture. `python3 tests/stance_archive.py` vérifie les inscriptions, la restauration avec de nouveaux identifiants, les champs invalides et la relecture à froid.

### Mesures après export

`PULSE_IK_DIR=/tmp node --test tests/project/stance.cjs` écrit six motions de contrôle et le [relevé par motion](validation/stance.json). Les deux modèles d’Orbite suivent chacun trois essais. Le premier immobilise une cheville pendant 61 images, le deuxième immobilise les deux pendant 240 images, le troisième ajoute une translation et une rotation à la racine et corrige 193 images. Le test réimporte les octets et utilise les matrices du lecteur pour suivre la cheville et deux points locaux de semelle. Il effectue 3 934 observations de pose espacées d’un quart d’image VMD.

| Plus grand déplacement après relecture | Images entières | Avec les instants intermédiaires |
|---|---:|---:|
| Cheville | 0,00000144 | 0,000220 |
| Points de semelle | 0,00000149 | 0,004142 |

Les bornes indiquées sont arrondies vers le haut, en unités MMD. Les deux points de contrôle de la semelle servent de repères de rotation. Ils ne mesurent pas la déformation de chaque sommet de la chaussure. Le lecteur nanoem indiqué plus haut a aussi lu les six fichiers jusqu’au dernier octet, sans erreur de format. Le test de l’atelier dans Chromium vérifie la commande IK désactivée à l’image 38, l’essai, l’annulation, le rétablissement des cinq pistes du double appui et l’enregistrement de la copie.

## Séparer la danse et le déplacement

Dans **Atelier de mouvement → Trajectoire et boucle de danse**, choisis le point à suivre. Le centre tient compte de ses parents. La racine seule permet de voir ce qui relève du déplacement global. Le dessin vu du dessus suit les coordonnées X et Z dans le repère du modèle, à partir de la première image. Un carreau a la même taille sur les deux axes. Les flèches du curseur déplacent aussi la pose et la tête de lecture du studio.

- **Exporter le tracé** enregistre un fichier `.pulsetrajectory.json` avec une paire X et Z par image à 30 Hz. L’image finale de l’acteur fait partie du tracé. Une caméra plus longue ne prolonge pas ce fichier.
- **Comparer un tracé** affiche le repère en pointillé. Le nom de l’os et l’image finale doivent correspondre. **Appliquer le tracé** remplace les déplacements relatifs en conservant la position initiale.
- **Danser sur place** stabilise le point suivi. **Refermer le tracé** retire progressivement la dérive horizontale. Les racines IK indépendantes reçoivent le même décalage. L’outil préserve la hauteur, le rythme et la rotation aux images entières. Vérifie les appuis sur le tracé final.
- **Raccorder les poses** rapproche le corps et le visage de la pose initiale sur les 2 à 60 dernières images. **Boucler le tracé et les poses** combine les deux opérations et vérifie aussi la visibilité et les interrupteurs IK à l’avant-dernière et à la dernière image. Corrige les interrupteurs divergents sur la piste **Visibilité et IK** pour activer le raccord complet.

Une opération se retire par **Annuler**. **Enregistrer une copie** inscrit les nouvelles clés dans une motion VMD ordinaire. Le placement Director, les accessoires, la caméra et la partition restent séparés. Une chaîne qui dépend d’un héritage, d’une contrainte IK, d’un morph d’os ou d’un parent externe exige de choisir un autre point. Le contrôle porte sur les poses et les positions de raccord. Il ne garantit pas la continuité des vitesses ni celle de la simulation physique.

### Mesures du tracé

`PULSE_TRAVEL_DIR=/tmp node --test tests/project/trajectory.cjs` produit le [relevé de trajectoire](validation/travel.json), trois tracés et douze VMD pour Vela, Kilo et Aube. Les douze exports ont aussi été relus intégralement par nanoem. Les 2 796 mesures comparent les déplacements à une rotation géométrique autour de l’axe vertical à 120 Hz. Elles incluent la fermeture complète jusqu’au début du fondu, puis une vérification séparée de la pose à chaque extrémité.

| Après export et lecture VMD | Plus grand écart mesuré |
|---|---:|
| Position horizontale aux images entières | 0,00000016 unité MMD |
| Position horizontale entre les images | 0,00120 unité MMD |
| Hauteur | 0,000274 unité MMD |
| Rotation verticale | 0,000074 radian |

Les arrondis proviennent des nombres VMD sur 32 bits et des tangentes sur sept bits. Les glissements entre images dépendent aussi de la vitesse de rotation du parent. Le contrôle dans Chromium (`python3 tests/travel_desk.py`) compare le JSON au brouillon et le VMD téléchargé à la copie relue depuis IndexedDB.
