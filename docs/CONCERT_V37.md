# Tournées et mise en scène de concert

Ce guide complète le [rendu V37](SCENE_ET_RETOURS_V37.md) et les [parcours de jeu](PERFORMANCES_ET_PARCOURS_V37.md). Le [suivi de référence](../planning/BACKLOG_V37.json) conserve ses critères. Les essais sur données synthétiques ou écran tactile simulé ne remplacent pas les validations physiques.

## 1. Superposer des tissus PMX · MMD-01, MMD-02, MMD-13, PER-05

Importer un PMX 2.1, consulter son diagnostic puis activer la physique secondaire. Le lecteur accepte jusqu’à quatre nappes triangulées disjointes par modèle. Chaque sommet suit un seul os BDEF1, avec au plus 16 os par nappe. Les épingles suivent le squelette et les ancres directes suivent le corps rigide associé.

| Limite | Par nappe | Par modèle |
| --- | ---: | ---: |
| Sommets | 96 dans une plage de 1 024 indices | 192 |
| Triangles | 192 | 384 |
| Corps rigides | — | 32 |

Le [solveur](../src/secondary-physics.js) vérifie les contacts sommet-face entre nappes selon leurs groupes et masques, jusqu’à 4 096 candidats par pas. Il tient compte de la longueur et de l’orientation des capsules des mèches contre les boîtes. Les vêtements réagissent aux corps rigides sans leur transmettre de force. Un budget épuisé ou un mouvement très rapide peut laisser traverser une couche. La désactivation rétablit les sommets et normales initiaux.

Les ancres de proximité, cordes, sommets partagés entre nappes, auto-collisions, clusters, déformations multi-os d’un sommet et collisions continues restent à développer. La simulation expérimentale ne revendique pas de parité avec Bullet.

## 2. Synchroniser les lèvres et les appuis · ANI-03, ANI-07, ANI-08

Dans l’[atelier du visage](VISAGE_ET_VOIX.md), ouvrir **Voyelles minutées et consonnes**, choisir le début, la fin, le son et l’intensité, puis ajouter l’intervalle. Modifier ou retirer la sélection avant d’enregistrer le brouillon. Une piste peut contenir 10 000 intervalles de 10 ms au moins, sans chevauchement. Le curseur et le décalage sont exprimés en secondes.

Le [lecteur](../src/face-core.js) interpole les transitions entre dix formes. Le personnage intégré module largeur et ouverture. Le rendu MMD recherche les morphs correspondants et peut se rabattre sur la seule ouverture de bouche. La protection des pistes VMD s’étend aux groupes et à leurs membres. Les quatre schémas de piste de 25 à 28 sont importables. Pour un ancien lecteur, garder une copie du fichier initial avant édition.

Le rendu cinéma d’Auto Show résout les jambes des personnages intégrés après le fondu des gestes. Un pied reste en appui et la chaussure est remise à plat. Cet appui reste local à la formation. La correction ne remplace pas l’animation VMD importée et se désactive en mouvement réduit.

## 3. Éclairage et reflets · ART-05, PER-01, PER-02, QA-08

Sélectionner **Haute**, **Rendu cinéma** et **Détails de concert en qualité Haute**. Désactiver l’adaptation pour une comparaison fixe. Les lumières automatiques varient avec les temps musicaux. Une piste lumière d’Auto Show ou Director est prioritaire. La réduction des mouvements coupe ces lumières mobiles.

Ouvrir **Lumière et reflets du concert** dans les préférences pour activer le HDR, régler le halo de 0 à 200 % ou désactiver séparément l’occlusion ambiante, les ombres de contact et les reflets. Les pistes de lumière du Director, du VMD et les coefficients des effets importés respectent ces choix. Les notes et le HUD restent sur une couche indépendante.

Le [rendu WebGL 2](../src/stage-post.js) conserve la couleur linéaire en RGBA16F jusqu’au dernier dessin. Les fortes luminances diffusent au quart puis au huitième de la définition sur chaque axe, avant la courbe filmique et la conversion sRGB. Ce calcul interne fonctionne sur un écran SDR. Il ne pilote pas le mode HDR de l’écran. Sur une carte d’ombre de 1 024 pixels en HDR, neuf comparaisons de profondeur pondérées lissent les contours. Le biais suit la pente.

