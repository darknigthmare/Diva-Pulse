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

## Lire les cibles sur une scène claire

Dans **Affichage & accessibilité**, le réglage de contraste protège aussi le disque central et l’anneau de progression du HUD moderne. Les indications HOLD et CHAIN ont un fond opaque et une taille de 11 à 14 px selon le réglage des notes. Le profil de référence V37 conserve ses glyphes d’origine pour la comparaison des images.

`python3 tests/notes_contrast.py` compose les notes du vrai Canvas sur du blanc pur et sur un rendu WebGL du projet Orbite. Le test porte sur les six formes à 80, 100 et 150 %, avec une largeur de 320, 390, 800 ou 1280 px. Dans le cœur du disque, il compare les 94ᵉ et 25ᵉ centiles de luminance relative en sRGB linéarisé, sans inclure le halo. Le seuil local choisi est de 4,5 pour 1. Le minimum relevé sur les 144 mesures dans Chromium est de 9,41 pour 1. Ce contrôle vérifie les pixels des cibles fixes. Il laisse aux essais de jeu la détection des superpositions de trajectoires ou d’un inconfort individuel.

## Jouer sur fond fixe

L’option **Fond fixe en partie** suspend le rendu WebGL ou Canvas de la scène et évite de charger la vidéo associée pour le jeu, l’entraînement, les replays et la lecture automatique. Le mode clip reste disponible pour consulter le spectacle. Les notes, le temps musical, les paroles et les jauges continuent d’avancer. Les choix de caméra calme, de réduction des effets et de fond fixe sont indépendants. Les fichiers d’origine restent dans la bibliothèque.

`python3 tests/still_stage.py` vérifie le rechargement du choix, la poursuite du HUD, le retour au clip MP4 fourni, la libération de la vidéo et la reprise en 3D si le décodeur refuse le média. Les essais de préférence système, caméra, lumière et jauge HOLD sont dans `python3 tests/v36_motion_browser.py`.

## Corriger une erreur

Quand un filtre ne renvoie aucun morceau, **Afficher tous les morceaux** remet la recherche et les favoris à zéro puis replace le curseur dans la recherche. Un import de partition, de vidéo, de modèle ou de bibliothèque qui échoue peut rouvrir le sélecteur. Le jeu ne relance jamais une suppression ou une restauration automatiquement.

**Détails et reprise** ouvre une fenêtre séparée, y compris au-dessus du montage. Le texte peut contenir un nom de fichier ou un fragment de saisie. Vérifie-le avant de le partager. Si le presse-papiers est indisponible, le texte est sélectionné pour une copie manuelle. Échap revient au champ précédent. Le dernier message reste consultable dans les réglages pendant la session. **Effacer ce message** le retire. Aucun historique de diagnostic n’est synchronisé.

**Stockage local** indique le mode de stockage. En cas d’écriture refusée, les réglages de confort précédents restent actifs. Un nouvel essai explicite est proposé tant que la valeur et la sélection concernées restent compatibles. L’export de secours utilise la bibliothèque et les brouillons accessibles. Vérifie le fichier avant de quitter. Une erreur de lecture au démarrage donne accès au détail et au rechargement, sans bouton d’export d’une bibliothèque incomplète.

`python3 tests/recovery_actions.py` provoque notamment une partition invalide, une erreur au-dessus d’une modale, un refus d’écriture, une indisponibilité du presse-papiers et une lecture initiale interrompue. Le quota réel du navigateur fait l’objet d’un second scénario dans `tests/library_integrity.py`.
