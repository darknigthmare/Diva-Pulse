# Scènes originales et extension du catalogue

Le vestiaire propose huit décors. Les quatre nouveaux environnements ont une architecture propre, des surfaces courbes, trois niveaux de détail et une réponse acoustique stéréo. Ils utilisent le moteur WebGL 2 du jeu, ses lumières cinéma, son regroupement d’instances et ses limites de ressources.

| Décor | Architecture et direction |
| --- | --- |
| Chrome Foundry | Fonderie, canalisations, cuves et passerelles. Métal sombre, accents chauds et cyan. |
| Prism Cathedral | Voûtes, piliers, rosace et vitraux. Lumière froide et accents ambrés. |
| Luminous Abyss | Récifs courbes, coraux et volumes bioluminescents. Bleu profond et turquoise. |
| Glass Conservatory | Serre cintrée, terrasses, feuillages et suspensions. Vert végétal et laiton. |

Les objets partagent leurs géométries dans le cache du moteur. Les maillages ont des normales, UV et indices propres, avec des versions haute, moyenne et basse. Les groupes d’obstacles peuvent être masqués si la caméra les place devant les interprètes. Les anciens décors gardent leur montage et les identifiants existants. La génération automatique historique conserve ses choix reproductibles ; les nouveaux décors se choisissent explicitement dans le vestiaire ou les pistes de scène.

Les huit [ambiances acoustiques](ACOUSTIQUE.md) utilisent des réponses synthétiques internes. Le réglage « Suivre le décor » choisit la nouvelle salle. L’attaque directe, le transport musical, les jugements et les partitions restent séparés de ces effets.

## Personnages et variantes

| Demande | Résultat et portée |
| --- | --- |
| GUMI / Megpoid | Modèle artistique Mamama **GUMI β V3 Whisper**, avec textures, 111 os et 23 formes d’expression. Usage personnel local. |
| Calne Ca / Karune Shiie / 骸音シーエ | Création de Deino documentée. Aucun modèle MMD complet et sa notice n’ont été obtenus dans les sources examinées. |
| Hagane Miku / 鋼音ミク | Concepts H-Side par Hansi et M-Side par Momopanda documentés. Aucun fichier MMD complet et ses conditions n’ont été obtenus. |

