# Repères de jeu et comparaison V37

Le raccourci **HUD** dans les réglages ouvre la présentation du jeu. **Classique** garde les repères latéraux et l’indicateur de décalage. Sélectionner **V37 · HUD, éclats et frappes d’origine** pour retrouver la disposition de `main` à la révision `ea1c815`. Le profil V37 reprend la barre de vie, les marges, le mouvement des huit étincelles, les six boutons tactiles et les indications AVANCE et RETARD d’origine. Un maintien utilise l’attaque d’une frappe et une continuation utilise celle d’un glissé.

Les deux présentations lisent la même prise et conservent les mêmes boutons. Changer de présentation ne duplique ni la capture tactile, ni le moteur de jugement. Les autres choix de l’utilisateur restent indépendants, notamment la réduction de mouvement, les sons de public et la réverbération. Pour comparer à l’original, conserver le son direct, les effets de salle désactivés et le rendu classique. Le plafond de 96 étincelles par image reste actif pour les cas extrêmes.

La disposition d’origine reprend aussi ses contraintes. À 320 px de large, paroles et verdict peuvent se croiser. Le mode **Classique** sépare ces lignes. V37 rétablit les dimensions tactiles d’époque et masque le compteur en direct. Les réglages de la disposition moderne sont conservés au retour.

## Vérification de la référence · GAME-01, UX-03, QA-03

```sh
python3 build.py
git show ea1c815af3d90c9640e043f7765bce2d3aecc1f5:index.html > /tmp/diva-v37.html
export PULSE_V37_REFERENCE=/tmp/diva-v37.html
export PULSE_QA_DIR=/tmp/diva-comparaison
npm run test:matrix
python3 tests/sfx_preview.py
```

Le test refuse un autre HTML de référence. Deux profils Chromium isolés exécutent le jeu avec les mêmes entrées, la même partition, la même horloge et le même rapport de pixels. Le serveur HTTP est local. Le dossier `hud/` contient les empreintes des captures, le nombre de pixels différents, l’écart maximal par composante et des exemples de chaque état.

| Série | Périmètre contrôlé |
| --- | --- |
| 20 vues WebGL | 4 décors × 5 plans, lecture des pixels et nombre d’appels de rendu |
| 30 vues du jeu | Décompte, deux maintiens en avance, frappe en retard, glissé, raté et concert de face. Chaque état en 320 × 568, 390 × 844, 568 × 320, 800 × 520 et 1280 × 720 |
| 864 sons | 4 types × 6 touches × 6 jugements × 3 signatures × 2 fréquences. Comparaison bit à bit des échantillons avant la sortie audio |

Les cinq premiers états de chaque format isolent le HUD et les effets sur fond fixe. Le dernier combine avec la scène WebGL, chorégraphie posée et caméra de face, sans piste de spectacle automatique. Le test arrête les transitions CSS pour comparer les états stabilisés. L’égalité intégrale sur ces cas ne garantit pas l’identité de toutes les images d’une partie, des polices sur un autre système ou de la sortie d’un casque.
