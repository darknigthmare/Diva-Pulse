(function (root) {
    'use strict';
    const C = PulseCore, S = PulseServices, P = PulseStage, $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), colors = ['#83f4b9', '#dda7ff', '#86c3ff', '#ff9abc', '#ffdf80', '#ffdf80'];
    const DEFAULTS = { id: 'preferences', musicVolume: .65, sfxVolume: .18, steadyAudio: false, inputOffset: 0, visualOffset: 0, approachSpeed: 1, graphicsQuality: 1.5, cinematicLighting: true, renderEngine: 'webgl2', groupFraming: 'auto', concertDetails: true, hdrLighting:true, haloIntensity:1, ambientOcclusion:true, contactShadows:true, deckReflections:true, adaptiveRendering: true, plainBackdrop: false, reduceMotion: false, showTouch: matchMedia('(pointer:coarse)').matches, useVideo: true, noFail: false, keys: ['KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyS', 'KeyL'] };
    const sceneDefault = stage => ({ cast: [P.defaultAvatar], costumes: ['classic', 'classic', 'classic'], stage: stage || 'arena', camera: 'auto', dance: 'idol', events: [], modelAsset: null, blend:.5,lights:true,spacing:1,modelRotation:0,modelScale:1 });
    function cleanScene(raw, fallback = 'arena') { if(raw?.secondaryPhysics27)raw={...raw,secondaryPhysics27:root.PulseSecondaryPhysics.normalize(raw.secondaryPhysics27)}; if(raw?.faceTrack)raw={...raw,faceTrack:root.PulseFace.validate(raw.faceTrack)}; const s = { ...sceneDefault(fallback), ...(raw || {}) }, stages = P.STAGES.map(x => x.id), cameras = ['auto', 'front', 'close', 'wide', 'orbit', 'high', 'tour'], dances = ['idol', 'step', 'wave', 'clap', 'reach', 'spin', 'pose']; s.cast = Array.isArray(s.cast) ? s.cast.filter(x => !!P.avatar(x)).slice(0, 3) : [P.defaultAvatar]; if (!s.cast.length)
        s.cast = [P.defaultAvatar]; s.costumes = [0, 1, 2].map(i => ['classic', 'neon', 'snow', 'noir'].includes(s.costumes?.[i]) ? s.costumes[i] : 'classic'); if (!stages.includes(s.stage))
        s.stage = fallback; if (!cameras.includes(s.camera))
        s.camera = 'auto'; if (!dances.includes(s.dance))
        s.dance = 'idol'; s.events = (Array.isArray(s.events) ? s.events : []).filter(e => Number.isFinite(e.time) && e.time >= 0 && e.time <= 7200 && cameras.includes(e.camera) && dances.includes(e.dance) && stages.includes(e.stage)).slice(0, 2000).map(e => ({ id: e.id || C.uid(), time: e.time, camera: e.camera, dance: e.dance, stage: e.stage })).sort((a, b) => a.time - b.time); s.blend=C.clamp(C.finite(s.blend,.5),0,3);s.spacing=C.clamp(C.finite(s.spacing,1),.7,1.5);s.modelRotation=C.clamp(C.finite(s.modelRotation),-180,180);s.modelScale=C.clamp(C.finite(s.modelScale,1),.3,3);s.lights=s.lights!==false;
        if(s.venue&&root.PulseHouse)s.venue=root.PulseHouse.normalize(s.venue);
        return s; }
    class App {
        constructor() { this.store = new S.Store(); this.audio = new S.AudioTransport(() => this.settings); this.stage = new P.Stage($('stage')); this.stage.onError = m => this.toast(m, true);
            this.stage.onTextureProgress = (index,total) => {
                if(this.busy)$('busyText').textContent = 'Chargement local des textures · '+index+' / '+total;
            };
            this.editor = new PulseEditor(this); this.songs = []; this.scores = []; this.song = null; this.view = 'library'; this.settings = { ...DEFAULTS }; this.difficulty = 'NORMAL'; this.selectedChartId = null; this.buffer = null; this.bufferId = null; this.buffers = new Map(); this.engine = null; this.mode = null; this.paused = false; this.heldSources = new Map(); this.laneSources = Array.from({ length: 6 }, () => new Set()); this.padHub = null; this.bursts = []; this.lastFrame = 0; this.lastStageFrame = 0; this.recordHistory = []; this.busy = false; this.videoURL = null; this.modelLoaded = null; this.boot = performance.now(); this.calibration = null; this.bind(); }
        get chart() { if (!this.song)
            return null; return this.song.charts.find(c => c.id === this.selectedChartId && c.difficulty === this.difficulty) || this.song.charts.find(c => c.difficulty === this.difficulty) || null; }
        async init() {
            await this.store.open();
            const prefs = await this.store.get('settings', 'preferences');
            const checked=root.PulseQuality.preferences({...DEFAULTS,...prefs});this.preferenceWarnings=checked.warnings;this.settings=checked.value;
            this.settings.keys = this.settings.keys || [...DEFAULTS.keys];
            this.settings.reduceMotion = !!prefs?.reduceMotion || (!prefs && matchMedia('(prefers-reduced-motion:reduce)').matches);
            const storedSongs = await this.store.all('songs');
            this.quarantinedSongs = []; this.songs = [];
            for (const raw of storedSongs) {
                try {
                    if (!raw || typeof raw.title !== 'string' || !Array.isArray(raw.charts) || raw.charts.length>50) throw Error('Morceau ou liste de partitions invalide.');
                    const charts=raw.charts.map(c=>C.validateChart(c));
                    if (new Set(charts.map(c=>c.id)).size!==charts.length) throw Error('Identifiants de partitions dupliqués.');
                    this.songs.push({...raw,scene:cleanScene(raw.scene),charts});
                } catch(e) { this.quarantinedSongs.push({raw,error:e.message}); }
            }
            for (const demo of C.DEMOS)
                if (!this.songs.some(s => s.id === demo.id)) {
                    this.songs.push({ id: demo.id, title: demo.title, artist: demo.artist, bpm: demo.bpm, duration: 2 + (demo.bars * 4 + 2) * 60 / demo.bpm, builtin: true, demoId: demo.id, accent: demo.accent, charts: C.DIFFICULTIES.map((_, i) => C.demoChart(demo, i)), scene: sceneDefault(demo.stage), favorite: false, lyrics: [] });
                }
            this.songs = this.songs.map(s => ({ ...s, scene: cleanScene(s.scene), charts: (s.charts || []).map(c => C.validateChart(c)) }));
            this.scores = await this.store.all('scores');
            this.song = this.songs[0];
            this.selectedChartId = this.song.charts.find(c => c.difficulty === this.difficulty)?.id || null;
            this.fillStatic();
            root.PulseStudioModels?.mountCredits(document);
            this.applySettings();
            await this.applyScene();
            this.renderLibrary();
            this.renderSettings();
            $('saveStatus').textContent = this.store.persistent ? 'STOCKAGE LOCAL' : 'TEMPORAIRE';
            $('no3d').hidden = this.stage.available;
            if(this.quarantinedSongs.length)this.toast(`${this.quarantinedSongs.length} morceau(x) non chargé(s), sans suppression. Consulter le diagnostic de bibliothèque.`,true,15000);
            if (!this.store.persistent)
                this.toast('Stockage persistant indisponible : exporter un .pulsepack avant de fermer le jeu.', true, 12000);
            requestAnimationFrame(t => this.frame(t));
            root.PulseApp = this;
            document.documentElement.dataset.ready = 'true';
        }
        fillStatic() { for (const id of ['editorDifficulty'])
            for (const d of C.DIFFICULTIES)
                $(id).add(new Option(d, d)); C.LANES.forEach((n, i) => $('noteLane').add(new Option(`${n} · ${C.LANE_NAMES[i]}`, i))); for (const s of P.STAGES)
            $('eventStage').add(new Option(s.name, s.id)); const touch = $('touchControls'); C.LANES.forEach((n, lane) => { let b = document.createElement('button'); b.textContent = n; b.style.color = colors[lane]; b.dataset.lane = lane; b.setAttribute('aria-label', C.LANE_NAMES[lane]); b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.pressSource(`touch-${e.pointerId}`, lane,e.timeStamp); }); const release = e => { e.preventDefault(); this.releaseSource(`touch-${e.pointerId}`,e.timeStamp); }; b.addEventListener('pointerup', release); b.addEventListener('pointercancel', release); touch.append(b); }); }
        async savePreferences(changes = {}) {
            // Display controls and bindings share one record. Merge only after
            // the preceding transaction settles, including a rejected write.
            const save = async () => {
                await this.store.put('settings', {...this.settings, ...changes});
                Object.assign(this.settings, changes);
            };
            const pending = this.preferenceWrite ? this.preferenceWrite.then(save, save) : save();
            this.preferenceWrite = pending;
            try { await pending; }
            finally { if (this.preferenceWrite === pending) this.preferenceWrite = null; }
        }
        bind() {
            const on = (id, event, fn) => $(id).addEventListener(event, e => { try {
                const p = fn(e);
                p?.catch?.(err => this.toast(err.message, true, 10000, {code:err.name}));
            }
            catch (err) {
                this.toast(err.message, true, 10000, {code:err.name});
            } });
            document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', async event => {
                const view = b.dataset.view;
                try {
                    await this.showView(view);
                    if (event.detail === 0 && this.view === view && !$('modal').open) {
                        const heading = $(view).querySelector('h1,h2');
                        if (heading) { heading.tabIndex = -1; heading.focus({preventScroll:true}); }
                    }
                } catch (e) { this.toast(e.message, true); }
            }));
            on('fullscreen', 'click', async () => { try {
                if (document.fullscreenElement)
                    await document.exitFullscreen();
                else if (document.documentElement.requestFullscreen)
                    await document.documentElement.requestFullscreen();
                else
                    this.toast('Plein écran non disponible dans ce navigateur.');
            }
            catch {
                this.toast('Le navigateur a refusé le plein écran.');
            } });
            on('searchSongs', 'input', () => this.renderLibrary());
            on('filterFavorite', 'click', () => { this.favoriteFilter = !this.favoriteFilter; $('filterFavorite').setAttribute('aria-pressed', !!this.favoriteFilter); $('filterFavorite').textContent = this.favoriteFilter ? '♥' : '♡'; this.renderLibrary(); });
            on('favoriteSong', 'click', async () => { this.song.favorite = !this.song.favorite; await this.saveSong(); this.renderLibrary(); });
            on('addAudio', 'click', () => $('audioInput').click());
            on('audioInput', 'change', e => { let f = e.target.files[0]; e.target.value = ''; if (f)
                this.run(() => this.importAudio(f), 'Import de la musique…'); });
            on('importChart', 'click', () => $('chartInput').click());
            on('chartInput', 'change', e => { let f = e.target.files[0]; e.target.value = ''; if (f)
                this.run(() => this.importChart(f), 'Lecture de la partition…', {picker:'chartInput', songId:this.song?.id}); });
            on('playButton', 'click', () => this.run(() => this.startGame('play'), 'Préparation du live…'));
            on('autoButton', 'click', () => this.run(() => this.startGame('autoplay'), 'Préparation de l’Autoplay…'));
            on('pvButton', 'click', () => this.run(() => this.startGame('pv'), 'Préparation du clip…'));
            on('practiceButton', 'click', () => this.practiceDialog());
            on('generateButton', 'click', () => this.generateDialog());
            on('chartVariant', 'change', () => { this.selectedChartId = $('chartVariant').value; this.renderLibrary(); });
            on('castSlot', 'change', () => this.renderWardrobe());
            on('removeCast', 'click', async () => { let i = +$('castSlot').value; if (i === 0)
                return; this.song.scene.cast.splice(i, 1); this.song.scene.costumes.splice(i, 1); $('castSlot').value = '0'; await this.saveSong(); await this.applyScene(); this.renderWardrobe(); });
            for (const id of ['sceneCamera', 'sceneDance'])
                on(id, 'change', async () => { this.song.scene[id === 'sceneCamera' ? 'camera' : 'dance'] = $(id).value; await this.saveSong(); await this.applyScene(); });
            on('venueTry','click',()=>root.PulseVenueDesk.open(this));
            on('venueLook','change',()=>root.PulseVenueDesk.describe(this));
            on('venueNext','click',()=>{
                $('venueSeed').value=(Math.max(0,Number($('venueSeed').value)||0)+1)%1000000;
            });
            on('venueSave','click',()=>this.run(async()=>{
                const song=this.song,seed=$('venueSeed');
                if(!seed.reportValidity())return;
                const venue=root.PulseHouse.normalize({seed:seed.valueAsNumber,look:$('venueLook').value,
                    crowd:$('venueCrowd').value,props:$('venueProps').checked});
                song.scene.venue=venue;
                await this.saveSong();
                if(this.song!==song)return;
                this.stage.venue=venue;this.stage.setStage(this.stage.stageId);
                this.renderWardrobe();
                this.toast('Décor enregistré pour ce morceau.');
            },'Installation du décor…'));
            on('importModel', 'click', () => $('modelInput').click());
            on('modelInput', 'change', e => { const f = e.target.files[0]; e.target.value = ''; if (f)
                this.run(() => this.importModel(f), 'Chargement du modèle 3D…', {picker:'modelInput', songId:this.song?.id}); });
            on('clearModel', 'click', async () => { this.song.scene.modelAsset = null; await this.saveSong(); this.stage.clearCustom(); this.modelLoaded = null; await this.applyScene(); this.renderWardrobe(); });
            on('modelClips', 'change', async () => { if (this.stage.custom) {
                this.song.scene.modelClip = +$('modelClips').value;
                await this.saveSong();
                this.stage.custom.clipIndex = this.song.scene.modelClip;
            } });
            on('captureModel', 'click', () => this.capture());
            on('pvCapture', 'click', () => this.capture());
            on('importVideo', 'click', () => $('videoInput').click());
            on('videoInput', 'change', e => { const f = e.target.files[0]; e.target.value = ''; if (f)
                this.run(() => this.importVideo(f), 'Association du clip…', {picker:'videoInput', songId:this.song?.id}); });
            on('importLyrics', 'click', () => $('lyricsInput').click());
            on('lyricsInput', 'change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f)
                await this.importLyrics(f); });
            for (const id of ['musicVolume', 'sfxVolume', 'steadyAudio', 'inputOffset', 'visualOffset', 'approachSpeed', 'graphicsQuality', 'renderEngine', 'groupFraming', 'cinematicLighting', 'concertDetails', 'hdrLighting', 'haloIntensity', 'ambientOcclusion', 'contactShadows', 'deckReflections', 'adaptiveRendering', 'plainBackdrop', 'reduceMotion', 'showTouch', 'useVideo', 'noFail'])
                on(id, id.includes('Volume') ? 'input' : 'change', async () => { const el = $(id);
                    if (!id.includes('Volume')) {
                        const value = el.type==='checkbox'?el.checked:['renderEngine','groupFraming'].includes(id)?el.value:Number(el.value), disabled = el.disabled;
                        if (['inputOffset','visualOffset'].includes(id) && (!el.value || !el.validity.valid)) {
                            el.value = this.settings[id];
                            this.toast('Utilise un nombre entier de −500 à +500 ms.', true);
                            return;
                        } el.disabled = true;
                        try {
                            await this.savePreferences({[id]: value});
                        } catch (error) {
                            this.toast(error.message, true, 10000, {
                                code:error.name, title:'Réglage non enregistré',
                                setting:{id,value,previous:this.settings[id]}
                            });
                            return;
                        } finally {
                            if(el.type==='checkbox')el.checked = this.settings[id] === true;
                            else el.value = this.settings[id];
                            el.disabled = disabled;
                        }
                        this.applySettings();
                        if(['renderEngine','groupFraming','graphicsQuality','cinematicLighting'].includes(id))this.renderSettings();
                        if (id === 'steadyAudio') root.PulseCalibration.renderProfiles(this);
                        return;
                    }
                    this.settings[id] = el.type === 'checkbox' ? el.checked : Number(el.value);
                    this.applySettings();
                    await this.savePreferences();
                });
            on('calibrateButton', 'click', () => this.startCalibration());
            on('resetBindings', 'click', async () => { await this.savePreferences({keys:[...DEFAULTS.keys]}); this.renderSettings(); });
            for (const id of ['backupButton', 'exportLibrary'])
                on(id, 'click', () => this.run(() => this.exportBackup(), 'Création de la sauvegarde…'));
            on('restoreLibrary', 'click', () => $('backupInput').click());
            on('backupInput', 'change', e => { const f = e.target.files[0]; e.target.value = ''; if (f)
                this.run(() => this.restoreBackup(f), 'Restauration de la bibliothèque…', {picker:'backupInput', songId:this.song?.id}); });
            on('helpButton', 'click', () => this.help());
            on('cancelAnalysis', 'click', () => this.analysisAbort?.abort());
            on('pauseButton', 'click', () => this.pause());
            on('retryButton', 'click', () => this.run(() => this.startGame(this.lastMode || 'play', this.practice), 'Préparation…'));
            on('resultBack', 'click', () => this.showView('library'));
            on('resultEdit', 'click', () => this.showView('editor'));
            on('closeModal', 'click', () => { if (this.view === 'game' && this.paused)
                this.resume();
            else
                this.closeModal(); });
            $('modal').addEventListener('cancel', e => { e.preventDefault(); if (this.view === 'game' && this.paused)
                this.resume();
            else
                this.closeModal(); });
            document.addEventListener('keydown', e => this.keyDown(e));
            document.addEventListener('keyup', e => this.releaseSource('key-' + e.code,e.timeStamp));
            window.addEventListener('blur', () => { this.clearSources(); if (this.view === 'game' && !this.paused)
                this.pause(); if (this.editor.recording)
                this.editor.stop(); });
            document.addEventListener('visibilitychange', () => { if (document.hidden) {
                if (this.calibration) root.PulseCalibration.interrupt(this);
                if (this.view === 'game' && !this.paused)
                    this.pause();
                if (this.editor.listening)
                    this.editor.stop();
            } });
            window.addEventListener('gamepaddisconnected', e => this.padHub?.disconnect(e.gamepad));
        }
        formatTime(sec, precise = false) { sec = Math.max(0, sec || 0); const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${precise ? '.' + String(Math.floor((sec % 1) * 1000)).padStart(3, '0') : ''}`; }
        toast(text, error = false, duration = 6500, context) {
            this.notices?.show(text, error, duration, context);
        }
        async run(fn, title = 'Préparation…', recovery = {}) { if (this.busy)
            return; this.busy = true; $('busyTitle').textContent = title; $('busyText').textContent = 'Traitement local : aucun fichier n’est envoyé.'; $('busy').hidden = false; await new Promise(r => setTimeout(r, 20)); try {
            return await fn();
        }
        catch (e) {
            console.warn('[DIVA PULSE]', e);
            this.toast(e.message || 'Une erreur est survenue.', e.name !== 'AbortError', 10000,
                {title, code:e.name, ...recovery});
        }
        finally {
            this.busy = false;
            $('busy').hidden = true;
            $('cancelAnalysis').hidden = true;
        } }
        openModal(html) {
            if (this.calibration) root.PulseCalibration.stop(this);
            const modal = $('modal');
            if (modal.open) modal.close();
            $('modalContent').innerHTML = `<div class="dialog">${html}</div>`;
            const title = $('modalContent').querySelector('h1,h2,h3');
            modal.setAttribute('aria-label', title?.textContent.trim() || 'Diva Pulse');
            modal.showModal();
            this.notices?.place();
        }
        closeModal() {
            this.calibrationRequest = null;
            if (this.calibration) root.PulseCalibration.stop(this);
            $('modal').close();
        }
        async showView(view) { if (this.view === 'editor' && view !== 'editor')
            await this.editor.autosave(); if (this.view === 'game' && view !== 'game') {
            this.audio.stop();
            this.engine = null;
            this.releaseVideo();
            this.clearSources();
        } this.view = view; $('app').className = 'mode-' + view; document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === view)); document.querySelectorAll('.nav').forEach(n => {
            const current = n.dataset.view === view;
            n.classList.toggle('active', current);
            if (current) n.setAttribute('aria-current','page');
            else n.removeAttribute('aria-current');
        }); if (view === 'library') {
            await this.applyScene();
            this.renderLibrary();
        } if (view === 'wardrobe') {
            await this.applyScene();
            this.renderWardrobe();
        } if (view === 'editor') {
            await this.editor.open();
        } if (view === 'settings')
            this.renderSettings(); window.scrollTo(0, 0); }
        async saveSong() { await this.store.put('songs', this.song); }
        async selectSong(id) { if (this.view === 'editor')
            await this.editor.autosave(); const s = this.songs.find(x => x.id === id); if (!s)
            return; this.song = s; this.selectedChartId = s.charts.find(c => c.difficulty === this.difficulty)?.id || null; this.buffer = null; this.bufferId = null; await this.applyScene(); this.renderLibrary(); }
        renderLibrary() { if (!this.song)
            return; let list = $('songList'); list.replaceChildren(); const q = $('searchSongs').value.trim().toLowerCase(), filtered = this.songs.filter(s => (!this.favoriteFilter || s.favorite) && (s.title + ' ' + s.artist).toLowerCase().includes(q)); for (const s of filtered) {
            const index = this.songs.indexOf(s), b = document.createElement('button');
            b.className = 'song-card' + (s.id === this.song.id ? ' active' : ''); b.dataset.songId=s.id;
            b.setAttribute('aria-pressed', s.id === this.song.id);
            b.setAttribute('aria-label', s.title);
            b.innerHTML = `<span class="song-art" style="--art:${/^#[a-f0-9]{6}$/i.test(s.accent || '') ? s.accent : '#70f0dc'}">${['◇', '◎', '✳'][index % 3]}</span><span class="song-card-text"><strong>${esc(s.title)}</strong><small>${s.builtin ? 'ORIGINAL' : s.charts.some(c => c.source === 'dsc') ? 'DSC IMPORTÉ' : 'BIBLIOTHÈQUE LOCALE'} · ${Math.round(s.bpm || 120)} BPM · ${this.formatTime(s.duration)}</small></span><span class="song-number">${s.favorite ? '♥' : String(index + 1).padStart(2, '0')}</span>`;
            b.onclick = event => this.run(async () => {
                await this.selectSong(s.id);
                if (event.detail === 0 && this.view === 'library' && document.activeElement === document.body)
                    list.querySelector('[aria-pressed="true"]')?.focus();
            }, 'Chargement du morceau…');
            list.append(b);
        }
            if (!filtered.length) {
                list.innerHTML = '<div class="empty-list"><p>Aucun morceau ne correspond à ces filtres.</p><button id="clearSongFilters">Afficher tous les morceaux</button></div>';
                $('clearSongFilters').onclick = () => {
                    $('searchSongs').value = '';
                    if (this.favoriteFilter) $('filterFavorite').click();
                    else this.renderLibrary();
                    $('searchSongs').focus();
                };
            }
            $('songCount').textContent = String(this.songs.length).padStart(2, '0'); const s = this.song, c = this.chart, stats = c ? C.chartStats(c) : null, best = c ? this.scores.find(r => r.id === this.scoreKey(c)) : null; $('selectedTitle').textContent = s.title; $('selectedArtist').textContent = s.artist || 'Musique importée'; $('songBpm').textContent = Math.round(c?.bpm || s.bpm || 120); $('songDuration').textContent = this.formatTime(s.duration); $('noteCount').textContent = stats?.notes ?? '—'; $('bestAccuracy').textContent = best ? best.accuracy.toFixed(2) + '%' : '—'; $('favoriteSong').textContent = s.favorite ? '♥' : '♡'; $('favoriteSong').setAttribute('aria-pressed', !!s.favorite); $('songSource').textContent = c?.source === 'dsc' ? 'DSC / TIMINGS IMPORTÉS' : c?.source === 'generated' ? 'PARTITION GÉNÉRÉE' : s.builtin ? 'INSTRUMENTAL ORIGINAL' : 'MUSIQUE LOCALE'; const tabs = $('difficultyTabs'); tabs.replaceChildren(); C.DIFFICULTIES.forEach(d => { const b = document.createElement('button'); b.textContent = d; b.className = (d === this.difficulty ? 'active ' : '') + (!s.charts.some(c => c.difficulty === d) ? 'missing' : ''); b.setAttribute('aria-pressed', d === this.difficulty); b.onclick = event => {
            this.difficulty = d;
            const family = c?.source==='generated'&&c.generator?.options?.device&&c.generator.options.device!=='original' ? c.generator?.familyId : null;
            const related = family&&s.charts.find(level=>level.difficulty===d&&level.source==='generated'&&level.generator?.familyId===family);
            this.selectedChartId = related?.id || s.charts.find(level => level.difficulty === d)?.id || null;
            this.renderLibrary();
            if (event.detail === 0) tabs.querySelector('[aria-pressed="true"]')?.focus();
        }; tabs.append(b); }); const variants = s.charts.filter(c => c.difficulty === this.difficulty), sel = $('chartVariant'); sel.replaceChildren(); variants.forEach((c, i) => sel.add(new Option(`${i + 1}. ${c.source.toUpperCase()} · ${c.notes.length} notes · ${c.title}`, c.id))); sel.value = c?.id || ''; sel.hidden = variants.length <= 1; $('chartInfo').textContent = c ? `${stats.chords} accords · ${stats.holds} HOLD · ${stats.slides} slides${c.source === 'dsc' ? ' · trajectoires et scoring non garantis 1:1' : ''}` : 'Aucune partition à ce niveau. Importe-la, génère-la ou écris-la dans le studio.'; for (const id of ['playButton', 'autoButton', 'practiceButton'])
            $(id).disabled = !c?.notes.length; $('stageName').textContent = P.STAGES.find(x => x.id === s.scene.stage)?.name || 'SCÈNE'; $('castLabel').textContent = this.stage.custom ? this.stage.custom.name : s.scene.cast.map(id => P.avatar(id)?.name).join(' + ') +
                (s.scene.cast.some(id=>P.avatar(id)?.id!==id)?' • DISTRIBUTION ADAPTÉE':''); }
        async applyScene() {
            if (!this.song) return;
            const scene=this.song.scene,stage=this.stage,generation=stage.contextGeneration;
            const request=this.sceneRequest=(this.sceneRequest||0)+1;
            const current=()=>request===this.sceneRequest && this.song?.scene===scene && this.stage===stage &&
                generation===stage.contextGeneration && stage.available && !stage.gl.isContextLost();
            stage.venue=root.PulseHouse.normalize(scene.venue);
            stage.nativeEffects=new Set(Array.isArray(scene.mmd?.nativeEffects)?scene.mmd.nativeEffects:[]);
            stage.setStage(scene.stage);
            stage.setCast(scene.cast,scene.costumes);
            stage.cameraMode=scene.camera;
            stage.dance=scene.dance;
            stage.events=scene.events;
            const missing=root.PulseStudioModels?.missing(scene)||[];
            if(missing.length&&this.missingAuthorModels!==missing.join(','))
                this.toast('Catalogue de modèles absent : '+missing.map(id=>id.slice(7)).join(', ')+'. Les références sont conservées.',true,12000);
            this.missingAuthorModels=missing.join(',');
            const catalogueIssue=root.PulseStudioModels?.issue(scene)||'';
            if(catalogueIssue&&this.catalogueIssue!==catalogueIssue)this.toast(catalogueIssue,true,12000);
            this.catalogueIssue=catalogueIssue;
            const supplied=root.PulseStudioModels?.selection(scene,this.song.duration);
            if (root.PulseV10 && await root.PulseV10.applyDirector(this,supplied||scene,
                supplied?root.PulseStudioModels.asset:undefined)) return;
            if (!current()) return;

            const pack=scene.mmd?.assetIds?.length?scene.mmd:null;
            const key=pack?'mmd:'+pack.id+':'+pack.assetIds.join(','):scene.modelAsset;
            if (!key) {
                stage.clearCustom();
                this.modelLoaded=null;
                return;
            }
            if (this.modelLoaded!==key || !stage.custom) {
                // Both loaders can finish after a switch or context restoration.
                // Keep their GPU resources private until the selection is current.
                let info;
                try {
                    if (pack) info=await this.prepareSingleMMD(pack,current);
                    else {
                        const asset=await this.store.get('assets',key);
                        if (!current()) return;
                        if (!asset?.blob) throw Error('Fichier GLB absent.');
                        info=await stage.loadGLB(await asset.blob.arrayBuffer(),asset.name,{prepare:true});
                    }
                    if (!current()) {
                        stage._disposeCustom(info?.model);
                        return;
                    }
                    stage.clearCustom();
                    stage.custom=info.model;
                    this.modelLoaded=key;
                    if (pack) {
                        this.lastMMDDiagnostic=info.warnings||[];
                        this.toast(`MMD chargé : ${info.bones} os · ${info.motions} motion(s).`);
                    }
                } catch (e) {
                    if (!current()) return;
                    stage.clearCustom();
                    this.modelLoaded=null;
                    const error=(pack?'MMD':'Modèle')+' non chargé : '+e.message;
                    if (pack) this.lastMMDDiagnostic=[error];
                    this.toast(error,true);
                    return;
                }
            }
            const m=stage.custom;
            if (pack) {
                m.offsetMs=pack.offsetMs||0;
                m.rate=pack.rate||1;
                m.useCamera=pack.useCamera!==false;
                m.useIK=pack.ik!==false;
                m.loop=!!pack.loop;
            } else m.clipIndex=C.clamp(scene.modelClip||0,0,m.clips.length-1);
        }
        async prepareSingleMMD(pack,current) {
            const assets=[];
            for (const id of pack.assetIds) {
                const asset=await this.store.get('assets',id);
                if (!current()) return;
                if (asset?.blob) assets.push(asset);
            }
            const meta=new Map((pack.files||[]).map(f=>[f.id,f]));
            const role=a=>meta.get(a.id)?.role;
            const model=assets.find(a=>role(a)==='model');
            if (!model||!/\.(pmx|pmd)$/i.test(model.name)) throw Error('Modèle PMX/PMD absent.');
            const motions=[assets.find(a=>role(a)==='motion'),...root.PulseMMD.sceneFiles(assets,meta)].filter(Boolean);
            const pose=assets.find(a=>role(a)==='pose');
            const textures=assets.filter(a=>role(a)==='texture');
            const bytes=await model.blob.arrayBuffer();
            const animation=await Promise.all(motions.map(a=>a.blob.arrayBuffer()));
            const poseText=pose?root.PulseMMD.decodeVpdBytes(await pose.blob.arrayBuffer()):null;
            if (!current()) return;
            const info=await this.stage.loadMMD(bytes,animation,poseText,textures,model.name,true,0,
                motions.map(a=>meta.get(a.id)?.info));
            info.model.packId=pack.id;
            return info;
        }
        renderWardrobe() {
        const s = this.song.scene, slot = +$('castSlot').value, grid = $('avatarGrid');
        const groups = [grid, $('costumeGrid'), $('stageGrid')];
        const activeActor=P.avatar(s.cast[slot]);
        const adapted=!!activeActor&&activeActor.id!==s.cast[slot];
        const info=$('castSubstitution');
        info.hidden=!adapted&&!activeActor?.authorModel;
        info.textContent=activeActor?.authorModel ? (activeActor.unavailable ? 'Catalogue absent. La référence '+activeActor.name+' est conservée. Ouvrir cette bibliothèque dans son édition de modèles pour retrouver le personnage.' : activeActor.full+' · Modèle et textures du catalogue local. Conditions et crédits dans les réglages.') : adapted ? activeActor.name+' interprète cet emplacement de l’ancienne distribution. La référence enregistrée sera conservée jusqu’au choix d’un personnage.' : '';
        const manualModel=!!(s.mmd||s.modelAsset),compositionIssue=root.PulseStudioModels?.issue(s)||'';
        if(manualModel||compositionIssue){info.hidden=false;info.textContent=manualModel?'Le modèle importé a priorité. Retirer le modèle ou le pack importé pour choisir un modèle du catalogue.':compositionIssue;}
        const focused = document.activeElement;
        const previous = groups.find(group => group.contains(focused));
        const index = previous ? [...previous.children].indexOf(focused) : -1;
        grid.replaceChildren();
        for (const a of P.AVATARS) {
            let b = document.createElement('button');
            b.className = 'avatar-choice' + (activeActor===a ? ' active' : '');
            b.innerHTML = `<strong style="color:${a.accent}">${esc(a.name)}</strong><small>${esc(a.full)}</small>`;
            const candidate=[...s.cast];while(candidate.length<slot)candidate.push(P.defaultAvatar);candidate[slot]=a.id;
            const blocked=manualModel&&(a.authorModel||root.PulseStudioModels?.modelFor(a.id))?'Le modèle importé a priorité.':root.PulseStudioModels?.issue({...s,cast:candidate});
            if(blocked){b.disabled=true;b.title=blocked;b.setAttribute('aria-description',blocked);}
            b.onclick = () => this.run(async () => { while (s.cast.length < slot)
                s.cast.push(P.defaultAvatar); s.cast[slot] = a.id; s.modelAsset = null; await this.saveSong(); await this.applyScene(); this.renderWardrobe(); }, 'Changement de module…');
            const portrait=root.PulseFlatCast?.icon(a);
            if(portrait)b.append(portrait);
            grid.append(b);
        } $('removeCast').hidden = slot === 0 || !s.cast[slot]; const costumes = $('costumeGrid'); costumes.replaceChildren();
        const variants=root.PulseStudioModels?.variants(s.cast[slot])||[];
        if(variants.length){
            for(const variant of variants){
                const b=document.createElement('button'),sub=document.createElement('small');
                b.textContent=variant.name;sub.textContent=variant.variant;b.append(sub);
                b.className=s.cast[slot]===variant.id?'active':'';
                if(manualModel){b.disabled=true;b.title='Le modèle importé a priorité.';}
                b.onclick=()=>this.run(async()=>{s.cast[slot]=variant.id;await this.saveSong();await this.applyScene();this.renderWardrobe();},'Changement de variante…');
                costumes.append(b);
            }
        }else if(activeActor?.authorModel){
            const b=document.createElement('button');b.textContent='Catalogue requis';b.disabled=true;costumes.append(b);
        }else for (const [id, name, sub] of [['classic', 'CLASSIQUE', 'Couleurs de scène'], ['neon', 'NEON CIRCUIT', 'Accents lumineux'], ['snow', 'SNOW SIGNAL', 'Blanc et bleu glacier'], ['noir', 'NOCTURNE', 'Nuit et or']]) {
            let b = document.createElement('button');
            b.className = s.costumes[slot] === id ? 'active' : '';
            b.innerHTML = `${name}<small>${sub}</small>`;
            b.onclick = () => this.run(async () => { s.costumes[slot] = id; await this.saveSong(); await this.applyScene(); this.renderWardrobe(); }, 'Changement de tenue…');
            costumes.append(b);
        } const stages = $('stageGrid'); stages.replaceChildren(); for (const st of P.STAGES) {
            let b = document.createElement('button');
            b.className = s.stage === st.id ? 'active' : '';
            b.innerHTML = `${st.name}<small>${st.sub}</small>`;
            b.onclick = () => this.run(async () => { s.stage = st.id; await this.saveSong(); this.stage.setStage(st.id); this.renderWardrobe(); }, 'Changement de scène…');
            stages.append(b);
        }
        for (const group of groups) {
            for (const button of group.children)
                button.setAttribute('aria-pressed',String(button.classList.contains('active')));
        }
        if (index >= 0) previous.children[index]?.focus({ preventScroll:true });
        const venue=root.PulseHouse.normalize(s.venue);
        $('venueLook').value=venue.look;$('venueCrowd').value=venue.crowd;
        root.PulseVenueDesk.describe(this);
        $('venueSeed').value=venue.seed;$('venueProps').checked=venue.props;
        $('venueStatus').textContent=this.stage.cinematicLighting&&this.stage.lights&&!this.stage.reducedEffects&&
            this.stage.concertDetails&&this.stage.quality>1&&this.stage.instancing?
            'Les bracelets suivent les temps et les séries réussies.':
            'Pour afficher le public, activer les lumières, le cinéma et les détails de concert en qualité Équilibrée ou Haute.';
        $('sceneCamera').value = s.camera; $('sceneDance').value = s.dance; let clips = $('modelClips'); clips.replaceChildren(); this.stage.custom?.clips?.forEach((c, i) => clips.add(new Option(c.name, i))); clips.hidden = !this.stage.custom?.clips?.length; clips.value = this.stage.custom?.clipIndex || 0; $('modelInfo').textContent = this.stage.custom ? `${this.stage.custom.name} · ${this.stage.custom.triangles.toLocaleString('fr-FR')} triangles · ${this.stage.custom.clips.length} animations` : 'Aucun modèle externe associé.'; }
        applySettings() { const s = this.settings; s.musicVolume = C.clamp(C.finite(s.musicVolume, .65), 0, 1); s.sfxVolume = C.clamp(C.finite(s.sfxVolume, .18), 0, .6); s.inputOffset = C.clamp(C.finite(s.inputOffset), -500, 500); s.visualOffset = C.clamp(C.finite(s.visualOffset), -500, 500); this.audio.setVolume(s.musicVolume); this.audio.sfxVolume = s.sfxVolume; s.graphicsQuality = C.clamp(C.finite(s.graphicsQuality, 1.5), 0, 2); s.approachSpeed = C.clamp(C.finite(s.approachSpeed, 1), .5, 2); this.stage.quality = Math.max(1, s.graphicsQuality);
            const adapt = s.adaptiveRendering !== false && s.cinematicLighting !== false && !s.reducedEffects && s.graphicsQuality > 1;
            if (this.stage.adaptiveRendering !== adapt) this.stage.budget.reset();
            this.stage.adaptiveRendering = adapt;
            this.stage.cinematicLighting = s.cinematicLighting !== false;
            this.stage.setRenderEngine(s.renderEngine==='three'?'three':'webgl2');
            $('renderEngine').value=this.stage.renderEngine;
            this.stage.groupFraming=['auto','all','off'].includes(s.groupFraming)?s.groupFraming:'auto';
            $('groupFraming').value=this.stage.groupFraming;
            this.stage.concertDetails = s.concertDetails !== false;
            this.stage.haloIntensity=C.clamp(C.finite(s.haloIntensity,1),0,2);
            for(const name of ['hdrLighting','ambientOcclusion','contactShadows','deckReflections'])
                this.stage[name]=s[name]!==false;
            $('haloAmount').textContent=Math.round(100*this.stage.haloIntensity)+' %';
            this.stage.touchDisplay = matchMedia('(pointer:coarse)').matches;
            this.stage.reducedEffects = !!s.reducedEffects;
            this.stage.reduceMotion = s.reduceMotion;this.stage.applyTextureQuality(); $('musicVolumeOut').textContent = Math.round(s.musicVolume * 100) + ' %'; $('touchControls').hidden = !s.showTouch || this.mode === 'pv'; }
        renderSettings() {
            root.PulseCalibration.renderProfiles(this);
            const report = this.stage.diagnostics();
            $('renderReport').textContent = !report ? 'WebGL 2 indisponible. Affichage de secours actif.' :
                report.percentiles ? `Dernière scène 3D · ${report.width} × ${report.height} · ${report.draws} appels de dessin. Sur ${report.frames} intervalles, médiane ${report.percentiles[0]} ms, p95 ${report.percentiles[1]} ms, p99 ${report.percentiles[2]} ms.` :
                'Les mesures apparaîtront après quelques images en 3D.';
            if(report){
                const eligible=this.stage.cinematicLighting&&!this.stage.reducedEffects&&this.stage.quality>1;
                const engine=report.requestedEngine==='three'&&!eligible?
                    'Three.js en attente : activer le rendu cinéma, la qualité Équilibrée ou Haute et les effets. Rendu classique actif.':
                    report.renderEngine==='three'?'Three.js · matériaux physiques et éclairage d’environnement.':
                    report.requestedEngine==='three'&&!report.threeError?'Three.js sélectionné. Préparation au retour sur la scène.':'Rendu WebGL 2 classique.';
                $('renderReport').textContent+=' '+engine+(eligible&&report.threeError?' Secours : '+report.threeError:'');
                if(report.three&&report.renderEngine==='three')$('renderReport').textContent+=' Ressources Three.js supplémentaires · '+
                    ((report.three.geometryBytes+report.three.textureBytes)/1048576).toFixed(1)+' Mio estimés hors environnement et ombres.';
            }
            if (report) $('renderReport').textContent += ' Cibles d’effets 3D · ' +
                (report.effectBytes / 1048576).toFixed(1) + ' Mio.' +
                (report.textureBytes ? ' Textures des modèles · ' + (report.textureBytes / 1048576).toFixed(1) + ' Mio estimés.' : '') +
                (report.detailsUnavailable ? ' Détails indisponibles sur ce navigateur.' : '') +
                (report.details ? (report.hdr?' Calcul HDR 16 bits.':' Calcul 8 bits.') +
                  (report.hdrFallback?' Repli · '+report.hdrFallback+'.':'') +
                  ' Post-traitement · '+report.postPasses+' passe(s).':'');
            if(report?.framing?.actors)$('renderReport').textContent+=' Groupe MMD · '+report.framing.actors+' acteur(s), cadrage '+(report.framing.policy==='still'?'fixe':report.framing.policy==='all'?'protégé':report.framing.policy==='generated'?'automatique':'auteur')+'.';
            if(report?.resources){
                const m=report.resources;
                $('renderReport').textContent+=' Profil '+m.limits.name+' · palier '+report.level+'/2. '+
                    m.trianglesSubmitted.toLocaleString('fr')+' triangles dessinés, '+
                    m.trianglesSaved.toLocaleString('fr')+' évités par le niveau de détail. '+
                    (m.models?root.PulseResources.describe(m)+' ':'')+
                    (m.textureReductions?m.textureReductions+' texture(s) adaptées à la scène. ':'')+m.warning;
            }
            for (const key of Object.keys(DEFAULTS)) {
            let el = $(key);
            if (!el)
                continue;
            if (el.type === 'checkbox')
                el.checked = !!this.settings[key];
            else
                el.value = this.settings[key];
        } $('musicVolumeOut').textContent = Math.round(this.settings.musicVolume * 100) + ' %'; let el = $('keyBindings'); el.replaceChildren(); C.LANES.forEach((n, i) => { let row = document.createElement('div'); row.className = 'binding'; let label = document.createElement('span'); label.textContent = n; let b = document.createElement('button'); b.textContent = this.settings.keys[i].replace('Key', ''); b.setAttribute('aria-label', `Réassigner ${C.LANE_NAMES[i]}, touche ${b.textContent}`); b.onclick = () => { this.remapping = i; b.textContent = '…'; this.toast('Appuie sur la nouvelle touche. Échap pour annuler.'); }; row.append(label, b); el.append(row); }); $('storageInfo').textContent = this.store.persistent ? 'Sauvegarde IndexedDB active. Effacer les données du navigateur supprime la bibliothèque : exporter régulièrement un .pulsepack.' : 'Mode temporaire : le navigateur ne permet pas la sauvegarde persistante.'; const clears = this.scores.length, fc = this.scores.filter(s => s.fullCombo).length, mean = clears ? this.scores.reduce((s, r) => s + r.accuracy, 0) / clears : 0; $('globalStats').innerHTML = `<div>${clears}<small>PARTITIONS TERMINÉES</small></div><div>${fc}<small>FULL COMBO</small></div><div>${mean.toFixed(1)}%<small>PRÉCISION MOYENNE</small></div>`; }
        async prepareAudio() {
            const owner=this.song;
            const protect=()=>{
                if(!owner||owner!==this.song)
                    throw Error('Le morceau a changé pendant la préparation audio.');
            };
            await this.audio.init();
            protect();
            if(this.bufferId===owner.id&&this.buffer)return this.buffer;
            let buffer=this.buffers.get(owner.id);
            if(!buffer){
                if(owner.builtin){
                    const demo=C.DEMOS.find(d=>d.id===owner.demoId);
                    if(!demo)throw Error('Démo inconnue.');
                    const synth=C.synthDemo(demo);
                    buffer=this.audio.fromSamples(synth.samples,synth.sampleRate);
                }else{
                    const file=await this.store.get('assets',owner.audioAsset);
                    protect();
                    if(!file?.blob)throw Error('Audio absent. Réimporter le fichier ou restaurer la sauvegarde complète.');
                    buffer=await this.audio.decode(file.blob);
                    protect();
                }
            }
            this.buffer=buffer;
            this.bufferId=owner.id;
            this.buffers.set(owner.id,buffer);
            if(this.buffers.size>3)this.buffers.delete(this.buffers.keys().next().value);
            if(!owner.waveform)owner.waveform=S.wave(buffer);
            // Rounding a duration to a whole PCM sample must not invalidate
            // the Auto Show source key just by listening to a draft.
            if(!Number.isFinite(owner.duration)||Math.abs(owner.duration-buffer.duration)>.001)
                owner.duration=buffer.duration;
            return buffer;
        }
        async importAudio(file) { const fp = await S.fingerprint(file), same = this.songs.find(s => s.audioHash === fp); if (same) {
            await this.selectSong(same.id);
            this.toast('Fichier audio déjà connu : ses partitions existantes sont réutilisées, sans régénération.');
            return;
        } const buffer = await this.audio.decode(file), id = C.uid(), assetId = C.uid(), title = file.name.replace(/\.[^.]+$/, '').slice(0, 180), song = { id, title, artist: 'Audio personnel', bpm: 120, duration: buffer.duration, charts: [], scene: sceneDefault(), audioHash: fp, audioAsset: assetId, waveform: S.wave(buffer), accent: '#70f0dc', lyrics: [], favorite: false }; await this.store.atomic([['assets', { id: assetId, blob: file, name: file.name, kind: 'audio', hash: fp }], ['songs', song]]); this.songs.push(song); this.buffers.set(id, buffer); await this.selectSong(id); this.buffer = buffer; this.bufferId = id; this.toast('Audio importé. Choisis « Générer une partition », importe un DSC/JSON, ou ouvre le studio.'); }
        async importChart(file) { const owner=this.song; if (!owner)
            throw Error('Sélectionner d’abord une musique.'); if (file.size > 8 * 1024 * 1024)
            throw Error('Partition trop volumineuse : 8 Mo maximum.'); let c, report = [], ext = file.name.split('.').at(-1).toLowerCase(), raw = null; if (ext === 'dsc') {
            const result = C.parseDSC(await file.arrayBuffer(), this.song.title);
            c = result.chart;
            c.difficulty = this.difficulty;
            report = result.warnings;
        }
        else if (ext === 'csv') {
            c = C.parseCSV(await file.text());
            c.title = this.song.title;
            c.difficulty = this.difficulty;
        }
        else {
            try {
                raw = JSON.parse(await file.text());
            }
            catch {
                throw Error('Fichier JSON invalide.');
            }
            C.chartVersion(raw);
            c = C.validateChart(raw.chart || raw, { allowEmpty: false });
            // An exported chart may contain a scene but cannot bring media with it.
            if (raw.scene) {
                const assets = root.PulseDirector.assetReferences(owner.scene).map(id => ({id}));
                root.PulseBundle.validateLibrary({format:'DIVA-PULSE-LIBRARY',version:5,assets,
                    songs:[{id:owner.id,title:owner.title,charts:[c],scene:raw.scene}]});
            }
            c.source = c.source === 'dsc' ? 'dsc' : 'json';
        } c.id = C.uid(); c.fileHash = await S.fingerprint(file); c.fileName = file.name; c.provenance = { ...(c.provenance || {}), importSignature: C.chartSignature(c) }; if (c.notes.at(-1)?.time + c.offset > this.song.duration + 1)
            report.push('La dernière note dépasse la durée audio. Vérifier la bonne version de la chanson et son décalage.'); if (this.song.charts.length >= 50)
            throw Error('Maximum 50 partitions par morceau.');
            if (owner !== this.song) throw Error('Le morceau a changé. Importe à nouveau la partition.');
            const next = {...owner, charts:[...owner.charts,c]};
            if (raw?.scene) next.scene = cleanScene(raw.scene);
            if (Array.isArray(raw?.lyrics)) next.lyrics = raw.lyrics.filter(l => Number.isFinite(l.time) && typeof l.text === 'string').slice(0, 3000);
            await this.store.put('songs', next);
            Object.assign(owner, next);
            if (this.song !== owner) return;
            this.difficulty = c.difficulty; this.selectedChartId = c.id;
            await this.applyScene(); this.renderLibrary(); if (this.view === 'editor') {
            this.editor.load(c);
            this.editor.ownerId = this.song.id;
        } this.toast(`${c.notes.length} notes importées. Aucune génération n’a été appliquée.\n${report.join('\n')}`, false, 14000); }
        generateDialog() { this.openModal(`<div class="eyebrow">AUDIO → CHART</div><h2>GÉNÉRER LE RYTHME</h2><p>Analyse locale du spectre, des attaques et des silences. Ce résultat est une proposition jouable, pas la partition officielle ni une transcription parfaite des voix.</p><div class="two-col"><label>BPM imposé (vide = estimation)<input id="genBpm" type="number" min="20" max="400" placeholder="Automatique"></label><label>Graine reproductible<input id="genSeed" type="number" value="1" min="1"></label></div><label class="check"><input id="genAll" type="checkbox" checked> Créer les cinq difficultés</label><label class="check"><input id="genQuantize" type="checkbox"> Quantifier les attaques proches d’une grille (±45 ms)</label><p>Les partitions déjà présentes ne sont jamais écrasées.</p><div class="buttons"><button id="genStart" class="primary">ANALYSER & GÉNÉRER</button></div>`); $('genStart').onclick = () => { const bpm = $('genBpm').value ? +$('genBpm').value : undefined, seed = +$('genSeed').value, all = $('genAll').checked, quantize = $('genQuantize').checked; if (bpm !== undefined && (!Number.isFinite(bpm) || bpm < 20 || bpm > 400))
            return this.toast('BPM attendu entre 20 et 400.', true); this.closeModal(); this.run(() => this.generate({ bpm, seed, all, quantize }), 'Analyse musicale…'); }; }
        async generate(options = {}) { await this.prepareAudio(); this.analysisAbort = new AbortController(); $('cancelAnalysis').hidden = false; let analysis = this.song.analysis; if (!analysis) {
            analysis = await this.audio.analyze(this.buffer, { signal: this.analysisAbort.signal, onProgress: p => $('busyText').textContent = p < 1 ? 'Détection spectrale des attaques et estimation du tempo…' : 'Construction des motifs rythmiques…' });
        } if (analysis.silent || !analysis.onsets.length)
            throw Error('Audio silencieux ou aucune attaque détectable : utiliser l’éditeur manuel.'); let diffs = options.all ? C.DIFFICULTIES : [this.difficulty]; if (this.song.charts.length + diffs.length > 50)
            throw Error('Maximum 50 partitions par morceau.'); const charts = diffs.map(d => C.generateChart(analysis, d, { ...options, title: this.song.title })); this.song.analysis = analysis; this.song.bpm = options.bpm || analysis.bpm; this.song.charts.push(...charts); this.selectedChartId = charts.find(c => c.difficulty === this.difficulty)?.id || charts[0].id; this.difficulty = charts.find(c => c.id === this.selectedChartId).difficulty; await this.saveSong(); this.renderLibrary(); this.toast(`${charts.length} partition(s) créée(s) · ${charts.map(c => c.notes.length).join(' / ')} notes. Tempo ${Math.round(this.song.bpm)} BPM, confiance ${Math.round(analysis.confidence * 100)} % : vérifier à l’écoute.`, false, 12000); }
        practiceDialog() { if (!this.chart)
            return; this.openModal(`<div class="eyebrow">PRACTICE / NO RECORD</div><h2>TRAVAILLER UN PASSAGE</h2><div class="two-col"><label>Début (s)<input id="practiceFrom" type="number" min="0" max="${this.song.duration}" value="0" step=".1"></label><label>Fin (s)<input id="practiceTo" type="number" min="1" max="${this.song.duration}" value="${Math.min(this.song.duration, 20).toFixed(1)}" step=".1"></label></div><label>Vitesse audio<select id="practiceRate"><option value=".5">50 %</option><option value=".75">75 %</option><option value="1" selected>100 %</option><option value="1.25">125 %</option></select></label><label class="check"><input id="practiceLoop" type="checkbox" checked> Répéter le passage</label><p>La vitesse modifie aussi la hauteur du son dans cette version. Aucun record n’est enregistré.</p><div class="buttons"><button id="practiceStart" class="primary">COMMENCER</button></div>`); $('practiceStart').onclick = () => { let o = { from: +$('practiceFrom').value, to: +$('practiceTo').value, rate: +$('practiceRate').value, loop: $('practiceLoop').checked }; if (o.from < 0 || o.to > this.song.duration + .1 || o.to - o.from < 1)
            return this.toast('Choisir un passage valide d’au moins une seconde.', true); this.closeModal(); this.run(() => this.startGame('practice', o), 'Préparation de l’entraînement…'); }; }
        async startGame(mode = 'play', practice = null, replay = null) {
            const song = this.song, epoch = this.liveEpoch34?.(), generation = this.pitchGeneration;
            const activeRequest = () => this.song === song && this.liveEpoch34?.() === epoch && this.pitchGeneration === generation && !document.hidden;
            if (this.view === 'editor') await this.editor.autosave();
            if (!activeRequest()) return false;
            // Autosave may legitimately replace the selected chart or create a derived copy.
            const selectedChart = this.chart, chart = mode === 'replay' ? replay?.chart : selectedChart, current = () => activeRequest() && this.chart === selectedChart;
            if (mode !== 'pv' && !chart?.notes.length) throw Error('Aucune partition jouable dans cette difficulté.');
            await this.prepareAudio();
            if (!current() || this.audio.ctx?.state !== 'running') return false;
            const plain = mode !== 'pv' && this.settings.plainBackdrop === true;
            if (!plain) await this.applyScene();
            if (!current() || this.audio.ctx?.state !== 'running') return false;
            await this.prepareVideo(plain, () => current() && this.audio.ctx?.state === 'running');
            if (!current() || this.audio.ctx?.state !== 'running') return false;
            const begin = mode === 'practice' ? (practice?.from || 0) : 0;
            const liveRequest = () => current() && this.audio.ctx?.state === 'running';
            if (plain && this.stage?.adaptiveRendering) await this.stage.finishMenu(liveRequest);
            const opening = plain || mode === 'pv' || !this.stage?.adaptiveRendering ? [] : await this.stage.prepareOpening(
                begin,C.tempoAt(chart,begin-chart.offset),C.timeToBeat(chart,begin-chart.offset),liveRequest);
            if (!current() || this.audio.ctx?.state !== 'running') return false;
            this.lastMode = mode; this.mode = mode;
            this.practice = mode === 'practice' ? (practice || { from: 0, to: song.duration, rate: 1, loop: false }) : null;
            this.paused = false; this.finishing = false; this.clearSources(); this.bursts = []; this.lastJudgment = null; this.frozenStageRendered = false;
            this.gameChart = chart ? structuredClone(chart) : C.validateChart({ title: song.title, notes: [] });
            this.engine = mode === 'pv' ? null : new C.JudgeEngine(this.gameChart, {
                noFail: mode === 'replay' ? !!replay.noFail : mode !== 'play' || this.settings.noFail,
                judgmentProfile: mode === 'replay' ? replay.judgmentProfile || 'standard' : this.settings.judgmentProfile || 'standard',
                legacyChains: mode === 'replay' && String(replay.engine || '').startsWith('3.')
            });
            this.takeToken = {}; this.activeReplay = replay; this.chordAssist = false;
            const from = this.practice?.from || 0;
            this.engine?.reset(from, this.practice?.to ?? Infinity);
            this.audio.play(this.buffer, from - 1.7, this.practice?.rate || 1);
            $('pvVideo').playbackRate = this.practice?.rate || 1;
            this.plainGame = plain;
            this.stage?.budget?.startTake(opening);
            this.view = 'game'; $('app').className = plain ? 'mode-game plain-game' : 'mode-game';
            this.runMeter?.begin();
            document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'game'));
            $('gameTitle').textContent = song.title;
            $('gameDifficulty').textContent = mode === 'pv' ? 'PV VIEWER' : this.gameChart.difficulty;
            $('gameModeLabel').textContent = mode === 'pv' ? 'PV / CLIP' : mode === 'autoplay' ? 'AUTOPLAY / RECORDS OFF' : mode === 'practice' ? 'PRACTICE / RECORDS OFF' : this.settings.noFail ? 'NO FAIL / RECORDS OFF' : 'LIVE / NORMAL';
            $('gameDuration').textContent = this.formatTime(song.duration);
            $('judgment').textContent = ''; $('combo').textContent = ''; $('lyrics').textContent = ''; $('gameScore').textContent = '00000000'; $('gameAccuracy').textContent = '—'; $('lifeFill').style.width = '50%';
            $('pvCapture').hidden = mode !== 'pv'; $('touchControls').hidden = !this.settings.showTouch || mode === 'pv'; $('notesCanvas').hidden = mode === 'pv';
            this.closeModal(); window.scrollTo(0, 0); return true;
        }
        releaseVideo() {
            const video = $('pvVideo');
            video.pause();
            video.hidden = true;
            video.onerror = null;
            this.videoPlayPending = null;
            if (this.videoURL) {
                const url = this.videoURL;
                this.videoURL = null;
                video.removeAttribute('src');
                video.load();
                URL.revokeObjectURL(url);
            }
        }
        async prepareVideo(plain = false, current = () => true) {
            this.releaseVideo();
            if (plain || !this.settings.useVideo || !this.song.videoAsset) return;
            const a = await this.store.get('assets', this.song.videoAsset);
            if (!current()) return;
            if (!a?.blob) {
                this.toast('Vidéo manquante. La scène 3D reste active. Réassocie le clip dans le studio.', true);
                return;
            }
            const video = $('pvVideo');
            const url = this.videoURL = URL.createObjectURL(a.blob);
            video.onerror = () => {
                if (url !== this.videoURL || !video.error) return;
                this.releaseVideo();
                this.toast('Clip illisible. La lecture continue sur la scène 3D. Vérifie le format du fichier.', true);
            };
            video.src = url;
            video.preload = 'auto';
            video.load();
            video.hidden = false;
        }
        async importVideo(file) { if (file.size > 120 * 1024 * 1024)
            throw Error('Vidéo limitée à 120 Mo.'); if (!/\.(mp4|webm)$/i.test(file.name))
            throw Error('Vidéo MP4 ou WebM attendue.'); const video = document.createElement('video'); video.preload = 'metadata'; const url = URL.createObjectURL(file); try {
            await new Promise((res, rej) => { const timer = setTimeout(() => rej(Error('Métadonnées vidéo non lisibles.')), 12000); video.onloadedmetadata = () => { clearTimeout(timer); res(); }; video.onerror = () => { clearTimeout(timer); rej(Error('Codec vidéo non pris en charge.')); }; video.src = url; });
        }
        finally {
            video.removeAttribute('src');
            video.load();
            URL.revokeObjectURL(url);
        } let id = C.uid(); await this.store.atomic([['assets', { id, blob: file, name: file.name, kind: 'video' }], ['songs', { ...this.song, videoAsset: id }]]); this.song.videoAsset = id; this.toast('Clip associé. Son vidéo désactivé : la musique sélectionnée reste l’horloge du jeu.'); }
        async importModel(file) {
            const owner = this.song, scene = owner.scene, stage = this.stage, gl = stage.gl;
            if (scene.mmd?.assetIds?.length) throw Error('Retire le pack MMD actif avant de choisir un GLB pour ce morceau.');
            if (file.size > 80 * 1048576) throw Error('GLB trop volumineux. Limite de 80 Mio.');
            const info = await stage.loadGLB(await file.arrayBuffer(), file.name, {prepare:true});
            // WebGL keeps the same JS context after restoration, while all
            // previously allocated buffers have become invalid.
            const valid=()=>stage===this.stage && stage.gl===gl && stage.available &&
                !gl.isContextLost() && info.model.generation===stage.contextGeneration;
            let adopted = false;
            try {
                if (owner !== this.song || owner.scene !== scene || !valid())
                    throw Error('La scène a changé. Sélectionne à nouveau le modèle.');
                const id = C.uid(), next = { ...scene, modelAsset:id, modelClip:0 };
                await this.store.atomic([['assets', { id, name:file.name, blob:file, kind:'model' }],
                    ['songs', { ...owner, scene:next }]]);
                owner.scene = next;
                if (owner !== this.song) return;
                if (!valid()) {
                    this.modelLoaded = null;
                    if (stage.available && !stage.gl.isContextLost()) await this.applyScene();
                    return;
                }
                stage.clearCustom();
                stage.custom = info.model;
                adopted = true;
                this.modelLoaded = id;
                this.renderWardrobe();
                this.toast(`${info.name} importé · ${info.triangles} triangles, ${info.clips.length} animation(s).`);
            } finally {
                if (!adopted && stage.gl === gl) stage._disposeCustom(info.model);
            }
        }
        async importLyrics(file) { if (file.size > 1024 * 1024)
            throw Error('Fichier LRC trop volumineux.'); let text = await file.text(), offset = Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000, lyrics = []; for (const line of text.split(/\r?\n/)) {
            const matches = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)], body = line.replace(/\[[^\]]*\]/g, '').trim();
            for (const m of matches)
                lyrics.push({ time: Math.max(0, Number(m[1]) * 60 + Number(m[2]) + offset), text: body.slice(0, 400) });
        } if (!lyrics.length)
            throw Error('Aucun horodatage [mm:ss.xx] trouvé.'); this.song.lyrics = lyrics.sort((a, b) => a.time - b.time); await this.saveSong(); this.toast(`${lyrics.length} lignes de paroles associées.`); }
        pauseForDevice(reason) {
            this.pause();
            const actions = $('resumeGame')?.parentElement;
            if (!actions) return;
            const notice = document.createElement('p');
            notice.id = 'devicePause';
            notice.setAttribute('role','status');
            notice.textContent = reason;
            actions.before(notice);
            $('resumeGame').setAttribute('aria-describedby', notice.id);
        }
        pause() { if (this.view !== 'game' || this.paused || this.finishing)
            return; this.paused = true; this.stage?.budget?.suspend(); this.runMeter?.pause(); this.audio.pause(); $('pvVideo').pause(); this.clearSources(); this.engine?.clearInputs(); this.openModal(`<div class="eyebrow">LIVE PAUSED</div><h2>ON GARDE LE TEMPO.</h2><p>${esc(this.song.title)} · ${this.formatTime(this.audio.time)}</p><div class="buttons"><button id="resumeGame" class="primary">REPRENDRE</button><button id="restartGame">RECOMMENCER</button><button id="leaveGame">QUITTER</button></div>`); $('resumeGame').onclick = () => this.resume(); $('restartGame').onclick = () => { this.closeModal(); this.run(() => this.startGame(this.mode, this.practice), 'Reprise du morceau…'); }; $('leaveGame').onclick = () => { this.closeModal(); this.showView('library'); }; }
        async resume() { if (!this.paused || this.view !== 'game' || this.finishing)
            return; const chart = this.gameChart, epoch=this.liveEpoch34?.(); await this.audio.init();
            if (!this.paused || this.view !== 'game' || this.finishing || this.gameChart !== chart || document.hidden || this.audio.ctx?.state!=='running' || this.liveEpoch34?.()!==epoch) return;
            this.clearSources(); this.audio.resume(); this.paused = false; this.closeModal(); }
        keyDown(e) {
            if (this.remapping !== undefined) {
                if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Shift') return;
                const i = this.remapping;
                this.remapping = undefined;
                if (e.code !== 'Tab') e.preventDefault();
                const refresh = () => {
                    const focused = $('keyBindings').contains(document.activeElement);
                    this.renderSettings();
                    if (focused) $('keyBindings').querySelectorAll('button')[i]?.focus();
                };
                if (e.code === 'Escape' || e.code === 'Tab') {
                    refresh();
                    this.toast('Réassignation annulée.');
                    return;
                }
                const keys = [...this.settings.keys], other = keys.indexOf(e.code);
                if (other >= 0) keys[other] = keys[i];
                keys[i] = e.code;
                const warnings = root.PulseQuality.preferences({keys, chords:this.settings.chords}).warnings;
                if (warnings.length) {
                    refresh();
                    this.toast(warnings.includes('keys') ? 'Touche réservée. Choisis une autre touche.' :
                        'Cette touche déclenche déjà un accord. Modifie l’accord avant de la réassigner.', true);
                    return;
                }
                this.run(async () => {
                    try {
                        await this.savePreferences({keys});
                        this.toast(C.LANE_NAMES[i] + ' · touche ' + e.code.replace('Key', ''));
                    } finally { refresh(); }
                }, 'Enregistrement des commandes…');
                return;
            }
            if (this.calibration && !e.ctrlKey && !e.metaKey && !e.altKey &&
                !e.target.closest?.('input,select,textarea,button:not(#calTap)') &&
                (e.code === 'Space' || e.code === 'Enter' || this.settings.keys.includes(e.code))) {
                e.preventDefault();
                if (!e.repeat) this.calibrationTap(e.timeStamp, 'key');
                return;
            }
            // Allow Space to activate the focused native control instead of
            // starting a song or toggling the editor transport underneath it.
            if (e.code === 'Space' && e.target.closest?.('button,summary,a[href]')) return;
            const editing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName);
            if (editing && e.code !== 'Escape')
                return;
            if (e.code === 'Escape') {
                if (this.view === 'game') {
                    e.preventDefault();
                    this.paused ? this.resume() : this.pause();
                }
                return;
            }
            if ($('modal').open || this.busy)
                return;
            if (this.view === 'editor') {
                if (e.ctrlKey || e.metaKey) {
                    if (e.code === 'KeyZ') {
                        e.preventDefault();
                        e.shiftKey ? this.editor.redo() : this.editor.undo();
                        return;
                    }
                    if (e.code === 'KeyY') {
                        e.preventDefault();
                        this.editor.redo();
                        return;
                    }
                    if (e.code === 'KeyD') {
                        e.preventDefault();
                        this.editor.duplicate();
                        return;
                    }
                    if (e.code === 'KeyS') {
                        e.preventDefault();
                        this.editor.save().catch(e => this.toast(e.message, true));
                        return;
                    }
                }
                if (e.code === 'Delete' || e.code === 'Backspace') {
                    e.preventDefault();
                    this.editor.remove();
                    return;
                }
                if (e.code === 'Space') {
                    e.preventDefault();
                    if (!e.repeat)
                        this.run(() => this.editor.togglePlay(false), 'Préparation de l’écoute…');
                    return;
                }
            }
            if (e.code === 'Space' && this.view === 'library') {
                e.preventDefault();
                if (!e.repeat)
                    this.run(() => this.startGame('play'), 'Préparation…');
                return;
            }
            let lane = this.settings.keys.indexOf(e.code);
            if (this.view === 'game' && lane < 0)
                lane = ({ ArrowUp: 0, ArrowLeft: 1, ArrowDown: 2, ArrowRight: 3 })[e.code] ?? -1;
            if (lane >= 0 && (this.view === 'game' || this.editor.recording)) {
                e.preventDefault();
                if (!e.repeat)
                    this.pressSource('key-' + e.code, lane,e.timeStamp);
            }
        }
        pressSource(source, lane) { if (this.heldSources.has(source))
            return; this.heldSources.set(source, lane); const set = this.laneSources[lane], first = set.size === 0; set.add(source); $('touchControls').querySelector(`[data-lane="${lane}"]`)?.classList.add('pressed'); if (!first)
            return; if (this.view === 'editor' && this.editor.recording) {
            this.editor.recordPress(lane, this.audio.time);
            return;
        } if (this.view === 'game' && !this.paused && this.mode !== 'autoplay' && this.mode !== 'pv') {
            this.engine?.press(lane, this.audio.time - this.settings.inputOffset / 1000);
            this.audio.sfx(lane);
        } }
        releaseSource(source) { const lane = this.heldSources.get(source); if (lane === undefined)
            return; this.heldSources.delete(source); this.laneSources[lane].delete(source); if (this.laneSources[lane].size)
            return; $('touchControls').querySelector(`[data-lane="${lane}"]`)?.classList.remove('pressed'); this.engine?.release(lane); if (this.editor.recording)
            this.editor.recordRelease(lane, this.audio.time); }
        clearSources() {
            for (const key of [...this.heldSources.keys()]) this.releaseSource(key);
            this.padHub?.routed.clear();
        }
        gamepads() {
            (this.padHub ||= new root.PulseGamepad.PadHub(this)).poll();
        }
        frame(ts) {
            try {
                this.gamepads();
                const isGame = this.view === 'game', time = isGame ? this.audio.time : this.view === 'editor' ? this.editor.cursor : (ts - this.boot) / 1000, activeChart=isGame?this.gameChart:this.chart,bpm=activeChart?C.tempoAt(activeChart,time-activeChart.offset):this.song?.bpm||120;
                // A covered library needs no new stage frame during album synthesis.
                const covered=(this.view==='library'&&(this.busy||this.album?.open))||
                    (this.view==='wardrobe'&&this.venuePreview);
                const liveScene = !covered && !this.stage.opening && !this.actingDesk && !this.physicsPreview && !this.stage.directorClock && this.stage.available && ['library', 'wardrobe', 'game', 'results'].includes(this.view)
                    && (!isGame || !this.plainGame && (this.mode === 'pv' || this.settings.graphicsQuality > 0 || !this.frozenStageRendered));
                // Measure display callbacks independently of the 3D refresh cap.
                // Audio, input, judgments and the 2D layer still run on every frame.
                const budget = this.stage.budget;
                const interactive = isGame && this.mode !== 'pv' && this.stage.adaptiveRendering;
                const resting = document.hidden || this.busy || (isGame && this.paused);
                if (!liveScene || resting || this.stage.directorPreview !== undefined)
                    budget.suspend();
                else if (!interactive || !budget.hold)
                    budget.observe(ts, isGame, this.stage.adaptiveRendering, interactive);
                if (isGame && !this.finishing) {
                    if (!this.paused) {
                        const eTime = time - this.settings.inputOffset / 1000 * this.audio.rate;
                        if(this.mode==='replay')this.advanceReplay(time,time>=this.buffer.duration+.15);else this.engine?.update(this.mode === 'autoplay' ? time : eTime, this.mode === 'autoplay');
                        if (this.engine?.events.length) {
                            for (const event of this.engine.events.splice(0)) {
                                if(this.consumeFeedback33)this.consumeFeedback33(event,ts);else this.bursts.push({ ...event, when: ts });
                                this.lastJudgment = { ...event, when: ts };
                                if (!this.consumeFeedback33 && this.settings.hitSound && this.mode === 'autoplay' && event.rating !== 'MISS')
                                    this.audio.sfx(event.note?.lane || 0);
                            }
                        }
                        if (this.practice && time >= this.practice.to) {
                            if (this.practice.loop) {
                                if(this.restartPracticeLoop)this.restartPracticeLoop();
                                else {this.clearSources();this.engine?.reset(this.practice.from,this.practice.to);this.audio.play(this.buffer,this.practice.from-1,this.practice.rate);this.bursts=[];}
                            }
                            else
                                this.finish();
                        }
                        else if (time >= this.buffer.duration + .15 || this.engine?.failed)
                            this.finish();
                        this.syncVideo(time, ts);
                    }
                    this.drawGame(time, ts);
                }
                if (!isGame) this.physicsPreview?.frame(ts);
                const touchCap = isGame && this.stage.adaptiveRendering && this.stage.touchDisplay;
                // Judge and draw the HUD first. Only the 3D layer can wait for the GPU.
                const gate=this.stage.frameGate;
                const skip3D=interactive&&(resting||budget.hold);
                const paced=liveScene&&this.stage.adaptiveRendering&&!skip3D&&!resting&&
                    this.stage.directorPreview===undefined&&(!isGame||!this.finishing);
                const interval=touchCap?32:isGame?15:paced&&budget.level===2?65:30;
                if(!paced)gate?.clear();
                if (liveScene && !skip3D && (!isGame||this.view==='game'&&!this.finishing) && ts - this.lastStageFrame > interval
                    && (!gate||gate.begin(ts,paced))) {
                    const previousFrame=this.stage.frame;
                    this.stage.render(time, bpm, { menu: this.view === 'library' || this.view === 'wardrobe', preview: this.view === 'wardrobe', pv: this.mode === 'pv', energy: isGame ? .5 : .2,
                        audienceLog:isGame?this.engine?.log:null,combo:isGame?this.engine?.combo:0,
                        beat:activeChart?C.timeToBeat(activeChart,time-activeChart.offset):time*bpm/60 });
                    if(paced&&this.stage.frame!==previousFrame){
                        gate?.end(ts);
                        if(interactive||!isGame)budget.submitted(Math.max(budget.level,this.stage.forcedTier||0));
                    }
                    this.lastStageFrame = ts;
                    this.frozenStageRendered = isGame;
                }
                if (this.view === 'editor')
                    this.editor.update();
                if (this.calibration)
                    this.updateCalibration();
            }
            catch (e) {
                console.error('[frame]', e);
                if (!this.frameError) {
                    this.frameError = true;
                    this.toast('Erreur de rendu : ' + e.message, true, 14000);
                    if (this.view === 'game')
                        this.pause();
                }
            }
            this.runMeter?.sample(ts);
            this.lastFrame = ts;
            requestAnimationFrame(t => this.frame(t));
        }
        syncVideo(time, ts) { const v = $('pvVideo'); if (v.hidden)
            return; if (time < 0) {
            v.pause();
            return;
        } if (Number.isFinite(v.duration) && time >= v.duration - .03) {
            v.pause();
            if (v.currentTime < v.duration - .05)
                v.currentTime = Math.max(0, v.duration - .01);
            return;
        } if (v.readyState >= 1 && v.paused && !this.videoPlayPending) {
            const play = this.videoPlayPending = v.play();
            play.catch(error => {
                if (this.videoPlayPending !== play || this.paused || error.name === 'AbortError') return;
                this.releaseVideo();
                this.toast('Lecture du clip bloquée. La partie continue sur la scène 3D.', true);
            }).finally(() => {
                if (this.videoPlayPending === play) this.videoPlayPending = null;
            });
        } if (ts - (this.lastVideoSync || 0) > 600 && v.readyState >= 2) {
            const target = C.clamp(time + (this.song.videoOffset || 0), 0, Math.max(0, v.duration - .01));
            if (Math.abs(v.currentTime - target) > .11)
                v.currentTime = target;
            this.lastVideoSync = ts;
        } }
        rect(w, h) { let width = Math.min(w - 30, (h - 130) * 16 / 9), height = width * 9 / 16; return { x: (w - width) / 2, y: (h - height) / 2, width, height }; }
        drawGlyph(ctx, lane, x, y, r, fill, alpha = 1, contrast = false) {
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x, y);
            ctx.strokeStyle = fill;
            ctx.fillStyle = contrast ? '#071323' : '#0b1422cc';
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            if (contrast) {
                ctx.strokeStyle = '#071323';
                ctx.lineWidth = Math.max(6, r * .2);
                ctx.stroke();
            }
            ctx.strokeStyle = fill;
            ctx.lineWidth = Math.max(2, r * .105);
            ctx.stroke();
            ctx.lineWidth = contrast ? Math.max(2.8, r * .15) : Math.max(2.4, r * .12);
            const s = r * .47;
            ctx.beginPath();
            if (lane === 0) {
            ctx.moveTo(0, -s);
            ctx.lineTo(s, s * .8);
            ctx.lineTo(-s, s * .8);
            ctx.closePath();
        }
        else if (lane === 1) {
            ctx.rect(-s, -s, s * 2, s * 2);
        }
        else if (lane === 2) {
            ctx.moveTo(-s, -s);
            ctx.lineTo(s, s);
            ctx.moveTo(s, -s);
            ctx.lineTo(-s, s);
        }
        else if (lane === 3) {
            ctx.arc(0, 0, s, 0, Math.PI * 2);
        }
        else {
            let d = lane === 4 ? -1 : 1;
            ctx.moveTo(-d * s * .55, -s);
            ctx.lineTo(d * s * .55, 0);
            ctx.lineTo(-d * s * .55, s);
        } ctx.stroke(); ctx.restore(); }
        drawGame(time, ts) {
            const c = $('notesCanvas'), w = c.clientWidth, h = c.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2);
            if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
                c.width = Math.round(w * ratio);
                c.height = Math.round(h * ratio);
            }
            const ctx = c.getContext('2d');
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.clearRect(0, 0, w, h);
            const rect = this.rect(w, h), rad = C.clamp(rect.width * .023, 16, 28) * (this.settings.noteScale||1), visual = time - this.settings.visualOffset / 1000, notes = this.engine?.notes || [], lateWindow = (this.engine?.windows || C.JUDGMENT_PROFILES.standard)[3];
            let visible = [];
            for (const n of (C.visibleNotes ? C.visibleNotes(notes, visual, this.gameChart?.offset||0, this.settings.approachSpeed, lateWindow) : notes)) {
                let hitTime = n.time + this.gameChart.offset, approach = n.approach / this.settings.approachSpeed;
                if (n.state !== 'pending' || visual < hitTime - approach || visual > hitTime + lateWindow)
                    continue;
                const p = C.clamp(1 - (hitTime - visual) / approach, 0, 1.1), x = rect.x + n.x * rect.width, y = rect.y + n.y * rect.height;
                visible.push({ n, x, y, p });
            }
            ctx.strokeStyle = '#e3d2aa66';
            ctx.lineWidth = 1;
            for (let i = 1; i < visible.length; i++) {
                let a = visible[i - 1], b = visible[i];
                if (a.n.time === b.n.time) {
                    ctx.beginPath();
                    ctx.moveTo(a.x, a.y);
                    ctx.lineTo(b.x, b.y);
                    ctx.stroke();
                }
            }
            const contrast = this.settings.contrastNotes && !this.referenceHud?.active;
            const compact = this.stage?.adaptiveRendering && !this.referenceHud?.active &&
                (this.stage.budget.hold || this.stage.budget.level === 2 || this.plainGame);
            const tiles = compact && visible.length ? root.PulseNoteTiles.atlas(this,rad,ratio,contrast,colors) : null;
            for (const { n, x, y, p } of visible) {
                const col = colors[n.lane];
                if (tiles) tiles.draw(ctx,n.lane,x,y,0);
                else this.drawGlyph(ctx, n.lane, x, y, rad, col, contrast ? 1 : .5, contrast);
                if (contrast && !tiles) {
                    ctx.beginPath();
                    ctx.arc(x, y, rad + 7, 0, Math.PI * 2);
                    ctx.strokeStyle = '#071323';
                    ctx.lineWidth = 5;
                    ctx.stroke();
                }
                ctx.strokeStyle = col;
                ctx.lineWidth = contrast ? 2.5 : 2;
                ctx.globalAlpha = contrast ? 1 : .7;
                ctx.beginPath();
                ctx.arc(x, y, rad + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * C.clamp(p, 0, 1));
                ctx.stroke();
                ctx.globalAlpha = 1;
                const angle = (n.angle ?? ((n.lane * 57 + n.time * 19) % 360 - 180)) * Math.PI / 180, distance = (n.distance ?? .65) * rect.width * Math.max(0, 1 - p), nx = x + Math.sin(angle) * distance, ny = y - Math.cos(angle) * distance;
                if (p > 0 && p < 1) {
                    ctx.strokeStyle = col + '44';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.lineTo(nx, ny);
                    ctx.stroke();
                    const alpha=C.clamp(p * 3, .15, 1);
                    if (tiles && (alpha===1 || alpha===.15))
                        tiles.draw(ctx,n.lane,nx,ny,alpha===1?1:2);
                    else this.drawGlyph(ctx, n.lane, nx, ny, rad, col, alpha, contrast);
                }
                if (n.type === 'hold' || n.type === 'chain') {
                    const label = n.type === 'hold' ? 'HOLD' : 'CHAIN';
                    ctx.textAlign = 'center';
                    if (contrast) {
                        const font = C.clamp(Math.round(rad * .63), 11, 14);
                        const half = Math.ceil(font * (label === 'HOLD' ? 1.93 : 2.19));
                        const cx = C.clamp(x, half, w - half), cy = y + rad + 9;
                        ctx.fillStyle = '#071323';
                        ctx.beginPath();
                        ctx.roundRect(cx - half, cy, half * 2, font + 5, 5);
                        ctx.fill();
                        ctx.fillStyle = '#ffe6a6';
                        ctx.font = 'bold ' + font + 'px system-ui';
                        ctx.fillText(label, cx, cy + font + 1);
                    } else {
                        ctx.fillStyle = '#ffe6a6';
                        ctx.font = 'bold 8px system-ui';
                        ctx.fillText(label, x, y + rad + 18);
                    }
                }
            }
            this.bursts = this.settings.reducedEffects ? [] : this.bursts.filter(b => ts - b.when < 430);
            for (const b of this.bursts) {
                if (!b.note || b.rating === 'MISS')
                    continue;
                const p = (ts - b.when) / 430, x = rect.x + b.note.x * rect.width, y = rect.y + b.note.y * rect.height;
                ctx.strokeStyle = colors[b.note.lane];
                ctx.globalAlpha = 1 - p;
                ctx.lineWidth = 3 * (1 - p);
                ctx.beginPath();
                ctx.arc(x, y, Math.max(0, rad + p * 42), 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
            this.drawFeedback33?.(ctx,rect,rad,ts,time-this.settings.inputOffset/1000*this.audio.rate);
            this.drawLiveHud?.(ts);
            const from = this.practice?.from || 0;
            const count = time < from ? String(Math.ceil(from - time)) : time < from + .30 ? 'GO!' : '';
            const clock = this.formatTime(time);
            const lyric = (this.song.lyrics || []).findLast(l => l.time <= time)?.text || '';
            // Replacing identical text nodes needlessly invalidates layout on
            // every frame and can also retrigger screen reader announcements.
            if ($('countdown').textContent !== count) $('countdown').textContent = count;
            if ($('gameClock').textContent !== clock) $('gameClock').textContent = clock;
            if ($('lyrics').textContent !== lyric) $('lyrics').textContent = lyric;
            $('gameProgress').style.width = (C.clamp(time / (this.song.duration || 1), 0, 1) * 100) + '%';
        }
        scoreKey(chart,{songId=this.song.id,profile=this.view==='game'?(this.engine?.profile||'standard'):(this.settings.judgmentProfile||'standard')}={}) { return songId+'/'+chart.id+'/'+C.chartSignature(chart)+'/rules4'+(profile==='standard'?'':'/profile-'+profile); }
        async finish() {
            if (this.finishing) return;
            this.finishing = true;
            this.runMeter?.stop('finish');
            const mode = this.mode, engine = this.engine, token = this.takeToken, epoch = this.liveTakeEpoch?.();
            const current = () => this.takeToken === token && this.engine === engine && this.liveTakeEpoch?.() === epoch && (this.view === 'game' || this.view === 'results');
            this.audio.pause(); this.releaseVideo();
            this.clearSources();
            if (mode === 'pv') {
                await this.showView('library');
                if (this.takeToken === token) this.finishing = false;
                return { mode, current, result: null };
            }
            // Capture the completed take before any commit yields to navigation.
            const chart = structuredClone(this.gameChart), song = {
                id: this.song.id, title: this.song.title, duration: this.song.duration,
                audioHash: this.song.audioHash || null, demoId: this.song.demoId || null
            };
            const r = engine.finish(), noFail = !!engine.options.noFail, profile = engine.profile;
            const completion = {
                mode, engine, current, chart, song, noFail, profile, result: r,
                judgedEnd: engine.lastTime, chordAssist: !!this.chordAssist,
                practice: this.practice ? structuredClone(this.practice) : null,
                inputs: structuredClone(this.replayInputs || []), endTime: this.audio.time, started: this.takeStarted
            };
            this.lastResult = r;
            const eligible = mode === 'play' && !noFail && !completion.chordAssist;
            let newRecord = false;
            if (eligible && r.cleared) {
                const id = this.scoreKey(chart, { songId: song.id, profile });
                const record = { id, rulesVersion:4, judgmentProfile:profile, songId:song.id, chartId:chart.id, ...r, errors:undefined, date:new Date().toISOString() };
                // Compare against the last committed score, not a stale baseline
                // shared by two finishes waiting on IndexedDB.
                const write = async () => {
                    const previous = this.scores.find(s => s.id === id);
                    if (previous && r.score <= previous.score) return false;
                    await this.store.put('scores', record);
                    this.scores = this.scores.filter(x => x.id !== id);
                    this.scores.push(record);
                    return true;
                };
                const pending = (this.recordWrite || Promise.resolve()).catch(() => {}).then(write);
                this.recordWrite = pending;
                try { newRecord = await pending; }
                catch { this.toast('La partie est terminée, mais le record n’a pas pu être sauvegardé.', true); }
            }
            completion.eligible = eligible; completion.newRecord = newRecord;
            if (!current()) return completion;
            this.view = 'results';
            $('app').className = 'mode-results';
            document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'results'));
            $('resultMode').textContent = eligible ? 'LIVE RESULT' : mode === 'autoplay' ? 'AUTOPLAY · AUCUN RECORD' : mode === 'practice' ? 'ENTRAÎNEMENT · AUCUN RECORD' : completion.chordAssist ? 'ACCORD ASSISTÉ · AUCUN RECORD' : 'NO FAIL · AUCUN RECORD';
            $('resultTitle').textContent = r.fullCombo ? 'FULL COMBO' : r.failed ? 'LIVE FAILED' : r.cleared ? 'LIVE CLEAR' : 'LIVE FINISHED';
            $('resultSong').textContent = `${song.title} · ${chart.difficulty}`;
            $('resultRank').textContent = r.rank;
            $('resultAccuracy').textContent = r.accuracy.toFixed(2) + '%';
            $('resultCombo').textContent = `${r.score.toLocaleString('fr-FR')} points · combo maximal ${r.maxCombo} · bonus HOLD ${r.holdBonus}`;
            $('newRecord').textContent = newRecord ? 'NOUVEAU RECORD LOCAL' : eligible ? 'RÉSULTAT LOCAL' : 'SESSION NON CLASSÉE';
            const judgments = Object.entries(r.counts);
            const totalJudged = judgments.reduce((sum,[,count])=>sum+count,0);
            $('resultCounts').innerHTML = judgments.map(([k,v])=>{
                const share = totalJudged ? 100*v/totalJudged : 0;
                return `<div data-judgment="${k}" style="--share:${share}%" title="${share.toFixed(1)} %"><span>${k}</span><strong>${v}</strong></div>`;
            }).join('');
            const timing=completion.timing=C.measuredTiming(chart,r.log,mode);
            const average=(timing.mean>0?'+':'')+timing.mean.toLocaleString('fr-FR',{
                minimumFractionDigits:1,maximumFractionDigits:1
            });
            $('timingSummary').textContent = timing.n
                ? 'Décalage moyen de '+average+' ms sur '+timing.n+' frappe'+(timing.n>1?'s':'')+
                  '. Négatif en avance, positif en retard. Hors chaînes et notes manquées.'
                : mode==='autoplay'?'Lecture automatique. Le décalage des frappes ne peut pas être mesuré.'
                : 'Aucune frappe mesurable sur cette prise.';
            this.drawTiming(timing.values,profile);
            $('resultTitle').focus?.({preventScroll:true});
            window.scrollTo(0, 0);
            return completion;
        }
        drawTiming(errors,profile='standard') {
            const cv=$('timingGraph');
            cv.hidden=!errors.length;
            this.timingPlot={values:errors.slice(-500),windows:C.JUDGMENT_PROFILES[profile]};
            if(!this.paintTiming){
                this.paintTiming=()=>{
                    if(cv.hidden||!cv.clientWidth||this.view!=='results')return;
                    const {values,windows}=this.timingPlot;
                    const w=cv.clientWidth,h=cv.clientHeight,ratio=Math.min(devicePixelRatio||1,2);
                    const bound=Math.round(windows[3]*1000),half=w/2,unit=(half-12)/bound;
                    const cool=1000*windows[0]*unit;
                    const ctx=cv.getContext('2d');
                    cv.width=Math.round(w*ratio);cv.height=Math.round(h*ratio);
                    ctx.setTransform(ratio,0,0,ratio,0,0);
                    ctx.fillStyle='#0b1627';ctx.fillRect(0,0,w,h);
                    ctx.fillStyle='#284b50';ctx.fillRect(half-cool,0,2*cool,h-24);
                    ctx.strokeStyle='#77ffe2';ctx.beginPath();
                    ctx.moveTo(half,0);ctx.lineTo(half,h-24);ctx.stroke();
                    ctx.fillStyle='#85eedd';
                    values.forEach((v,i)=>ctx.fillRect(half+v*unit-1,6+(i%8)*7,3,3));
                    ctx.fillStyle='#c9daec';ctx.font='12px monospace';
                    ctx.fillText('−'+bound+' ms',6,h-6);
                    ctx.textAlign='center';ctx.fillText('0',half,h-6);
                    ctx.textAlign='right';ctx.fillText('+'+bound+' ms',w-6,h-6);
                    cv.setAttribute('aria-label','Écarts des '+values.length+' dernières frappes mesurées. '+
                        'Limites à plus ou moins '+bound+' ms. Zone COOL à plus ou moins '+Math.round(windows[0]*1000)+' ms.');
                };
                if(root.ResizeObserver){
                    this.timingResize=new ResizeObserver(this.paintTiming);
                    this.timingResize.observe(cv);
                }
            }
            this.paintTiming();
        }
        capture() {
            const flat = !this.stage.available && $('fallbackStage');
            if (!this.stage.available && !flat?.clientWidth)
                return this.toast('Aucun aperçu disponible pour la capture.', true);
            if (flat) this.drawFallback(flat,performance.now());
            const data = flat ? flat.toDataURL('image/png') : this.stage.screenshot();
            const link = document.createElement('a');
            link.href = data;
            link.download = `DIVA_PULSE_${this.song.id}_${Date.now()}.png`;
            link.click();
            this.toast(`Capture de la scène ${flat ? '2D' : '3D'} créée (sans la vidéo externe).`);
        }
        startCalibration() { return root.PulseCalibration.open(this); }
        calibrationTap(stamp, source) { root.PulseCalibration.tap(this,stamp,source); }
        updateCalibration() { root.PulseCalibration.draw(this); }
        async exportBackup() { for (const s of this.songs)
            await this.store.put('songs', s); const assets = await this.store.all('assets'); let total = assets.reduce((sum, a) => sum + (a.blob?.size || 0), 0); if (total > 180 * 1024 * 1024)
            throw Error('Sauvegarde supérieure à 180 Mo. Exporter séparément les partitions ; conserver les médias d’origine.'); const data = { format: 'DIVA-PULSE-LIBRARY', version: 2, created: new Date().toISOString(), songs: this.songs, settings: this.settings, scores: this.scores, assets: [] }; for (const a of assets)
            data.assets.push({ id: a.id, name: a.name, kind: a.kind, type: a.blob.type, data: await S.blobToBase64(a.blob) }); S.download(JSON.stringify(data), 'DIVA_PULSE_BIBLIOTHEQUE.pulsepack'); this.toast('Sauvegarde complète créée : partitions, médias, scènes et records.'); }
        async restoreBackup(file) { if (file.size > 250 * 1024 * 1024)
            throw Error('Sauvegarde trop volumineuse (250 Mo maximum).'); let data; try {
            data = JSON.parse(await file.text());
        }
        catch {
            throw Error('Sauvegarde JSON illisible.');
        } if (data.format !== 'DIVA-PULSE-LIBRARY' || data.version !== 2 || !Array.isArray(data.songs) || !Array.isArray(data.assets))
            throw Error('Sauvegarde DIVA PULSE V2 attendue.'); if (data.songs.length > 200 || data.assets.length > 1000)
            throw Error('Sauvegarde trop volumineuse.'); const rename = new Map(), assets = data.assets.map(a => { const id = C.uid(); rename.set(a.id, id); return { id, name: String(a.name || 'Ressource').slice(0, 180), kind: String(a.kind || 'asset'), blob: S.base64ToBlob(a.data, a.type) }; }); const incoming = data.songs.map(s => { if (!s || typeof s.title !== 'string' || !Array.isArray(s.charts))
            throw Error('Morceau invalide dans la sauvegarde.'); let scene = cleanScene(s.scene); scene.modelAsset = rename.get(scene.modelAsset) || null; if(scene.mmd?.assetIds){ scene.mmd={...scene.mmd,assetIds:scene.mmd.assetIds.map(id=>rename.get(id)).filter(Boolean),files:(scene.mmd.files||[]).map(f=>({...f,id:rename.get(f.id)||f.id}))}; if(scene.mmdDirector?.slots)scene.mmdDirector={...scene.mmdDirector,slots:scene.mmdDirector.slots.map(x=>({...x,modelAssetId:rename.get(x.modelAssetId)||null,motionAssetId:rename.get(x.motionAssetId)||null,clips:(x.clips||[]).map(c=>({...c,motionAssetId:rename.get(c.motionAssetId)||null}))}))}; } return { ...s, id: C.uid(), builtin: !!s.builtin, demoId: s.demoId, title: s.title.slice(0, 180) + ' · restauré', audioAsset: rename.get(s.audioAsset) || null, videoAsset: rename.get(s.videoAsset) || null, scene, charts: s.charts.slice(0, 50).map(c => C.validateChart(c)), duration: C.clamp(C.finite(s.duration, 60), 1, 7200) }; }); if (incoming.some(s => s.builtin && !C.DEMOS.some(d => d.id === s.demoId)))
            throw Error('Référence de démo inconnue.'); await this.store.atomic([...assets.map(a => ['assets', a]), ...incoming.map(s => ['songs', s])]); this.songs.push(...incoming); this.renderLibrary(); this.toast(`${incoming.length} morceau(x) restauré(s) en copies. Aucun élément existant écrasé. Les anciens records/réglages sont inclus dans le fichier mais ne remplacent pas ceux du navigateur.`, false, 12000); }
        help() { this.openModal(`<div class="eyebrow">HOW TO PLAY</div><h2>ATTRAPE LE BON INSTANT.</h2><p>Les symboles se déplacent vers leurs cibles. Appuie lorsque les deux coïncident : <b>D = △, F = □, J = ×, K = ○</b>. Les slides utilisent <b>S = ‹ et L = ›</b>. Une ligne relie les notes à frapper simultanément.</p><p><b>HOLD :</b> garde la touche appuyée pour un bonus, jusqu’à cinq secondes. Relâcher termine le bonus ; ce n’est pas une note longue de Project DIVA F.</p><p><b>Partition existante :</b> importe ton audio, puis son DSC FT/MM+ compatible ou JSON. L’import ne régénère pas les notes. Une autre version audio peut nécessiter un décalage dans le studio.</p><p><b>Sans partition :</b> « Générer » analyse le fichier local. Contrôle le tempo et corrige le résultat dans le studio. Aucune recherche automatique de niveau officiel sur Internet.</p><p><b>Studio :</b> clic sur une ligne = note ; glisser = déplacer ; clic sur la waveform = tête de lecture. Ctrl+Z/Y : annuler/rétablir ; Ctrl+D : dupliquer ; Suppr : enlever ; Espace : écouter. Les plans PV sont associés au morceau.</p><p>Échap met en pause. Le mode PV joue sans notes. Les records sont uniquement locaux et réservés au mode normal. Utilise « Sauvegarder la bibliothèque » pour préserver tes fichiers.</p><div class="buttons"><button id="helpClose" class="primary">C’EST PARTI</button></div>`); $('helpClose').onclick = () => this.closeModal(); }
    }
    root.PulseAppClass=App;
    const app = new App();
    app.notices = root.PulseNotices.install(app);
    app.cleanSceneV3=cleanScene;
    if(root.PulseV3)root.PulseV3(app);
    if(root.PulseV4)root.PulseV4(app);
    if(root.PulseV5)root.PulseV5(app);
    if(root.PulseAcademy)root.PulseAcademy(app);
    if(root.PulseV6)root.PulseV6(app);

    if(root.PulseV19)root.PulseV19(app);
    if(root.PulseAutoShowApp)root.PulseAutoShowApp(app);
    if(root.PulseMMDImportApp)root.PulseMMDImportApp(app);
    root.PulseSongTransactions.install(app);
    if(root.PulseMotionSyncApp)root.PulseMotionSyncApp(app);
    root.PulseQuality.install(app);
    root.PulseReliability.install(app);
    root.PulseV25.install(app);
    root.PulseV26.install(app);
    root.PulseV27.install(app);
    root.PulseFeedback33.install(app);
    root.PulseMediaVault.install(app);
    root.PulseLive34.install(app);
    root.PulseBackupReminder.install(app);
    root.PulseSessionMeter.install(app);
    root.PulseAlbum.install(app);
    // Extension installation precedes IndexedDB recovery, the fallback
    // canvas and asynchronous migrations. Only signal the completed boot.
    app.init().then(() => {
        document.documentElement.dataset.gameReady='true';
    }).catch(app.notices.startup);
})(globalThis);
