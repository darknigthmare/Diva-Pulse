/* ARC-01/02. One relay serves the app, its optional paths and async commits. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { forTarget } = require('../../src/app-extensions.js');

test('An older extension replaces its known prefix, with the original receiver and remaining options', () => {
    const app = {
        write(...args) {
            assert.equal(this, app);
            return args;
        },
    };
    const options = { deletes: [['settings', 'old']] },
        token = Symbol('caller'),
        call = forTarget(app);
    call('write', function (next, rows) {
        assert.equal(this, app);
        return next([...rows, 'inner']);
    });
    call('write', (next, rows) => next([...rows, 'outer']));
    call('write', (next) => next());
    const detached = app.write;
    const r = detached(['source'], options, undefined, token);
    assert.deepEqual(r, [['source', 'outer', 'inner'], options, undefined, token]);
    assert.equal(r[1], options);
});
test('Two overlapping promises keep their own arguments, including an explicit undefined', async () => {
    const app = {
        select(name, opts, key) {
            return { name, opts, key };
        },
    };
    const releases = new Map();
    forTarget(app)('select', async (next, name) => {
        await new Promise((resolve) => releases.set(name, resolve));
        return next(name.toUpperCase(), undefined);
    });
    const slow = app.select('a', 'stale', 1),
        fast = app.select('b', 'fresh', 2);
    releases.get('b')();
    assert.deepEqual(await fast, { name: 'B', opts: undefined, key: 2 });
    releases.get('a')();
    assert.deepEqual(await slow, { name: 'A', opts: undefined, key: 1 });
});
test('The handler can gate an operation or reject it without a second implicit call', async () => {
    const calls = [],
        fault = new Error('storage');
    const app = {
        save(...args) {
            calls.push(args);
            if (args[0] === 'fault') throw fault;
            return 7;
        },
    };
    const wrap = forTarget(app);
    wrap('save', (next, action) => (action === 'cancel' ? false : next()));
    assert.equal(app.save('cancel'), false);
    assert.equal(app.save('commit'), 7);
    assert.throws(
        () => app.save('fault'),
        (e) => e === fault
    );
    wrap('save', async (next) => next());
    await assert.rejects(app.save('fault', 42), (e) => e === fault);
    assert.deepEqual(calls, [['commit'], ['fault'], ['fault', 42]]);
    assert.throws(() => wrap('typo', () => {}), /typo/);
    assert.throws(() => wrap('save', null), /save/);
});
