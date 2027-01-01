# DIVA PULSE

Jeu de rythme autonome : cinq difficultés, partitions éditables, AutoMap, Auto Show, import MMD et Director pour monter clips, caméra et éclairage. Aucun catalogue musical officiel n'est fourni.

## Jouer

Lancer `LANCER_WINDOWS.bat` sous Windows ou `LANCER_MAC_LINUX.command` sous macOS/Linux. Python 3 doit être disponible. Autre possibilité : `python3 lancer.py`. Les données de bibliothèque restent dans le navigateur ; exporter un `.pulsebundle` avant migration ou nettoyage du stockage.

Le [guide d’installation](docs/INSTALLATION.md) décrit le lancement hors ligne, l’installation facultative et le retour à une version précédente. Pour construire une distribution locale depuis les sources, exécuter `python3 build.py`, puis `python3 tools/pack_desktop.py ../Diva-Pulse.zip` vers un fichier qui n’existe pas encore. Pour l’édition [Créations](docs/DISTRIBUTION_ARTISTIQUE.md), utiliser `python3 tools/pack_desktop.py --creations ../Diva-Pulse-Creations.zip`. Les guides et leurs relevés sont inclus. L’option `--revision` accepte le SHA complet pour pointer les liens de développement vers cette révision.

Deux parcours guidés complètent les six leçons de l’Académie. [Préparer une prise](docs/PRISES_ET_CALIBRATION.md) explique la calibration par périphérique et la vérification d’une copie locale. Le [guide d’accessibilité](docs/ACCESSIBILITE.md) décrit les commandes clavier et les essais avec Orca.

## Scène et retours en jeu

L’édition locale [Modèles d’auteurs](docs/MODELES_AUTEURS.md) charge des personnages PMX/PMD depuis un catalogue vérifié. Les variantes et conditions d’auteur accompagnent le pack personnel.

L’[extension des scènes et personnages](docs/EXTENSION_SCENES_PERSONNAGES.md) ajoute une fonderie, une cathédrale, un abysse et une serre, avec trois niveaux de détail et leur acoustique. Le catalogue accepte des variantes de personnages. GUMI β V3 Whisper est vérifiée en usage local personnel. Les modèles Calne Ca et Hagane Miku restent à obtenir avec leur provenance et leurs conditions.

Les six [modèles du studio](docs/MODELES_STUDIO.md) ont des visages sculptés, des mains à cinq doigts, des coiffures courbes et des matériaux distincts. Activer **Rendu cinéma** pour les afficher.

Le [rendu Three.js WebGL 2](docs/RENDU_THREE_WEBGL2.md) s’active dans **Réglages → Affichage & accessibilité → Rendu 3D → Cinéma détaillé · Three.js**, avec **Rendu cinéma** et la qualité **Équilibrée** ou **Haute**. Il ajoute des matériaux physiques et un éclairage d’environnement aux modèles existants. Le guide précise les effets MMD conservés et les cas de secours classique.

Dans **Modules → Public et décor de concert**, ouvrir **Comparer les ambiances**. Choisir Lagune, Braise ou Aurore, tourner la caméra et exporter une image sans modifier le morceau. Le [guide de concert](docs/CONCERT_V37.md) détaille les angles, les paliers de qualité et le contrôle de lisibilité.

Dans **Réglages → HUD**, déplacer les repères au doigt, à la souris ou au clavier, puis enregistrer les dispositions portrait et paysage. Le [guide du HUD](docs/HUD_ET_MESURES.md) détaille les comparaisons avec V37, les passages à répéter et l’export CSV. Le [guide du son 3D](docs/ACOUSTIQUE.md) explique comment essayer les huit salles au casque ou sur enceintes.

[Faire parler Lumi](docs/VISAGE_ET_VOIX.md) · Importer [Lumi.zip](examples/lumi/Lumi.zip), puis charger une voix isolée. Choisir le mode chant ou parole, écouter chaque forme de bouche et corriger les repères avant de les enregistrer. L’analyse se fait sur l’appareil.

[Essayer Orbite](examples/orbite/Orbite.zip) · Deux robots originaux, un micro attaché au poignet et une scène PMM. Importer le ZIP depuis les outils MMD sur un morceau de son choix. [Formats pris en charge et limites du lecteur](docs/PROJETS_MMD.md).

[Guide du Studio et des fichiers MMD](docs/STUDIO_MMD_V37.md) · Ajouter un VMD ou VPD au pack actuel, vérifier les voyelles, personnaliser le HUD et les célébrations ou suivre ses XP.

[Guide des concerts V37](docs/CONCERT_V37.md) · Débloquer quatre tournées, éditer les voyelles, essayer les tissus multicouches et régler les reflets en qualité Haute.

Avec **Rendu 3D → Classique V37**, le **Rendu cinéma** ajoute les ombres et la brume dès la qualité Équilibrée. Choisir Haute pour les rayons volumétriques ou décocher l’option pour retrouver l’éclairage classique. Les sons de frappe se testent séparément dans les réglages. L’Académie propose un essai guidé à 75 % avant chaque leçon.

**Parcours** affiche les objectifs et médailles par partition et profil. Dans le Studio, **Édition au clavier** permet d’ajouter et de modifier des notes sans souris.

