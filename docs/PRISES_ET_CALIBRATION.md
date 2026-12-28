# Préparer une partie et vérifier ses résultats

## Retrouver son rythme

Depuis **Académie → Timing, calibration et sauvegarde**, essaie le cas des 40 ms puis choisis **Calibrer les frappes**. Le même outil se trouve dans les réglages. Prépare le son et la manette ou le clavier MIDI que tu vas utiliser. Web MIDI demande une autorisation quand tu le connectes dans les réglages. Les autorisations sont facultatives.

Écoute deux clics puis marque au moins huit battements. Le clic est espacé de 500 ms. Tu peux utiliser Espace, une touche de jeu, la cible tactile, un bouton de la manette ou une note MIDI déjà affectée. La pression tactile détermine l’instant, même si tu gardes ton doigt sur la cible. Une seule frappe est retenue par battement. La première fixe le type de commande utilisé pour la série. Change de périphérique avec **Recommencer**.

- La médiane donne le décalage central. Si tu frappes régulièrement 40 ms en retard et que tu pars de zéro, essaie **+40 ms**. Le jeu retirera ces 40 ms au moment de juger les gestes. À 75 % de vitesse, cela représente 30 ms sur le temps du morceau.
- La dispersion est la médiane des écarts absolus à la médiane. Au-delà de 35 ms, la calibration recommande un autre essai. Fais aussi une deuxième série si les frappes se répartissent sur les deux bords du graphique. Une pulsation périodique ne permet pas de distinguer deux retards séparés d’un battement entier.
- Ce test inclut ta manière de jouer. Il ne dispose ni d’un micro de référence ni d’une mesure indépendante du délai de la sortie audio.
- Le décalage visuel déplace seulement le dessin des notes. L’offset de la partition est indépendant des réglages du joueur.

**Appliquer** remplace la compensation après enregistrement de la préférence. Un nom facultatif conserve jusqu’à huit profils avec leur horloge audio, la famille de commande, l’écart, la dispersion et le nombre de frappes. Le jeu n’ajoute pas le nom matériel de l’appareil au profil. Les profils font partie des préférences locales. Ils suivent les exports de bibliothèque et se restaurent si tu sélectionnes les préférences au moment de l’import. Le rappel d’un profil se fait à la main. Le supprimer conserve la compensation appliquée.

La suspension du son ou la mise en arrière-plan interrompt la mesure. À la reprise, lance une nouvelle série. L’option de mouvement réduit laisse les repères fixes.

## Éviter les coupures sans perdre son calibrage

Dans **Réglages**, commence par le tampon par défaut. Si le son se coupe, essaie **Demander une réserve de 40 ms en cas de coupures**. Le jeu enregistre le choix. Si le son est déjà actif, le changement attend la prochaine ouverture du jeu. Termine les modifications en cours avant de recharger.

La réserve laisse au navigateur plus de temps pour alimenter la sortie. Elle peut aussi retarder les sons de frappe. Le navigateur choisit la taille réelle. La latence de base affichée ne comprend pas tout le trajet jusqu’au casque.

**Synchroniser sur la sortie audio estimée** reste un choix séparé. Ce réglage utilise la correspondance entre l’horodatage des événements et la présentation audio fournie par le navigateur. Si cette estimation manque ou devient trop ancienne, le jeu utilise le temps du contexte audio. Aucun décalage n’est ajouté aux jugements en fonction de la réserve.

Après une réouverture, refais la mesure et garde un profil par configuration. Tant qu’un changement est en attente, le calibrage mesure et mémorise la réserve en cours. Un profil créé avant l’ajout de ce réglage reprend la réserve par défaut. Rappeler un profil ne coupe jamais le son pour remplacer le contexte.

## Jouer et sauvegarder

L’Académie propose six leçons. Commence par les essais de huit secondes à 75 %. Les leçons complètes à vitesse normale donnent les médailles. Un résultat normal peut compter pour les objectifs et les tournées. Les modes assistés, la relecture et les essais ne remplacent aucun record. Le [contrat des règles](REGLES_DIVA_PULSE_V1.md) donne les seuils et explique les deux instants des entrées livrées en retard.

La section d’aide de l’Académie propose aussi un exercice de copie.

1. Choisis **Exporter ma bibliothèque** et enregistre le fichier `.pulsebundle`.
2. Choisis **Vérifier sans importer** et rouvre ce fichier. Le contrôle relit l’archive et ses médias. Seule la copie complète correspondant au dernier export valide le rappel.
3. En cas d’erreur, sélectionne un autre fichier ou relance l’export. Le contrôle n’ajoute aucun morceau à la bibliothèque.
4. Range une copie sur un autre support. Pour la restaurer le jour venu, ouvre les réglages. L’import complet crée des copies.

## Contrôles reproductibles

```sh
python3 build.py
node --test tests/project/calibration.cjs tests/project/replay-clock.cjs
python3 tests/controls_live.py
python3 tests/calibration.py
python3 tests/records_delivery.py
python3 tests/academy_feedback.py
python3 tests/academy_workshop.py
```

Les scénarios HTTP utilisent Chromium avec Web Audio et IndexedDB. Les instants sont pilotés, les ports manette et MIDI sont simulés et les gestes tactiles sont transmis par Chromium. La preuve porte sur le routage, la persistance et les résultats calculés. La [fiche de relevé des appareils](RELEVES_APPAREILS.md) sépare les essais matériels à effectuer.
