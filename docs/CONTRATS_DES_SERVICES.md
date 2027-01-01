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

## Prolonger une commande de l’application

Les modules de l’interface installent leurs commandes dans l’ordre du [gabarit](../src/template.html). La dernière extension installée reçoit l’appel en premier. Chaque instance conserve ses méthodes et chaque appel, ses propres arguments.

```js
const wrap = globalThis.PulseExtensions.forTarget(app);
wrap('startGame', async function (next, mode = 'play', practice = null) {
    if (mode === 'practice' && !practice) return false;
    return next(mode, practice);
});
```

- `next()` transmet les arguments originaux, y compris les options apparues dans une version ultérieure.
- `next(mode, practice)` remplace les deux premières valeurs. Les autres restent intactes. Transmettre explicitement `undefined` remplace la valeur correspondante. Le troisième argument de `startGame` est réservé au replay.
- Appeler `next` une seule fois quand la commande doit continuer. Un abandon explicite se termine avant cet appel. Le relais conserve le destinataire, la valeur renvoyée et les erreurs synchrones ou asynchrones. Après un `await`, vérifier que la prise ou la sélection est toujours active avant toute publication.
- Pour une sauvegarde, utiliser le service transactionnel décrit plus haut. Une extension d’interface ne peut pas garantir l’atomicité d’un second lot de données.

Les [tests du relais](../tests/project/extensions.cjs) couvrent les appels simultanés, les substitutions et les refus. Le [parcours navigateur](../tests/extension_order.py) compte les extensions du vrai document et vérifie qu’un dernier argument traverse la bibliothèque, les réglages, les fenêtres, le jeu et les résultats une seule fois. La relecture doit redonner les 1 000 points de la prise.

```sh
node --test tests/project/extensions.cjs
python3 tests/extension_order.py
```

Le studio possède la clé du brouillon à effacer. Enregistrer une partition transmet les autres options et conserve la ligne qui correspondrait à une clé étrangère. Les commandes de l’éditeur, de la lecture Web Audio et du redémarrage de l’entraînement passent par le même relais.

Un changement de version IndexedDB ferme la connexion par `Store.invalidate`. Le service signale `unavailable` une fois. L’interface l’écoute, affiche **STOCKAGE FERMÉ** et met en pause la partie. Il faut recharger le jeu pour reprendre. Le parcours provoque réellement cette situation dans une origine temporaire et vérifie le refus de `get`, `all`, `put`, `del` et `atomic`. L’adaptateur AutoMap stéréo est indépendant de l’analyse mono historique, qui retient le canal le plus énergique pour éviter l’annulation de deux signaux opposés.

## Contrôle des interfaces et du formatage

Le jeu, son lanceur et la génération HTML restent autonomes. Les deux outils de développement sont verrouillés par `package-lock.json`. Node 22 installe Biome et Acorn pour l’analyse de code.

```sh
npm ci --include=dev --ignore-scripts --no-audit --no-fund
python3 build.py
npm run check:code
```

- **Code exécuté.** [Biome](../biome.json) vérifie les scripts source et le service worker compilé `sw.js`. Son gabarit `src/offline-worker.js` contient des emplacements que seul le build remplit. Les cinq variables globales historiques autorisées sont vérifiées dans le document autonome par l’analyse des modules. Les variables locales inconnues ou inutilisées, les erreurs de syntaxe et les chemins inaccessibles font échouer le contrôle.
- **Interfaces.** [Le contrôle Acorn](../tools/check_interfaces.cjs) lit l’ordre exact des scripts inclus dans `index.html`. Il contrôle la disponibilité des modules au chargement, l’ordre des installateurs, les noms de méthodes relayées et la signature du stockage. Il signale les remplacements directs de `app.store`. Le parcours sur une origine IndexedDB isolée vérifie ensuite les effets réels des appels. Les [tests du contrôle](../tests/interfaces.cjs) injectent les erreurs en mémoire.
- **Mise en forme.** `npm run format` écrit uniquement les fichiers énumérés dans `formatter.includes` et la configuration de l’outil. Ce périmètre commence par le stockage, l’horloge audio, le relais et les tests associés. Les anciens modules entrent dans ce périmètre à mesure de leur révision. `npm run check:code` vérifie le résultat sans écrire. Après une modification de source, relancer le build et les tests fonctionnels.

Les appels construits dynamiquement à partir de données utilisateur et les promesses concurrentes exigent aussi les tests d’exécution. Le contrôle statique ne prédit pas l’état de la connexion ni celui d’une partie en cours.
