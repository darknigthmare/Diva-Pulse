# DIVA PULSE · Bible du jeu

Version documentaire 1.0 · 13 décembre 2026.

> Cette bible consolide le concept et les règles décrits par les sources citées. Une fonction documentée n’est pas une nouvelle validation en jeu. Les pistes ajoutées pour la production sont signalées comme propositions ou critères.

## 1. Identité et promesse

Diva Pulse est un **jeu de rythme autonome** où le joueur choisit ou importe une chanson, joue une partition, améliore sa maîtrise et peut créer sa propre mise en scène. Le dépôt associe **cinq difficultés, partitions éditables, AutoMap, Auto Show, import MMD et Director** pour les clips, la caméra et l’éclairage. Aucun catalogue musical officiel n’est fourni. [S1]

Le cœur du produit relie trois pratiques : **jouer**, **créer une partition**, **réaliser un live**. Le spectacle accompagne la musique sans changer les règles de jugement.

Le contexte retrouvé situe le projet, le 5 octobre 2026, dans une inspiration **Project DIVA**. Le 6 octobre, l’utilisateur accepte l’ajout d’un lecteur MMD pour les personnages, motions, poses, caméra et chorégraphie, puis demande de poursuivre l’ensemble des chantiers. Cette intention est distinguée de la couverture réelle des formats et modèles : une compatibilité demandée n’est pas automatiquement une compatibilité achevée. Une capture historique de l’accueil confirme une direction de sessions originales, cinq difficultés et commandes clavier, manette et tactiles ; elle ne décrit pas à elle seule la version actuelle.

## 2. Piliers

- **Le temps musical fait foi** : précision et résultat suivent les entrées horodatées.
- **Le joueur comprend son résultat** : fenêtres, score, combo, HOLD et aides sont explicitables.
- **La création reste éditable** : générer ne détruit pas les choix manuels.
- **Les chansons et projets restent portables** : bibliothèque, exports et reprise protègent le travail.
- **La scène respecte la lecture du jeu** : caméra, danse et effets restent séparés du jugement.
- **Les limites sont visibles** : support d’un format, d’un modèle ou d’un appareil annoncé seulement après preuve. [S1–S3]

## 3. Boucle de jeu

Choisir une chanson et une difficulté ; ajuster les options et la calibration ; préparer le live ; lire les cibles et entrer les actions au bon instant ; maintenir les notes longues et résoudre les enchaînements ; terminer la prise ; consulter les jugements et le replay ; rejouer ou modifier la partition.

Les cinq difficultés doivent former une progression pédagogique de densité, coordination et complexité. **Critère** : un changement de difficulté conserve l’identité musicale, tout en demandant une compétence supplémentaire clairement identifiable.

La progression repose sur apprentissage, records et création de contenu. Aucun scénario de campagne ou personnage narratif inédit n’est ajouté à cette bible.

## 4. Contrat rythmique

Le document **REGLES_DIVA_PULSE_V1.md** fait autorité pour fenêtres de jugement, barèmes, HOLD, slides, chaînes, accords et replays. Les règles sont celles du projet ; une inspiration de jeu de rythme ne signifie pas une reproduction certifiée de son moteur. [S2]

Les jugements utilisent le transport audio et l’horodatage effectif des entrées. À historiques d’entrées identiques, changer la cadence d’affichage ne doit pas changer le résultat. Les effets ne peuvent ni geler la musique, ni prolonger discrètement une fenêtre, ni déplacer une note.

Une interruption audio entraîne une pause ; le retour du contexte audio n’autorise pas un redémarrage automatique. Une préparation devenue périmée après sortie de l’écran ne doit pas lancer un morceau.

Les modes assistés restent séparés des records normaux. Une prise conserve ses options, sa partition et ses entrées ; un replay utilise ses propres données sans remplacer celles de la bibliothèque. [S1–S3]

## 5. Création : partitions et AutoMap

L’éditeur permet de produire et corriger des partitions. **AutoMap** génère une base reproductible : entrées musicales, paramètres et version doivent permettre de comprendre le résultat ou le résultat complet doit être conservé.

**Critères** : préserver les pistes et notes verrouillées ; rendre la génération annulable selon le contrat d’édition ; traiter silence, morceaux courts et changements de tempo ; signaler un contenu impossible à interpréter plutôt que produire une partition présentée comme validée.

Une partition générée nécessite une écoute et un essai : validité de structure, confort de jeu et pertinence musicale sont trois qualités distinctes.

## 6. Création : Director, Auto Show et MMD

