# Rendu Three.js sur WebGL 2

Le mode **Cinéma détaillé · Three.js** présente les modèles et les décors existants avec des matériaux physiques et un éclairage d’environnement. Le choix du moteur conserve les données des personnages, la partition, les animations et le temps musical. Il n’ajoute aucune nouvelle géométrie de personnage, retopologie ou texture de modèle.

## Activer le mode

Dans **Réglages → Affichage & accessibilité** :

1. Choisir **Rendu 3D → Cinéma détaillé · Three.js**.
2. Cocher **Rendu cinéma**.
3. Choisir **Qualité 3D → Équilibrée** ou **Haute**.
4. Désactiver les effets réduits pour utiliser cet éclairage.

Le réglage est enregistré dans les préférences. **Classique V37** reste le choix par défaut. Le texte de diagnostic des réglages indique le moteur effectivement utilisé et, le cas échéant, la raison du secours. Le choix Three.js peut rester enregistré alors que les conditions d’affichage activent le moteur classique.

En qualité **Économie**, avec **Rendu cinéma** décoché ou avec les effets réduits, le moteur classique assure l’affichage. **Rythme prioritaire** conserve son fonctionnement de scène figée en partie. Three.js exige WebGL 2, comme le moteur 3D natif. L’affichage de secours de l’application reste disponible quand WebGL 2 est absent.

## Éclairage et matériaux

Le backend utilise `MeshPhysicalMaterial` pour les surfaces solides. Les matériaux du studio distinguent peau, cheveux, tissus et métal par leur rugosité, leur réflectivité, le sheen des tissus et l’anisotropie des cheveux au palier détaillé. Les facteurs PBR et les cartes de normales et de métal/rugosité des GLB sont repris lorsqu’ils sont présents.

`RoomEnvironment` produit un environnement procédural, filtré par `PMREMGenerator` pour l’éclairage et les reflets selon la rugosité. Aucun panorama HDR externe n’est téléchargé. La sortie utilise **ACESFilmicToneMapping** et une conversion sRGB. Les textures d’albédo sont traitées en sRGB, les cartes de données de normales et de métal/rugosité en espace non colorimétrique.

Les ombres utilisent **PCFShadowMap** et le même skinning que les surfaces visibles. Leur carte atteint 2 048 pixels en qualité Haute, hors affichage tactile et au palier adaptatif détaillé. Elle utilise 1 024 pixels aux autres paliers où les ombres restent actives. Les ombres sont retirées au palier adaptatif le plus léger, lorsque l’éclairage ou les ombres de scène sont désactivés, et pour les objets dont les indicateurs MMD l’exigent.

Le filtrage anisotrope des textures suit la capacité du navigateur et les budgets de qualité, d’affichage tactile et d’adaptation. Ce filtrage réduit le flou des textures vues en biais. L’anisotropie du matériau des cheveux règle séparément la direction du reflet. Une brume `FogExp2` complète l’éclairage. Les groupes de décor compatibles utilisent de véritables `InstancedMesh`, avec leur matrice, couleur et émission par instance.

## Animation et fichiers MMD

Le backend partage le canvas et le contexte WebGL 2 de `Stage`. Il reçoit les objets déjà animés et les matrices de caméra de la scène, y compris les caméras orthographiques et le roulis. `Stage` conserve l’horloge et la boucle d’animation. Le backend ne crée aucune boucle `requestAnimationFrame` supplémentaire.

Le skinning réutilise le GLSL de [skinning.js](../src/skinning.js) pour **BDEF1, BDEF2, BDEF4, SDEF et QDEF**, avec le traitement affine des transformations contenant une échelle, un cisaillement ou une réflexion. Les palettes sont envoyées au GPU dans des textures flottantes. La déformation par les os est exécutée par les shaders, y compris dans le matériau de profondeur des ombres.

Les positions, normales, UV et matériaux évalués par `Stage` alimentent le rendu. Cela conserve les morphs de sommets, les morphs UV et les expressions déjà pris en charge par l’importeur. Les morphs de couleur diffuse, d’opacité et de teinte de texture s’appliquent aux matériaux physiques. L’exposant spéculaire contribue à leur rugosité. Les canaux de toon et de sphère conservent les limites décrites ci-dessous. Les coordonnées de texture et le sens des faces MMD sont adaptés au rendu Three.js sans modifier les tableaux source. Le squelette, l’IK et la physique des os continuent de relever du lecteur MMD existant.