| Profil | Halo | Échantillons SSAO / contact | Dessins après la scène | Plafond des cibles hors carte d’ombre |
| --- | --- | ---: | ---: | ---: |
| HDR | Deux échelles | 12 / 9 | 7 | 56 Mio |
| HDR tactile adaptatif | Une échelle | 8 / 5 | 4 | 14 Mio |
| 8 bits | Une échelle, après conversion | Selon le profil | 4 | Selon le profil |
| Halo à 0 % | Aucun | Selon le profil | 1 | Selon le profil |

Les ombres de contact recherchent des obstacles proches le long de la direction d’éclairage. Les reflets des sols s’atténuent selon la pente, la rugosité et la distance au bord. Ces deux calculs dépendent de la profondeur visible. Ils ne peuvent restituer un objet caché ou hors champ.

Si le format flottant, son allocation ou le budget l’exigent, le jeu essaie une cible 8 bits et affiche la cause du repli dans les préférences. En effets réduits, en mode classique, après un changement de palier adaptatif ou au-delà de 3 686 400 pixels, le rendu direct libère ces cibles. Le diagnostic JSON estime les octets des textures d’ombre, de couleur et de profondeur hors modèles, tampon du navigateur et allocations du pilote.

Le [test HDR](../tests/hdr_stage.py) relit les pixels flottants dans le GPU, inverse la lumière sur une image fixe, vérifie les préférences et provoque deux refus de format. Le [test de concert](../tests/concert_post.py) isole les trois effets, vérifie la couverture alpha, le retour au rendu direct et la restauration du contexte.

### Public et placement · ART-02, ART-04, ART-05

Dans **Modules → Public et décor de concert**, choisir une ambiance, le premier rang ou les gradins, les bornes et une graine de 0 à 999 999. **Suivante** avance la graine. **Appliquer au morceau** enregistre ce choix avec la scène. Sélectionner la caméra large pour voir les bras et les bracelets. Ces détails demandent les lumières, le cinéma, les détails de concert et au moins la qualité Équilibrée.

| Ambiance | Palette et décor | Mouvement des bras |
| --- | --- | --- |
| Palette du décor | Couleurs de la scène et disques lumineux | Cadence du morceau |
| Lagune | Turquoise, bleu, disques superposés | Demi-cadence |
| Braise | Or, corail, colonnes d’ampoules | Cadence du morceau |
| Aurore | Lilas, menthe, bornes en losange | Trois quarts de la cadence |

### Choisir le point de vue

1. **Comparer les ambiances** ouvre un repérage silencieux à 120 BPM. Le curseur **Angle de vue** commence à 180° pour montrer l’envers de la scène. Les flèches déplacent la caméra d’un degré. Le curseur **Temps du cycle** permet de comparer plusieurs instants d’un même éclairage.
2. **Suivre le montage de cette ambiance** reprend le cadre associé au temps choisi. **Image PNG** télécharge une vue sans HUD. La fenêtre utilise la troupe intégrée et un contexte graphique indépendant. Elle ne modifie ni l’audio ni les modèles personnels. En mouvements réduits, le curseur d’angle reste utilisable, sans mouvement automatique.
3. **Retour** ou Échap ferme l’essai. **Choisir cette ambiance** modifie le sélecteur. Seul **Appliquer au morceau** enregistre ce choix. Revenir aux couleurs d’origine avec **Palette du décor**.
4. Le menu **Caméra** propose aussi **Tour à 360° · 64 temps**. Le tour suit la grille musicale. Le réglage **Montage automatique** reprend le mouvement de chaque ambiance lorsqu’aucune piste ne fixe le plan. Les pistes de caméra et de lumière écrites dans Director, les mouvements MMD et le montage Auto Show conservent leur priorité respective.

| Ambiance | Horizon | Mouvement sur quatre temps par mesure | Éclairage diffus, minimum à maximum |
| --- | --- | --- | --- |
| Lagune | Lune, îles et reflets | Travelling latéral sur 8 mesures | 0,32 à 0,96 |
| Braise | Soleil et façades découpées | Plans bas avec pauses sur 4 mesures | 0,15 à 0,98 |
| Aurore | Crêtes et rideaux lumineux | Mouvement de grue sur 12 mesures | 0,25 à 0,94 |

Le [panorama](../src/stage-horizon.js) utilise un triangle, sans image externe. Le rendu haute dynamique applique la courbe filmique à la composition finale. Le mode 8 bits applique la même courbe avant l’affichage. Le premier palier d’économie retire l’horizon sans déplacer le cadrage. La panne du programme graphique facultatif laisse les acteurs et le HUD actifs.

