# Importer et restaurer sans perdre son travail

La V37 du jeu lit plusieurs générations de documents. Le numéro de l’application ne remplace jamais celui d’un fichier. Par exemple, une `.pulsebundle` V1 peut transporter une bibliothèque V5, un brouillon visage V26 et une piste d’expressions V28.

Si le jeu signale une version inconnue, garder l’original. Demander à l’auteur un nouvel export dans une version prise en charge. Modifier un numéro à la main peut masquer des données que l’éditeur ne saura pas interpréter.

## Quelle version ouvrir

| Document | Versions lues | Contrôle à l’ouverture |
| --- | --- | --- |
| [Partition](FORMAT_PARTITIONS.md) `DIVA-PULSE` | 1 à 4 ou partition historique sans version | L’enveloppe éventuelle et `chart` sont contrôlés séparément. Sortie V4. |
| Catalogue `DIVA-PULSE-CHART-CATALOG` | 1 | Chaque entrée porte ses partitions. Le rapprochement par titre seul exige confirmation. |
| Replay `DIVA-PULSE-REPLAY` | 1 ou historique sans version | Sa propre partition, l’ordre des entrées et l’horloge facultative `delivery` V1 sont lus avant le choix du morceau. |
| Projet `DIVA-PULSE-DIRECTOR` | 19 et 20 | La phase de boucle implique le schéma 20. Les anciens objets de scène sans version et sans phase restent lisibles. |
| Auto Show dans une scène | 20 | Les clés, les plans et le Director éventuel sont contrôlés avant l’application du spectacle. Le rapport exporté séparément sert au diagnostic. |
| `DIVA-PULSE-FACE` | 25 à 28 | Le document et la piste interne doivent pouvoir représenter les mêmes données. Le fichier ouvre un brouillon local. |
| Brouillon visage | 26 ou historique sans version | La version du brouillon est indépendante de sa piste. Le curseur doit rester dans la durée de la piste. |
| Dynamique secondaire | Réglages 27, brouillon 28 ou objets historiques sans version | Le curseur appartient au morceau propriétaire. Le lien au pack fait partie de la vérification à la reprise. |
| Trajectoire `Diva Pulse / trajectory` | 1 | Coordonnées XZ dans l’espace du modèle à 30 images/s. Une plage d’appui embarquée suit son propre schéma V1. |
| `.pulsepack` avec `DIVA-PULSE-LIBRARY` | 2 à 5 | Contrôle des propriétaires, des liens, des partitions, des pistes de scène, des brouillons et des destinations de records. |
| `.pulsebundle` avec `DIVA-PULSE-BUNDLE` | 1 | Magie `PULSEB25`, manifeste en UTF-8 et médias en blocs de 1 Mio. Les empreintes vérifient l’intégrité du contenu, sans identifier l’auteur. |

Les versions JSON sont des nombres. Les chaînes `"25"` et `"27"`, une valeur nulle ou une version future ne comptent pas comme une absence de version. Les analyses de génération et les rapports techniques annexes conservent leurs métadonnées de provenance. Ces métadonnées ne choisissent pas le lecteur du document.

Une piste V25 peut décrire une ouverture manuelle ou une enveloppe audio. Le schéma 26 ajoute les cinq voyelles. Le 27 prend en charge les premières expressions. Les articulations supplémentaires, associations de morphs, regards et clés d’expression utilisent le 28. Pendant l’édition, ajouter une fonctionnalité met à niveau la copie de travail. À la lecture, le jeu signale une version trop ancienne pour le contenu de la piste. Une voix guide désignée sur un autre appareil est détachée de la piste autonome.

## Unités et repères

| Champ | Sens et bornes |
| --- | --- |
| Partition `time`, `duration`, `approach` | Secondes. Frappe entre 0 et 7 200 s, durée de note entre 0 et 30 s, approche entre 0,08 et 15 s. 50 000 notes au plus. |
| Partition `offset`, `gridOffset` | Secondes, de −30 à +30. L’instant musical d’une note vaut `time + offset`. Le repère de grille guide l’édition. |
| Carte de tempo | Temps en secondes, de 20 à 400 BPM. 4 096 points au plus. Un battement et une seconde sont des unités différentes. |
| Entrées de replay | Secondes sur l’horloge musicale. `time` ordonne les livraisons. Les entrées retardées peuvent également porter `judgedAt` et `settledAt`. Jusqu’à 200 000 entrées. |
| Visage et expressions | Instants en secondes. À l’instant audio `t`, la piste est lue à `t − offset`. Enveloppe à 25 échantillons/s. Visèmes de 10 ms au minimum, sans chevauchement. |
| Scène et Director | Les coupes, fondus et pistes sont en secondes audio. `loopPhaseBeats` est en pulsations. Les champs suffixés `Ms` sont en millisecondes. |
| Mouvement et pose | Le VMD est échantillonné à 30 images/s. Le VPD fixe une pose. Une trajectoire accepte une durée de 1 à 216 000 images. |
| Sauvegarde | `updated` est une date en millisecondes depuis l’époque Unix. Un curseur est une position en secondes dans l’œuvre. |

