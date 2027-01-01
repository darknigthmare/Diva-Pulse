/* ARC-01. Run the two production song transformations together. Neither
 * may lose an operation or publish a scene before storage confirms success. */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../src/core.js');
require('../../src/creator.js');
require('../../src/live-core.js');
require('../../src/precision-core.js');
require('../../src/automap-core.js');
require('../../src/v10-core.js');
require('../../src/director-core.js');
require('../../src/services.js');
const { Store } = globalThis.PulseServices;
const A = require('../../src/autoshow-core.js');
require('../../src/mmd-audit.js');
const { install } = require('../../src/song-transactions.js');

const actor = { id: 'robot', blob: new Blob(['robot']), kind: 'model' };
const cast = {
    id: 'cast',
    title: 'Atelier',
    scene: {
        mmd: {
            id: 'pack',
            assetIds: ['robot'],
            files: [{ id: 'robot', name: 'Robot.pmd', role: 'model', info: {} }],
        },
    },
};
function song(id = 's') {
    return {
        id,
        title: 'Test ' + id,
        duration: 12,
        bpm: 120,
        charts: [
            C.validateChart({
                id: 'c',
                notes: [
                    { time: 2, lane: 1 },
                    { time: 7, lane: 0 },
                ],
            }),
        ],
        scene: { events: [], stage: 'arena', dance: 'step', camera: 'auto' },
    };
}
async function fixture() {
    const store = new Store();
    await store.atomic([
        ['assets', actor],
        ['songs', cast],
        ['settings', { id: 'draft' }],
        ['scores', { id: 'stale' }],
    ]);
    const app = {
        store,
        song: null,
        stage: {},
        songs: [cast],
        settings: { autoShowImport: true, mmdDefaultSourceId: 'cast' },
    };
    install(app);
    const events = [];
    store.watch((e) => events.push(e));
    return { app, s: store, events };
}
function latch() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

