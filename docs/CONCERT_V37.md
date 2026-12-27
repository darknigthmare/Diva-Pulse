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

Dans l’éditeur de visage, ouvrir **Voyelles minutées**, choisir le début, la fin, la voyelle et l’intensité, puis ajouter l’intervalle. Modifier ou retirer la sélection avant d’enregistrer le brouillon. Une piste peut contenir 10 000 intervalles de 10 ms au moins, sans chevauchement. Le curseur et le décalage sont exprimés en secondes.

Le [lecteur](../src/face-core.js) interpole les transitions entre A, E, I, O et U. Le personnage intégré module largeur et ouverture. Le rendu MMD recherche les morphs correspondants et peut se rabattre sur la seule ouverture de bouche. La protection des pistes VMD s’étend aux groupes et à leurs membres. Les intervalles sont saisis par l’utilisateur, sans détection de paroles.

Les fichiers `.pulseface.json` sans visème restent compatibles avec le schéma 25. Le mode voyelles et les pistes avec intervalles utilisent le schéma 26 de `DIVA-PULSE-FACE`. Les deux versions sont importables ici. Pour un ancien lecteur, garder une copie du fichier 25 avant édition.

Le rendu cinéma d’Auto Show résout les jambes des personnages intégrés après le fondu des gestes. Un pied reste en appui et la chaussure est remise à plat. Cet appui reste local à la formation. La correction ne remplace pas l’animation VMD importée et se désactive en mouvement réduit.

## 3. Éclairage et reflets · ART-05, PER-01, PER-02, QA-08

Sélectionner **Haute**, **Rendu cinéma** et **Détails de concert en qualité Haute**. Désactiver l’adaptation pour une comparaison fixe. Les lumières automatiques varient avec les temps musicaux. Une piste lumière d’Auto Show ou Director est prioritaire. La réduction des mouvements coupe ces lumières mobiles.

Le [traitement WebGL 2](../src/stage-post.js) ajoute quatre dessins. Le premier extrait les sources lumineuses au quart de la définition sur chaque axe. Deux passes les diffusent horizontalement et verticalement. La dernière lisse les bords, calcule une occlusion ambiante à huit échantillons et recherche le reflet des éléments visibles sur les deux sols horizontaux. Le halo utilise la couleur déjà convertie à l’écran. Un objet hors champ ou caché ne peut pas se refléter. Les notes et le HUD ne passent pas dans ces textures.

Les effets réduits, un palier adaptatif dégradé et le mode classique libèrent ces cibles. Au-delà de 3 686 400 pixels ou en cas d’allocation impossible, le jeu conserve son rendu direct. Le diagnostic JSON indique les effets actifs et une estimation des octets des textures d’ombre, de couleur et de profondeur de ces passes. Cette estimation exclut les modèles, le tampon du navigateur et les allocations internes du pilote.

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
