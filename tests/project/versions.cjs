/* ARC-04. Exercise public readers, including the declarations nested in
 * archives. A correct signature on a backup does not imply a known schema. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const C = require('../../src/core.js');
require('../../src/creator.js');
require('../../src/live-core.js');
require('../../src/precision-core.js');
const B = require('../../src/bundle-core.js');
const F = require('../../src/face-core.js');
const D = require('../../src/director-workflow.js');
const M = require('../../src/mmd-core.js');
const { Stage } = require('../../src/stage.js');

const chart = C.validateChart({ id: 'c', notes: [{ time: 1, lane: 0 }] });
const owner = { id: 's', duration: 3, charts: [chart], scene: {} };
const backup = (values) =>
    structuredClone({ format: 'DIVA-PULSE-LIBRARY', version: 5, songs: [owner], assets: [], ...values });
const track = { version: 25, mode: 'manual', duration: 3, keys: [{ time: 2, open: 0.5 }] };
const face = { version: 26, songId: owner.id, cursor: 1, updated: 1, track };
const physics = {
    version: 28,
    songId: owner.id,
    cursor: 1,
    updated: 1,
    baseSignature: 'x',
    settings: { version: 27 },
};
const document = (track) => ({ format: 'DIVA-PULSE-FACE', version: track.version, track });
const scenes = (scene) => ({ songs: [{ ...owner, scene }] });
const future = 999;
const binary = (name) => new Uint8Array(fs.readFileSync('examples/' + name)).buffer;

test('Unversioned archives inside a supported envelope still open, without altering the source', () => {
    for (const version of B.LIBRARY_VERSIONS) {
        const raw = backup({
            version,
            ...scenes({ secondaryPhysics27: { enabled: false }, faceTrack: { mode: 'off' } }),
            faceDrafts: [{ ...face, version: undefined }],
            physicsDrafts: [{ ...physics, version: undefined }],
        });
        const before = structuredClone(raw);
        assert.equal(B.validateLibrary(raw), raw);
        assert.deepEqual(raw, before);
    }
});
test('All four facial documents keep their native features and detach the external guide', () => {
    const cue = { from: 1, to: 2, vowel: 'A' };
    for (const [version, extra] of [
        [25, {}],
        [26, { visemes: [cue] }],
        [27, { emotion: 'joy' }],
        [28, { visemes: [{ ...cue, vowel: 'MBP' }] }],
    ]) {
        const raw = document({ ...track, ...extra, version, sourceAsset: 'other-computer' });
        const restored = F.readDocument(raw, 4);
        assert.equal(restored.version, version);
        assert.equal(restored.duration, 4);
        assert.equal(restored.sourceAsset, null);
        assert.equal(raw.track.sourceAsset, 'other-computer');
    }
    const edit = { ...track, emotion: 'joy' };
    assert.equal(F.validate(edit).version, 27, 'in-editor promotion');
    assert.throws(() => F.readDocument(document(edit), 3), /minimale V27/);
    assert.throws(
        () => F.readDocument({ ...document(track), track: { ...track, version: 28 } }, 3),
        /supérieure/
    );
    assert.throws(() => F.readDocument({ ...document(track), track: null }, 3), /absente/);
    assert.throws(() => F.readDocument({ ...document(track), format: 'DIVA-PULSE' }, 3), /DIVA-PULSE-FACE/);
});
test('Both levels of standalone Director and facial files reject unknown versions', () => {
    const project = { format: 'DIVA-PULSE-DIRECTOR', version: 20, director: { version: 20 } };
    for (const version of [0, null, '25', future, true, 25.25]) {
        assert.throws(() => F.readDocument({ ...document(track), version }, 3), /V25 à V28/);
        assert.throws(() => F.readDocument(document({ ...track, version }), 3), /V25 à V28/);
        assert.throws(
            () => F.readDocument({ ...document(track), track: { ...track, version } }, 3),
            /Version de piste/
        );
        assert.throws(() => D.readProject({ ...project, version }, 3, []), /version Director/);
        assert.throws(() => D.readProject({ ...project, director: { version } }, 3, []), /Version interne/);
    }
    assert.throws(
        () => D.readProject({ ...project, director: { format: 'other' } }, 3, []),
        /Format interne/
    );
});
test('JSON archives and correctly digested binary archives reject the same unknown formats by path', async () => {
    const next = { ...chart, version: future };
    const controls = [
        [scenes({ faceTrack: { ...track, version: future } }), /scene\.faceTrack.*[Vv]ersion/],
        [scenes({ faceTrack: { ...track, format: 'other' } }), /scene\.faceTrack.*[Ff]ormat/],
        [scenes({ secondaryPhysics27: { version: '27' } }), /secondaryPhysics27.*[Vv]ersion/],
        [scenes({ mmdDirector: { format: 'other' } }), /mmdDirector\.format/],
        [scenes({ autoShow: { version: future } }), /autoShow.*[Vv]ersion/],
        [scenes({ autoShow: { version: 20, director: { version: future } } }), /autoShow\.director\.version/],
        [{ faceDrafts: [{ ...face, version: future }] }, /faceDrafts\[0\].*[Vv]ersion/],
        [{ faceDrafts: [{ ...face, track: { ...track, version: future } }] }, /faceDrafts\[0\].*[Vv]ersion/],
        [{ physicsDrafts: [{ ...physics, version: future }] }, /physicsDrafts.*[Vv]ersion/],
        [{ physicsDrafts: [{ ...physics, settings: { version: future } }] }, /physicsDrafts.*[Vv]ersion/],
        [{ drafts: [{ songId: 's', originalId: 'c', chart: next }] }, /drafts\[0\].*partition/],
        [{ catalog: [{ charts: [next] }] }, /catalog.*partition/],
        [{ songs: [{ ...owner, charts: [next] }] }, /charts\[0\].*partition/],
    ];
    for (const [parts, message] of controls) {
        const raw = backup(parts),
            original = structuredClone(raw);
        assert.throws(() => B.validateLibrary(raw), message);
        assert.deepEqual(raw, original);
        const blob = await B.pack(raw, []);
        await assert.rejects(B.unpack(blob), message);
    }
});

test('A future editor is not silently downgraded by MIDI, replay or catalogue import', () => {
    const bytes = Buffer.from(C.exportMIDI(chart));
    assert.equal(C.parseMIDI(bytes).nativeChart.id, chart.id);
    function replace(from, to) {
        const copy = Buffer.from(bytes);
        assert.equal(from.length, to.length);
        const offset = copy.indexOf(from);
        assert.ok(offset > 0);
        copy.write(to, offset);
        return copy;
    }
    assert.throws(() => C.parseMIDI(replace('"version":4', '"version":9')), /Version de partition/);
    assert.throws(
        () => C.parseMIDI(replace('"format":"DIVA-PULSE"', '"format":"FUTR-PULSE"')),
        /Format de partition/
    );
    // A damaged optional MIDI comment still leaves standard notes playable.
    const std = C.parseMIDI(replace('DIVA-PULSE-CHART:{', 'DIVA-PULSE-CHART:['));
    assert.ok(std.warnings.some((w) => w.includes('Métadonnées natives')) && std.notes.length === 1);
    const replay = { format: 'DIVA-PULSE-REPLAY', inputs: [], chart, version: 1, endTime: 2 };
    assert.throws(() => C.validateReplay({ ...replay, delivery: { version: 2, end: 1 } }), /version 1/);
    const next = { ...chart, version: future };
    assert.throws(() => C.validateReplay({ ...replay, chart: next }), /Version de partition/);
    assert.throws(
        () =>
            C.validateCatalog({
                format: 'DIVA-PULSE-CHART-CATALOG',
                version: 1,
                entries: [{ charts: [next] }],
            }),
        /Version de partition/
    );
});
test('MMD preflight and full readers accept exactly the supported float32 versions', () => {
    const pmx = binary('orbite/Vela.pmx'),
        pmd = binary('orbite/Kilo.pmd');
    const x = new DataView(pmx),
        d = new DataView(pmd);
    for (const full of [false, true]) {
        for (const v of [2, 2.1]) {
            x.setFloat32(4, v, true);
            assert.equal(M.parsePmx(pmx, { full }).version, Math.fround(v));
        }
        d.setFloat32(3, 1, true);
        assert.equal(M.parsePmd(pmd, { full }).version, 1);
        for (const v of [NaN, Infinity, -1, 0, 1.1, 2.01, 2.05, 2.2, 3]) {
            x.setFloat32(4, v, true);
            d.setFloat32(3, v, true);
            assert.throws(() => M.parsePmx(pmx, { full }), /Version PMX/);
            assert.throws(() => M.parsePmd(pmd, { full }), /Version PMD/);
        }
        const data = binary('v19/MOTION_A.vmd');
        new Uint8Array(data).set(new TextEncoder().encode('Vocaloid Motion Data 0003'));
        assert.throws(() => M.parseVmd(data, { full }), /version.*VMD 1 ou 2/);
    }
});
test('GLB container and embedded glTF version are independent and checked before any GPU work', async () => {
    function glb(asset, version = 2) {
        const json = JSON.stringify({ asset });
        const data = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
        const raw = Buffer.alloc(32 + data.length);
        raw.write('glTF');
        raw.writeUInt32LE(version, 4);
        raw.writeUInt32LE(raw.length, 8);
        raw.writeUInt32LE(data.length, 12);
        raw.write('JSON', 16);
        data.copy(raw, 20);
        raw.writeUInt32LE(4, 20 + data.length);
        raw.write('BIN\0', 24 + data.length);
        return new Uint8Array(raw).buffer;
    }
    const reader = Object.create(Stage.prototype);
    reader.available = true;
    for (const asset of [
        undefined,
        {},
        null,
        { version: '3.0' },
        { version: 2 },
        { version: '2.0', minVersion: '2.1' },
    ]) {
        await assert.rejects(reader.loadGLB(glb(asset)), /Version glTF/);
    }
    await assert.rejects(reader.loadGLB(glb({ version: '2.0' }, 3)), /GLB 2.0/);
});

test('CSV only accepts the documented two to six fields, with either delimiter', () => {
    for (const sep of [',', ';']) {
        const all = 'time,lane,type,x,y,duration'.replaceAll(',', sep);
        const row = '1,0,tap,0,1,0'.replaceAll(',', sep);
        for (let n = 2; n <= 6; n++) {
            const start = (s) => s.split(sep).slice(0, n).join(sep);
            const c = C.parseCSV('\ufeff' + start(all) + '\r\n' + start(row));
            assert.equal(c.notes[0].x, n < 4 ? 0.5 : 0);
            assert.equal(c.notes[0].y, n < 5 ? 0.5 : 1);
        }
    }
    for (const text of [
        'time,lane\n',
        'time,laneExtra\n1,0',
        'time,lane\n,0',
        'time,lane\n1,',
        'time,lane,future\n1,0,tap',
        'time,lane\n1;2',
        'time,lane\n1,2,3',
        'time,lane,x,y\n2,2,1,0',
    ]) {
        assert.throws(() => C.parseCSV(text), /CSV|aucune note/);
    }
});
test('A repeated or truncated GLB header cannot replace an earlier format declaration', async () => {
    const source = Buffer.from(binary('MANNEQUIN_QA_ANIME.glb'));
    const end = 20 + source.readUInt32LE(12);
    const reader = Object.create(Stage.prototype);
    reader.available = true;
    for (const [suffix, pattern] of [
        [source.subarray(12, end), /JSON dupliqué/],
        [source.subarray(end), /binaire dupliqué/],
        [Buffer.alloc(3), /tronqué/],
    ]) {
        const copy = Buffer.concat([source, suffix]);
        copy.writeUInt32LE(copy.length, 8);
        await assert.rejects(reader.loadGLB(new Uint8Array(copy).buffer), pattern);
    }
    assert.throws(
        () => M.parseVpd('comment\nVocaloid Pose Data file 777\nBone0{center\n1,2,3;\n0,0,0,1;\n}'),
        /En-tête/
    );
});
test('The binary manifest declares its own format even with an intact library', async () => {
    const make = async (meta) => {
        const bytes = new TextEncoder().encode(JSON.stringify(meta));
        const sha = Buffer.from(await B.digest(bytes), 'hex');
        const size = Buffer.alloc(4);
        size.writeUInt32LE(bytes.length);
        return new Blob([B.MAGIC, size, sha, bytes]);
    };
    for (const override of [{ version: 5 }, { format: 'other' }, { chunkSize: 1024 }, null]) {
        const meta = { format: 'DIVA-PULSE-BUNDLE', version: 1, chunkSize: B.CHUNK, library: backup() };
        await assert.rejects(
            B.unpack(await make(override ? { ...meta, ...override } : null)),
            /BUNDLE version 1/
        );
    }
});
