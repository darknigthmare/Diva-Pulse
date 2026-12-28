# Préparer une partition pour ses commandes

Dans **Réglages → AutoMap**, sélectionne les commandes qui serviront aux prochaines générations. Le menu de génération de la bibliothèque permet de choisir un autre profil pour un seul essai. Les réglages de reconnaissance audio restent indépendants de ce choix.

| Profil | Ce que le générateur vérifie |
| --- | --- |
| Disposition libre | Conserve le placement habituel, les motifs et les limites de densité de chaque difficulté. |
| Deux pouces | Réserve les trois boutons de gauche au pouce gauche et les trois autres au pouce droit. Un accord utilise les deux côtés. Laisse au moins 140 ms entre deux gestes du même pouce. |
| Manette | Répartit jusqu’à deux formes entre croix et boutons de façade. Permet de réserver les gâchettes hautes aux deux directions. Aucun raccourci d’accord nécessaire. |
| Clavier | Limite les accords à trois touches, avec un intervalle minimal de 110 ms pour répéter une touche. Vérifie que le clavier physique reconnaît les combinaisons choisies. |

Les trois profils ciblés évitent de rapprocher deux attaques sur la même commande à moins de 110 ms. Le placement réserve une position jusqu’à la fin de la fenêtre de jugement la plus large. Le générateur essaie plusieurs angles d’approche pour limiter les croisements visibles sur chaque difficulté. Il place ensuite les mêmes repères sur les niveaux qui les partagent. Les changements de BPM suivent [la carte de tempo](PULSATION_ET_COPIES.md).

## Écouter avant de confirmer

Ouvre **Gestes et lecture** dans l’aperçu. Chaque ligne affiche le maximum de touches à maintenir simultanément et le nombre d’alertes. Le bouton de lecture lance le passage de huit secondes le plus dense avec une marge avant et après. **Arrêter l’écoute** coupe la musique et les clics programmés.

**Annuler** laisse les partitions existantes intactes. **Ajouter ces partitions** inscrit de nouvelles variantes. Le sélecteur indique le profil de chacune. Quand tu passes à un autre niveau, la bibliothèque garde le même groupe de variantes si cette difficulté existe. Pour revenir au jeu d’origine, sélectionne la démo ou la variante de départ.

## Examiner une partition existante

Depuis le Studio, ouvre le contrôle de partition, puis **Ergonomie**. Active une indication pour sélectionner la note correspondante. Le déplacement dans le Studio ne modifie pas le travail en cours.

- Une flèche liée à des maillons occupe sa direction dès la tête, y compris pendant le silence avant le premier maillon. Le contrôle considère que le joueur garde la direction pour réussir la chaîne et obtenir tout le bonus.
- Deux trajectoires sont proches si les symboles passent à moins de 4 % de la largeur du terrain **au même instant**. Le calcul se fait en 16:9, à vitesse d’approche normale. Essaie de faire pivoter une arrivée dans le champ d’angle.
- Deux cibles espacées de moins de 350 ms et de moins de 5 % de la largeur peuvent se masquer. Déplace la seconde cible. Une durée de lecture inférieure à 350 ms reçoit aussi un conseil séparé.

Les seuils sont des aides de montage. Le score et les fenêtres de jugement restent identiques. Pour limiter le coût des grosses partitions, le contrôle garde 80 conseils et compare jusqu’à 48 trajectoires précédentes. L’écran signale la limite si elle est atteinte. Vérifie le passage à la vitesse et sur le matériel que tu utilises.

## Mesures

Le [relevé par morceau, par profil et par niveau](validation/control-matrix.json) couvre les six compositions originales, la graine 39 et les cinq niveaux. Les chiffres « libre » comparent les trente partitions générées avec cette option. Les quinze partitions écrites pour le mini-album [Cartes de nuit](CARTES_DE_NUIT.md) sont contrôlées séparément.

| Ensemble | Partitions | Notes | Conflits de commandes du profil | Symboles proches en vol | Cibles proches sur 350 ms |
| --- | ---: | ---: | --- | ---: | ---: |
| Libre | 30 | 6 733 | 455 à deux pouces, 32 à la manette, 3 au clavier | 832 | 3 725 |
| Deux pouces | 30 | 6 488 | 0 | 0 | 0 |
| Manette | 30 | 6 493 | 0 | 0 | 0 |
| Clavier | 30 | 6 730 | 0 | 0 | 0 |
| Cartes de nuit | 15 | 2 480 | 0 à deux pouces | 0 | 0 |

Pour les profils ciblés et l’album, [le banc de jeu](../tests/control_matrix.cjs) transmet au moteur des appuis et relâchements horodatés. Les pressions varient jusqu’à ±16 ms autour du temps écrit. Les simulations à 30, 60 et 144 rendus par seconde utilisent le profil de jugement Précision. Les 315 prises couvrent 66 573 jugements COOL. Le contrôle strict des notes héritées compare aussi les identifiants, les types, les durées, les positions et les angles. Seul le temps d’approche peut changer.

Les [tests de cas limites](../tests/project/playability.cjs) ajoutent 60 familles denses, une chaîne qui occupe la main sur plusieurs temps, des croisements au même instant ou décalés et un import de 4 000 notes. Le [scénario HTTP](../tests/control_profiles.py) vérifie la génération dans un Worker, le sélecteur, l’écoute, l’annulation et l’accès à une note depuis le rapport. Ces simulations ne mesurent pas la fatigue, la dextérité, l’agrément musical ou les capacités d’un périphérique physique.

```sh
python3 build.py
node --test tests/project/playability.cjs tests/project/album.cjs
python3 tests/control_profiles.py
npm run test:controls
```

La dernière commande requiert FFmpeg. Elle synthétise en mémoire les morceaux du dépôt ou lit les WAV du dossier `PULSE_MUSIC_SET` produit par [le générateur](../tools/music-set.cjs).
