# Contrat de sauvegarde et extensions V37

Une opération sur plusieurs collections passe par [Store](../src/services.js). Le morceau peut recevoir une troupe et une mise en scène dans la même sauvegarde. Ces deux fonctions partagent désormais [une seule préparation](../src/song-transactions.js). Elles ne remplacent plus `put` et `atomic`.

## Écrire une prise ou une modification

```js
await app.store.atomic(
    [
        ['songs', nextSong],
        ['scores', record]
    ],
    {deletes: [['settings', draftId]]}
);
```

- `put(collection, valeur)` soumet une seule ligne par `atomic`.
- `del(collection, id)` passe par le même chemin avec une liste vide d’écritures.
- `atomic(lignes, {deletes})` accepte les collections `songs`, `assets`, `scores` et `settings`. Chaque clé est une chaîne non vide. Une suppression dupliquée ou en conflit avec une écriture est refusée avant la première opération.
- `get` et `all` attendent les écritures antérieures. `committed` renvoie une copie du dernier état observé des morceaux et des réglages. Le stockage de secours en mémoire respecte la même interface. Son contenu disparaît en fermant la page.

## Ordre et responsabilité

1. **Capturer.** Appeler `atomic` capture les lignes, les suppressions, le choix de la troupe et la préférence Auto Show avant le premier accès asynchrone. Les opérations suivantes conservent leur place dans la file. Un refus libère la suite.
2. **Résoudre.** La préparation obtient les morceaux concernés et un lecteur interne. Ce lecteur tient compte des écritures et suppressions de la transaction en cours. Utiliser le lecteur fourni pour éviter d’attendre sa propre écriture.
3. **Hériter.** Lire une fois la source et vérifier ses médias. Les morceaux déjà présents, intégrés, dotés de leur propre modèle ou mis en scène manuellement ne reçoivent pas de troupe par défaut. Une restauration contenant des réglages ou des brouillons conserve ses propres liens.
4. **Préparer.** Auto Show voit la troupe retenue. Il intervient une fois par morceau de la transaction. Cette étape respecte les pistes verrouillées et travaille sur des données séparées de l’éditeur.
5. **Valider.** Vérifier à nouveau le droit d’écriture et la connexion après les lectures. Enregistrer les suppressions et les ajouts ensemble. Une erreur de quota, une annulation ou la perte du droit d’écriture ne provoquent pas de nouvelle tentative automatique. Seul l’échec identifié de préparation des Blob par le navigateur justifie une conversion locale avant une nouvelle transaction complète.
6. **Publier.** Attendre l’événement `complete` de la transaction. Une requête `put` ayant réussi peut encore être annulée. La copie de secours, les scènes de travail encore courantes et les observations de réussite suivent cette validation. Les données d’une autre sélection ou une scène modifiée entre-temps restent intactes.

`watch` reçoit un événement `commit` avec toutes les lignes et suppressions, puis les événements `delete` individuels. Une erreur pendant la préparation asynchrone ou l’écriture produit `write-error` et rejette la promesse. Les erreurs de forme sont rejetées avant la mise en file. Une exception de publication après confirmation produit `view-error`. Elle ne doit pas provoquer une répétition de la transaction déjà validée.

## Vérifier les cas limites

```sh
python3 build.py
node --test tests/project/song_transactions.cjs tests/project/storage_encoding.cjs tests/project/lease.cjs
python3 tests/song_commit.py
python3 tests/history_lease.py
python3 tests/restore_interruption.py
```

Le [test IndexedDB](../tests/song_commit.py) interrompt un lot après le premier succès natif, compte les deux suppressions et les trois écritures à la nouvelle tentative, puis change une scène pendant la lecture de sa troupe. Les [tests du service](../tests/project/song_transactions.cjs) couvrent aussi les lots incomplets, la perte du droit d’écriture, le changement de sélection et l’ordre des sauvegardes. Les contrôles de retour dans l’historique et de restauration complètent ces essais.
