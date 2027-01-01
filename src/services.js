(function (root) {
    'use strict';
    // One writer per origin among V24 pages. This does not coordinate older versions.
    // Each suspended writer leaves one opaque continuity marker. A new
    // writer invalidates it under the same exclusive Web Lock, even if it
    // closes before the first page returns. It never grants access by itself.
    const SUSPENDED = 'DIVA-PULSE-V37-SUSPENDED';
    function suspendMarker() {
        try {
            const marker = root.crypto.randomUUID();
            root.localStorage.setItem(SUSPENDED, marker);
            return marker;
        } catch {
            return null;
        }
    }
    function consumeMarker(expected) {
        try {
            if (expected && root.localStorage.getItem(SUSPENDED) !== expected) return false;
            root.localStorage.removeItem(SUSPENDED);
            return true;
        } catch {
            return !expected;
        }
    }
    let writerLease;
    function acquireWriter(previous) {
        if (!root.document || !root.navigator?.locks?.request)
            return Promise.resolve({ writable: !previous, supported: false });
        if (previous) {
            if (!previous.marker) return Promise.resolve(previous);
            if (previous.renewal) return previous.renewal;
        } else if (writerLease) return writerLease;
        writerLease = new Promise((resolve) => {
            // On a reload Chromium may release the previous tab's lock after
            // the new connection opens. Retry only during startup. A second
            // live editor stays read-only and never steals the first lease.
            const reload =
                !previous && root.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'reload';
            const gaps = reload ? [80, 160, 320, 640, 800] : [];
            const state = { writable: false, supported: true, released: false };
            let timer, unlock;
            const close = (event) => {
                if (event?.persisted && state.writable) state.marker = suspendMarker();
                state.writable = false;
                state.released = true;
                if (timer !== undefined) root.clearTimeout(timer);
                unlock?.();
                resolve(state);
            };
            root.addEventListener('pagehide', close, { once: true });
            const attempt = (i) =>
                root.navigator.locks
                    .request('DIVA-PULSE-V24-WRITER', { ifAvailable: true }, async (lock) => {
                        if (state.released) return;
                        if (!lock && i < gaps.length) {
                            timer = root.setTimeout(() => attempt(i + 1), gaps[i]);
                            return;
                        }
                        state.writable = !!lock && consumeMarker(previous?.marker);
                        resolve(state);
                        if (state.writable)
                            await new Promise((release) => {
                                unlock = release;
                            });
                    })
                    .catch(() => resolve(state));
            attempt(0);
        });
        if (previous) previous.renewal = writerLease;
        return writerLease;
    }
    class Store {
        constructor() {
            this.db = null;
            this.memory = { songs: new Map(), assets: new Map(), settings: new Map(), scores: new Map() };
            this.persistent = false;
            this.invalidated = false;
            this.listeners = new Set();
            this.lastCommitted = new Map();
        }
        watch(fn) {
            this.listeners.add(fn);
            return () => this.listeners.delete(fn);
        }
        emit(event) {
            for (const fn of this.listeners)
                try {
                    fn(event);
                } catch {
                    /* UI listeners must never cancel a committed transaction. */
                }
        }
        guard(store) {
            if (this.invalidated) throw Error(this.reason || 'Stockage fermé : recharger le jeu.');
            if (store && !Object.hasOwn(this.memory, store))
                throw Error('Collection de sauvegarde inconnue.');
        }
        invalidate(message) {
            if (this.invalidated) return;
            this.reason = message;
            this.invalidated = true;
            this.persistent = false;
            const db = this.db;
            this.db = null;
            try {
                db?.close();
            } catch {}
            this.emit({ type: 'unavailable', reason: message });
        }
        async open() {
            if (this.db) return this;
            this.invalidated = false;
            try {
                this.db = await new Promise((resolve, reject) => {
                    let settled = false;
                    const request = root.indexedDB.open('diva-pulse-stage-v2', 2);
                    request.onupgradeneeded = () => {
                        for (const n of Object.keys(this.memory))
                            if (!request.result.objectStoreNames.contains(n))
                                request.result.createObjectStore(n, { keyPath: 'id' });
                    };
                    request.onsuccess = () => {
                        if (settled) {
                            request.result.close();
                            return;
                        }
                        settled = true;
                        resolve(request.result);
                    };
                    request.onerror = () => {
                        if (!settled) {
                            settled = true;
                            reject(request.error);
                        }
                    };
                    request.onblocked = () => {
                        if (!settled) {
                            settled = true;
                            reject(Error('Fermer les autres onglets DIVA PULSE puis recharger.'));
                        }
                    };
                });
                this.db.onversionchange = () =>
                    this.invalidate(
                        'La base a été ouverte par une autre version. Recharger avant de continuer.'
                    );
                this.db.onclose = () =>
                    this.invalidate('Le navigateur a fermé le stockage. Recharger avant de continuer.');
                this.persistent = true;
                this.reason = null;
                this.useLease(await acquireWriter());
                if (this.lease.supported && !this.readOnly && !this.onHistoryReturn) {
                    this.onHistoryReturn = (event) => {
                        if (!event.persisted || !this.lease.released || this.invalidated || this.readOnly)
                            return;
                        this.readOnly = true;
                        this.writerGuard = 'read-only';
                        this.renewing = acquireWriter(this.lease).then((lease) => {
                            if (this.invalidated) return;
                            this.useLease(lease);
                            this.renewing = null;
                            this.emit({ type: 'writer', writable: !this.readOnly });
                        });
                    };
                    root.addEventListener('pageshow', this.onHistoryReturn);
                }
            } catch (e) {
                this.db = null;
                this.reason = e.message;
                this.persistent = false;
            }
            return this;
        }
        useLease(lease) {
            this.lease = lease;
            this.readOnly = !lease.writable;
            this.writerGuard = lease.supported ? (this.readOnly ? 'read-only' : 'locked') : 'unavailable';
        }
        remember(store, value) {
            if (['songs', 'settings'].includes(store))
                this.lastCommitted.set(store + ':' + value.id, structuredClone(value));
        }
        committed(store, id) {
            const v = this.lastCommitted.get(store + ':' + id);
            return v === undefined ? undefined : structuredClone(v);
        }
        // Some ephemeral WebKit profiles allow an IDB transaction but reject all
        // Blob fields. Keep this storage representation private to the asset store.
        decodeAsset(row) {
            const part = row?.blob;
            if (part?.pulseStorage !== 'buffer-v1') return row;
            if (!(part.bytes instanceof ArrayBuffer) || part.bytes.byteLength !== part.length)
                throw Error('Média local incomplet. Restaurer la sauvegarde du morceau.');
            const opts = { type: part.type || '' };
            const blob =
                part.name && typeof File === 'function'
                    ? new File([part.bytes], part.name, { ...opts, lastModified: part.lastModified })
                    : new Blob([part.bytes], opts);
            return { ...row, blob };
        }
        async writeDatabase(db, staged, deletes, hasMedia) {
            const commit = (rows) =>
                new Promise((resolve, reject) => {
                    this.guard();
                    this.assertWritable();
                    if (!this.db || db !== this.db)
                        throw Error('Connexion de stockage renouvelée. Réessayer.');
                    const tx = db.transaction(
                        [...new Set([...rows, ...deletes].map((r) => r[0]))],
                        'readwrite'
                    );
                    let cause;
                    tx.oncomplete = () => resolve();
                    tx.onerror = (e) => {
                        cause ||= e.target.error;
                    };
                    tx.onabort = () => reject(cause || tx.error || Error('Sauvegarde annulée.'));
                    try {
                        for (const [store, id] of deletes) tx.objectStore(store).delete(id);
                        for (const [store, value] of rows) tx.objectStore(store).put(value);
                    } catch (e) {
                        try {
                            tx.abort();
                        } catch {}
                        reject(e);
                    }
                });
            if (!hasMedia || !this.binaryMedia) {
                try {
                    return await commit(staged);
                } catch (e) {
                    // Neither quota errors nor generic aborts can be retried.
                    if (
                        !hasMedia ||
                        e.name !== 'UnknownError' ||
                        !/preparing Blob\/File data/i.test(e.message)
                    )
                        throw e;
                    this.binaryMedia = true;
                }
            }
            const encoded = [];
            for (const [store, value] of staged) {
                const blob = value.blob;
                if (store !== 'assets' || !(blob instanceof Blob)) {
                    encoded.push([store, value]);
                    continue;
                }
                const bytes = await blob.arrayBuffer();
                if (bytes.byteLength !== blob.size) throw Error('Lecture du média incomplète.');
                encoded.push([
                    store,
                    {
                        ...value,
                        blob: {
                            pulseStorage: 'buffer-v1',
                            bytes,
                            length: blob.size,
                            type: blob.type,
                            name: blob.name,
                            lastModified: blob.lastModified,
                        },
                    },
                ]);
            }
            // No await inside the transaction. Every attachment, deletion and song
            // reference still belongs to the same commit, after complete conversion.
            return commit(encoded);
        }
        // Internal reads are used by the head of the queue only. Public
        // readers always wait for older writes, including media conversion.
        async #read(store, id, all = false, remember = false) {
            this.guard(store);
            let result;
            if (!this.db) {
                const data = this.memory[store];
                result = structuredClone(all ? [...data.values()] : data.get(id));
            } else {
                result = await new Promise((resolve, reject) => {
                    const tx = this.db.transaction(store);
                    const source = tx.objectStore(store);
                    const req = all ? source.getAll() : source.get(id);
                    let value;
                    req.onsuccess = () => {
                        value = req.result;
                    };
                    tx.oncomplete = () => resolve(value);
                    tx.onerror = () => reject(tx.error || Error('Lecture impossible.'));
                    tx.onabort = () => reject(tx.error || Error('Lecture interrompue.'));
                });
            }
            if (store === 'assets')
                return all ? result.map((row) => this.decodeAsset(row)) : this.decodeAsset(result);
            // Do this in the read's own task. Awaiting a memory read before
            // remembering it can replace the snapshot of a newer write.
            if (remember) {
                if (all) for (const row of result) this.remember(store, row);
                else if (result) this.remember(store, result);
            }
            return result;
        }

        async get(store, id) {
            if (this.mediaBarrier) await this.mediaBarrier;
            return this.#read(store, id, false, true);
        }

        async all(store) {
            if (this.mediaBarrier) await this.mediaBarrier;
            return this.#read(store, undefined, true, true);
        }

        #songPolicy = null;

        useSongPolicy(capture) {
            if (typeof capture !== 'function' || this.#songPolicy)
                throw Error('Préparation des morceaux absente ou déjà installée.');
            this.#songPolicy = capture;
        }

        assertWritable() {
            if (this.persistent && (this.readOnly || this.lease?.released)) {
                const e = Error(
                    'Lecture seule : une autre fenêtre utilise cette bibliothèque, ou cette page a été suspendue. Exporter les brouillons, fermer les autres fenêtres puis recharger.'
                );
                e.code = 'PULSE_READ_ONLY';
                throw e;
            }
        }
        async put(store, value) {
            return this.atomic([[store, value]]);
        }

        async del(store, id) {
            return this.atomic([], { deletes: [[store, id]] });
        }

        // Snapshot all operations before a hook can read the previous pack.
        // Hooks have access only to detached song values and a read function.
        #snapshot(rows, options) {
            if (
                !Array.isArray(rows) ||
                !options ||
                typeof options !== 'object' ||
                Array.isArray(options) ||
                !Array.isArray(options.deletes ?? [])
            )
                throw Error('Transaction invalide.');

            const key = (name, id) => JSON.stringify([name, id]);
            const writes = new Map(),
                removed = new Set(),
                songs = [];
            const staged = Array.from(rows, (row) => {
                if (!Array.isArray(row) || row.length !== 2) throw Error('Ligne de transaction invalide.');
                const [store, target] = row;
                if (typeof store !== 'string' || !store) throw Error('Collection de sauvegarde inconnue.');
                this.guard(store);
                if (typeof target?.id !== 'string' || !target.id)
                    throw Error('Identifiant de sauvegarde manquant.');
                const snapshot = structuredClone(target);
                writes.set(key(store, snapshot.id), snapshot);
                if (store === 'songs') songs.push({ target, snapshot });
                return [store, snapshot];
            });
            const deletes = Array.from(options.deletes ?? [], (row) => {
                if (!Array.isArray(row) || row.length !== 2)
                    throw Error('Suppression de transaction invalide.');
                const [store, id] = row;
                if (typeof store !== 'string' || !store) throw Error('Collection de sauvegarde inconnue.');
                this.guard(store);
                if (typeof id !== 'string' || !id) throw Error('Identifiant de suppression manquant.');
                const k = key(store, id);
                if (removed.has(k) || writes.has(k))
                    throw Error('Suppression dupliquée ou en conflit avec une écriture.');
                removed.add(k);
                return [store, id];
            });

            // Restoration includes preference/draft rows. As in older builds,
            // these songs must never inherit the current user's default cast.
            const restoring = staged.some(([name]) => name === 'settings');
            const prepare = songs.length ? this.#songPolicy?.(songs, { restoring }) : null;
            const read = async (store, id) => {
                const k = key(store, id);
                if (removed.has(k)) return undefined;
                if (writes.has(k)) return structuredClone(writes.get(k));
                return this.#read(store, id);
            };
            return { staged, deletes, prepare, read };
        }

        async #commit({ staged, deletes, prepare, read }) {
            let publish;
            try {
                if (this.renewing) await this.renewing;
                this.guard();
                this.assertWritable();
                const db = this.db;
                if (prepare) {
                    publish = await prepare(read);
                    this.guard();
                    this.assertWritable();
                    if (db !== this.db) throw Error('Connexion de stockage renouvelée. Réessayer.');
                }
                if (!db) {
                    for (const [store, id] of deletes) this.memory[store].delete(id);
                    for (const [store, value] of staged) this.memory[store].set(value.id, value);
                } else {
                    const media =
                        typeof Blob === 'function' &&
                        staged.some(([name, value]) => name === 'assets' && value.blob instanceof Blob);
                    await this.writeDatabase(db, staged, deletes, media);
                }
            } catch (reason) {
                let error = reason;
                if (error.name === 'QuotaExceededError') {
                    const message =
                        'Stockage plein. Aucune modification enregistrée. Exporte une copie depuis les réglages, puis libère de l’espace.';
                    error = Object.assign(new Error(message, { cause: error }), { name: error.name });
                }
                this.emit({ type: 'write-error', error, rows: staged, deletes });
                throw error;
            }

            // A successful request is not a commit. Notify only after the
            // transaction's complete event, never between individual requests.
            for (const [store, id] of deletes) this.lastCommitted.delete(store + ':' + id);
            for (const [store, value] of staged) this.remember(store, value);
            try {
                publish?.();
            } catch (error) {
                // Publication is an in-memory update. A view error cannot
                // undo an already committed write or invite a duplicate retry.
                this.emit({ type: 'view-error', error });
            }
            this.emit({ type: 'commit', rows: staged, deletes });
            for (const [store, id] of deletes) this.emit({ type: 'delete', store, id });
        }

        async atomic(rows, options = {}) {
            this.guard();
            if (this.reason?.startsWith('La base a été ouverte')) throw Error(this.reason);
            const change = this.#snapshot(rows, options);
            if (!change.staged.length && !change.deletes.length) return;

            // Reserve a position before any asynchronous work. A slower
            // inherited cast or Blob must never overtake a later save.
            const previous = this.mediaBarrier;
            let release;
            const barrier = (this.mediaBarrier = new Promise((resolve) => {
                release = resolve;
            }));
            try {
                // Start an idle transaction in the calling task (notably on
                // pagehide). Observers and subsequent calls see the barrier.
                if (previous) await previous;
                await this.#commit(change);
            } finally {
                if (this.mediaBarrier === barrier) this.mediaBarrier = null;
                release();
            }
        }
    }
    const AudioTransport =
        root.PulseAudioTransport ||
        (typeof require === 'function' && typeof module !== 'undefined'
            ? require('./audio-transport.js')
            : undefined);
    async function fingerprint(file) {
        const bytes = await file.arrayBuffer();
        if (root.crypto?.subtle) {
            let b = await crypto.subtle.digest('SHA-256', bytes);
            return 'sha256:' + Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, '0')).join('');
        }
        let a = new Uint8Array(bytes),
            h = 2166136261;
        for (const v of a) h = Math.imul(h ^ v, 16777619);
        return `fnv32:${a.length}:${(h >>> 0).toString(16)}`;
    }
    function blobToBase64(blob) {
        return new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result.split(',')[1]);
            r.onerror = () => rej(r.error);
            r.readAsDataURL(blob);
        });
    }
    function base64ToBlob(text, type) {
        if (typeof text !== 'string' || text.length > 160 * 1024 * 1024)
            throw Error('Ressource de sauvegarde trop volumineuse.');
        const bin = atob(text),
            out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return new Blob([out], { type: type || 'application/octet-stream' });
    }
    function download(data, name, type = 'application/json') {
        let blob = data instanceof Blob ? data : new Blob([data], { type }),
            url = URL.createObjectURL(blob),
            a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    function wave(buffer, bins = 1600) {
        const a = buffer.getChannelData(0),
            span = Math.max(1, Math.floor(a.length / bins)),
            out = [];
        for (let b = 0; b < bins; b++) {
            let peak = 0;
            for (let i = b * span; i < Math.min(a.length, (b + 1) * span); i += 4)
                peak = Math.max(peak, Math.abs(a[i]));
            out.push(peak);
        }
        return out;
    }
    root.PulseServices = { Store, AudioTransport, fingerprint, blobToBase64, base64ToBlob, download, wave };
})(globalThis);
