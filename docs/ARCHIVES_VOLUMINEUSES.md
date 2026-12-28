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

## Reprise après interruption et migration

En cas de stockage plein, **garde la fenêtre ouverte**. Dans le détail de l’erreur, télécharge une copie de secours. Le fichier inclut la partition modifiée en mémoire, même si sa dernière écriture a échoué. Vérifie le fichier dans les réglages. Sur une installation neuve, le jeu peut en contrôler l’intégrité sans disposer de l’historique des exports. L’import crée des copies. Retrouve ensuite le brouillon dans l’éditeur du morceau importé. Conserve une copie en dehors du stockage du site.

Le jeu recalcule les empreintes des sources et des pistes Auto Show quand il attribue de nouveaux identifiants aux copies. Sans cette étape, le démarrage pouvait interpréter un changement de propriétaire comme une modification de la chanson et remplacer une danse archivée. Le contrôle compare les champs d’origine, y compris les pistes de danse, puis les données complètes d’un nouvel export après rechargement.

| Épreuve sous Chromium | Résultat et portée |
| --- | --- |
| [Dix archives](validation/history.json) | 33 morceaux, 11 brouillons et 32 médias. Les 282 304 valeurs attendues sont conservées avec réattribution des références et recalcul des empreintes. Le nouveau fichier restitue les mêmes objets et blocs de médias. |
| Arrêt du processus de rendu | La page de test s’arrête après dix requêtes réussies, avant la validation. Au redémarrage, ni import partiel ni remplacement ni suppression ne subsiste. La nouvelle tentative conserve un morceau, deux médias et deux brouillons après un second redémarrage. |
| Quota de 2 Mio | Le navigateur refuse la protection du stockage puis l’écriture. L’export de secours contient la partition de 26 000 notes et le curseur à 3,12 s. Après effacement explicite de la base de test, restauration et redémarrage, la signature et le curseur correspondent. |

L’arrêt concerne le moteur de rendu d’un profil Chromium jetable. Le système d’exploitation reste actif. La perte de la base est déclenchée par le banc de test. L’éviction automatique par le navigateur en situation réelle de pression disque et une coupure de courant restent à observer séparément.

### Origines et reproduction

Les six fichiers de V25 à V28 proviennent des répertoires de tests de ces versions. Les quatre autres proviennent d’exports du jeu V24 archivé et de V29 au commit `1552fd8`. Les programmes V22 et V23 manquent dans les archives disponibles. Les profils 22 et 23 combinent leurs médias d’époque avec l’exporteur V24. Un contrôle des deux exporteurs d’origine demeure ouvert. [Origine, médias et empreintes des fichiers](../tests/fixtures/versions/origin.json).

```sh
python3 build.py
python3 tests/archive_matrix.py
python3 tests/restore_interruption.py
python3 tests/storage_recovery.py
```

Pour recréer les quatre mires dans le répertoire de résultats, exécuter `python3 tests/history_sources.py` dans une copie avec historique Git complet. Les identifiants créés par l’ancienne application peuvent varier. Le banc courant relit les fichiers figés et vérifie leurs empreintes.

## Retour dans l’historique du navigateur

Une page peut être gelée pour permettre un retour instantané. Quand on la quitte, elle rend son verrou Web Locks. À son retour, le jeu tente une seule fois de reprendre l’écriture, sans évincer une autre fenêtre. Cette reprise exige le verrou libre **et** un marqueur temporaire intact dans le stockage local de la même origine. Le marqueur est aléatoire et ne contient aucune donnée du projet. Chaque nouvelle fenêtre qui obtient l’écriture dans cette version l’efface, même si elle se ferme immédiatement après.

Si un autre éditeur est passé, si le marqueur manque ou si le navigateur refuse de le conserver, la page restaurée indique **Lecture seule**. Exporte tes brouillons avant de recharger. Un second retour dans l’historique ne redonne aucun droit à une copie périmée. Le contrôle concerne les fenêtres de cette version sur une même origine avec Web Locks. Ferme les anciennes versions avant de modifier la bibliothèque, car elles ne connaissent pas ce marqueur. Sans Web Locks, le diagnostic continue d’indiquer que la coordination entre fenêtres est indisponible.

`python3 tests/history_lease.py` teste deux fenêtres avec de vrais verrous, une bibliothèque IndexedDB et le cache de navigation de Chromium. Dans chacun des deux parcours, le second éditeur change le titre du morceau, puis reste ouvert ou se ferme. La page restituée ne peut pas écraser le titre ni le brouillon en base. Une copie de secours téléchargée conserve sa modification locale. Le rechargement retrouve le titre récent. `tests/project/lease.cjs` couvre également le refus du stockage, les marqueurs absents ou remplacés et une nouvelle suspension pendant la demande.
