'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const calibration = require('../../src/calibration.js');
const quality = require('../../src/quality.js');
const Transport = require('../../src/audio-transport.js');

function transport(settings, Context) {
    const world = { performance: { now: () => 4800, timeOrigin: 1_800_000_000_000 }, AudioContext: Context };
    vm.runInNewContext(fs.readFileSync(require.resolve('../../src/audio-transport.js'), 'utf8'), world);
    return new world.PulseAudioTransport(() => settings);
}

class Context {
    constructor(...args) {
        this.args = args;
        this.baseLatency = args.length ? 0.04063492 : 0.01;
        this.currentTime = 3.42;
        this.state = 'suspended';
    }
    createGain() {
        return { gain: {}, connect() {} };
    }
    resume() {
        this.state = 'running';
    }
    getOutputTimestamp() {
        return { contextTime: 3.27, performanceTime: 4700 };
    }
    createBufferSource() {
        return {
            playbackRate: {},
            connect() {},
            disconnect() {},
            start(...args) {
                this.call = args;
            },
            stop() {
                this.stopped = true;
            },
        };
    }
}

test('Default path sends no options, applies a pending preference only to the next context', async () => {
    const prefs = { inputOffset: 27 };
    const audio = transport(prefs, Context);
    assert.equal(audio.contextAt(), 0);
    const first = await audio.init();
    assert.deepEqual(first.args, []);
    audio.play({ duration: 20 }, 3);
    const source = audio.source;
    prefs.steadyAudio = true;
    assert.equal(await audio.init(), first);
    assert.equal(audio.source, source);
    assert.equal(audio.buffering().pending, true);
    assert.match(calibration.bufferInfo(audio.buffering(), false), /prochaine ouverture/);
    first.state = 'closed';
    const second = await audio.init();
    assert.notEqual(first, second);
    assert.equal(source.stopped, true);
    assert.equal(second.args[0].latencyHint, 0.04);
    assert.equal(audio.buffering().baseMs, 40.6);
    assert.equal(audio.buffering().pending, false);
    assert.equal(prefs.inputOffset, 27);
    assert.equal(prefs.outputClock, undefined);
});

test('Epoch and performance timestamps use the chosen clock and the song rate once', async () => {
    for (const rate of [0.5, 0.75, 1, 1.25]) {
        for (const steadyAudio of [false, true]) {
            const prefs = { steadyAudio, outputClock: false };
            const audio = transport(prefs, Context);
            const c = await audio.init();
            audio.play({ duration: 20 }, -0.75, rate);
            assert.deepEqual(audio.source.call, [3.42 + 0.75 / rate, 0]);
            assert.ok(Math.abs(audio.time + 0.75) < 1e-12);
            audio.seek(5);
            for (const stamp of [4750, 1_800_000_004_750]) {
                prefs.outputClock = false;
                assert.ok(Math.abs(audio.timeAt(stamp) - (5 - 0.05 * rate)) < 1e-12);
                prefs.outputClock = true;
                assert.ok(Math.abs(audio.timeAt(stamp) - (5 - 0.1 * rate)) < 1e-12);
            }
            audio.pause();
            const paused = audio.time;
            c.currentTime += 2;
            assert.equal(audio.timeAt(4710), paused);
            audio.resume();
            assert.deepEqual(audio.source.call, [5.42, paused]);
        }
    }
});

test('Stale or unavailable presentation timestamps and unrelated event origins fall back to currentTime', async () => {
    const audio = transport({ outputClock: true }, Context);
    const c = await audio.init();
    for (const value of [
        null,
        {},
        { contextTime: 0, performanceTime: 4700 },
        { contextTime: 3.27, performanceTime: 3100 },
        { contextTime: Infinity, performanceTime: 4790 },
    ]) {
        c.getOutputTimestamp = () => value;
        assert.equal(audio.contextAt(0), c.currentTime);
        assert.equal(audio.contextAt(NaN), c.currentTime);
        assert.ok(Math.abs(audio.contextAt(4770) - 3.39) < 1e-12);
    }
    c.getOutputTimestamp = () => {
        throw Error('Device unavailable');
    };
    assert.equal(audio.contextAt(), c.currentTime);
});