Les bracelets se rallument sur les temps de la grille, même si le tempo change. Une vague parcourt les gradins en quatre temps. Les COOL et FINE renforcent la réaction pendant 1,3 seconde. Le calcul relit au plus 32 jugements sans les modifier. La réduction des mouvements fixe le décor, les bras et les lumières. Le premier palier de performance ne garde que le premier rang. Le deuxième rend la scène simplifiée. Le mode classique rétablit les couleurs et les silhouettes V37.

Le [placement](../src/concert-house.js) réserve la piste centrale, les arbres, les enceintes, les bornes et chaque siège. Les portiques d’Arène sont derrière le mur du fond. Les obstacles ajoutés se masquent quand ils sont hors champ, très près de la caméra ou sur la ligne de vue du buste. Cette protection repose sur des volumes simples. Un mouvement externe qui sort largement du volume du rig peut traverser le décor. Le décor ne modifie ni la trajectoire du VMD ni la surface du HUD.

Les [tests de géométrie](../tests/project/audience.cjs) couvrent 512 placements sur les quatre scènes. Le [test navigateur](../tests/house.py) compare cinq angles par ambiance, les bracelets, les paliers, le mode calme, le retour arrière, le rechargement et l’export.

Les [volumes de scène](../src/stage-layout.js) protègent la ligne de vue entre la caméra et les interprètes. Une enceinte, ses haut-parleurs et ses détails se retirent ensemble. Le contrôle utilise une marge pour le buste et la tête. Une main tendue ou une longue mèche peut dépasser de cette zone. L’aperçu à 360° aide à vérifier les costumes volumineux.

### Mesurer un tour complet

Le [test du tour de scène](../tests/venue_orbit.py) capture la scène puis la même image sans décor, sur fond transparent. Les deux passes conservent caméra, lumière et ombres des interprètes. Le test relève la part de pixels opaques de Soléa où au moins un canal de couleur varie de plus de 24 niveaux sur 255. Le seuil de rejet est de 1 % sur une vue. Cette mesure inclut les écarts de lissage et de transparence.

Le test superpose ensuite les six véritables cibles du jeu à l’image de la scène. Il mesure le rapport des luminances aux centiles 94 et 25 dans chaque symbole, avec puis sans fond renforcé. La partition et le résultat restent inchangés. Pour la scène d’Arène le budget testé est de 7 groupes d’instances au plus, moins de 360 appels de dessin et moins de 140 000 triangles par vue avec un interprète. Ces limites de soumission ne donnent pas la cadence d’un GPU mobile.

La CI avance par pas de 15°. Pour tester chaque degré, exécuter `PULSE_VENUE_DEGREES=1 PULSE_QA_DIR=/tmp/mesures python3 tests/venue_orbit.py` puis `python3 tools/venue_summary.py /tmp/mesures/venue-orbit.json`. Le [contrôle des lumières](../tests/venue_lighting.py) vérifie séparément le rechargement du GPU, les appuis du trio, le HDR, les changements de qualité et les pistes d’Orbite.

La caméra PMM et les pistes d’éclairage créées dans le studio restent prioritaires dans les trois ambiances. Le décor ne doit ni recolorer la lumière choisie ni déplacer le cadre programmé.

Le [relevé complet](validation/distribution.json) porte sur le build `b69de77`, dans Chromium 156 sous Linux avec SwiftShader. Soléa joue dans Arène, graine 49, sur une surface de 480 × 270 dans une fenêtre de 640 × 360. Chaque ambiance a été testée de 0 à 359°, par pas d’un degré, soit 1 080 vues et 12 960 mesures de cible.

| Ambiance | Vue la plus touchée | Pixels différents / opaques | Part | Minimum avec fond renforcé | Minimum sans |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lagune | 309° | 22 / 4 033 | 0,55 % | 9,41:1 | 1,46:1 |
| Braise | 58° | 16 / 3 727 | 0,43 % | 9,41:1 | 1,50:1 |
| Aurore | 309° | 20 / 4 033 | 0,50 % | 9,41:1 | 1,32:1 |