test('Put enters the same contract once, with the inherited model visible to Auto Show', async (t) => {
    const { app, s, events } = await fixture(),
        target = song();
    assert.throws(() => install(app), /déjà installée/);
    const prepare = t.mock.method(A, 'prepare');
    const original = s.atomic;
    let calls = 0;
    s.atomic = function (...args) {
        calls++;
        return original.apply(this, args);
    };
    app.song = target;
    await s.put('songs', target);
    assert.equal(calls, 1);
    assert.equal(prepare.mock.calls.length, 1);
    assert.equal(prepare.mock.calls[0].arguments[0].scene.mmd.id, 'pack');
    assert.equal(target.scene.mmdInheritedFrom.songId, 'cast');
    assert.equal(target.scene.autoShow.packId, 'pack');
    assert.deepEqual(app.stage.autoShowPlan, target.scene.autoShow);
    const saved = s.committed('songs', target.id);
    assert.deepEqual(target, saved);
    assert.deepEqual(
        events.map((e) => e.type),
        ['commit']
    );
    target.scene.mmd.assetIds.length = 0;
    app.stage.autoShowPlan.seed = 999;
    assert.deepEqual(await s.get('songs', 's'), saved, 'working copies must not alias storage');
});
test('Both extension paths preserve other stores and every deletion, including deletes-only batches', async (t) => {
    const { s, events } = await fixture(),
        one = song(),
        two = song('t');
    const prepare = t.mock.method(A, 'prepare');
    const score = { id: 'record', combo: 8 };
    const options = {
        deletes: [
            ['settings', 'draft'],
            ['scores', 'stale'],
        ],
    };
    const expected = structuredClone(options.deletes);
    const rows = [
        ['songs', one],
        ['assets', { id: 'extra', blob: new Blob(['x']) }],
        ['scores', score],
        ['songs', two],
    ];
    const promise = s.atomic(rows, options);
    rows.length = 0;
    options.deletes[0][1] = 'wrong';
    score.combo = -1;
    await promise;
    assert.equal(prepare.mock.calls.length, 2);
    assert.deepEqual(
        events.map((e) => e.type),
        ['commit', 'delete', 'delete']
    );
    assert.deepEqual(events[0].deletes, expected);
    assert.deepEqual(
        events[0].rows.map(([store, row]) => [store, row.id]),
        [
            ['songs', 's'],
            ['assets', 'extra'],
            ['scores', 'record'],
            ['songs', 't'],
        ]
    );
    assert.equal((await s.get('scores', 'record')).combo, 8);
    assert.equal((await s.get('assets', 'extra')).blob.size, 1);
    for (const [name, id] of expected) assert.equal(await s.get(name, id), undefined);
    assert.ok(one.scene.mmd && two.scene.mmd);
    await s.del('scores', 'record');
    assert.deepEqual(events.at(-2).rows, []);
    assert.deepEqual(events.at(-2).deletes, [['scores', 'record']]);
    assert.equal(prepare.mock.calls.length, 2);
});
test('Restoration, built-ins and authored cuts never acquire an unrelated pack', async () => {
    const { app, s } = await fixture(),
        restored = song();
    await s.atomic([
        ['settings', { id: 'import' }],
        ['songs', restored],
    ]);
    assert.equal(restored.scene.mmd, undefined);
    for (const [i, extra] of [
        { builtin: true },
        { scene: { events: [{ time: 0, camera: 'wide' }] } },
        { scene: { modelAsset: 'actor' } },
        { scene: { mmdDirector: { enabled: false } } },
    ].entries()) {
        const candidate = { ...song('probe' + i), ...extra };
        await s.put('songs', candidate);
        assert.equal(candidate.scene.mmd, undefined);
    }
    const old = song('existing');
    app.songs.push(old);
    await s.put('songs', old);
    assert.equal(old.scene.mmd, undefined);
});
test('No inheritance from a missing media item, a deleted cast or a deletion in the same commit', async () => {
    for (const deletes of [[['songs', 'cast']], [['assets', 'robot']]]) {
        const { s } = await fixture(),
            item = song();
        await s.atomic([['songs', item]], { deletes });
        assert.equal(item.scene.mmd, undefined);
        assert.equal((await s.get('songs', 's')).scene.autoShow.packId, null);
        const other = song('other');
        await s.put('songs', other);
        assert.equal(other.scene.mmd, undefined);
    }
});
test('Preparation of the entire batch finishes before any writes or removals', async (t) => {
    const { s, events } = await fixture(),
        first = song(),
        second = song('b');
    const original = A.prepare;
    t.mock.method(A, 'prepare', (item, options) => {
        if (item.id === 'b') throw Error('refused second scene');
        return original(item, options);
    });
    await assert.rejects(
        s.atomic(
            [
                ['songs', first],
                ['songs', second],
            ],
            { deletes: [['settings', 'draft']] }
        ),
        /refused/
    );
    assert.deepEqual(
        events.map((e) => e.type),
        ['write-error']
    );
    assert.equal(first.scene.mmd, undefined);
    assert.equal(await s.get('songs', 's'), undefined);
    assert.equal((await s.get('settings', 'draft')).id, 'draft');
    assert.equal(s.committed('songs', 'b'), undefined);
    await s.put('songs', first);
    assert.equal(first.scene.mmd.id, 'pack');
});

test('A later edit cannot be overtaken by an earlier asynchronous batch; a failure releases readers', async () => {
    const s = new Store(),
        entered = latch(),
        allow = latch(),
        trace = [];
    await s.put('settings', { id: 'left' });
    s.useSongPolicy((records) => async (read) => {
        const item = records[0].snapshot;
        trace.push('start ' + item.title);
        if (item.title === 'early') {
            entered.resolve();
            await allow.promise;
            throw Error('stale pack');
        }
        assert.equal((await read('settings', 'left')).id, 'left');
        trace.push('ready ' + item.title);
    });
    const first = s.atomic([['songs', { id: 's', title: 'early' }]], { deletes: [['settings', 'left']] });
    await entered.promise;
    const second = s.put('songs', { id: 's', title: 'late' });
    const found = s.get('songs', 's');
    assert.deepEqual(trace, ['start early']);
    allow.resolve();
    await assert.rejects(first, /stale pack/);
    await second;
    assert.equal((await found).title, 'late');
    assert.deepEqual(trace, ['start early', 'start late', 'ready late']);
    assert.equal(s.mediaBarrier, null);
});

