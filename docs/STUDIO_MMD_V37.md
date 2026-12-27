# Studio V37 · animer un pack et personnaliser le concert

Ce guide complète [Concerts V37](CONCERT_V37.md). Le jeu fonctionne hors ligne avec les deux HTML générés. Les modèles et pistes ajoutés restent locaux. Pour retrouver les données du navigateur, relancer le jeu à la même adresse avec le même profil.

## Ajouter une animation sans remplacer le modèle

Le bouton **Tester un modèle en 3D sans enregistrer** affiche une vue limitée à 800 × 450 pixels de calcul. Sa taille à l’écran suit celle de la fenêtre. Le moteur attend la fin de chaque dessin sur le GPU avant d’en envoyer un autre. La scène de jeu conserve sa propre définition.

1. Dans la garde-robe, importer un dossier ou un ZIP avec le PMX ou le PMD et ses textures. Contrôler les chemins, les os reconnus, les images manquantes et l’aperçu.
2. Choisir **Ajouter un VMD ou VPD au pack**. Sélectionner la danse, la caméra ou la pose. L’import ordinaire reconnaît aussi une sélection composée uniquement de ces pistes.
3. Vérifier les correspondances de noms pour chaque modèle et les nombres de clés. Cocher la confirmation puis enregistrer. Un chemin déjà utilisé doit être renommé. Annuler laisse le pack intact.
4. En solo, le premier nouveau fichier de chaque type est prioritaire. La pose VPD fournit l’état initial. Les clés VMD prennent le relais pour les os et morphs animés. Dans Director, choisir la nouvelle danse dans un clip et activer sa caméra si nécessaire. Les clips déjà attribués gardent leurs références.

Le pack entier est limité à 200 fichiers et 180 Mo, avec 80 Mo par fichier et quatre modèles. L’ajout contrôle à nouveau le morceau et la scène avant l’écriture groupée du morceau et des médias dans IndexedDB. Exporter un fichier de bibliothèque avant de changer de navigateur.

| Format | Comportement et limites |
| --- | --- |
| PMX, PMD | Lecture native, matériaux et squelette selon le diagnostic du modèle. Maximum 350 000 sommets, 500 000 triangles et 1 024 os, sous réserve de la capacité graphique. Les noms doivent correspondre. |
| VMD 1 et 2 | En-têtes de modèle sur 10 ou 20 octets, lecture japonaise Shift-JIS, 30 images/s. Os, morphs, caméra, couleur et direction de lumière, visibilité et commandes IK. Les interrupteurs sont relus à chaque recherche temporelle. Désactiver l’IK du modèle reste prioritaire. |
| Caméra, lumière et ombre | Les pistes de scène séparées peuvent coexister. Auto Show et les clés manuelles Director gardent la priorité sur la lumière embarquée. Le mode calme fige cette lumière. Le mode d’ombre 0 coupe la carte, les modes 1 et 2 utilisent le même rendu cinéma. La distance est lue, sans reproduction des deux algorithmes MMD. Roulis et projection orthographique de caméra restent incomplets. |
| VPD | UTF-8, UTF-16 avec marque d’ordre des octets ou Shift-JIS. Commentaires, notation scientifique, blocs Bone et Morph, y compris les groupes reconnus par le modèle. Les données numériques invalides sont refusées. |
| Autres | Les projets PMM, modèles X, effets MME et scripts restent hors périmètre. Aucun moteur Bullet ni reciblage automatique entre squelettes. |

### Tissus et animation