[Fluidité, MMD, Auto Show, progression et clavier](docs/PERFORMANCES_ET_PARCOURS_V37.md) · [Rendu, HUD, sons et comparaisons V37](docs/SCENE_ET_RETOURS_V37.md) · [Provenance des contenus](docs/PROVENANCE_SCENE_V37.md)

[Fichiers acceptés, versions et récupération](docs/FORMATS_ET_VERSIONS.md) · [Partitions, MIDI et décalages](docs/FORMAT_PARTITIONS.md)

## Version V37

La [PR #2](https://github.com/darknigthmare/Diva-Pulse/pull/2) a intégré les améliorations du rythme, du cycle audio, des sauvegardes et de la fiabilité des prises à `main`.

- La finalisation d’une prise conserve ses options moteur, sa partition, ses entrées et son résultat avant toute attente du stockage. Les modes assistés restent séparés des records normaux.
- Une écriture tardive ne rouvre pas un ancien résultat et ne modifie pas une nouvelle partie. Les records et l’historique sont enregistrés dans un ordre cohérent.
- La lecture d’un replay utilise sa propre partition sans remplacer temporairement les partitions de la bibliothèque.
- Les brouillons Director d’un ancien pack sont présentés avant toute modification susceptible de les écraser. Reprise, réassociation, export source et abandon sont des choix explicites.
- Les versions Director embarquées dans les archives sont contrôlées à l’import, en conservant les formats historiques pris en charge et le schéma de bibliothèque 5.

[Excel courant : 136 points](planning/DIVA_PULSE_MANQUANTS_V37.xlsx) · [JSON](planning/BACKLOG_V37.json) · [CSV](planning/MANQUANTS_V37.csv) · [Guide V37 et preuves](docs/V37_PRISES_RECUPERATION.md)

Le suivi compte **69 points faits (50,7 %), 38 partiels, 17 à faire et 12 à valider**, soit **67 ouverts**. La [révision parallèle de la bible](docs/BIBLE_V37_REVISION_PARALLELE.md) réconcilie 25 critères : 14 terminés dans leur périmètre et 11 étayés mais encore partiels. Le [lot des 20 améliorations](docs/EXECUTION_20_V37.md) ajoute les courbes robustes, les verrous Auto Show, les matériaux MMD PBR, le cadrage de groupe et les mesures GPU. Il distingue 15 propositions terminées, quatre partielles et une bloquée par les modèles authentiques manquants. Dans le lot V37 initial, `SAV-08` et `GAME-05` sont passés de À valider à Partiel ; `ARC-04` est resté Partiel. Les validations sur appareils réels, la latence acoustique, les autres formats, le corpus MMD et la matrice réelle complète des anciennes bibliothèques conservent leurs travaux restants. Les compteurs du classeur ne représentent pas un pourcentage de finition commerciale du jeu.

Les fonctionnalités précédentes restent documentées dans les guides [V36](docs/V36_ARCHIVES_SCENE_CALME.md), [V35](docs/V35_RYTHME_FIABLE.md), [V34](docs/V34_BIBLIOTHEQUE_LIVE.md), [V33](docs/V33_RESSENTI_GAMEPLAY.md) et [V32](docs/V32_BOUCLES_SAUVEGARDES.md). Le [contrat des règles maison](docs/REGLES_DIVA_PULSE_V1.md) reste la référence pour les fenêtres, barèmes, HOLD, chaînes, accords et replays.

## Guides pour la suite du développement

Les [consignes du dépôt](AGENTS.md) et le [guide gamedev adapté à Diva Pulse](docs/GUIDE_DEVELOPPEMENT_GAMEDEV.md) relient huit fiches du catalogue `awesome-gamedev-agent-skills` au moteur web du projet, aux fichiers et aux IDs du suivi. La [sélection est figée à une révision précise](docs/GAMEDEV_SKILLS_SELECTION.json). Elle couvre audio, commandes, feedback, interface, caméra, génération, sauvegardes et performances.

Les critères propres au jeu musical préservent le timing, les pistes manuelles et les données sauvegardées. Les manquants et validations matérielles conservent leurs statuts dans l'Excel courant.

## Développement

[Contrat de sauvegarde, préparation des morceaux et tests de reprise](docs/CONTRATS_DES_SERVICES.md)

Le [contrôle statique](docs/CONTRATS_DES_SERVICES.md#contrôle-des-interfaces-et-du-formatage) utilise deux outils de développement. Après `npm ci --include=dev --ignore-scripts` et la génération du jeu, `npm run check:code` vérifie les scripts et le contrat des extensions. Les commandes de base ci-dessous restent disponibles hors ligne.

```sh
python3 build.py
npm test
python3 tests/launcher_test.py
python3 tools/verify_release.py
```

Les deux HTML autonomes sont générés depuis `src/`, sans CDN. Les formats sauvegardés ne suivent pas le numéro de version de l'application : le Director conserve ses schémas 19/20. Les rapports historiques ne sont pas additionnés aux tests courants. La CI de revue finale est en lecture seule, ne pousse pas vers main et ne fusionne aucune PR. Les résultats à citer doivent correspondre au SHA du build réellement testé.
