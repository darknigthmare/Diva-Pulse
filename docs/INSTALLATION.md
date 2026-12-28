# Jouer à Diva Pulse

Extraire le ZIP dans un **nouveau dossier**. Il contient le jeu autonome, un lanceur local, des guides et les exemples MMD originaux. Les données de la bibliothèque ne sont jamais intégrées au ZIP de distribution.

## Deux éditions

- **Studio** réunit les silhouettes historiques de V37 et les six créations de Diva Pulse. Son icône comporte deux barres obliques.
- **Créations** se reconnaît au D turquoise avec un disque rose. Cette édition utilise exclusivement Soléa, Onde, Corail, Ambra, Prisme et Silex pour les personnages intégrés. Un ancien emplacement reçoit une interprétation locale signalée dans **Modules**. Les identifiants de la troupe sont conservés dans la bibliothèque jusqu’à la sélection explicite d’un autre personnage. Les modèles personnels restent disponibles.

Les deux éditions utilisent les mêmes formats et les mêmes règles de jeu. Pour conserver la bibliothèque lors d’un changement, utiliser la même adresse locale dans le même profil. Vérifier la version du cache hors ligne avant de couper le réseau.

## Choisir son mode de lancement

- **Portable**. Utiliser `LANCER_WINDOWS.bat` ou `LANCER_MAC_LINUX.command`. Sur macOS et Linux, `python3 lancer.py` donne le même résultat. Le lanceur utilise Python 3 et écoute uniquement sur `http://127.0.0.1:8765/`. Garder sa fenêtre ouverte. Ctrl+C l’arrête.
- **Sans Python**. Ouvrir `DIVA_PULSE_JOUER.html` dans un navigateur moderne. Le jeu reste autonome. Les règles de stockage des fichiers locaux changent selon le navigateur et le chemin. Préférer le lanceur pour une bibliothèque durable et le mode installé.
- **Installation locale facultative**. Depuis le dossier extrait, exécuter `python3 installer.py installer` avec Python 3.9 ou plus récent. Sous Windows, remplacer `python3` par `py -3`. Le dossier par défaut est **Diva-Pulse local** dans le répertoire personnel. L’option `--dossier "chemin"` permet de choisir un autre dossier vide. Aucune élévation de privilèges n’est demandée.
- **Application du navigateur**. Démarrer le lanceur, puis dans les réglages choisir **Préparer le mode hors ligne**. Attendre la confirmation des 5 fichiers. Utiliser **Installer sur cet appareil** si le navigateur le propose, ou son menu d’installation. L’installation dans le navigateur et celle du dossier local sont indépendantes.

La bibliothèque, les replays et les brouillons sont associés au protocole, au nom d’hôte, au port et au profil du navigateur. Garder la même adresse et le même profil. Passer de `127.0.0.1` à `localhost` ouvre un autre stockage. Exporter une copie **.pulsebundle** hors du dossier du jeu avant de changer d’appareil ou de retirer une installation.

## Vérifier, mettre à jour et revenir en arrière

1. Depuis les réglages du jeu, exporter la bibliothèque et conserver le fichier dans un dossier personnel. La vérification du cache ne sauvegarde aucun média.
2. Fermer les onglets du jeu, sa fenêtre installée et l’ancien lanceur. Extraire le nouveau ZIP dans un autre dossier. Utiliser `python3 installer.py installer` avec la même destination. Les fichiers d’une version sont vérifiés avant de l’activer. Pour un usage portable, lancer la nouvelle copie à la même adresse.
3. Depuis la copie installée, `python3 installer.py verifier` relit les fichiers et leurs empreintes. `python3 installer.py precedente` réactive la livraison précédente si elle est encore présente. Relancer le jeu à la même adresse. Un changement de version n’annule pas une modification de bibliothèque.
4. Si le cache hors ligne est actif, démarrer le lanceur de la version choisie puis utiliser **Rechercher une mise à jour**. Une nouvelle livraison vérifiée attend la fermeture de toutes les fenêtres de l’ancienne. Fermer puis rouvrir le jeu pour l’utiliser. Aucune mise à jour ne recharge une partie en cours.
5. Pour contrôler le cache, utiliser **Contrôler les fichiers**. **Réparer le cache** retélécharge seulement les fichiers publics absents ou différents. En cas de conflit, remettre en ligne le dossier complet de la bonne version puis relancer la vérification.

