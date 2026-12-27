# Lèvres, expressions et voix

## Faire parler Lumi

1. Sur un morceau de quatre secondes ou plus, importer [Lumi.zip](../examples/lumi/Lumi.zip) avec l’outil ZIP MMD.
2. Ouvrir **Visage**, puis importer [Mila.pulseface.json](../examples/lumi/Mila.pulseface.json) dans le brouillon. La réplique originale « Mila filme une chouette au soleil » montre vingt sons et sept clés d’expression. Elle est silencieuse. On peut enregistrer sa propre lecture hors du jeu et la charger comme voix isolée.
3. Déplacer le curseur. À 0,22 s, Lumi ferme les lèvres. À 1,4 s, le CH de « chouette » arrondit la bouche. À 2,4 s, le son È de « soleil » l’élargit. Le gros plan suit l’os de tête lorsque le modèle le permet.
4. Dans **Expressions et regard**, modifier l’intensité, la direction et l’expression, puis poser la clé. Dans **Associer les morphs MMD**, choisir une forme et sa cible. Une association absente du nouveau modèle reste signalée.
5. Pour ne reprendre que les sons sur un brouillon vide, importer [Mila.txt](../examples/lumi/Mila.txt) dans **Importer des phonèmes**. Vérifier le nombre de repères disponibles avant de les ajouter.
6. **Enregistrer le visage** publie le brouillon dans le morceau local. Une fermeture garde la récupération séparée. Les notes et les fichiers VMD importés restent intacts.

Lumi est un interprète original produit par `python3 tools/lumi.py`. Le ZIP contient 13 646 sommets PMX, 21 morphs, une texture locale, 217 clés d’os VMD et un manifeste de provenance CC0. La réplique et ses repères sont également originaux. Les matériaux et l’antenne reprennent le générateur Orbite. Le lecteur indépendant nanoem a consommé le PMX et les deux VMD testés, mouvement et visage, sans erreur.

## Choisir une source

| Source | Résultat dans le jeu | Décision de l’auteur |
|---|---|---|
| Mix du morceau | L’enveloppe de niveau à 25 mesures/s pilote l’ouverture. Instruments et voix contribuent ensemble. | Régler seuil, gain et ouverture maximale. |
| Voix isolée | L’analyse locale suggère cinq voyelles. Les annotations restent facultatives. | Écouter au curseur à vitesse normale, ¾ ou ½. Valider chaque suggestion ou le groupe. |
| Phonèmes alignés | Les intervalles fournis commandent dix formes avec fondu aux limites contiguës. | Ajouter les intervalles libres et vérifier les sons ignorés. |
| Clés d’ouverture | Une courbe interpole des valeurs entre 0 et 1. | Saisir les ouvertures au temps voulu. |

L’écoute isolée est limitée à huit secondes de source par action. Elle utilise l’horloge Web Audio sans modifier le transport du morceau. Elle s’arrête à la fermeture ou au passage en arrière-plan. Le guide peut être conservé localement et dans une sauvegarde avec médias. Il ne fait jamais partie de la bande-son du concert. Le JSON portable et le VMD facial ne contiennent ni voix ni identifiant local du guide.

## Repères, corrections et limites