## Identifiants et sauvegarde

- `songId` désigne le morceau propriétaire. `chartId` et `originalId` s’interprètent dans ce morceau. Un brouillon dont la partition a été retirée peut être repris comme copie. Deux brouillons ne doivent pas viser la même destination.
- L’import d’une partition lui attribue une clé locale. Les identifiants de notes absents sont générés et les doublons sont distingués. Le numéro de touche va de 0 à 5. Il ne sert jamais de clé d’enregistrement.
- Les références aux médias et aux modèles désignent des entrées locales. Une restauration recopie les liens via la table de nouveaux identifiants. Un brouillon Director d’un ancien pack demeure distinct de la scène publiée.
- Une clé de record inclut l’identité du morceau, de la partition et sa signature. Les règles et le profil de jugement distinguent les résultats. Un score associé à une ancienne signature ne se substitue pas au record de la partition actuelle.
- Les bibliothèques acceptent jusqu’à 250 morceaux, 50 partitions par morceau et 1 000 médias. La sauvegarde binaire accepte au plus 16 Mio de manifeste et 1 Gio de médias. Sa vérification lit le manifeste puis les blocs, avant la transaction d’import.

Un message comme `songs[0].scene.faceTrack` localise la piste du premier morceau. Un rejet laisse la sélection et la bibliothèque intactes. Une piste visage valide modifie le brouillon de l’éditeur. Pour l’appliquer au morceau, utiliser **Enregistrer**.

## Formats d’échange

- **CSV**. L’en-tête commence par `time,lane`. Les champs facultatifs suivent dans l’ordre `type,x,y,duration`. La virgule et le point-virgule sont admis, avec le même séparateur dans toutes les lignes. Le point marque les décimales. Une position vide est centrée.
- **MIDI**. Fichiers standard de type 0 ou 1. La carte de tempo convertit les ticks en secondes. Le commentaire facultatif `DIVA-PULSE-CHART` peut assurer un aller-retour exact. Une déclaration de format ou de version inconnue bloque cette lecture. Un commentaire illisible laisse les événements MIDI ordinaires disponibles avec avertissement.
- **DSC**. Le [sous-ensemble documenté](FORMAT_PARTITIONS.md#import-dsc-ftmm) utilise des mots de 32 bits. Le premier mot est opaque et conservé. Le lecteur contrôle les commandes, les cibles et la fin. La référence technique ne définit aucune version exploitable pour le premier mot.
- **GLB**. Conteneur 2 avec description glTF 2.0 et ressources embarquées. Un bloc JSON initial et un bloc binaire uniques sont requis. Une version minimale supérieure, un bloc tronqué ou une extension obligatoire non gérée arrête la préparation.
- **MMD**. PMD 1.0, PMX 2.0 ou 2.1, VMD 1 ou 2, VPD, PMM 1 ou 2 et DirectX X 0302 ou 0303 non compressé. Une animation illisible bloque le lot avant écriture. Le contrôle visuel permet d’exclure explicitement les modèles incompatibles. Les liens EMM servent à choisir des effets locaux. Aucun shader tiers n’est exécuté. Voir les [limites de conversion et d’animation](PROJETS_MMD.md).
- **Repères de parole**. Le lecteur distingue les structures de Rhubarb, PocketSphinx, TextGrid et les tables d’intervalles. Les repères proposés passent par la préécoute du guide, sans remplacement automatique des clés manuelles.

Les médias audio, vidéo et image sont décodés par les capacités du navigateur ou le lecteur local de texture. La validation d’une archive confirme la structure et les liens. Elle ne garantit pas la disponibilité de tous les codecs sur un autre appareil.

## Vérification

```sh
python3 build.py
node --test tests/project/versions.cjs
python3 tests/schema_imports.py
python3 tests/archive_matrix.py
python3 tests/v36_archive_browser.py
python3 tests/v37_recovery_browser.py
```

[Les essais de lecture](../tests/project/versions.cjs) couvrent notamment les mêmes treize documents incompatibles en JSON et en binaire avec une empreinte valide. [Le parcours sur IndexedDB](../tests/schema_imports.py) compte les transactions d’écriture et les validations, puis vérifie la conservation d’un brouillon existant et la réouverture d’un fichier corrigé de même nom.