Le cache stocke les documents d’accueil, le manifeste et les deux icônes. Les fichiers musicaux, modèles, replays et exports appartiennent à la bibliothèque ou à l’utilisateur. Le navigateur peut évincer le cache ou les données du site. Une copie exportée et conservée séparément reste nécessaire.

## Retrait

Fermer le jeu et le lanceur. Depuis le dossier installé ou depuis la distribution, lancer `python3 installer.py retirer` avec la destination utilisée lors de l’installation. L’outil vérifie les empreintes des fichiers gérés et refuse un dossier inconnu ou modifié. Les fichiers personnels et exports ajoutés dans le dossier ne figurent pas dans la liste des fichiers à retirer. Il ne supprime aucune donnée du navigateur.

Pour retirer uniquement la fenêtre installée par le navigateur, utiliser son menu de gestion des applications et conserver les données du site si ce choix existe. Un effacement manuel des données du site peut supprimer toute la bibliothèque.

Lors de la première mise à jour depuis un ancien paquet, le gestionnaire local est actualisé pour reconnaître le nouveau jeu de fichiers. Si l’opération est interrompue, relancer la commande depuis le paquet extrait. La version active reste vérifiable. Les fichiers personnels, même dans le dossier du jeu, sont conservés lors du retrait.

## Intégrité et limites

Le manifeste `DISTRIBUTION.json` fournit les empreintes SHA-256 de chaque fichier. Vérifier également l’empreinte du ZIP publiée avec la livraison. Ces empreintes permettent de détecter une altération ou une copie incomplète. Les scripts sont fournis sans signature de code Windows ni notarisation Apple. Leur exécution et l’intégration PWA doivent être qualifiées séparément sur chaque plateforme.

Le parcours d’installation, de retour à la version précédente et de retrait est testé avec Python sur Linux. L’installation PWA est testée dans un profil Chromium temporaire sur Linux. Les tests de fenêtre et d’orientation ne valident pas une installation physique Android, iOS ou une latence de périphérique.

Le paquet utilise la version 3 du manifeste. L’installateur accepte aussi les versions 1 et 2, chacune avec sa propre liste de fichiers. Ce numéro décrit le ZIP. Il ne modifie ni la version du jeu, ni les formats de sauvegarde. Les [mesures de cadence](RELEVES_APPAREILS.md), les [fiches des interprètes](validation/medias.json), les guides et leurs relevés sont consultables après extraction sans connexion. Les renvois vers le code, les outils de développement et les exemples historiques ouvrent le dépôt en ligne.

## Exemples et guides

Le [duo Relais](../examples/relais/Relais.zip) fonctionne aussi depuis **Essayer le duo**. Les guides [Distribution artistique](DISTRIBUTION_ARTISTIQUE.md), [Cartes de nuit](CARTES_DE_NUIT.md), [Accessibilité](ACCESSIBILITE.md) et [Provenance](PROVENANCE_SCENE_V37.md) détaillent le contenu livré. Le [registre des médias](validation/medias.json) identifie le fichier HTML et les exemples propres à cette édition.

Importer [Orbite](../examples/orbite/Orbite.zip) dans l’atelier MMD pour essayer deux robots et un micro attaché au poignet. Les packs [Défilé](../examples/couture/Defile.zip) et [Lumi](../examples/lumi/Lumi.zip) servent à essayer la simulation de tissus et le visage. Les deux modèles de torsion emploient la même motion dans `examples/torsion/`.

[Formats MMD](PROJETS_MMD.md) · [Visages et voix](VISAGE_ET_VOIX.md) · [HUD et bilan](HUD_ET_MESURES.md) · [Acoustique](ACOUSTIQUE.md) · [Concert](CONCERT_V37.md) · [Provenance](PROVENANCE_SCENE_V37.md)
