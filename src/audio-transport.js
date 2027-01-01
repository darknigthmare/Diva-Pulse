/* GAME-04, PER-01. The Web Audio transport owns the song clock. Device
   latency is diagnostic data. It is never added to input or chart offsets. */
(function (root) {
    'use strict';
    const C = root.PulseCore;
    const RESERVE = 0.04;

    class AudioTransport {
        constructor(preferences = () => null) {
            this.preferences = preferences;
            this.ctx = this.buffer = this.source = null;
            this.playing = this.requestedReserve = this.reserveRejected = false;
            this.anchor = this.offset = this.pausedAt = 0;
            this.rate = 1;
            this.volume = 0.65;
            this.sfxVolume = 0.18;
        }

        createContext(Context) {
            this.requestedReserve = this.preferences()?.steadyAudio === true;
            this.reserveRejected = false;
            if (this.requestedReserve) {
                try {
                    return new Context({ latencyHint: RESERVE });
                } catch (error) {
                    // Older browsers may reject a numeric hint. Do not retry
                    // failed permissions or an exhausted pool of contexts.
                    if (!['TypeError', 'NotSupportedError', 'RangeError'].includes(error?.name)) throw error;
                    this.reserveRejected = true;
                }
            }
            return new Context();
        }

        buffering() {
            const requested = this.preferences()?.steadyAudio === true;
            const ready = !!this.ctx && this.ctx.state !== 'closed';
            const fallback = ready && this.reserveRejected;
            const active = ready ? this.requestedReserve && !fallback : null;
            let latency;
            try {
                if (ready) latency = this.ctx.baseLatency;
            } catch {
                /* Optional estimate */
            }
            const baseMs = Number.isFinite(latency) && latency > 0 ? Math.round(latency * 10000) / 10 : null;
            const pending = ready && requested !== active && !(fallback && requested);
            return { requested, active, baseMs, fallback, pending };
        }

        async init() {
            if (this.ctx?.state === 'closed') {
                this.stop();
                this.ctx = this.gain = this.sfxGain = null;
            }
            if (!this.ctx) {
                const Context = root.AudioContext || root.webkitAudioContext;
                if (!Context) throw Error('Web Audio indisponible.');
                this.ctx = this.createContext(Context);
                this.gain = this.ctx.createGain();
                this.gain.gain.value = this.volume;
                this.gain.connect(this.ctx.destination);
                this.sfxGain = this.ctx.createGain();
                this.sfxGain.gain.value = this.sfxVolume;
                this.sfxGain.connect(this.ctx.destination);
            }
            await this.ctx.resume();
            return this.ctx;
        }

        // Accept DOMHighResTimeStamp as well as epoch-based event timestamps.
        // Leave the historical time base untouched unless explicitly selected.
        contextAt(stamp = performance.now()) {
            if (!this.ctx) return 0;
            const now = performance.now();
            let event = Number(stamp);
            if (event > 1e12) event -= performance.timeOrigin;
            if (!Number.isFinite(event) || Math.abs(event - now) > 1000) event = now;
            if (this.preferences()?.outputClock && this.ctx.getOutputTimestamp) {
                try {
                    const ts = this.ctx.getOutputTimestamp();
                    if (
                        Number.isFinite(ts?.contextTime) &&
                        ts.contextTime > 0 &&
                        ts.performanceTime > 0 &&
                        Math.abs(now - ts.performanceTime) < 1000
                    ) {
                        return ts.contextTime + (event - ts.performanceTime) / 1000;
                    }
                } catch {
                    /* The output clock can disappear with its device. */
                }
            }
            return this.ctx.currentTime + (event - now) / 1000;
        }

        timeAt(stamp = performance.now()) {
            return this.playing
                ? this.offset + (this.contextAt(stamp) - this.anchor) * this.rate
                : this.pausedAt;
        }

        get time() {
            return this.timeAt();
        }

        async decode(blob) {
            await this.init();
            if (blob.size > 100 * 1024 * 1024) throw Error('Audio trop volumineux : maximum 100 Mo.');
            let b;
            try {
                b = await this.ctx.decodeAudioData(await blob.arrayBuffer());
            } catch {
                throw Error('Audio non décodable. Essayer un fichier WAV ou MP3 valide.');
            }
            if (b.duration > 600) throw Error('Cette version accepte des morceaux de 10 minutes maximum.');
            return b;
        }

        fromSamples(samples, sampleRate) {
            const buffer = this.ctx.createBuffer(1, samples.length, sampleRate);
            buffer.copyToChannel(samples, 0);
            return buffer;
        }

        play(buffer = this.buffer, position = 0, rate = 1) {
            if (!this.ctx || !buffer) throw Error('Audio non préparé.');
            this.stop();
            this.buffer = buffer;
            this.rate = rate;
            this.source = this.ctx.createBufferSource();
            this.source.buffer = buffer;
            this.source.playbackRate.value = rate;
            this.source.connect(this.gain);
            this.offset = Math.max(0, position);
            this.anchor = this.ctx.currentTime + Math.max(0, -position / rate);
            this.source.start(this.anchor, Math.min(this.offset, Math.max(0, buffer.duration - 0.001)));
            this.playing = true;
            this.pausedAt = position;
        }

        pause() {
            if (!this.playing) return;
            const time = this.time;
            this.stop();
            this.pausedAt = time;
        }

        resume() {
            this.play(this.buffer, this.pausedAt, this.rate);
        }

        seek(time) {
            const t = Math.max(0, Math.min(this.buffer?.duration || Infinity, time));
            if (this.playing) this.play(this.buffer, t, this.rate);
            else this.pausedAt = t;
        }

        stop() {
            if (this.source) {
                try {
                    this.source.stop();
                } catch {
                    /* Already ended */
                }
                this.source.disconnect();
                this.source = null;
            }
            this.playing = false;
        }

        setVolume(v) {
            this.volume = C.clamp(v, 0, 1);
            if (this.gain) this.gain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.025);
        }

        clickAt(songTime, strong = false) {
            if (!this.ctx || !this.playing) return;
            const at = Math.max(this.ctx.currentTime, this.anchor + (songTime - this.offset) / this.rate);
            const o = this.ctx.createOscillator(),
                g = this.ctx.createGain();
            o.frequency.value = strong ? 1250 : 850;
            g.gain.setValueAtTime(0.1, at);
            g.gain.exponentialRampToValueAtTime(0.001, at + 0.045);
            o.connect(g);
            g.connect(this.ctx.destination);
            o.start(at);
            o.stop(at + 0.055);
            o.onended = () => {
                o.disconnect();
                g.disconnect();
            };
        }

        sfx(lane = 0, strong = false) {
            if (!this.ctx || this.sfxVolume <= 0) return;
            const o = this.ctx.createOscillator(),
                g = this.ctx.createGain(),
                t = this.ctx.currentTime;
            this.sfxGain.gain.value = this.sfxVolume;
            o.type = 'sine';
            o.frequency.setValueAtTime(strong ? 1200 : 640 + lane * 130, t);
            o.frequency.exponentialRampToValueAtTime(300, t + 0.055);
            g.gain.setValueAtTime(strong ? 0.23 : 0.14, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
            o.connect(g);
            g.connect(this.sfxGain);
            o.start(t);
            o.stop(t + 0.075);
            o.onended = () => {
                o.disconnect();
                g.disconnect();
            };
        }

        async analyze(buffer, { onProgress = () => {}, signal } = {}) {
            if (signal?.aborted) throw Error('Analyse annulée.');
            onProgress(0.05);
            const targetRate = 22050;
            const length = Math.ceil(buffer.duration * targetRate);
            const mono = new Float32Array(length);
            const ratio = buffer.sampleRate / targetRate;
            // Legacy single-channel analysis. V6 installs its stereo worker separately.
            // Opposite phases can cancel when averaged, so keep the strongest channel.
            let channel,
                power = -1;
            for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
                const data = buffer.getChannelData(ch);
                let energy = 0;
                for (let i = 0; i < data.length; i += 64) energy += data[i] * data[i];
                if (energy > power) {
                    channel = data;
                    power = energy;
                }
            }
            for (let i = 0; i < length; i++) {
                if (i % 65536 === 0) {
                    await new Promise((resolve) => setTimeout(resolve, 0));
                    if (signal?.aborted) throw Error('Analyse annulée.');
                }
                const p = i * ratio,
                    j = Math.floor(p),
                    f = p - j;
                mono[i] = (channel[j] || 0) * (1 - f) + (channel[j + 1] || 0) * f;
            }
            const code = `onmessage=e=>{
                try { postMessage({result:(${C.analyzePCM.toString()})(e.data.samples,e.data.sampleRate)}) }
                catch(error) { postMessage({error:error.message}) }
            };`;
            const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
            let worker, abort;
            try {
                return await new Promise((resolve, reject) => {
                    abort = () => reject(Error('Analyse annulée.'));
                    if (signal?.aborted) return abort();
                    signal?.addEventListener('abort', abort, { once: true });
                    try {
                        worker = new Worker(url);
                        worker.onmessage = ({ data }) =>
                            data.error ? reject(Error(data.error)) : resolve(data.result);
                        worker.onerror = (e) => reject(Error('Échec du worker audio : ' + e.message));
                        worker.postMessage({ samples: mono, sampleRate: targetRate }, [mono.buffer]);
                    } catch {
                        reject(
                            Error(
                                'Le navigateur bloque l’analyse locale. Lancer le jeu avec le serveur fourni.'
                            )
                        );
                        return;
                    }
                    onProgress(0.25);
                }).then((result) => {
                    onProgress(1);
                    return result;
                });
            } finally {
                worker?.terminate();
                URL.revokeObjectURL(url);
                signal?.removeEventListener('abort', abort);
            }
        }
    }
    root.PulseAudioTransport = AudioTransport;
    if (typeof module !== 'undefined') module.exports = AudioTransport;
})(globalThis);