Three.js r188 ne fournit plus de `MMDLoader` officiel. L’import PMX/PMD/VMD reste celui de Diva Pulse. Les [formats et limites MMD](PROJETS_MMD.md) et les conditions propres aux [modèles d’auteurs](MODELES_AUTEURS.md) restent applicables.

## Limites et secours

- **Toon, sphères et contours MMD** : le mode physique remplace les éclairages toon et les cartes sphériques par son éclairage PBR. Il ne dessine pas les contours extrudés du lecteur natif. Choisir **Classique V37** pour retrouver ces effets.
- **Tissus simulés** : lorsqu’un modèle signale une déformation de tissu active, la scène revient explicitement au moteur natif pour conserver cette déformation. Cela concerne le tissu déformé, sans désactiver systématiquement les modèles dont seuls les os sont animés par la physique.
- **Atmosphère et effets de concert** : `FogExp2` représente une brume. La chaîne Three.js ne reprend pas les rayons volumétriques, l’occlusion ambiante, les reflets de sol et les autres passes du moteur classique. Le comportement des options de post-traitement natif ne constitue pas une promesse de ces effets dans ce mode.
- **Textures et erreurs** : le moteur natif reste actif pendant le décodage des textures nécessaires. Une source manquante ou une erreur de rendu déclenche également un secours explicite. La perte du contexte libère le backend, puis l’application gère sa restauration.
- **Détail des modèles** : la lumière et les matériaux ne remplacent pas un travail sur la silhouette, les UV, le rig ou les textures. Ce mode ne certifie ni une qualité AAA ni une fidélité visuelle 1:1.

Les textures sont recréées depuis les sources conservées par les chargeurs et les canvas des portraits, sans relire les pixels du GPU. Les ressources Three.js inutilisées sont libérées et les textures d’un modèle retiré peuvent être libérées séparément. Les buffers et textures natifs nécessaires au secours peuvent coexister avec leurs équivalents Three.js. Les diagnostics d’octets, d’appels de dessin et de triangles sont des mesures internes du moteur, sans couvrir toute la mémoire du navigateur ou du pilote.

## Provenance et construction hors ligne

La dépendance est figée à **Three.js 0.188.0 / r188**, révision [`ef8cc6431ec0caea30aa9326dcf5d55d83f77391`](https://github.com/mrdoob/three.js/tree/ef8cc6431ec0caea30aa9326dcf5d55d83f77391), sous licence **MIT**. [three-source.json](../vendor/three-source.json) conserve la provenance, l’intégrité npm et l’empreinte du bundle. [THREE-LICENSE.txt](../vendor/THREE-LICENSE.txt) fournit la notice à conserver lors de sa redistribution. Cette licence ne change pas les droits des modèles, textures ou autres fichiers importés.

[three-runtime.js](../vendor/three-runtime.js) est embarqué dans les deux HTML autonomes par `build.py`. L’exécution du jeu ne dépend d’aucun CDN. Avec ce fichier déjà présent, la construction habituelle reste :

```sh
python3 build.py
```

Pour reconstruire aussi la bibliothèque depuis les dépendances figées, installer celles du verrou puis régénérer le bundle :

```sh
npm ci --include=dev --ignore-scripts
node tools/build_three.mjs
python3 build.py
```

L’installation npm nécessite les paquets disponibles localement ou un accès au registre. Le script de bundle vérifie la version et actualise son empreinte. Les tests de contrat du backend se lancent avec `node --test tests/project/three_stage.cjs`. Ils complètent la validation réelle des shaders et des interactions dans un navigateur. Les essais de performance et de compatibilité matérielle restent à qualifier sur les appareils visés.

Les [preuves de cette intégration](validation/three_webgl2.json) relient les sources, les builds et les essais : 44 contrôles du backend, 8 contrôles GLB, 65 contrôles de filtrage, 20 vues classiques et 30 états du HUD identiques à la référence V37. Les sept modèles d’auteurs ont aussi été rendus sur le build personnel d’intégration indiqué dans le rapport. Cette dernière mesure est distincte du build standard final et ne constitue pas un contrôle de fidélité artistique.