**Director** organise clips, danseurs, caméra et lumière. **Auto Show** propose une mise en scène éditable. Le travail manuel et les clés verrouillées doivent être protégés lors de génération, copie, déplacement, sauvegarde et reprise. [S3]

Les formats Director 19/20 et Auto Show 20 ne sont pas le numéro de l’application. Une évolution de schéma nécessite une migration et un comportement explicite pour les versions inconnues.

Le support MMD se décrit **par fonction et par modèle testé**. L’import d’une fixture technique ne prouve pas une compatibilité universelle PMX, PMD ou VMD. Les ressources d’une scène et les médias associés doivent rester reliés au bon pack après restauration.

## 7. Visuel, son et accessibilité

L’identité est celle d’un live musical : scène, interprètes, éclairage, cibles et retours de performance. **Critère visuel** : les silhouettes de notes et les jauges HOLD restent lisibles sur un fond lumineux et en passage dense.

Le moteur utilise Canvas 2D, WebGL 2 direct et Web Audio. La priorité de performance est l’audio et la précision d’entrée ; une scène trop lourde doit pouvoir réduire son spectacle sans modifier la partition.

Mouvement réduit, réglages d’intensité, volumes et contrôle des effets doivent préserver l’information utile. Les commandes de menu et les frappes musicales ne doivent pas entrer en conflit. La latence acoustique et les contrôleurs physiques demandent des mesures spécifiques ; une simulation de fréquence d’affichage ne les certifie pas. [S3]

## 8. Bibliothèque, archives et récupération

Les médias restent dans la bibliothèque du navigateur. Les exports **.pulsebundle** servent à migrer ou sauvegarder les contenus. Une suppression de stockage peut perdre la bibliothèque si aucune copie n’a été conservée. [S1]

IndexedDB doit valider la transaction complète, pas seulement la requête individuelle. Les références, le droit d’écriture et les brouillons sont contrôlés avant remplacement.

Un ancien brouillon Director est présenté avant toute action qui l’écraserait. Reprise, réassociation, export source et abandon sont des décisions explicites. Une écriture tardive d’un résultat ne doit ni rouvrir l’ancienne partie ni modifier une nouvelle prise.

## 9. État de production et priorités

Le dépôt expose **package.json 37.0.0** et le suivi **V37**, tandis qu’une phrase du README décrit encore une transition V34→V37. Pour une publication, la branche et le SHA réellement examinés priment sur une formule de version ancienne. [S1,S4]

Le suivi V37 comporte **136 points : 69 faits, 38 partiels, 17 à faire, 12 à valider**. Ce sont des statuts de tâches, pas un pourcentage de finition commerciale. Les identifiants **GAME-01, GAME-05, SAV-08 et ARC-04** restent des repères pertinents pour rythme, prises et archives ; les transitions justifiées sont consignées dans le [lot des vingt améliorations](EXECUTION_20_V37.md) et son manifeste, avec les mêmes critères et dépendances.

Ordre de validation proposé : intégrité des prises et replays ; import/export et récupération ; lisibilité en mouvement réduit ; génération reproductible ; corpus MMD documenté ; latence et appareils réels ; parcours complet jouer–éditer–exporter–restaurer.

## 10. Critères d’acceptation

Une chanson doit pouvoir être préparée, jouée, interrompue, reprise explicitement, terminée et rejouée avec des résultats cohérents. Une partition éditée et un live Director doivent survivre à l’export puis à la restauration. Les aides ne doivent pas contaminer les records normaux. Les scènes allégées doivent conserver les informations de gameplay.

Cette contribution est uniquement documentaire et passe par une branche et une PR conformément aux consignes du dépôt. Aucun test de gameplay, modèle MMD ou appareil n’est déclaré nouvellement validé.

## Sources

- [S1 — Présentation et état documentaire](https://github.com/darknigthmare/Diva-Pulse/blob/main/README.md).
- [S2 — Contrat détaillé des règles](https://github.com/darknigthmare/Diva-Pulse/blob/main/docs/REGLES_DIVA_PULSE_V1.md).
- [S3 — Guide de développement et invariants](https://github.com/darknigthmare/Diva-Pulse/blob/main/docs/GUIDE_DEVELOPPEMENT_GAMEDEV.md).
- [S4 — Suivi V37](https://github.com/darknigthmare/Diva-Pulse/blob/main/planning/BACKLOG_V37.json) et [version déclarée](https://github.com/darknigthmare/Diva-Pulse/blob/main/package.json).
- Échanges des 5–6 octobre 2026 : inspiration Project DIVA, lecture MMD, chorégraphie et poursuite des chantiers ; couverture matérielle et compatibilité restent soumises aux preuves du dépôt.

