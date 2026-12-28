# Reproduire les propositions sur voix parlée

Le jeu calcule localement des formes de bouche pour une voix guide isolée. Il ne transcrit aucune parole. Les enregistrements et les transcriptions du corpus restent dans le laboratoire. Le jeu embarque seulement le calcul et ses coefficients quantifiés. Les dépendances ci-dessous servent à l’étude et à la reconstruction de ces coefficients.

## Séparer les voix

Utiliser une copie locale du [corpus AN4 de Carnegie Mellon](https://github.com/cmusphinx/an4/tree/b567d132f43304e70a2b2eca6077f22255311812) à la révision `b567d132f43304e70a2b2eca6077f22255311812`. Le script vérifie les empreintes des fichiers WAV, des deux listes, des transcriptions, du dictionnaire, du README et des conditions d’utilisation. Ne pas modifier le corpus. Le générateur recopie la notice AN4 dans [le module de coefficients](../../src/voice-weights.js), donc dans les deux éditions autonomes.

- Les 948 enregistrements du groupe d’apprentissage d’origine sont répartis par personne. Les dix premiers identifiants dans l’ordre de leur SHA-256 sont réservés au réglage, soit 128 prises. Les 820 autres prises couvrent 64 personnes.
- Les 130 enregistrements de contrôle proviennent de dix autres personnes. Le réglage du réseau et des seuils précède leur évaluation. Les trois groupes de voix sont disjoints.
- L’alignement forcé utilise la transcription et le dictionnaire AN4 avec le modèle acoustique anglais de PocketSphinx. Les annotations sont des estimations. En cas d’échec, un second essai élargit la recherche sur les mêmes mots. Les tentatives et exclusions sont consignées dans les alignements. Une prise d’apprentissage a demandé cette reprise. Les 1 078 prises ont été alignées.

## Reconstruire le module

Dans un environnement virtuel Python 3.12 distinct, installer `numpy==2.2.6` et `pocketsphinx==5.0.4`. Depuis la racine du dépôt, définir `AN4` comme le chemin du corpus et `LAB` comme celui d’un dossier de travail vide. Le jeu lui-même ne charge aucun de ces paquets.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python3 tools/voice_lab/align.py "$AN4" "$LAB/labels"
python3 tools/voice_lab/model.py "$AN4" "$LAB/labels" "$LAB/model.json"
python3 tools/voice_lab/package_model.py "$AN4" "$LAB/model.json" "$LAB/voice-weights.js"
cmp src/voice-weights.js "$LAB/voice-weights.js"
```

La graine de l’apprentissage est fixe. Des différences de calcul en virgule flottante entre CPU ou versions de bibliothèques peuvent modifier un entraînement. Le contrôle ci-dessous emploie les coefficients déjà publiés dans `src/`. Aucune réécriture automatique du module n’a lieu.

## Mesurer le module livré

```sh
python3 tools/voice_lab/verify_math.py
python3 tools/voice_lab/align.py "$AN4" "$LAB/labels" --test
python3 tools/voice_lab/score.py "$AN4" "$LAB/labels" --test > "$LAB/parole.json"
node --test tests/project/spoken.cjs
python3 build.py
python3 tests/spoken_desk.py
```

Le script de mesure envoie le signal seul au code JavaScript exécuté dans Node 22. Il compare le visème proposé au milieu de chaque phonème, sur l’horloge de la voix isolée avant décalage. Un silence ou une absence de proposition à cet instant reste au dénominateur des sons attendus. Les semi-voyelles W et Y ont un décompte séparé. La colonne `exact` indique un accord de forme visuelle parmi les cinq voyelles ou les cinq familles de consonnes. Elle ne mesure pas l’exactitude d’une transcription.

Les suggestions de chant utilisent la forme spectrale et les résonances, sans apprentissage. Pour la parole, la fenêtre de 32 ms avance de 10 ms. Vingt-quatre bandes de fréquences, le niveau et le taux de passage par zéro décrivent chaque tranche. Deux réseaux compacts analysent la même tranche. Le premier ajoute les instants voisins à ±10 et ±30 ms. Le second tient aussi compte de ±80 ms. Le calcul moyenne leurs distributions, applique les poids de décision visuelle du [module](../../src/spoken-shapes.js) puis lisse sur cinq tranches. Un repère dure au moins 30 ms et la bouche ne bouge sur une consonne qu’au voisinage d’une voyelle. « Garder les formes les plus nettes » exige un soutien moyen de 0,7 avant la pondération visuelle. Ce seuil est une aide à la sélection. Il ne garantit pas une précision de 70 %. Les silences et les signaux trop faibles restent sans mouvement conseillé. L’écoute dans l’atelier peut mettre en évidence une mauvaise proposition ou un son oublié.

Le corpus anglophone se compose de parole proche du microphone. Il ne valide ni une autre langue, ni des chœurs, ni la séparation des voix d’un mix musical. Garder la correction manuelle et les annotations externes pour une prononciation précise.
