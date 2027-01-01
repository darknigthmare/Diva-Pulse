/* Synthetic negative cases are applied in memory to the current source, not to the bundle. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadSources, scan, verify } = require('../tools/check_interfaces.cjs');
const sources = loadSources();
const files = sources.map(scan);

function replace(file, pattern, value) {
    const original = sources.find((s) => s.file === file);
    const code = original.code.replace(pattern, value);
    assert.notEqual(code, original.code, 'Fixture out of date: ' + file);
    return files.map((entry) => (entry.file === file ? scan({ file, code }) : entry));
}
function inject(code) {
    return [...files, scan({ file: 'fixture.js', code })];
}
test('Real source order and all four extension targets are inspected', () => {
    const report = verify(files);
    assert.ok(report.modules >= 115);
    assert.ok(report.installers >= 22);
    assert.ok(report.extensions.App >= 110);
    assert.ok(report.extensions.Editor >= 13);
    assert.ok(report.extensions.AudioTransport >= 2);
    assert.ok(report.extensions.JudgeEngine >= 1);
});
test('A module read at startup cannot refer to a script inserted later', () => {
    const core = files.find((f) => f.file === 'core.js');
    assert.throws(() => verify([...files.filter((f) => f !== core), core]), /PulseCore lu avant/);
    assert.throws(
        () => verify(inject('function readLater(){return globalThis.PulseTypo}')),
        /introuvable PulseTypo/
    );
    assert.throws(() => verify(inject('window.PulseServices={}')), /PulseServices déjà défini/);
});
test('A top-level namespace exported by the offline vendor is inspected without executing it', () => {
    assert.doesNotThrow(() => verify(inject('var PulseExternal = {}; window.PulseAdapter=PulseExternal;')));
    assert.throws(
        () => verify(inject('function local(){var PulseLocal={};return PulseLocal}')),
        /introuvable PulseLocal/
    );
});
test('Missing and mistyped relays fail before a user visits that screen', () => {
    assert.throws(
        () => verify(replace('mmd-import-app.js', /wrap\(\s*['"]renderMMD['"]/, "wrap('renderMMDTypo'")),
        /App.renderMMDTypo/
    );
    assert.throws(
        () => verify(replace('live-app.js', /ewrap\(\s*['"]save['"]/, "ewrap('noSave'")),
        /Editor.noSave/
    );
    assert.throws(
        () => verify(replace('precision-app.js', /audioCommand\(\s*['"]stop['"]/, "audioCommand('stopp'")),
        /AudioTransport.stopp/
    );
    assert.throws(
        () => verify(replace('live-app.js', /(['"])reset\1\s*,\s*\(reset/, "'resset',(reset")),
        /JudgeEngine.resset/
    );
});
test('Script order alone does not ensure the MMD editor is installed first', () => {
    const reorder = replace(
        'app.js',
        /(if\s*\(root.PulseV19\)[^\n]+)([\s\S]+?)(if\s*\(root.PulseMMDImportApp\)[^\n]+)/,
        '$3$2$1'
    );
    assert.throws(() => verify(reorder), /installée trop tard App.renderMMD/);
    assert.throws(
        () => verify(replace('app.js', /root\.PulseSongTransactions\.install\(app\);/, '')),
        /Politique de sauvegarde absente/
    );
});
test('Changing the storage signature and replacing a method via a computed key both fail', () => {
    assert.throws(
        () => verify(replace('services.js', /async atomic\([^)]*\)/, 'async atomic(rows)')),
        /Contrat Store.atomic/
    );
    assert.throws(() => verify(replace('services.js', /async del\(/, 'async lost(')), /Contrat Store.del/);
    assert.throws(() => verify(inject('app.store.notHere(12)')), /Store.notHere inconnue/);
    for (const code of [
        'app.store[id]=fn',
        'app.store.atomic=fn',
        'Object.assign(app.store,patch)',
        'Store.prototype.get=fn',
    ]) {
        assert.throws(() => verify(inject(code)), /Remplacement direct/);
    }
});
test('The source label is included when a script is invalid', () => {
    assert.throws(() => scan({ file: 'broken.js', code: 'function a(' }), /broken\.js/);
});
