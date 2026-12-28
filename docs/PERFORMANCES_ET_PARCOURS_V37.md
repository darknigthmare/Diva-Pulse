# Jouer, monter et mesurer une scène V37

Le [guide des concerts](CONCERT_V37.md) détaille les plafonds tactiles, les tournées, la piste de voyelles et le traitement Haute. Les repères ci-dessous complètent le [guide du rendu et des retours](SCENE_ET_RETOURS_V37.md). Les identifiants renvoient au [suivi V37](../planning/BACKLOG_V37.json). Les preuves automatisées couvrent des situations précises. Les validations de terrain restent ouvertes.

Le [protocole de mesure sur appareil](RELEVES_APPAREILS.md) explique les trois budgets, l’export d’une partie et les résultats des quatre modèles sous SwiftShader.

## 1. Fluidité du décor · PER-01, PER-02, QA-08

Dans **Réglages → Affichage & accessibilité**, **Adapter le rendu 3D à la fluidité** est coché par défaut. Avec le rendu cinéma en qualité Équilibrée ou Haute, le jeu réduit la charge du décor en deux étapes. Décocher l’adaptation pour conserver la définition choisie, par exemple pour comparer des captures. Les dimensions du HUD et le temps musical restent indépendants de ce réglage.

| Palier | Définition 3D par rapport au réglage fixe | Carte d’ombres, Équilibrée / Haute | Rayons |
| --- | --- | --- | --- |
| 0 | 100 %, plafond de 1 920 × 1 080 ou 2 560 × 1 440 pixels | 512 / 1 024 | Haute uniquement |
| 1 | 80 % par axe, plafond de 960 × 540 pixels | 256 / 512 | Coupés |
| 2 | 60 % par axe, plafond de 640 × 360 pixels | Libérée | Coupés |

Le plafond porte sur le nombre de pixels et conserve le rapport d’image. Les ombres nécessitent les projecteurs et un interprète. L’aperçu Director conserve sa définition. Le [moteur](../src/stage.js) compte les intervalles au-dessus de 38 ms en partie ou 55 ms dans les menus. Une image plus rapide retire un point de ce compteur. À huit points, la qualité baisse d’un cran. Il faut 90 intervalles consécutifs sous 24 ou 40 ms respectivement pour remonter d’un cran. Les interruptions de plus d’une seconde sont écartées.

Les réglages et le diagnostic JSON donnent les intervalles p50, p95 et p99 des 120 dernières mesures disponibles, le nombre de dessins et la définition effective. Le p95 est le délai sous lequel se situent 95 % des mesures. Ce délai inclut la planification du navigateur.

## 2. Matières et mouvement MMD · MMD-01, MMD-02, MMD-08, MMD-13, PER-05

Les surfaces translucides sont triées par profondeur de leur centre animé, après les surfaces opaques. Le test inverse l’ordre des matériaux et tourne le modèle. Deux surfaces qui se traversent peuvent encore être mal ordonnées. Les contours restent limités aux surfaces opaques.

La physique secondaire tient compte de l’orientation des capsules, notamment sur les mèches. Le [lecteur PMX 2.1](../src/physics-data.js) accepte pour la simulation expérimentale jusqu’à quatre nappes disjointes, épinglées ou ancrées, avec au plus 192 sommets, 384 triangles et 32 corps rigides par modèle. Les positions et normales sont restaurées à la désactivation. L’audit signale les autres corps souples. Bullet complet, ancres de proximité et effets MME arbitraires restent hors périmètre.

## 3. Auto Show et visage · ANI-06, ANI-08, ANI-09, ANI-10, ANI-12

Au premier montage, vérifier les pistes manuelles préservées et ne déverrouiller que les pistes à régénérer. Les fondus conservent la phase du mouvement sortant et suivent les changements de tempo. Le groupe peut décaler ses gestes en couplet et se rejoindre au refrain. Les applaudissements automatiques en rendu cinéma se rejoignent sur les temps.

La bouche de l’interprète choisi suit les clés ou l’enveloppe de niveau sonore. Elle ne reconnaît pas les phonèmes. Les clignements varient avec la section. La réduction des mouvements neutralise les clignements automatiques des avatars intégrés.

## 4. Médailles et titres · GAME-05, GAME-06

Ouvrir **Parcours** sur le morceau ou le bilan de partie. Le bronze demande une partie réussie à 60 % de précision au moins, avec de la vie restante. L’argent demande 800 points par note jouable en moyenne et l’or 950, bonus HOLD inclus. Les titres vont de *Première scène* à *Tout en or* selon les médailles du morceau.

Le [parcours](../src/academy.js) utilise les records confirmés, séparés par partition, signature et profil. Aucun palier supplémentaire après une écriture refusée, un entraînement, un replay, une lecture automatique ou une partie sans échec. Pour transférer le parcours, réimporter la bibliothèque `.pulsebundle` avec les records. Les médailles de l’Académie restent distinctes.

## 5. Édition au clavier · UX-01, UX-02, UX-04, GAME-07, QA-03

Dans **Studio → Édition au clavier**, choisir le temps avant décalage et la touche, puis **Ajouter une note**. La grille s’applique à l’ajout. Un doublon sélectionne la note existante. **Précédente** et **Suivante** parcourent la partition. **Modifier** place le focus sur le temps précis. La zone de statut donne le rang, la voie, le type et le temps après modification.

Espace active le bouton sélectionné. Dans les réglages, Tab quitte une réassignation et une touche déjà attribuée échange les deux voies. Les commandes et les options d’affichage partagent une file d’écriture pour éviter de perdre une modification simultanée.

## Reproduire les contrôles

Depuis la racine, avec Node 22 ou supérieur, Python, Playwright et Chromium configurés comme dans la [CI](../.github/workflows/quality.yml), exécuter les commandes suivantes. Le dernier test est une mesure facultative, sans seuil de réussite lié à la vitesse de la machine.

```sh
python3 build.py
npm run test:live
npm run test:browser:scene
python3 tools/benchmark_scene.py > timings.json
```

- [Budget](../tests/scene_budget.cjs) et [éclairage](../tests/stage_lighting.py) vérifient les ralentissements et la remontée des deux paliers en WebGL.
- [Géométrie PMX](../tests/mmd_materials.cjs) et [rendu isolé](../tests/mmd_materials.py) vérifient transparence, collisions, pas fixes à 30, 60 et 144 Hz simulés, pause et retour arrière.
- [Auto Show](../tests/show_expression.cjs) vérifie les 32 combinaisons de verrous. Le [test HTTP](../tests/show_expression.py) exerce le panneau et compare les pixels des expressions.
- [Progression](../tests/progression.py) et [clavier](../tests/keyboard_studio.py) passent par HTTP, IndexedDB et les fichiers téléchargés. Le navigateur reçoit un WAV silencieux généré en mémoire. La boîte système de sélection de fichier et la manette sont simulées.
- La [mesure isolée](../tools/benchmark_scene.py) utilise SwiftShader à 480 × 270, après 24 images de chauffe, sur 120 intervalles par scène et par mode, sans son ni HUD. Le JSON contient les intervalles bruts et les empreintes des scripts. Pour le protocole de comparaison avec le HTML V37, voir le [guide de scène](SCENE_ET_RETOURS_V37.md).

Les premiers essais matériels à mener sont le p95 en jeu et la latence acoustique sur mobile, la lecture avec NVDA et VoiceOver, la déconnexion d’une manette réelle, puis la comparaison de modèles autorisés avec des cheveux et tissus superposés.
