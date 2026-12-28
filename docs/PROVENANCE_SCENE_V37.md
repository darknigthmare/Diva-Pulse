# Provenance des sons et de la scène V37

Le [registre des médias](validation/medias.json) associe les contenus à une source, une attribution, un usage documenté et une empreinte SHA-256. Dans le dépôt, il couvre les 124 fichiers des dossiers `examples`, `icons`, `tests/assets` et `tests/fixtures`, les 30 entrées des ZIP de ces exemples et onze groupes de productions procédurales ou de coefficients. Le fichier inclus dans chaque distribution est limité à son édition et précise l’empreinte du HTML autonome.

## Conditions d’utilisation

| Contenu | Attribution et origine | Portée |
| --- | --- | --- |
| [Troupe originale](DISTRIBUTION_ARTISTIQUE.md) et [Cartes de nuit](CARTES_DE_NUIT.md) | Conçus pour Diva Pulse. Corps, expressions, imprimés, voix instrumentales, partitions et mouvements sont générés à partir des sources du projet. | Inclus dans Studio et Créations. Aucune licence générale de redistribution du dépôt n’a été identifiée. |
| Orbite, Relais, Lumi, Défilé, Verrière | Diva Pulse. Les fiches `ORIGINE.json` indiquent le générateur et les empreintes des fichiers produits. | Les créations identifiées dans ces fiches portent la déclaration [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Elle ne s’étend pas au reste du projet. |
| Propositions sur voix parlée | Deux réseaux entraînés pour Diva Pulse sur [AN4 de Carnegie Mellon](https://github.com/cmusphinx/an4/tree/b567d132f43304e70a2b2eca6077f22255311812). | La [notice et la clause de non-garantie](../src/voice-weights.js) accompagnent les coefficients dans les deux éditions autonomes. Aucun WAV ni texte d’apprentissage n’est distribué. Voir le [protocole](../tools/voice_lab/README.md). |
| Anciens noms et silhouettes | Module hérité de V37, extrait dans `src/studio-roster.js`. | Référence conservée dans Studio. Le module entier est absent du jeu Créations. Le chargement d’une ancienne distribution affiche une substitution locale. |
| Icônes Studio | Deux fichiers fournis avec le dépôt. Auteur individuel et licence générale non documentés. | Référence de travail réservée au projet. Aucune de ces images dans Créations. |
| Icônes Créations | Le [dessin original](../tools/creation_icon.cjs) calcule la lettre, le disque et l’éclat en 192 et 512 pixels. | Utilisation dans le jeu. Le tracé respecte le cercle central des icônes adaptatives. Aucune police ni image importée. |
| Tests, mires, enregistrements de validation | Sources indiquées pour chaque exemple. | Les entrées techniques sont exclues des paquets de jeu. Aucun enregistrement de parole externe utilisé pour les essais n’est fourni dans le jeu. |

Une attribution « Diva Pulse » désigne le crédit ou la production du projet. Elle ne constitue pas une attestation juridique. Le champ `license` signale explicitement les droits non établis. Vérifier ces points avant une diffusion indépendante. La comparaison d’empreintes établit uniquement l’intégrité des fichiers. Les médias ajoutés dans le navigateur ne sont jamais lus par l’outil d’inventaire.

La section `characters` du registre identifie les six interprètes de [Créations](DISTRIBUTION_ARTISTIQUE.md). Chaque fiche relie le modèle, l’albédo, l’armature, la danse, l’animation et le repli 2D à leurs fichiers et empreintes. Le champ `checks` désigne les scénarios fonctionnels. Les noms hérités restent dans une fiche distincte réservée au Studio.

### Vérifier ou ajouter un média

Exécuter `python3 tools/media_inventory.py` à la racine du dépôt. Le vérificateur contrôle les empreintes des ZIP et de leurs membres, la correspondance avec les extraits, le choix des icônes et les sources des générateurs. Il refuse un fichier sans fiche ou une fiche orpheline. Après une modification autorisée, documenter d’abord le contenu dans l’outil et mettre à jour sa fiche d’origine. Relire le diff de `python3 tools/media_inventory.py --write`, puis exécuter `python3 tests/distributions.py`. Sous Node 22, `node tools/creation_icon.cjs --check` recalcule les pixels à partir du dessin. Après un changement du dessin, `--write` régénère uniquement les deux PNG de Créations. `python3 tests/edition.py` compare les octets du raccourci HTML, du cache et des deux icônes livrées.

Pour une création procédurale, l’empreinte porte sur les fichiers qui la génèrent. Les pixels produits dépendent de la caméra, du temps et du matériel. Pour un son rendu, la fréquence d’échantillonnage et les paramètres de génération font aussi partie de la mesure. L’empreinte du build relie la livraison à l’ensemble de son code.

## Créations du lot

Ces ajouts ont été codés pour Diva Pulse avec l’assistance de Codex. Aucun nouvel enregistrement, modèle de personnage, fichier de texture ou jeu de polices n’est livré. Le dépôt ne précise pas de licence générale de redistribution pour ces ajouts.

| Contenu et usage | Source et mode de production |
| --- | --- |
| Sons de frappe, maintien, glissé, chaîne et combo | [feedback33.js](../src/feedback33.js) synthétise des oscillations et du bruit filtré déterministe. Le maintien et la chaîne ajoutent deux timbres au système existant. Les accents utilisent les vitesses ×1,18, ×1,29 et ×1,42. Les confirmations du bilan combinent un balayage et deux composantes inharmoniques. |
| Éclairage, ombres, brume et contours MMD | [stage.js](../src/stage.js) calcule les effets en WebGL 2 sur les quatre décors existants ou les modèles importés. La couleur et la largeur des contours dépendent aussi du matériau du modèle. |
| Étincelles, jauges et aide au jeu | Tracés Canvas dans `src/feedback33.js` et interface HTML/CSS dans `src/template.html`, `src/style.css`, `src/live-feedback34.js`, `src/academy.js` et `src/v5.css`. |
| Octaèdres PMX et PMD | [mmd_contours.py](../tests/mmd_contours.py) construit en mémoire six sommets et huit triangles par modèle, avec une texture TGA blanche d’un pixel. Ces objets servent à tester les contours et les masques. La validation sur des modèles réels autorisés reste ouverte dans MMD-14. |
| Plans et tissu PMX 2.1 | [mmd_materials.cjs](../tests/mmd_materials.cjs) produit en mémoire des triangles, des matériaux colorés et des épingles pour les essais de transparence et de physique. |
| Sol de concert et halo | [stage-post.js](../src/stage-post.js) utilise les couleurs et la profondeur calculées sur place. |
| Nappes superposées | [cloth_layers.cjs](../tests/cloth_layers.cjs) produit les échantillons PMX, épingles et ancres de test sans modèle externe. |
| Silence du Studio | [keyboard_studio.py](../tests/keyboard_studio.py) produit six secondes de zéros en PCM mono 16 bits à 22 050 Hz. |

Les ambiances de public, impacts et applaudissements sont des bruits synthétisés en stéréo dans `feedback33.js`. Les résonances de test de `voice_cues.py` sont générées localement. Les tests de fichiers réutilisent le robot technique V25, le mannequin GLB et une icône du dépôt. Les poses, commandes VMD et tissus sont construits en mémoire dans `mmd_tracks.cjs` et `cloth_motion.cjs`. Aucun nouvel enregistrement externe.

### Empreintes historiques du commit `2c4847e`

Les quatre premières empreintes portent sur les échantillons mono Float32 en ordre petit-boutiste, avant gain et changement de vitesse. Calcul depuis la racine avec Node.js 24.22.3 à 48 kHz, pour le jugement COOL et le style Pulse.

```sh
node - <<'JS'
const {pcm, soundSpec} = require('./src/feedback33.js')
const {createHash} = require('node:crypto')
for (const [type,lane] of [['tap',0],['hold',0],['slide',4],['chain',4]]) {
  const samples = pcm(soundSpec({rating:'COOL',note:{type,lane}}, 'pulse'), 48000)
  console.log(type, createHash('sha256').update(samples).digest('hex'))
}
JS
```

| Objet mesuré | SHA-256 |
| --- | --- |
| `tap` | `0e90ac57dfc49d19df1696b891246479b8e8533ffce0349b12615f5a475c7493` |
| `hold` | `ba764d7981129902964a04ff16556c29252b05311cb953b7a7856d04e5f6c988` |
| `slide` | `7d3973abcab4084c591afd6c380585e2269a73839db3b7f4980a1adf09b69a9c` |
| `chain` | `79cbd920097ca74c556b8e8552d2acff39cd6866ed8dacb65cc11c56cd4aa0db` |
| PMX de test, `bytes(pmx())` | `acca814d336dc6b7024a6cb48bf99704cd52d0ccf336ea3d396571e00dc4b327` |
| PMD de test, `bytes(pmd(False))` | `2521999b277956abbe026581ea72e9cdfe32edecbf5c01f5c9a9067d4f235147` |
| Texture de test `w.tga`, tableau `white` de 21 octets | `9f0cd413b33e5ff8248acf66fce2bfeb13e30edc9ba238b9873827e665b60fe3` |
| Source du rendu, `sha256sum src/stage.js` | `39bb992d734eec5150e390461f35b61f6e730f876b3cef8683c091ee08b98509` |
| Traitement [stage-post.js](../src/stage-post.js) | `5accc30bbfc1cedc7d04cffabade0e3332c68c736de180ba21026f2661c5bf2b` |
| Sons [feedback33.js](../src/feedback33.js) | `5379ca7d3b00176d93997901f5cf84fa75c7d3fe2cb2cd765463cbdc8056854b` |

## Contenus préexistants et droits à vérifier

- **Démos et Académie.** `src/core.js` et `src/academy.js` créditent Diva Pulse pour les trois démos synthétisées et l’instrumental des six leçons. Les [ateliers V5](../examples/v5/LIRE_EN_PREMIER.md) et les [exemples V6](../examples/v6/LIRE_AVANT_IMPORT.md) documentent leurs générateurs. Les auteurs individuels et les conditions de diffusion restent à confirmer.
- **Diagnostics.** Les [exemples d’import](../examples/LIRE_LES_EXEMPLES.md) comprennent une mire FFmpeg, un mannequin GLB et des signaux de contrôle. Les exemples V19 et V21 à V27 couvrent notamment les robots MMD, mouvements, textures et conversions audio. [La notice V19](../examples/v19/LIRE.md) autorise explicitement l’utilisation, la modification et la redistribution de **ses seuls diagnostics** avec le projet. Ne pas étendre cette autorisation aux autres exemples, aux fichiers `tests/assets/minimal.*` ou aux icônes.
- **Personnages et captures.** Les noms et silhouettes du tableau `AVATARS` proviennent de `src/stage.js` sur la référence et résident désormais dans `src/studio-roster.js`. Leur construction géométrique ne confère aucun droit sur les personnages représentés. Vérifier les autorisations avant de diffuser le jeu ou les captures qui les montrent.
- **Imports de l’utilisateur.** Musiques, paroles, vidéos, partitions, modèles, textures et mouvements gardent leurs propres conditions. Avant d’inclure un fichier dans une livraison ou une archive partagée, consigner le titulaire, la source exacte, la version, le SHA-256, la licence ou l’autorisation, les usages permis et les crédits exigés.

Le [manifeste historique](../SHA256SUMS.txt) fournit les 96 empreintes précédentes des exemples, des icônes et des deux fichiers de `tests/assets`. Le guide `examples/LIRE_LES_EXEMPLES.md` a été complété par la section Relais. Le contrôle compare les octets précédents jusqu’à cette section et conserve en plus l’empreinte du guide entier dans le registre courant.
