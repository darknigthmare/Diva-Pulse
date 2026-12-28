/* Local reminder. Only re-reading a matching complete file can acknowledge it. */
(function (root) {
    'use strict';
    const id = 'backup-reminder', DAY = 86400000;
    const intervals = [0, 1, 7, 14, 30];
    function state(value = {}) {
        const date = n => Number.isSafeInteger(n) && n > 0 && n < 8640000000000000 ? n : 0;
        return {id, days: intervals.includes(value.days) ? value.days : 0,
            checked: date(value.checked), since: date(value.since),
            exported: date(value.exported), token: /^[0-9a-f]{64}$/.test(value.token) ? value.token : ''};
    }
    function due(value, now) {
        const v = state(value);
        return v.days > 0 && now - (v.checked || v.since) >= v.days * DAY;
    }
    async function token(blob) {
        return root.PulseBundle.digest(await blob.slice(0, root.PulseBundle.HEADER).arrayBuffer());
    }
    function install(app) {
        const $ = name => document.getElementById(name);
        $('storage24').insertAdjacentHTML('beforeend', `
            <h3>Rappel de copie locale</h3>
            <label>Fréquence du rappel à l’ouverture
                <select id="backupDays">
                    <option value="0">Désactivé</option><option value="1">Chaque jour</option>
                    <option value="7">Chaque semaine</option><option value="14">Toutes les deux semaines</option>
                    <option value="30">Tous les 30 jours</option>
                </select>
            </label>
            <p>Aucun envoi automatique. Télécharge la bibliothèque, puis sélectionne le fichier enregistré pour contrôler la copie sans la restaurer.</p>
            <div class="buttons">
                <button id="backupFull">Exporter en .pulsebundle</button>
                <button id="backupCheck">Vérifier ma copie</button>
                <button id="backupDirect" hidden>Enregistrer et vérifier sur disque</button>
                <input id="backupFile" type="file" accept=".pulsebundle" hidden>
            </div>
            <p id="backupLog" role="status"></p>`);
        let current = state(), sessionOnly = false;
        function draw(message = '') {
            const stamp = time => new Date(time).toLocaleString('fr-FR');
            $('backupDays').value = String(current.days);
            const summary = current.checked ? 'Dernière copie complète vérifiée le ' + stamp(current.checked) + '.'
                : 'Aucune copie complète vérifiée sur ce navigateur.';
            $('backupLog').textContent = [message, summary,
                current.exported > current.checked ? 'Export du ' + stamp(current.exported) + ' à vérifier.' : '',
                due(current, Date.now()) ? 'Pense à créer ta copie.' : '',
                sessionOnly ? 'Suivi temporaire. Le stockage n’a pas enregistré cette date.' : ''
            ].filter(Boolean).join(' ');
        }
        async function save(next) {
            const candidate = state({...current, ...next});
            await app.store.put('settings',candidate);
            current = candidate;
            sessionOnly = !app.store.persistent;
            draw();
        }
        app.recordFullExport = async (blob,{direct=false}={}) => {
            const next = {token:await token(blob), exported:Date.now()};
            try { await save(next); }
            catch {
                // Quota exhaustion or a second window must never prevent an emergency export.
                current = state({...current, ...next});
                sessionOnly = true;
            }
            draw(direct?'Écriture terminée. Relecture du fichier…':'Téléchargement demandé. Choisis ensuite « Vérifier ma copie ».');
        };
        app.checkBackupCopy = async (file,job=new AbortController()) => {
            app.analysisAbort = job;
            $('cancelAnalysis').hidden = false;
            const parsed = await root.PulseBundle.unpack(file,{
                signal:job.signal,
                onProgress:(n,total) => { $('busyText').textContent = Math.floor(n / total * 100) + ' % des médias contrôlés'; }
            });
            const key = await token(file);
            job.signal.throwIfAborted();
            if (key !== current.token) {
                const reason = current.token ? 'Cette copie est différente du dernier export complet.'
                    : 'Aucun export complet à comparer sur ce navigateur.';
                draw('Archive intègre. ' + reason + ' Rappel inchangé. Tu peux importer le fichier en copies.');
                return false;
            }
            const checked = Date.now();
            try { await save({checked}); }
            catch { current.checked = checked; sessionOnly = true; }
            draw('Copie intègre. ' + parsed.raw.songs.length + ' morceaux et ' + parsed.blobs.size + ' médias contrôlés.');
            return true;
        };
        $('backupDays').onchange = () => app.run(async () => {
            try { await save({days:Number($('backupDays').value), since:Date.now()}); }
            finally { draw(); }
        },'Réglage du rappel…');
        $('backupFull').onclick = () => app.run(() => app.exportBundle(),'Création de la copie…');
        $('backupCheck').onclick = () => $('backupFile').click();
        const direct=$('backupDirect');
        direct.hidden=typeof root.showSaveFilePicker!=='function';
        direct.onclick=async()=>{
            if(app.busy)return;
            direct.disabled=true;
            try{
                // The picker must run synchronously in the user's button event.
                const handle=await root.showSaveFilePicker({
                    suggestedName:'DIVA_PULSE_'+new Date().toISOString().slice(0,10)+'.pulsebundle',
                    types:[{description:'Bibliothèque Diva Pulse',accept:{'application/octet-stream':['.pulsebundle']}}]
                });
                await app.run(async()=>{
                    try{return await app.exportBundle(null,{handle});}
                    catch(error){
                        draw('Copie non vérifiée. Conserve les originaux et vérifie le fichier avant de quitter.');
                        throw error;
                    }
                },'Copie de la bibliothèque sur disque…');
            }catch(error){
                if(error.name!=='AbortError')app.toast(error.message,true,10000,{code:error.name,title:'Destination indisponible'});
            }finally{direct.disabled=false;}
        };
        $('backupFile').onchange = event => {
            const file = event.target.files[0];
            event.target.value = '';
            if (file) app.run(async () => {
                try { await app.checkBackupCopy(file); }
                catch (e) { draw('Contrôle interrompu. Rappel inchangé.'); throw e; }
            },'Vérification de la copie…');
        };
        globalThis.PulseExtensions.forTarget(app)('init', async init => {
            await init();
            try { current = state((await app.store.get('settings',id)) || {}); }
            catch { sessionOnly = true; }
            draw();
            if (due(current,Date.now()) && app.view === 'library')
                app.toast('Rappel local · Crée et vérifie ta copie dans Réglages → Sauvegardes locales.',false,12000);
        });
    }
    const api = {install,state,due};
    root.PulseBackupReminder = api;
    if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
