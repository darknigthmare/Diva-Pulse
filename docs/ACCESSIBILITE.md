# Clavier, petits écrans et lecteur d’écran

## Parcours vérifiable

Dans **Jouer**, Tab parcourt la recherche, les favoris, l’import et les morceaux. Entrée ouvre le sélecteur de fichiers. Le choix du système dépend de l’ordinateur. La partie **Édition au clavier** du Studio permet d’ajouter, sélectionner, dupliquer, corriger et supprimer des notes avant d’enregistrer puis d’exporter le JSON. Les commandes de liste de concert ont des intitulés comprenant la position et le morceau. Le focus suit le morceau déplacé.

Dans **Modules**, ouvre le pack [Orbite](../examples/orbite/Orbite.zip) et son Director. Espace et Entrée activent le bouton qui a le focus. Les flèches déplacent la poignée de formation sélectionnée de 0,05 unité et Maj avec une flèche de 0,25. Deux danseurs au même endroit gardent deux poignées distinctes reliées à leur point réel. Le déplacement visuel des étiquettes ne change aucune coordonnée du spectacle. Les champs numériques permettent aussi de saisir les valeurs.

La lecture indique son démarrage et sa pause. Les secondes continuent de défiler visuellement. La mise à jour des secondes, des tangentes et des trajectoires ne crée aucune annonce continue. Le curseur reste accessible en secondes. Le profil de mouvement réduit est commun aux réglages de l’application et à la préférence système.

## Tests navigateur

```sh
python3 build.py
python3 tests/keyboard_studio.py
python3 tests/keyboard_director.py
python3 tests/mobile_views.py
node --test tests/project/handles.cjs
```

Le contrôle d’écran parcourt les commandes réellement visibles et actives après ouverture des sections repliées. Il fait défiler chacune dans sa zone, vérifie ses limites, vérifie le contenu des boutons et recherche l’élément sous son centre. Le contrôle échoue si un autre élément y capte le geste. Il couvre notamment 390 × 844 et 800 × 520. Le portrait 320 × 568, le paysage 844 × 390 et le format 1280 × 800 complètent les vues principales. Les tailles n’attestent ni les performances du GPU mobile ni le fonctionnement de Safari.

Pour ajouter l’analyse de règles d’accessibilité, indiquer dans `PULSE_AXE_SCRIPT` le fichier `axe.min.js` du paquet npm **axe-core 4.11.0**. Le test vérifie l’empreinte du script avant de l’injecter dans le navigateur à 390 et 800 px. Cette dépendance de contrôle reste hors du jeu et de ses archives. Les résultats portent seulement sur les écrans et règles automatisables.

## Essai Linux avec Orca

[Le relevé des annonces](validation/orca.json) provient de la sortie textuelle d’Orca sur le bus d’accessibilité AT-SPI. Le test passe dans une session de bureau jetable avec un profil Chromium neuf, l’extension d’accessibilité du moteur activée et les fichiers locaux d’Orbite. Le démarrage de l’audio et la progression du curseur sont vérifiés en même temps que les annonces.

Pour reproduire, utiliser une session X11 et D-Bus de test séparée. Dans les préférences Orca du profil de test, désactiver la lecture intégrale au chargement de page pour observer les commandes individuelles. Dans `orca-customizations.py` de ce profil uniquement, activer la transmission ligne par ligne du fichier de diagnostic.

```python
from orca import debug
if debug.debugFile:
    debug.debugFile.reconfigure(line_buffering=True)
```

Dans un premier terminal du bureau de test, démarrer `orca --debug-file "$PULSE_ORCA_LOG"` avec un chemin de journal neuf. Dans un second terminal de la même session, utiliser ce même chemin et lancer `python3 tests/reader_orca.py`. Le script lit les nouvelles annonces après chaque geste. Il conserve seulement les chaînes attendues du jeu, leur longueur et l’empreinte du build. Ne pas publier les journaux bruts d’un lecteur d’écran.

Ce contrôle ne juge ni la prononciation d’une voix de synthèse ni l’expérience d’un joueur. Les essais humains et les lecteurs d’autres systèmes restent séparés.