- Le format texte à trois colonnes accepte les secondes décimales d’Audacity, les phonèmes IPA ou ARPAbet et les codes de forme. Un fichier HTK `.lab` à temps entiers dont une borne atteint 100 000 est lu en unités de 100 ns.
- Un TextGrid long de Praat doit contenir un niveau IntervalTier de phonèmes identifiable. Pour plusieurs locuteurs, isoler le niveau « phones » désiré avant l’import.
- Les JSON Rhubarb `mouthCues`, les TSV Rhubarb terminés par X et les JSON PocketSphinx avec alignement par phonème sont acceptés. Les transcriptions de mots seuls ne permettent pas ce recalage.
- Les dix formes sont A, E, I, O, U, MBP, FV, L, S et CH. Plusieurs phonèmes proches utilisent le même morph. Une étiquette neutre laisse un repos. L’import signale les étiquettes inconnues, les sons de moins de 10 ms et les conflits. Plafonds de 2 Mio et 10 000 intervalles. Aucun chevauchement ni ordre inversé.
- Le pas d’une image est disponible à 24, 25, 30, 50 ou 60 i/s. Les boutons déplacent le début, la fin ou les deux. **Lier les bords contigus** déplace aussi la limite commune de l’intervalle voisin. Toute superposition ou durée trop courte est refusée avant modification.
- Le décalage avance ou retarde la bouche et les accents calculés sur la voix. Les expressions manuelles gardent le temps du morceau. La première clé prend le relais de l’automatisme. Les suivantes se fondent progressivement jusqu’à la dernière, qui se maintient. Poser une clé neutre pour revenir au repos.
- Le mouvement réduit désactive le regard mobile, les accents automatiques et le clignement généré. Les formes de bouche et les expressions manuelles restent lisibles. Un morph de fermeture des yeux associé par erreur à une expression continue reste protégé, même dans un groupe.
- En mode automatique, une voyelle sans équivalent PMX/PMD utilise l’ouverture commune si disponible. Le diagnostic indique ce repli, les canaux absents et la priorité des mouvements existants. Un GLB ne prend pas en charge cette piste.

## Exporter vers MMD

L’option **Exporter le visage en VMD** utilise le danseur sélectionné ou le premier rôle au curseur. Elle échantillonne à 30 images/s les morphs actifs pendant le morceau et réduit les sections linéaires. Par défaut, les pistes déjà utilisées par le VMD source restent exclues, y compris les groupes et les pistes d’un autre clip du danseur. Les clés des os, le son et les autres danseurs restent séparés. Le nom du modèle est limité à 20 octets japonais et les morphs à 15. Une exportation dépassant 250 000 clés est refusée.

Les versions 25, 26 et 27 du JSON restent lisibles. Le schéma 28 active les consonnes, les associations manuelles, les expressions étendues et jusqu’à 2 000 clés du regard. Garder une copie des pistes anciennes pour les lecteurs antérieurs.

## Mesures reproductibles

Les vérifications ANI-06, ANI-07 et ANI-08 se trouvent dans [les tests du lecteur](../tests/project/acting.cjs), [le parcours navigateur](../tests/acting_desk.py) et [l’essai Lumi](../tests/lumi.py). Pour la réplique sur le morceau de démonstration, l’export contient 555 clés sur 19 morphs. La relecture des 120 premières images donne une différence maximale inférieure à 0,000 000 03 sur les poids. Le nombre de clignements exportés dépend de la durée du morceau.

Le [relevé de parole](validation/voix.json) donne la révision PocketSphinx, les noms et empreintes des cinq extraits parlés de LibriVox et de leurs annotations. Les enregistrements et les annotations externes restent hors du dépôt. Pour reproduire sur un dossier local contenant les cinq paires WAV et `.phone.json`, utiliser `python3 tools/voice_reference.py DOSSIER`. La variable `PULSE_SPEECH_CORPUS` permet à `python3 tests/lumi.py` de jouer également ces cas dans le navigateur sans ajouter de dépendance au jeu.

| Contrôle sur 24,73 s de parole anglaise | Résultat |
|---|---:|
| Phonèmes et silences annotés | 265 |
| Repères visuels exploitables appliqués à Lumi au centre de chaque son | 224/224 |
| Voyelles et fermetures labiales aux centres annotés | 99/99 et 29/29 |
| Voyelles où l’enveloppe dépasse 0,05 d’ouverture | 95/99 |
| Voyelles avec proposition automatique au centre annoté | 75/99 |
| Voyelles où la proposition correspond à la forme attendue | 48/99 |
| Silences avec une proposition au centre | 0/14 |

Les deux premières mesures de pose contrôlent la lecture de repères **fournis**. Elles ne mesurent pas la reconnaissance de parole. Le détecteur combine des résonances stables à 25 Hz et des fenêtres de prédiction linéaire de 32 ms avancées de 10 ms pour les syllabes courtes. L’évaluation de ses suggestions utilise les mêmes extraits de parole qui ont servi à régler les seuils. Ce petit échantillon ne prédit pas la qualité pour d’autres locuteurs, langues ou voix chantées. Préférer les repères minutés pour un résultat précis.
