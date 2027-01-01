# Modèles 3D d’auteurs

L’édition locale **Modèles d’auteurs** utilise des PMX et PMD articulés, avec leurs textures et leurs formes d’expression. Elle conserve les identifiants Miku, Rin, Len, Luka, KAITO et MEIKO du Studio. Le catalogue remplace leur présentation à l’affichage. Les morceaux, partitions, records et modèles importés manuellement gardent leurs propres données.

Le catalogue accepte aussi GUMI, Calne Ca et Hagane Miku, ainsi que plusieurs variantes par personnage, lorsqu’un fichier et sa notice sont réellement disponibles. Les nouveaux acteurs portent une référence stable `author:<id>`. Chaque variante utilise un `id` distinct et le même champ `character` dans son `SOURCE.json`. Le vestiaire présente les variantes disponibles. Ces références survivent à la sauvegarde et à l’import dans une édition sans catalogue, qui signale le modèle absent. Aucun personnage différent ne remplace alors cet emplacement. Voir l’[extension courante](EXTENSION_SCENES_PERSONNAGES.md).

## Sources et portée

| Personnage | Modèle trouvé | Provenance et limites |
| --- | --- | --- |
| Miku | Appearance Miku 1.00 | mamama et Alan Smithee, ANGEL Project et Crypton. La notice accompagne le modèle et renvoie à la PCL. Copie d’affichage avec une section physique invalide retirée. |
| Rin | Sour White | Sour暄. Modèle artistique non commercial, avec jupe blanche. Cette tenue diffère du short classique Project DIVA. |
| Len | YYB v1.00 | YYB. Tenue avec short noir et accents jaunes. Les lunettes optionnelles situées très loin du corps sont exclues uniquement du calcul du cadrage. |
| Luka | Tda Pop Idol | Base Tda indiquée par le nom du modèle. L’auteur de l’adaptation et ses conditions de redistribution ne sont pas établis. Copie locale de validation, avec physique invalide retirée et textures DDS converties en PNG. |
| KAITO | Animasa 1.2 | Modèle MMD avec manteau et écharpe. Les notices MMD et informations de source sont conservées. Redistribution du fichier non confirmée. |
| MEIKO | Animasa 1.1 | Modèle MMD avec ses expressions. Crédits Animasa, conversion BoheboheP et Crypton. Redistribution du fichier non confirmée. |

Ces sources sont des modèles artistiques MMD. Aucun n’est présenté comme un modèle officiel extrait de Project DIVA. La référence visuelle recherchée reste la version classique du jeu. Les variantes, auteurs et conditions disponibles sont affichés dans **Réglages → Modèles 3D et notices des auteurs**. Le pack local contient également `Notices-modeles/SOURCES.json` et les notices. Ce dossier accompagne le jeu extrait. L’installation gérée conserve les notices embarquées dans le jeu, sans ajouter de fichiers à son manifeste fermé.

Les fichiers téléchargés sont conservés dans le workspace personnel, hors du dépôt public. L’édition compilée est destinée à la validation personnelle non commerciale. Les restrictions d’auteur restent applicables. Une diffusion des données 3D exige de vérifier les droits propres à chaque source, en particulier Luka, KAITO et MEIKO. Le dépôt contient le chargeur et les outils de préparation.

Sources consultées et figées : [Appearance Miku](https://github.com/ButzYung/SystemAnimatorOnline/tree/697c5c53168c5949ec802c6de88e9da4c75cc9c2/jThree/model/Appearance%20Miku), [Rin et Len](https://github.com/sleeeppy/ScreenMate/tree/a0bedff5268f5c8371273f175588535229b7639b/models), [KAITO et MEIKO](https://github.com/takahirox/mmd-viewer-js/tree/a53253662ef46a82eb4d0ce220afc34b047888e3/model/default), [Luka](https://github.com/trungpq163/MikuMikuDanceE_v932x64/tree/6890fb7f91d82c245db56e64ce497d249036b03b/UserFile/Model/moyionma/TDA%20Pop%20idol%20Luka). La présence dans un dépôt public ne constitue pas une autorisation de redistribution. Les pages officielles et plusieurs pages d’auteurs étaient inaccessibles depuis cet environnement.

Le cadrage utilise les sommets effectivement référencés par les triangles. Cela évite que les 29 552 sommets inutilisés de Luka réduisent le personnage à l’écran, sans modifier son fichier. Une réflexion additive d’accessoire (`sp/spa1.png`) est absente du dépôt source de Luka et reste signalée par le diagnostic. Sa texture principale est présente. Le moteur conserve ses limites documentées de transparence, de skinning et de dynamique secondaire sans Bullet.

Cette livraison apporte des cas concrets pour MMD-11, MMD-13, MMD-14 et ART-01. Les critères de droits du roster final, de compatibilité universelle, de performances matérielles et de fidélité au modèle officiel restent ouverts. La physique rigide de référence MMD-01 n’est pas validée par ces captures.

## Assemblage hors ligne

Chaque sous-dossier du catalogue contient un seul PMX ou PMD, ses textures, sa notice et `SOURCE.json`. Le manifeste donne l’auteur, la variante, le commit source, les URL, la taille et le SHA-256 de chaque fichier. L’outil refuse les fichiers modifiés, les chemins ambigus, les chemins sortant du dossier et les formats musicaux. Aucun téléchargement ne se produit pendant le jeu.

```sh
python3 build.py --studio-models /chemin/catalogue --output /chemin/nouvelle-edition
python3 tools/pack_desktop.py --studio-models /chemin/catalogue /chemin/nouveau-pack.zip
```

Les dossiers et ZIP de sortie doivent être nouveaux. Les notices originales sont conservées. Les opérations de conversion sont documentées dans les copies locales avec les empreintes des fichiers sources. L’outil explicite `tools/remove_mmd_physics.cjs` produit une nouvelle copie PMX, conserve la géométrie et les expressions et retire la table physique. Il ne modifie pas le fichier original et n’assouplit pas les contrôles du lecteur du jeu.

Un modèle dont la notice interdit la redistribution porte `redistributionProhibited: true`. `pack_desktop.py` refuse alors le catalogue avant de créer un ZIP. Une édition locale de validation peut être construite dans son dossier personnel avec `build.py`. Ce drapeau conserve une restriction connue ; son absence ne constitue pas une autorisation de diffusion.

## Contrôles

```sh
python3 tests/studio_pack.py
node --test tests/project/studio_models.cjs
python3 tests/author_models.py
PULSE_AUTHOR_MODELS=/chemin/catalogue python3 tests/author_models.py
python3 tests/author_ensemble.py
PULSE_AUTHOR_MODELS=/chemin/catalogue python3 tests/author_ensemble.py
```

Le scénario sans catalogue externe utilise le modèle original Lumi du projet. Il vérifie le chargement dans le vrai moteur, les crédits, l’isolation des données de bibliothèque et la protection du JSON embarqué. Avec un catalogue local, il rend chaque personnage à deux instants et relève les sommets, os, expressions, avertissements et captures. `PULSE_QA_DIR` choisit le dossier des résultats. Une capture SwiftShader ne donne pas les performances d’un GPU physique ni une certification de fidélité 1:1.

Le [relevé de cette édition](validation/modeles_auteurs.json) lie le commit testé, les empreintes des sources, les six rendus animés, les duos Miku–Len et Miku–Miku, ainsi que l’empreinte du paquet personnel. Les deux instances Miku possèdent des os, des matrices et une phase propres. Le scénario d’ensemble vérifie aussi la résolution des textures et l’absence de requête externe.
