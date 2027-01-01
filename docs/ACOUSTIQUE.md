# Écouter les frappes dans la salle

Dans **Réglages → Ressenti → Acoustique et son 3D**, active les sons de frappe et règle leur volume. Commence à faible niveau. Compare gauche, centre et droite avec **Tester la position** avant de lancer un morceau.

- **Classique V37** conserve le trajet direct par défaut. Les paramètres de salle restent mémorisés.
- **Stéréo** répartit les sons entre deux enceintes. **Casque** demande au navigateur son modèle binaural HRTF. Selon le moteur, le test indique le repli en stéréo ou la sortie directe.
- **Suivre le décor** reprend la salle de la scène. Un choix explicite la conserve pendant les changements de décor. **Largeur** règle l’écartement. **Réverbération** dose le retour entre 0 et 60 %.

| Salle | Première réflexion gauche | Durée du filtre |
| --- | ---: | ---: |
| Arène | 19 ms | 1,26 s |
| Toits | 34 ms | 0,54 s |
| Jardin | 12 ms | 0,72 s |
| Observatoire | 27 ms | 1,68 s |
| Fonderie | 13 ms | 1,46 s |
| Cathédrale | 39 ms | 2,82 s |
| Abysse | 28 ms | 1,18 s |
| Serre | 17 ms | 0,94 s |

Ces réponses stéréo sont synthétisées hors ligne dans le jeu à la fréquence du contexte audio. Ce sont des choix artistiques. Chaque oreille reçoit des réflexions et un bruit diffus différents. La fin du signal décroît progressivement sur les 70 dernières millisecondes.

## Trajet et limites · SFX-01, SFX-02, GAME-04, PER-01

Le son d’une frappe part de la position de la cible à l’écran, même lors d’un changement de caméra. Les deux canaux du public arrivent par les côtés. Les autres signaux de scène utilisent le repère de la caméra et la tête du personnage principal lorsqu’ils sont disponibles. En mouvement réduit, ce dernier repère reste au centre. Les positions sont échantillonnées au déclenchement de chaque son.

Le mixage conserve une attaque directe. Il ne modifie ni le transport de la musique, ni le métronome, ni les horodatages du moteur de jeu. Le retour des frappes et celui du public disposent chacun d’un seul processeur de convolution partagé. Couper la foule laisse les frappes en place. La pause libère les voix et les retours. Le cache des réponses est limité à deux salles et disparaît au remplacement du contexte. La limite globale reste de douze voix.

## Reproduire les mesures

Avec le build à jour, lancer `node --test tests/project/sound.cjs` puis `python3 tests/room_audio.py`. Le premier contrôle le générateur stéréo de 8 à 192 kHz et les solutions de repli. Le second injecte simultanément treize impulsions dans un graphe Web Audio à 48 kHz. Chaque chemin reçoit sa propre paire stéréo, soit 26 canaux indépendants sur deux secondes. Un seul contexte hors ligne charge les tables binaurales. Un blocage du rendu supérieur à 30 secondes provoque une erreur explicite. Le test vérifie ensuite les réglages après rechargement et la libération des nœuds. Le détail est écrit dans `room.json` sous `PULSE_QA_DIR`.

Les deux canaux contiennent l’attaque dès le premier échantillon prévu dans Chromium. Sur la cible de gauche, l’énergie mesurée à gauche dépasse celle de droite dans les deux modes. Cette mesure dans le graphe exclut la latence du périphérique, le Bluetooth et l’acoustique du lieu d’écoute. Pour calibrer ces derniers, utiliser le réglage de décalage sur l’appareil cible.

`python3 tests/world_audio.py` vérifie séparément les quatre nouveaux décors dans huit canaux sur 3,2 secondes, afin de contenir la queue de la cathédrale. Les anciennes réponses et leur scénario restent inchangés.