La source GUMI est figée dans [PMXViewer](https://github.com/ZeusAFK/PMXViewer/tree/c4c97c9fa7db8837fca690ac58f15b0656767183/data/model/gumiv3). Le modèle comporte 23 385 sommets et 38 956 triangles. La notice Mamama autorise la modification et interdit explicitement la redistribution, y compris des données modifiées. Les règles du personnage restent celles d’INTERNET Co., Ltd. Les données restent hors du dépôt public et de ses paquets. Une copie d’affichage personnelle a ses tables physiques incompatibles retirées. Géométrie, poids, os, UV et morphs sont conservés ; la physique originale des cheveux et de la jupe est absente.

Le [registre de sources examiné](validation/extension_roster_sources.json) conserve les liens, révisions et limites de recherche. Pour Calne Ca, la [page de création Piapro](https://piapro.jp/t/R5Oc/20090707133651) identifiée était bloquée HTTP 403 depuis cet environnement. Les références Nurse, Crab Form, Ca Calra et 15th Memorial trouvées sont des produits physiques, sans archive MMD correspondante validée. Les identités et variantes Hagane sont décrites dans le [miroir des tags VocaDB](https://github.com/Shiroizu/VocaDB-Tag-Graph/blob/4deeff3bd83c9adc344daae3136362216b882343/pages/hagane-miku.md). Une recherche GitHub sans résultat ne prouve pas l’absence d’un modèle ailleurs. Aucune liste exhaustive de variantes 3D n’est certifiée.

Le catalogue accepte plusieurs fichiers par personnage, chacun dans un sous-dossier avec un `id` unique et le même `character`. Les références supplémentaires sont enregistrées sous `author:<id>`. Le vestiaire affiche les variantes effectivement disponibles, avec leurs notices dans les réglages. Les variantes sont désactivées tant qu’un modèle importé a priorité. Les acteurs MMD du catalogue et les personnages procéduraux utilisent des distributions séparées ; le vestiaire empêche les mélanges incompatibles. Une ancienne archive mixte reste intacte et affiche une explication.

Les archives conservent les références de variantes, même si le catalogue n’est pas installé à destination. Le jeu annonce alors le modèle absent et conserve son emplacement. Les données externes du catalogue ne sont pas ajoutées automatiquement à une sauvegarde de bibliothèque. Le rendu 2D de repli signale le besoin d’un modèle 3D.

## Compétences et technologies

[NextGen Contextual Tech 1.9](../.agents/skills/nextgen-contextual-tech/SKILL.md), figé à `b723ed93b04ca9e2f886c3289be5f98821610591`, sert à vérifier les capacités et les chemins actifs. Les fiches génération procédurale et performances du [registre du projet](GAMEDEV_SKILLS_SELECTION.json) fournissent les règles de déterminisme, de budget et de comparaison. Le moteur reste WebGL 2 direct.

| Technique | Usage et limite |
| --- | --- |
| Instancing GPU | Géométries répétées des nouveaux décors. Comparaison activée/désactivée sur la même image. |
| LOD | Trois versions des maillages courbes, partage du cache et diminution de géométrie vérifiée. |
| Matériaux de décor | Réponses GGX métalliques et diélectriques rugueuses du moteur, transmises au dessin classique et aux lots instanciés. Les trois LOD conservent le même matériau. |
| Occlusion de présentation | Masquage des groupes devant les danseurs. Ce mécanisme reste distinct d’un moteur universel de collision de caméra. |
| Albédo MMD | Textures originales, UV, mipmaps et résolution adaptée au budget existant. |
| Ombres, brume et rayons | Chemins cinéma existants du moteur. Les niveaux de qualité et les options de réduction d’effets restent actifs. |
| Peau | Approximation existante de diffusion enveloppante et transmission limitée, sans certification de SSS volumétrique. |
| Tone mapping filmique | Courbe du moteur et traitement de concert existants. |
| Son spatial | Panoramique, HRTF selon navigateur et convolution des réponses synthétiques. Aucune mesure acoustique matérielle déduite des essais hors ligne. |

Les mesures Chromium/SwiftShader portent sur ce moteur et ce logiciel de rendu. Les compteurs de soumission et les images permettent de vérifier l’activation. Les temps CPU logiciels ne constituent pas une mesure GPU physique. La qualité AAA, le ray tracing matériel et une fidélité 1:1 à des modèles officiels ne sont pas certifiés.

## Vérification et bible

Les nouveaux scénarios sont `tests/stage_worlds.py`, `tests/world_audio.py` et `tests/author_catalogue_browser.py`. Ce dernier utilise deux copies CC0 de Lumi explicitement nommées comme fixtures, sans données tierces obligatoires en CI. Il vérifie le vrai vestiaire, la persistance, l’export/import binaire et le passage à une édition sans catalogue. `tests/author_models.py` permet de vérifier séparément un catalogue personnel réel.

Le [relevé de validation](validation/extension_scenes.json) lie les sources au commit testé, aux deux builds et à la distribution. Il contient les comparaisons instancing aux trois LOD, les contre-épreuves de matériaux, les contrôles d’archives et d’audio, ainsi que les limites de mesure. Le catalogue de sept modèles a un premier relevé complet ; GUMI est également vérifiée dans les quatre nouveaux décors sur le build final.

Le suivi de référence reste [BACKLOG_V37.json](../planning/BACKLOG_V37.json) : **50 Fait, 27 Partiel, 36 À faire et 23 À valider**, sur 136 lignes. Les lignes marquées Fait représentent **36,8 % des critères suivis**, avec leur périmètre historique. Ce pourcentage ne mesure pas la qualité commerciale ou la fidélité visuelle. Les 86 lignes ouvertes ne sont pas clôturées par cette extension.

Ce lot apporte des éléments pour `ART-01`, `ART-02`, `ART-05`, `MMD-11`, `MMD-13`, `MMD-14`, `PUB-05`, `SFX-01`, `SFX-02` et `ANI-11`. Les droits du roster final, les modèles manquants, les contraintes universelles de caméra, Bullet, les tissus, la matrice de périphériques et les autres critères de la bible conservent leurs validations restantes. Les prochaines étapes sont l’obtention des modèles Calne/Hagane autorisés, la validation artistique de leurs variantes et la mesure des scènes sur un GPU physique.
