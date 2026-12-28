# Scène, HUD et retours en jeu

La référence est [Diva Pulse V37 sur main, ea1c815](https://github.com/darknigthmare/Diva-Pulse/commit/ea1c815af3d90c9640e043f7765bce2d3aecc1f5). Le jeu reste autonome. Aucun modèle, son enregistré ni service en ligne supplémentaire n’est requis.

Les valeurs ci-dessous décrivent la qualité fixe. Le [rendu adaptatif](PERFORMANCES_ET_PARCOURS_V37.md) peut alléger le décor quand les images ralentissent. Ce guide complémentaire décrit aussi les nouveaux parcours de jeu et de montage.

## Choisir le rendu

Dans **Réglages → Affichage & accessibilité**, le **Rendu cinéma** est coché par défaut. Les lumières de Director et d’Auto Show restent prioritaires sur la couleur d’appoint du décor.

| Réglage | Comportement |
| --- | --- |
| Rendu cinéma décoché | Éclairage et ordre de dessin historiques pour les quatre scènes intégrées. Les nouveaux retours de jeu et contours des modèles importés restent disponibles. |
| Rythme prioritaire, Économie ou effets réduits | Éclairage classique sans carte d’ombres. Les objets identiques peuvent encore être groupés si la case cinéma reste cochée. Le mode Rythme prioritaire fige le décor pendant la partie. |
| Équilibrée | Calcul des couleurs en lumière linéaire, brume, diffusion sur la peau, courbe filmique et ombres en 512 × 512 avec les projecteurs actifs. |
| Haute | Carte de 1 024 × 1 024 et six échantillons de visibilité par rayon pour rendre les volumes lumineux. |

Les réglages cinéma et mouvement sont persistés après confirmation d’IndexedDB. Les deux écritures sont ordonnées pour conserver les choix effectués coup sur coup. La réduction des mouvements stabilise la caméra et supprime les gerbes d’étincelles, indépendamment de la qualité.

## Huit techniques intégrées

Sept techniques sont dans [stage.js](../src/stage.js), la huitième dans [feedback33.js](../src/feedback33.js). Chaque ligne précise la portée réelle de l’effet.

| Technique | Mise en œuvre et limites |
| --- | --- |
| Albédo | Conversion sRGB des palettes et textures avant éclairage. Le facteur de couleur glTF est déjà linéaire. |
| Instanciation GPU | Les éléments opaques répétés d’un décor partagent la géométrie. WebGL 2 lit leurs matrices et couleurs par instance. Les transparences conservent leur chemin de dessin. |
| Shadow mapping | Les interprètes opaques projettent une ombre directionnelle. La passe de profondeur réutilise la pose et les découpes alpha. Le filtrage compare quatre profondeurs. Une cible incomplète désactive les ombres. |
| Diffusion atmosphérique | Brume de densité variable selon la hauteur et la distance, avec diffusion simple dépendante de la direction du regard. |
| Diffusion sous-cutanée | Approximation de transmission colorée sur les surfaces de peau identifiées du modèle intégré. La profondeur atténue la transmission. Aucun classement automatique des matériaux importés. |
| Rayons lumineux | Les faisceaux s’estompent sur leurs bords. En Haute, la carte d’ombres module la lumière sur les six dernières unités du rayon de vue. |
| Tone mapping filmique | Courbe approchée ACES puis encodage sRGB par fragment. L’alpha reste séparé. Le HUD ne passe pas dans cette courbe. |
| Gerbes de particules | Trajectoires balistiques déterministes sur COOL et aux paliers de combo. Les glissés orientent les étincelles. Au maximum 48 impacts en mémoire et 96 segments par image. |

### Appels de dessin mesurés

Tableau de référence du commit `0d68887`, sans les [détails de concert](CONCERT_V37.md) qui ajoutent quatre appels en qualité Haute.

Les colonnes du décor isolent l’effet de l’instanciation à 480 × 270 avec projecteurs. Les colonnes de scène incluent l’interprète de démonstration et la passe d’ombres éventuelle à 960 × 540. Chromium avec SwiftShader compte les soumissions WebGL. Ces chiffres ne mesurent ni le débit d’images ni la latence audio.

| Décor | Décor seul, avant → après | Scène classique → cinéma Haute | Variation de la scène |
| --- | ---: | ---: | ---: |
| arena | 140 → 10 | 208 → 146 | −29,8 % |
| rooftop | 220 → 10 | 288 → 146 | −49,3 % |
| sakura | 70 → 4 | 138 → 140 | +1,4 % |
| orbital | 172 → 4 | 240 → 140 | −41,7 % |

Sur Sakura, l’économie du décor ne compense pas tous les dessins supplémentaires des ombres. Pour comparer le coût sur une machine donnée, garder la caméra, la partition, le modèle et la résolution constants.

## Repères en partie

- Le [HUD](../src/live-feedback34.js) distingue précision, score avec bonus HOLD, combo et vie. L’alerte « VIE ! » apparaît sous 60 points sur 255. L’indicateur de timing utilise l’écart signé du moteur et la fenêtre du profil actif. Les chaînes automatiques, MISS, WRONG et l’autoplay n’affichent pas de précision de frappe trompeuse.
- **Son à tester** permet d’écouter frappe, maintien, glissé, chaîne et combo. Le maintien ajoute un bruit grave et la chaîne un clic bref aux bonnes frappes. Tous les 25 coups de combo, le son est accéléré de 18 % dans la même voix et le halo devient doré. Le plafond est de 12 voix et 96 tampons. Voir la [provenance](PROVENANCE_SCENE_V37.md).
- Les six leçons de l’[Académie](../src/academy.js) proposent un essai à 75 % sur les secondes 2 à 8 de la partition, soit huit secondes jouées hors décompte. Les indications tiennent compte des touches assignées. Un bilan propose de reprendre ou de jouer à vitesse normale. Seules les leçons complètes peuvent rapporter une médaille. L’export de bibliothèque inclut la progression.
- Les contours PMX/PMD suivent les masques par sommet et les morphs de couleur, d’opacité et de largeur. La projection est plafonnée à cinq pixels CSS. Le rendu exige des triangles opaques avec normales et orientation cohérentes. Les surfaces translucides sont triées séparément et restent sans contour. Les effets MME arbitraires restent hors périmètre.

## Reproduire les contrôles

Depuis la racine avec Node 22 ou supérieur, Python 3.12, Chromium et le [pilote épinglé](../requirements-test.txt), exécuter les commandes suivantes. Le commit de référence doit être présent localement pour la comparaison.

```sh
python3 -m pip install -r requirements-test.txt
python3 build.py
export CHROMIUM_PATH="$(command -v chromium || command -v google-chrome)"
export PULSE_QA_DIR="$(mktemp -d)"
git show ea1c815af3d90c9640e043f7765bce2d3aecc1f5:index.html > "$PULSE_QA_DIR/v37.html"
export PULSE_V37_REFERENCE="$PULSE_QA_DIR/v37.html"
npm run test:browser:scene
```

Sans les deux variables `PULSE_*`, les six suites fonctionnent sans captures ni comparaison historique. Le [serveur de test](../tests/scene_http.py) vérifie le SHA-256 du HTML historique avant de l’utiliser.

| Suivi V37 | Vérification |
| --- | --- |
| PER-01, QA-08 | [Instanciation](../tests/stage_instancing.py) sur 12 variantes avec et sans regroupement. Comparaison des pixels, des soumissions, des allocations et de la restauration de contexte. |
| ART-05, UX-05, QA-08 | [Éclairage](../tests/stage_lighting.py) sur HTTP. Avec la référence, égalité stricte des pixels RGBA et du nombre de dessins en classique, caméra frontale, pose à 2,2 s et 120 BPM. Le mode cinéma modifie volontairement chaque scène. |
| MMD-08, MMD-09, MMD-15 | [Contours](../tests/mmd_contours.py) sur deux octaèdres de diagnostic. Neuf chargements alternés, nettoyage des textures, tampons et objets de sommets, perte du contexte puis rechargement. |
| UX-01, UX-03, UX-05, LIVE34-02 | [HUD](../tests/hud-live.py) sur HTTP, horloge contrôlée et six formats simulés. Avec la référence, comparaison des valeurs à 1,8 s avec deux maintiens. La disposition enrichie diffère de V37. |
| SFX-01, SFX-02, FX-01, FX-02 | [Web Audio](../tests/sfx_preview.py) sur HTTP et [contrats logiques](../tests/v33.test.cjs). Avec la référence, 432 comparaisons bit à bit des frappes et glissés avant mixage, sur six voies, six jugements, trois styles et deux fréquences. |
| GAME-08, GAME-06 | [Académie](../tests/academy_feedback.py) sur HTTP avec repli Canvas, clavier, IndexedDB et lecture d’une archive téléchargée. |

Les scénarios d’instanciation et de contours isolent le moteur par injection de scripts. Les essais navigateur utilisent le rendu logiciel. Le test historique vérifie des états précis, sans extrapolation aux autres instants ni à tous les modèles.

## Suite

Le [suivi V37](../planning/BACKLOG_V37.json) conserve 50 éléments faits sur 136 (36,8 %). Les 86 autres se répartissent en 27 partiels, 36 à faire et 23 à valider. Les huit techniques intégrées couvrent la demande de rendu. Leurs tests ciblés ne ferment pas automatiquement les critères plus larges du classeur.

1. **PER-01, PER-02, QA-03** — mesurer les temps d’image p50, p95 et p99 ainsi que les ruptures audio sur GPU physique et mobile, en commençant par Sakura.
2. **MMD-14, MMD-16, PUB-05** — réunir des modèles autorisés avec licence, textures transparentes et cheveux, puis comparer les contours et la mémoire à un et quatre interprètes.
3. **GAME-08, UX-04, QA-07** — faire jouer les six leçons à de nouveaux joueurs, vérifier la compréhension des conseils, des maintiens et des annonces avec lecteur d’écran.