Les nappes expérimentales PMX 2.1 s’appuient sur les poids BDEF1, BDEF2 ou BDEF4. Au maximum quatre nappes disjointes par modèle, 192 sommets et 384 triangles en tout. Une déformation osseuse non inversible conserve la pose animée. Les contacts sommet-face incluent les plis hors voisinage direct. Le balayage teste des sommets contre des triangles, des sphères, des capsules et des boîtes. Les plafonds de 4 096 candidats sommet-face et de 512 balayages limitent le travail. Les contacts d’arêtes et les liaisons de flexion sont détaillés avec les mesures sur le [costume Défilé](PROJETS_MMD.md#défilé-et-mouvements-secondaires). Les rotations rapides et les passages multiples dans le même pas peuvent encore traverser le tissu.

Dans l’éditeur du visage, charger une **voix guide isolée**. Un Worker estime A, E, I, O et U d’après les résonances du signal. L’écoute du guide au curseur aide à vérifier les propositions une à une ou en groupe. Seules les voyelles acceptées entrent dans le brouillon. Relancer l’analyse pour retrouver les propositions après une reprise. Un mix musical conserve le pilotage par enveloppe.

L’[atelier du visage](VISAGE_ET_VOIX.md) ajoute des repères phonétiques importés, les accents, le regard et le choix des morphs. Il conserve les trois formats précédents et sauvegarde les nouvelles fonctions dans le schéma 28. Les fondus Auto Show en rendu cinéma décalent les gestes articulés et la tête sans modifier les clés VMD.

## Réglages et progression

| Accès | Effet |
| --- | --- |
| Affichage et accessibilité | En qualité Haute avec rendu cinéma et détails actifs, le filtre de contours tient compte du contraste. La profondeur de champ suit la cible de la caméra. Le reflet des sols est affiné sur quatre subdivisions dans la profondeur visible. Le HUD reste séparé. |
| Modèle GLB | Facteurs de métal et rugosité, carte embarquée sur le premier canal UV, rugosité en vert et métal en bleu. Le modèle d’éclairage GGX utilise une source directionnelle et une ambiance approchée. Les matériaux MMD gardent leur propre traitement. |
| Diagnostic du rendu | Les textures des modèles et les cibles d’effets ont des compteurs séparés. Le chargement indique l’index de texture, réutilise une image répétée dans le modèle et rend la main par lots de quatre transferts. Le plafond de 384 Mio concerne les textures estimées, y compris les niveaux réduits MMD. La mémoire totale du pilote reste inconnue. |
| Carrière | Pour chaque morceau, difficulté et profil, la meilleure médaille vaut 50, 75 ou 100 XP. Un niveau par tranche de 100 XP. Cinq cadres aux niveaux 1, 2, 4, 7 et 12. Le défi quotidien rapporte 25 XP une fois par jour UTC. Pour transférer l’insigne et les défis, restaurer les réglages avec les records. |
| Ressenti du live | Activer séparément l’ambiance du public et les effets de fête. Les applaudissements respectent le son de victoire. Deux réactions maximum parmi les douze voix, avec priorité aux frappes. Les effets de fête disparaissent en mode calme. Les deux options sont désactivées au départ. |
| Réglages → HUD | Habillages Classique, Crépuscule et Contraste. Commandes classiques, grandes ou réparties par groupes de trois. Activer les commandes tactiles pour les afficher. Le compteur et le bilan par touche sont facultatifs. Une médiane négative indique une avance. Les ratés, chaînes et frappes automatiques en sont exclus. |

## Vérification reproductible

Utiliser Node 22, Python 3.12, les dépendances de `requirements-test.txt` et Chrome ou Chromium avec WebGL 2. La matrice lit le fichier de référence contrôlé par son empreinte dans [scene_http.py](../tests/scene_http.py). La CI récupère ce seul fichier sur la révision indiquée.

```sh
python3 build.py
python3 tools/verify_release.py
npm test
python3 tests/launcher_test.py
export CHROMIUM_PATH="$(command -v chromium || command -v google-chrome)"
export PULSE_QA_DIR="$(mktemp -d)"
git show ea1c815af3d90c9640e043f7765bce2d3aecc1f5:index.html > "$PULSE_QA_DIR/reference.html"
export PULSE_V37_REFERENCE="$PULSE_QA_DIR/reference.html"
npm run test:browser:scene
npm run test:live
npm run test:concert
npm run test:studio
npm run test:matrix
```

| [Suivi V37](../planning/BACKLOG_V37.json) | Preuve recherchée |
| --- | --- |
| MMD-01, MMD-02, MMD-04, MMD-07, MMD-08, MMD-11 à MMD-16, PER-05 | `cloth_motion.cjs` et `cloth_motion.py` contrôlent les contacts et les sommets après déformation dans le shader. `mmd_tracks.cjs`, `stage_files.py` et `mmd_append.py` vérifient les formats, la lecture, les refus et la conservation des références après rechargement. |
| ANI-03, ANI-06 à ANI-10, ANI-12 | `voice_cues.cjs` et `voice_cues.py` utilisent des signaux synthétiques, des transitions de pose et une reprise du brouillon. |
| ART-05, PER-01, PER-02, PER-04 | `stage_files.py` isole les contributions du filtre, de la profondeur et des matériaux, le partage de texture et la libération après erreur. `concert_post.py` vérifie la restauration du contexte. |
| GAME-05 à GAME-07, SFX-01/02, FX-01/02, UX-01 à UX-05 | `career_xp.py`, `crowd_feedback.py` et `hud_custom.py` vérifient archives, profils, mixage, commandes et stabilité des jugements. |
| QA-03, QA-08, PUB-03, PUB-10 | `scene_matrix.py` compare le tampon RGBA 960 × 540 et les appels de dessin sur quatre scènes et cinq prises chacune. Les actions GitHub utilisent Node 24, épinglées par SHA. Le code du jeu est testé avec Node 22. |

L’ancien processus de publication du classeur V29 utilise aussi Node 24. Son lancement est désormais manuel. Modifier son fichier ne déclenche plus de tentative de publication sur `main`.

Ces comparaisons portent sur le rendu classique à des instants fixes. Elles ne couvrent ni toutes les interactions, ni la fidélité universelle des fichiers importés. La simulation de tailles tactiles et le rendu logiciel ne valident pas la latence, les GPU ou la stabilité sur appareils physiques.
