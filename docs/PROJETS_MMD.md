# Projets MMD dans Diva Pulse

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

### Courbes, formations et accessoires

Dans Director, glisse les poignées de Bézier ou règle-les avec les flèches. L’aperçu des formations permet d’ajuster le sol et la hauteur. En cas de croisement, sélectionne la clé d’arrivée, repère la paire signalée et demande une séparation des trajectoires. Les détours sont stockés avec cette clé. Une estimation de distance entre centres ne garantit pas l’absence de contact entre tous les sommets des vêtements.

L’atelier permet de modifier le parent d’un accessoire, son décalage, sa rotation, son échelle et sa visibilité. Le modèle parent doit rester dans le pack. La sauvegarde du morceau et l’archive conservent le lien.

Contrôles reproductibles pour DIR-05, DIR-07, DIR-09, DIR-12, MMD-13, ANI-01 à ANI-04 et ART-03.

```sh
python3 build.py
node --test tests/project/paths.cjs tests/project/rig.cjs
python3 tests/director_paths.py
python3 tests/motion_desk.py
```

## Répéter un spectacle

Dans **Auto Show**, déplie **Répétition · déplacements et soliste**. Choisis la phrase puis parcours son entrée avec le curseur. Le plan du dessus place le public en bas. Le cercle blanc repère le soliste. La distance affichée sépare les centres des danseurs visibles à l’instant choisi.

Sur une proposition automatique, change le soliste ou le geste d’un interprète puis enregistre le spectacle. Les pistes ainsi modifiées se verrouillent. Déverrouille-les lors d’une génération ultérieure si tu veux de nouvelles propositions. Les pistes manuelles gardent la priorité. Pour les VMD, utilise Director et l’atelier.

- Les formations générées placent le soliste au centre et réservent des couloirs aux changements de place. Le cadrage automatique tient compte des dimensions de l’écran et des positions, y compris les déplacements sur les arcs en mode calme. L’enveloppe de cadrage correspond à des silhouettes debout de taille usuelle. Une coiffe géante, une translation interne au VMD ou un bras très déployé peut la dépasser.
- La commande **Raccorder les os et le visage au début** remplace les dernières images choisies par un fondu vers la pose initiale. La courbe d’arrivée est subdivisée avec la précision des coordonnées VMD sur 7 bits. Vérifie aussi les changements discrets de visibilité et d’IK. Ils sont conservés tels quels. Une caméra dans un fichier séparé possède sa propre durée. La musique fournit son horloge dans Director.
- Un glisser sur la chronologie ou sur une poignée peut être interrompu avec Échap. Une perte de capture, la sortie de la fenêtre active ou l’arrivée d’un second pointeur annulent le déplacement. Une validation physique au doigt, au stylet et avec un lecteur d’écran reste à mener.

Les scénarios de DIR-05, DIR-12 à DIR-14, ANI-04, ANI-05 et ANI-09 à ANI-12 s’exécutent avec `npm run test:project`. Le test de cadrage projette les enveloppes aux formats 9:21, carré et 21:9 sur trois séquences. Les essais tactiles injectent les événements dans Chromium sur un écran émulé de 390 × 844. Les 32 combinaisons de protections traversent IndexedDB. Le cas avec les cinq pistes protégées vérifie aussi l’archive.

## Articulations, ordre de calcul et contrôle des surfaces

Pour MMD-03 et MMD-04, la pose, les clés VMD et les morphs d’os précèdent le traitement du squelette. Les contraintes fixes conservent la torsion autour de l’axe indiqué. Les limites IK utilisent le repère local orthonormalisé. Un repère nul ou dégénéré est signalé à l’import. En PMD, les genoux reconnus reçoivent une limite de flexion lorsque la chaîne ne fournit aucun intervalle.

L’héritage standard recopie l’écart local de l’os source. Le drapeau PMX 0x80 utilise sa rotation dans le modèle et son déplacement depuis la pose de repos. Les couches ordonnent les opérations, avec priorité aux dépendances. Les os marqués 0x1000 passent après la simulation secondaire. Un parent externe 0x2000 reste signalé et ne pilote pas le modèle. Conventions vérifiées dans [nanoem, axes de l’os](https://github.com/hkrn/nanoem/blob/30acffaa29f5d2eb9e997d69418f2e4b97b5894f/emapp/src/model/Bone.cc) et [Babylon MMD, héritages](https://github.com/noname0310/babylon-mmd/blob/6ee0f5d1e2fd293901b916d618655b64ceddc2db/src/Runtime/appendTransformSolver.ts). Le moteur livré reste autonome.

Le solveur IK rapproche l’extrémité de la cible par rotations successives des articulations. Il retient la meilleure pose admissible rencontrée. Une jambe initialement droite peut se plier du côté autorisé. Une cible hors de portée ou le budget de calcul peuvent laisser une erreur résiduelle. Les diagnostics de scène exposent `ik` (résidu, convergence et nombre de passes) et `nonRigidPalettes`. Le budget atteint au plus 64 passes par chaîne et 4 096 essais de correction par pose. Une absence de convergence n’arrête pas la musique.

### Reproduire le contrôle des torsions

Dans le dossier [torsion](../examples/torsion), associe alternativement **Verriere-SDEF.pmx** et **Verriere-QDEF.pmx** à **Torsion.vmd**. Ces deux sculptures et leur geste de six secondes sont originaux. Leur générateur est [tools/torsion.py](../tools/torsion.py). Chaque surface comprend 888 sommets répartis sur quatre os avec des poids allant de zéro à un. Les deux modèles couvrent les héritages, les axes fixes et la phase après physique.

Le test MMD-05/MMD-06 réutilise le programme de sommets actif de la scène WebGL et lit les positions et normales par retour de transformation. Le contrôle Python indépendant projette les sections dans le plan complexe XZ, interpole les torsions SDEF et calcule la translation axiale QDEF par somme de demi-angles. Il teste la pose au repos, deux torsions opposées, un retour arrière, une échelle non uniforme et une réflexion. L’écart maximal admis est de 0,00002 en unités du modèle ou sur les normales unitaires. Les sommets liés à des transformations non rigides utilisent un mélange de matrices avec correction des normales par cofacteurs. Les os réduits à une dimension peuvent perdre l’information de normale.

```sh
python3 tools/torsion.py
python3 build.py
node --test tests/project/articulation.cjs
python3 tests/twist_gpu.py
```

La comparaison porte sur ces déformations et sur le moteur graphique exécutant les tests. Elle ne certifie pas tous les squelettes ou tous les GPU.