test('A pending save snapshots notes, preferences and deletions without overwriting later in-place edits', async () => {
    const { app, s } = await fixture(),
        target = song();
    app.song = target;
    const request = s.atomic([['songs', target]], { deletes: [['settings', 'draft']] });
    target.scene.camera = 'close';
    target.charts[0].title = 'Editing';
    app.settings.autoShowImport = false;
    app.settings.mmdDefaultSourceId = null;
    await request;
    const stored = await s.get('songs', 's');
    assert.ok(stored.scene.autoShow);
    assert.equal(stored.scene.mmd.id, 'pack');
    assert.equal(stored.scene.camera, 'auto');
    assert.notEqual(stored.charts[0].title, 'Editing');
    assert.equal(target.scene.camera, 'close');
    assert.equal(target.scene.mmd, undefined);
    assert.equal(app.stage.autoShowPlan, undefined);
    assert.equal(await s.get('settings', 'draft'), undefined);
});
test('Switching songs mid-save keeps the newly selected stage and leaves its show unchanged', async () => {
    const { app, s } = await fixture(),
        target = song();
    app.song = target;
    const request = s.put('songs', target);
    app.song = song('elsewhere');
    const chosen = (app.stage.autoShowPlan = { id: 'manual' });
    await request;
    assert.equal(app.stage.autoShowPlan, chosen);
    assert.ok(target.scene.autoShow);
});
test('Losing the writer lease while resolving the source aborts all stores', async () => {
    const { s, events } = await fixture(),
        target = song();
    s.persistent = true;
    const request = s.atomic([['songs', target]], { deletes: [['settings', 'draft']] });
    s.readOnly = true;
    await assert.rejects(request, (e) => e.code === 'PULSE_READ_ONLY');
    assert.equal(target.scene.autoShow, undefined);
    assert.equal(await s.get('songs', 's'), undefined);
    assert.equal((await s.get('settings', 'draft')).id, 'draft');
    assert.deepEqual(
        events.map((e) => e.type),
        ['write-error']
    );
});
test('An observer cannot turn a committed transaction into a failed write', async () => {
    const s = new Store(),
        events = [];
    s.watch((e) => events.push(e.type));
    s.useSongPolicy(() => async () => () => {
        throw Error('disposed view');
    });
    await s.put('songs', song());
    assert.equal((await s.get('songs', 's')).id, 's');
    assert.deepEqual(events, ['view-error', 'commit']);
});
test('Malformed and sparse batches cannot partly change the temporary store', async () => {
    const { s, events } = await fixture();
    // These have actual missing indexes, distinct from an explicit undefined.
    const writes = [['songs', song()]];
    writes[2] = ['settings', { id: 'second' }];
    const deletes = [['settings', 'draft']];
    deletes.length = 2;
    for (const rows of [
        writes,
        [
            ['songs', song()],
            ['', { id: 'bad' }],
        ],
        [
            ['songs', song()],
            ['other', { id: 'bad' }],
        ],
        [
            ['songs', song()],
            ['settings', {}],
        ],
    ])
        await assert.rejects(s.atomic(rows));
    await assert.rejects(s.atomic([['songs', song()]], { deletes }));
    await assert.rejects(s.atomic([['songs', song()]], { deletes: [['songs', 's']] }));
    assert.equal(await s.get('songs', 's'), undefined);
    assert.ok(await s.get('settings', 'draft'));
    assert.equal(events.length, 0);
});

test('An earlier memory read cannot put the rollback snapshot behind a completed write', async () => {
    for (const read of ['get', 'all']) {
        const s = new Store();
        await s.put('settings', { id: 'demo', tick: 0 });
        const reading = s[read]('settings', 'demo');
        const writing = s.put('settings', { id: 'demo', tick: 1 });
        const value = await reading;
        await writing;
        assert.equal((read === 'all' ? value[0] : value).tick, 0);
        assert.equal(s.committed('settings', 'demo').tick, 1);
    }
});
