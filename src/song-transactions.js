/* ARC-01/02. A song can receive a default cast and an automatic show.
 * Neither feature owns the transaction or the other stores in the batch. */
(function (root) {
    'use strict';

    function install(app) {
        const { PulseMMDAudit: audit, PulseAutoShow: shows } = root;
        const latest = new WeakMap();

        // Capture intent synchronously. The source song and its media are
        // read within the queue, after any earlier write has completed.
        app.store.useSongPolicy((songs, { restoring }) => {
            const enabled = app.settings.autoShowImport !== false;
            const sourceId = !restoring && app.settings.mmdDefaultSourceId;
            const known = sourceId && new Set(app.songs.map((song) => song.id));
            const selected = app.song;
            const token = {};
            const changes = songs.map(({ target, snapshot }) => {
                latest.set(target, token);
                return {
                    target,
                    snapshot,
                    scene: target.scene,
                    previous: JSON.stringify(snapshot.scene),
                    inherit:
                        !!sourceId &&
                        !known.has(snapshot.id) &&
                        sourceId !== snapshot.id &&
                        audit.canInherit(snapshot),
                };
            });

            async function sourceForBatch(read) {
                if (!changes.some((change) => change.inherit)) return null;
                const song = await read('songs', sourceId);
                const ids = song?.scene?.mmd?.assetIds;
                if (!ids?.length) return null;
                for (const id of new Set(ids)) {
                    const asset = await read('assets', id);
                    if (!asset?.blob) return null;
                }
                return song;
            }

            return async function prepare(read) {
                const source = await sourceForBatch(read);
                for (const { snapshot, inherit } of changes) {
                    const song = inherit && source ? audit.attachDefault(snapshot, source) : snapshot;
                    const next = shows.prepare(song, { enabled });
                    if (next.scene !== undefined) snapshot.scene = next.scene;
                }

                // Callers continue to edit while a transaction is in flight.
                // Publish only to the same, still unedited working copy.
                return function publish() {
                    for (const { target, snapshot, scene, previous } of changes) {
                        if (
                            latest.get(target) !== token ||
                            target.id !== snapshot.id ||
                            target.scene !== scene ||
                            JSON.stringify(scene) !== previous ||
                            snapshot.scene === undefined
                        )
                            continue;
                        const plan = snapshot.scene?.autoShow;
                        if (!Object.isFrozen(target)) target.scene = structuredClone(snapshot.scene);
                        if (
                            !restoring &&
                            selected === app.song &&
                            selected?.id === snapshot.id &&
                            app.stage
                        ) {
                            app.stage.autoShowPlan = plan?.mode === 'off' ? null : structuredClone(plan);
                        }
                    }
                };
            };
        });
    }

    root.PulseSongTransactions = { install };
    if (typeof module !== 'undefined') module.exports = root.PulseSongTransactions;
})(globalThis);
