# Provenance des sons et de la scène V37

**[PUB-05](../planning/BACKLOG_V37.json) reste à faire.** Cet inventaire couvre les ajouts de rendu et de son sur la base `ea1c815`, ainsi que les exemples consultés. Les empreintes identifient les octets. Elles ne prouvent ni l’identité de l’auteur ni le droit de diffuser un contenu.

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

### Empreintes SHA-256 de référence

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
- **Personnages et captures.** Les noms et silhouettes du tableau `AVATARS` préexistent dans `src/stage.js`. Leur construction géométrique ne confère aucun droit sur les personnages représentés. Vérifier les autorisations avant de diffuser le jeu ou les captures qui les montrent.
- **Imports de l’utilisateur.** Musiques, paroles, vidéos, partitions, modèles, textures et mouvements gardent leurs propres conditions. Avant d’inclure un fichier dans une livraison ou une archive partagée, consigner le titulaire, la source exacte, la version, le SHA-256, la licence ou l’autorisation, les usages permis et les crédits exigés.

Le [manifeste historique](../SHA256SUMS.txt) concorde avec les 92 fichiers de `examples/`, les deux icônes et les deux fichiers de `tests/assets/`. Le contrôle suivant se limite à ces 96 entrées et exclut le code et les HTML reconstruits.

```sh
grep -E '  (examples/|icons/|tests/assets/)' SHA256SUMS.txt | sha256sum --quiet -c -
```