test('Rejected hint keeps sound. Refused permissions never trigger a second request', async () => {
    for (const name of ['TypeError', 'NotSupportedError', 'RangeError']) {
        let calls = 0;
        class Unsupported extends Context {
            constructor(...args) {
                ++calls;
                if (args.length) throw Object.assign(Error(), { name });
                super();
            }
        }
        const audio = transport({ steadyAudio: true }, Unsupported);
        await audio.init();
        assert.equal(calls, 2);
        assert.equal(audio.buffering().active, false);
        assert.equal(audio.buffering().fallback, true);
        assert.equal(audio.buffering().pending, false);
        assert.match(calibration.bufferInfo(audio.buffering()), /refusée/);
    }
    let calls = 0;
    class Blocked {
        constructor() {
            ++calls;
            throw Object.assign(Error('denied'), { name: 'NotAllowedError' });
        }
    }
    await assert.rejects(transport({ steadyAudio: true }, Blocked).init(), /denied/);
    assert.equal(calls, 1);
});

test('Only a measured latency is reported, separate from the requested value', () => {
    const audio = new Transport(() => ({ steadyAudio: true }));
    audio.ctx = { baseLatency: 0.016 };
    assert.equal(audio.buffering().baseMs, 16);
    for (const latency of [0, NaN, '40', undefined, Infinity, -1]) {
        audio.ctx.baseLatency = latency;
        assert.equal(audio.buffering().baseMs, null);
        assert.doesNotMatch(calibration.bufferInfo(audio.buffering()), /≈/);
    }
    audio.ctx = {
        get baseLatency() {
            throw Error();
        },
    };
    assert.equal(audio.buffering().baseMs, null);
});

test('A profile records the current audio mode, never the one waiting for reload', () => {
    const series = { source: 'key', taps: Array(8).fill(7), steadyAudio: true };
    const result = calibration.prepare({ outputClock: true }, series, 'Enceintes');
    assert.equal(result.calibrations.items[0].steadyAudio, true);
    series.steadyAudio = false;
    const { calibrations } = calibration.prepare({ steadyAudio: true }, series, 'Casque');
    assert.equal(Object.hasOwn(calibrations.items[0], 'steadyAudio'), false);
    calibrations.items[0].steadyAudio = 'false';
    assert.equal(calibration.valid(calibrations), false);
    assert.throws(() => quality.preferences({ steadyAudio: 1 }, { strict: true }), /steadyAudio/);
    assert.deepEqual(quality.preferences({ steadyAudio: null }).warnings, ['steadyAudio']);
});

test('The legacy mono analyzer selects a strong channel without cancelling opposite phases', async () => {
    let terminated = 0,
        released = 0;
    const world = {
        Blob,
        setTimeout,
        PulseCore: { analyzePCM: () => {} },
        URL: { createObjectURL: () => 'blob:analysis', revokeObjectURL: () => released++ },
        Worker: class {
            postMessage(data) {
                this.onmessage({ data: { result: data } });
            }
            terminate() {
                terminated++;
            }
        },
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('../../src/audio-transport.js'), 'utf8'), world);
    const audio = new world.PulseAudioTransport();
    const analyze = (...channels) =>
        audio.analyze({
            sampleRate: 22050,
            duration: channels[0].length / 22050,
            numberOfChannels: channels.length,
            getChannelData: (i) => channels[i],
        });
    const data = Float32Array.from({ length: 441 }, (_, i) => Math.cos(i * 0.05));
    const inverted = Float32Array.from(data, (x) => -x);
    const silent = new Float32Array(data.length);
    for (const result of [await analyze(data), await analyze(silent, data), await analyze(data, inverted)]) {
        assert.equal(result.sampleRate, 22050);
        assert.deepEqual([...result.samples], [...data]);
    }
    assert.equal(terminated, 3);
    assert.equal(released, 3);
    await assert.rejects(audio.analyze(null, { signal: AbortSignal.abort() }), /annulée/);
});
