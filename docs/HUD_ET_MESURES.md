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

## Éditeur de disposition

Dans **Réglages → HUD → Placer mes repères**, choisir paysage ou portrait. Les deux formats se règlent indépendamment de l’orientation actuelle. Pour réorganiser titre, série et statistiques, déplacer un bloc du haut au doigt ou à la souris. Au clavier, le sélectionner avec Tab puis presser les flèches gauche et droite. Les deux boutons fléchés donnent accès aux mêmes opérations sans glisser.

Le sélecteur de jugement place le verdict à gauche, au centre ou à droite. Les maintiens occupent le côté libre. Les très petits écrans utilisent un empilement ou des emplacements réservés, y compris pour le rappel d’entraînement. Les trois tailles de texte s’appliquent aux valeurs. **Score puis précision** inverse ces indicateurs. Pause et touches restent fixes. Les palettes Cuivre et Lagon modifient la forme et les couleurs des panneaux, en conservant les symboles et couleurs des six voies.

**Copier** reprend le format visible pour l’autre orientation. **Appliquer** écrit les deux dispositions dans une même transaction. En cas d’échec, le jeu conserve les dernières valeurs enregistrées. L’aperçu reste modifiable dans la page. **Annuler** recharge les réglages enregistrés et **Rétablir les repères par défaut** réinitialise également l’habillage, la disposition des pouces et les bilans détaillés.

## Lire une prise

Activer le compteur et les bilans dans **Réglages → HUD**. Une fois la partie terminée, ouvrir **Passages et gestes**. Chaque barre donne la proportion de COOL et FINE dans le passage. Les hachures signalent une zone sans note jugée. Sélectionner une barre pour examiner les types de gestes et la répartition des frappes. Le bouton **Tout** revient à l’ensemble de la prise.

- Les limites de quatre secondes environ pour une prise courte aboutissent à huit passages au maximum. Chaque passage est de même durée, avec début inclus et fin exclue. La position retenue est celle de la cible après application du décalage de partition. Les WRONG sans cible sont comptés à l’instant de l’entrée.
- Les proportions de COOL et FINE et le score répondent à deux questions différentes. Le score crédite également les points de SAFE, SAD et de maintien. Le bonus affiché correspond à toute la prise.
- La médiane, l’écart type et la suggestion de calibration reposent sur les frappes de cibles, sans erreur sans cible, note ratée, maillon ni lecture automatique. Les maillons peuvent être validés automatiquement à décalage nul. Une frappe à ±5 ms exactement appartient à la zone centrale. Le 90ᵉ percentile absolu est la plus petite valeur couvrant au moins neuf frappes sur dix.
- Le graphique s’adapte à la largeur et au profil de jugement. Il montre les 500 dernières frappes mesurées au maximum. Les calculs utilisent toute la prise. La zone colorée indique la fenêtre COOL. L’échelle couvre ±100 ms en précision, ±140 ms en standard et ±180 ms en accessible.
- **Répéter ce passage à 75 %** démarre une boucle sans record lorsque la prise et la partition sélectionnée correspondent encore. La lecture automatique, un replay ou un passage vide ne propose pas cette action.
- **Exporter le bilan CSV** conserve les totaux de la prise et de chaque passage, avec leurs lignes par geste. Les temps de début et fin sont en secondes et les erreurs en millisecondes. Les champs non mesurés sont vides. Les erreurs WRONG figurent seulement dans les lignes d’ensemble. Le titre libre, les noms de fichiers et les médias restent hors du CSV.

Les contrôles automatisés sont dans `tests/project/hud.cjs`, `tests/hud_layout.py` et `tests/take_report.py`. Le test de disposition parcourt 6 permutations × 3 placements du jugement × 3 tailles × 2 ordres des valeurs × 6 tailles d’écran. Il vérifie simultanément la pause, les libellés, deux maintiens en cours, les six boutons tactiles et l’indicateur de répétition. Les dimensions viennent d’un navigateur de bureau redimensionné.