Le fond renforcé est actif par défaut dans le HUD personnalisable. Le HUD de référence garde le rendu d’origine. Les minimums mesurés sans renfort peuvent rendre certains symboles difficiles à lire. Le test ne mesure ni la perception humaine ni les combinaisons de costumes, de cadrages et d’éclairages importés. Les maxima relevés sur les trois tours sont de 6 groupes d’instances, 271 appels et 118 353 triangles.

## 4. Débloquer les tournées · GAME-05, GAME-06

Dans la bibliothèque, choisir **Carrière · Tournées** ou ouvrir **Parcours → Carrière · Missions et tournées**. Une mission incomplète propose une partition à travailler lorsqu’elle existe.

| Tournée | Condition | Programme |
| --- | --- | --- |
| Découverte | Réussir un premier live | Jusqu’à trois morceaux, en privilégiant les partitions inédites |
| Double affiche | Gagner au moins l’argent sur deux morceaux distincts | Deux partitions primées |
| Rappel | Gagner l’or sur trois morceaux distincts | Le niveau le plus élevé disponible sur chacun |
| Ascension | Réussir les cinq difficultés | Cinq manches de EASY à EX EXTREME |

Les déblocages se déduisent des records sauvegardés du profil. Les démos de même identifiant et les fichiers audio de même empreinte ne comptent qu’une fois. Importer les records du `.pulsebundle` pour retrouver les déblocages. Le compteur de manches reste local à la tournée en cours. **Morceau suivant** n’avance qu’après le démarrage effectif. Revoir une prise ne valide pas une manche supplémentaire.

## 5. Lire le combo et le résultat · FX-01, SFX-01, SFX-02, UX-03

Dans le HUD, le trait sous le combo indique la progression par tranches de 25. Les paliers 25, 50 et 100 modifient l’accent sonore. La gerbe respecte toujours le plafond de 96 segments par image. Au bilan, chaque barre indique la part du jugement dans la prise. Le rang apparaît sans animation en mouvement réduit.

Dans **Réglages → Ressenti du live**, choisir un son puis l’écouter. Les trois confirmations synthétiques de réussite, record et full combo utilisent une seule voix. Le full combo a priorité sur le record. Le son de victoire peut être coupé séparément. Le mode muet, le volume nul et les sessions non classées empêchent son déclenchement en partie.

## 6. Limiter le coût sur mobile · PER-01, PER-02, GAME-04, QA-03

Avec le rendu adaptatif actif et un pointeur principal peu précis, le décor en jeu vise au plus environ 30 mises à jour par seconde. La logique de jugement, le traitement des entrées et le HUD restent appelés à chaque image du navigateur. La définition 3D est plafonnée à un rapport de pixels de 1,5 et à 921 600, 331 776 ou 147 456 pixels selon le palier. La carte d’ombres utilise 512, 256 ou zéro pixel par axe.

Le diagnostic JSON inclut la fréquence audio et les estimations de délai de base et de sortie fournies par le navigateur, en ms, lorsqu’elles existent. L’absence de contexte donne `audio: null`. Les mesures acoustiques, la consommation électrique et la chauffe doivent encore être relevées sur appareils physiques.

## Reproduire les contrôles

Avec l’environnement de la [CI](../.github/workflows/quality.yml), utiliser les commandes suivantes depuis la racine.

```sh
python3 build.py
npm run test:concert
npm run test:live
npm run test:browser:scene
```

- [Nappes](../tests/cloth_layers.cjs) et [tampons WebGL](../tests/cloth_layers.py) sur un modèle PMX construit en mémoire et des scripts injectés.
- [Voyelles et cinématique inverse](../tests/visemes.cjs) et [édition HTTP](../tests/visemes.py) avec rechargement, JSON, sauvegarde et comparaison des cinq bouches au même instant.
- [Tournées](../tests/career.py) avec rejouabilité, annulation, double activation, profil et transfert dans un nouveau contexte.
- [Budgets et résultats](../tests/concert.cjs), [Web Audio](../tests/concert_feedback.py), [effets isolés et restauration WebGL](../tests/concert_post.py) et [cadence tactile simulée](../tests/concert_mobile.py). Le dernier test mesure les demandes de dessin en remplaçant le dessin 3D pendant le comptage. Le rendu des trois paliers est vérifié séparément.

## Écoute au casque et en stéréo

Le [guide acoustique](ACOUSTIQUE.md) décrit les quatre salles, le positionnement des frappes et du public, le test au casque et les mesures reproductibles du trajet audio.
