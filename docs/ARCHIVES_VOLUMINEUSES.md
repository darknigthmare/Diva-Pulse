# Sauvegarder une grande bibliothèque

Le format binaire `.pulsebundle` garde les fichiers sous forme de blocs de données. Le jeu traite les empreintes SHA-256 par tranches de 1 Mio et refuse les données supplémentaires après le dernier média. Le manifeste ne peut pas dépasser 16 Mio, le contenu 1 Gio et le nombre de médias 1 000. Ce sont des limites du format. La place nécessaire dépend de l’appareil, du profil du navigateur et des copies déjà présentes.

### Choisir une destination

- **Exporter en .pulsebundle** demande au navigateur un téléchargement. Reprends le fichier reçu avec **Vérifier ma copie**. La date de vérification avance seulement après relecture de la dernière copie complète.
- **Enregistrer et vérifier sur disque** apparaît dans les navigateurs qui proposent un sélecteur de destination en écriture. Choisis un fichier local. Le jeu écrit des blocs de 1 Mio dans le flux du navigateur, le ferme et relit le fichier. En cas d’annulation avant fermeture, il demande au navigateur d’abandonner l’écriture. Une annulation durant la relecture laisse un fichier non vérifié.
- Un export de morceau lit seulement les médias référencés par cette sélection et ses brouillons. Les autres fichiers ne sont pas chargés. Le jeu signale toute référence manquante.
- La restauration vérifie les empreintes puis présente une confirmation. Les copies, médias et références reçoivent leurs nouveaux identifiants dans la même transaction. L’annulation reste disponible pendant les contrôles. Une écriture commencée est traitée par IndexedDB jusqu’à sa confirmation ou son abandon.

Les empreintes détectent une altération. Elles n’identifient pas l’auteur d’une archive. Garde toujours une autre copie validée avant de remplacer ton dernier fichier.

## Mesure de capacité

[Relevé Chromium 156 sous Linux](validation/archive-capacity.json). Le test crée 16 fichiers PCM de contrôle de 16 Mio chacun dans un profil local persistant avec les partitions de démonstration. La copie téléchargée compte 271 023 911 octets, manifeste compris. Un lecteur Python indépendant a vérifié les 256 blocs. Les interruptions d’export et de lecture sont testées avant le trajet complet.

| Phase | Durée | Pic de mémoire proportionnelle | Hausse depuis le début de la phase |
| --- | ---: | ---: | ---: |
| Export et récupération du téléchargement | 13,68 s | 565,33 Mio | 147,09 Mio |
| Lecture et préparation de la confirmation | 5,82 s | 537,94 Mio | 131,31 Mio |
| Écriture transactionnelle des copies | 0,91 s | 441,80 Mio | 30,80 Mio |
| Relecture des 512 blocs après redémarrage | 5,25 s | 580,78 Mio | 190,03 Mio |

Après fermeture complète et nouveau démarrage de Chromium, les 16 originaux et leurs 16 copies ont des identifiants distincts et les mêmes empreintes par bloc. La mémoire proportionnelle (PSS) répartit les pages partagées entre les processus. Le banc additionne les valeurs des processus du navigateur identifiés au début de chaque phase, avec un échantillonnage toutes les 100 ms. Ces maxima échantillonnés peuvent manquer des pics brefs. Les compteurs du tas JavaScript et des buffers figurent dans le relevé. Les durées incluent l’automatisation et le rendu logiciel.

Pour une bibliothèque de cette taille, prévoir au minimum l’espace de la copie, celui des médias restaurés si tu souhaites les conserver en double et une marge pour le fichier de travail du navigateur. Sur la configuration mesurée, prévoir au moins 600 Mio de mémoire disponible pour le navigateur, davantage si la scène est déjà chargée. Les profils qui convertissent les Blob en ArrayBuffer et les appareils à mémoire limitée demandent leurs propres mesures.

## Reproduire

Sur Linux avec le pilote et le navigateur du projet, lancer les commandes suivantes depuis la racine.

```sh
python3 build.py
node --test tests/project/file-stream.cjs
python3 tests/file_stream.py
PULSE_CAPACITY_MIB=256 npm run test:capacity
python3 tests/v36_archive_browser.py
```

Le test du flux remplace le sélecteur système par un handle du stockage privé de Chromium. L’écriture, la fermeture, l’abandon et la relecture utilisent les API réelles. Un échec de relecture injecté vérifie que le rappel ne valide pas ce fichier. Le banc de capacité mesure le trajet de téléchargement standard. Il accepte des multiples de 16 Mio de 16 à 768 et enregistre le rapport de la taille réellement testée.
