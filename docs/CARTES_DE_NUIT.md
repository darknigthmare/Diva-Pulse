# Cartes de nuit

Dans **Jouer**, ouvre **Cartes de nuit** à côté du nombre de morceaux. Écoute un extrait de 12 secondes ou choisis **Ajouter**. La première préparation enregistre la piste stéréo, les cinq difficultés et le clip dans la bibliothèque du navigateur. Sur la même installation, **Ouvrir** retrouve le titre et les éditions qui lui appartiennent. Les morceaux restent jouables sans réseau, y compris depuis le fichier HTML autonome.

Choisis **PV** pour voir le clip ou **Entraînement** pour travailler un passage. La commande **Sauvegarder la bibliothèque** permet de transporter les pistes, les notes et les réglages de scène dans un fichier `.pulsebundle`. L’extrait utilise une source audio temporaire. Fermer la fenêtre, changer de titre ou masquer l’onglet l’arrête. L’annulation reste disponible avant la transaction qui enregistre le titre.

## Répertoire et jeu

| Titre | Durée | Pulsation | Mesure | EASY | NORMAL | HARD | EXTREME | EX EXTREME |
| --- | ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Dernier quai | 64,50 s | 96 BPM | 4/4 | 45 | 89 | 141 | 196 | 219 |
| Parhélie | 61,00 s | 124 à 144 BPM | 4/4 | 60 | 121 | 193 | 259 | 314 |
| Verre filé | 70,55 s | 72 à 112 BPM | 3/4 | 52 | 104 | 182 | 225 | 280 |

- **Dernier quai** suit la marche de la contrebasse. Le piano électrique répond sur la dernière subdivision du triolet. Les balais s’arrêtent une noire avant le retour du thème.
- **Parhélie** monte de 4 BPM par mesure avant le refrain. La voix utilise des harmoniques et trois résonances calculées pour chaque voyelle. Les mêmes voyelles pilotent les panneaux lumineux de Prisme.
- **Verre filé** alterne accords de cordes, pizzicati et célesta. Les variations de tempo en fin de phrase modifient la durée des pas, y compris dans le clip.

| Niveau | Exercice | Résultat du contrôle des trois morceaux |
| --- | --- | --- |
| EASY | Identifier les premiers temps puis les accents | Une action à la fois, au moins 545 ms entre deux frappes. |
| NORMAL | Tenir une note en poursuivant la pulsation | Six à dix maintiens, sans obligation de réappuyer sur la touche occupée. |
| HARD | Anticiper la subdivision et tenir une flèche jusqu’au maillon | De quatre à huit maillons et cinq à huit accords par morceau. |
| EXTREME | Alterner appels, réponses et accents simultanés | Au moins 121 ms entre événements, sept notes par seconde au plus. |
| EX EXTREME | Lire les contretemps et les passages denses | Le pic atteint neuf notes par seconde sur Parhélie et Verre filé. Le plus court intervalle est de 104 ms. |

Le placement s’effectue sur la famille entière. Un niveau hérite des identifiants, temps, positions, types et durées des notes déjà apprises. La vitesse d’approche varie avec le niveau. Pour éviter la superposition au réglage par défaut, chaque emplacement reste réservé jusqu’au terme de la fenêtre de jugement la plus large. Le test vérifie les distances à 320 pixels et les déplacements entre frappes espacées de moins de 250 ms.

## Créations et provenance

Les trois compositions, leurs titres, les illustrations de pochettes et les automates ont été écrits pour ce dépôt. La synthèse fonctionne dans un Worker local avec des oscillateurs, du bruit déterministe, des enveloppes et des retours stéréo. Les fichiers PCM sont construits à la demande en stéréo 32 kHz, 16 bits, sans banque audio, extrait musical ni modèle vocal téléchargés.

| Contenu original | Source | Utilisation |
| --- | --- | --- |
| Phrases, harmonies, percussion, mesures, silences | [original-score.js](../src/original-score.js) | Référence commune pour les instruments, la grille et les annotations. |
| Timbres, réverbération, mixage et WAV | [album-synth.js](../src/album-synth.js) | Les trois pistes sont autonomes. La voix est synthétique. |
| Partitions jouables | [album-charts.js](../src/album-charts.js) | Quinze partitions modifiables depuis le Studio. |
| Montage, interprétation, lumières et bouche | [album-live.js](../src/album-live.js) | Plans manuels éditables, calés sur les mesures. |
| Ambra, Prisme et Silex | [ensemble.js](../src/ensemble.js) | Modèles articulés, visières expressives, étoffes de 128 × 64 pixels et accessoires. |
| Illustrations et écoute | [album-app.js](../src/album-app.js) | Dessins SVG originaux des trois pochettes. |

Les trois interprètes sont sélectionnables dans **Modules**. Ambra porte une casquette et une écharpe rouge, Prisme deux antennes et des stabilisateurs, Silex des pendants et une couronne suspendue. La tenue, la danse et les expressions se changent séparément. Ces créations n’octroient aucun droit sur les contenus importés par les joueurs ou les références antérieures du dépôt.

## Contrôles reproductibles

```sh
python3 build.py
node --test tests/project/album.cjs
python3 tests/ensemble.py
python3 tests/album.py
```

Le banc du moteur joue 135 prises avec des pressions décalées jusqu’à 13 ms et des relâchements explicites. Il couvre trois cadences de mise à jour (24, 60 et 144 Hz), trois profils de jugement et les quinze niveaux. Les flèches restent pressées jusqu’au passage du maillon. Les scores et les bonus correspondent entre cadences. Un contrôle des deux côtés de la rangée tactile exclut les appuis concurrents d’un même pouce sur ce corpus. Ces séquences d’entrées simulées ne remplacent pas une étude auprès de joueurs.

Les tests du navigateur vérifient les trois costumes de scène et les quatre déclinaisons de tenue, sept mouvements, la restauration WebGL, le changement d’extrait, l’annulation de la synthèse, le commit des médias, le rechargement et la concordance avec une sauvegarde. Ces épreuves couvrent le répertoire écrit. La capacité d’AutoMap à retrouver les repères depuis un enregistrement est mesurée séparément.
