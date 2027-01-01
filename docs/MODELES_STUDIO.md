# Modèles du studio V37

Les six personnages intégrés disposent d’une nouvelle géométrie en activant **Réglages → Rendu cinéma**. Leurs identifiants, couleurs, coiffures et accessoires viennent de la distribution V37 du projet. Les quatre costumes restent disponibles. Les modèles importés dans les outils MMD conservent leurs propres fichiers, matériaux et animations.

La refonte remplace les assemblages de primitives du studio par vingt surfaces profilées. Les profils continus dessinent le visage, les orbites, les joues, les membres, les vêtements et les mèches. Chaque main comporte une paume et cinq doigts. Les yeux, paupières et lèvres suivent les pistes d’expression existantes. La peau, les cheveux, le tissu et le métal reçoivent des réponses lumineuses distinctes. Les cheveux utilisent leur direction UV pour orienter le reflet.

Trois niveaux de géométrie partagent les mêmes profils et coordonnées d’animation. L’adaptation réduit le détail à distance ou lorsque le budget graphique est dépassé. La hauteur réelle de la semelle sert au calcul des appuis. Le réglage **Rendu cinéma** désactivé restitue les maillages historiques et leur éclairage.

## Vérification

```sh
python3 build.py
npm run check:code
npm test
node --test tests/project/studio_geometry.cjs
python3 tests/studio_sculpt.py
npm run test:matrix
```

Le parcours navigateur capture les six corps et portraits, les quatre costumes d’un trio et les niveaux de détail. Il contrôle les doigts, les matériaux, les textures locales, les appuis au sol, les expressions et la récupération après une véritable perte du contexte WebGL. Les fichiers `sculpt-*.png` et `sculpt-models.json` sont écrits dans le répertoire choisi par `PULSE_QA_DIR`. Le JSON associe les captures au SHA-256 du document autonome.

Le [relevé de cette refonte](validation/modeles.json) conserve les chiffres par personnage, les trois niveaux de détail et le hash du document capturé.

Les comparaisons V37 existantes vérifient séparément les vingt vues classiques et les trente images du HUD. Le test de géométrie vérifie les normales, le sens des triangles et l’écart entre le crâne et la chevelure.

Cette refonte procédurale conserve les caractéristiques des personnages fournis. Le dépôt ne fournit pas de sculptures de référence haute définition, de scans ni de plans de production permettant de certifier une fidélité géométrique 1:1 ou une qualité de production AAA. La validation visuelle et les mesures sur GPU physiques restent nécessaires.
