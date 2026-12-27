/* AutoMap. A batch commits one song at a time. No audio leaves the browser. */
(function(root){
    'use strict';
    const MiB = 1048576;
    const cancel = () => new DOMException('Import annulé. Le morceau en cours n’a pas été ajouté.', 'AbortError');
    function task(promise, signal) {
        if (!signal) return promise;
        return new Promise((resolve,reject) => {
            const abort = () => reject(cancel());
            signal.addEventListener('abort',abort,{once:true});
            if (signal.aborted) abort();
            Promise.resolve(promise).then(resolve,reject).finally(() => signal.removeEventListener('abort',abort));
        });
    }
    function estimate(files) {
        const bytes = files.reduce((n,f) => n + f.size,0);
        if (!files.length || files.length>12 || bytes>400*MiB)
            throw Error('Choisis de 1 à 12 musiques et 400 Mio au maximum par lot.');
        if (files.some(f=>!f.size || f.size>100*MiB)) throw Error('Chaque audio doit être non vide et faire au plus 100 Mio.');
        // Indicative, for one 10-minute stereo decode at 48 kHz plus two analysis channels.
        const pcm = 600 * 2 * 4 * (48000 + 22050);
        return {bytes,pcm,review:bytes>=16*MiB || files.length>=3};
    }
    async function queue(app, files) {
        const plan = estimate(files);
        const start = () => app.run(()=>app.importAudioBatch(files),'Import musical…');
        if (!plan.review) return start();
        const space = await root.navigator?.storage?.estimate?.().catch(()=>null);
        if (app.busy || app.view!=='library' || document.getElementById('modal').open)
            throw Error('Reviens à la bibliothèque pour choisir les fichiers.');
        const mib = bytes => (bytes/MiB).toFixed(1)+' Mio';
        const available = space && Number.isFinite(space.quota-space.usage) ?
            Math.max(0,space.quota-space.usage) : null;
        app.openModal(`<div class="eyebrow">Import local</div><h2>${files.length} fichier(s) · ${mib(plan.bytes)}</h2>
            <p>Les fichiers sont traités un par un. Les morceaux déjà validés restent dans la bibliothèque si tu annules.</p>
            <p>Stockage disponible estimé · ${available===null?'inconnu':mib(available)}. Les partitions et analyses occupent aussi de la place.</p>
            ${available!==null&&available<plan.bytes?'<p role="alert">Espace probablement insuffisant. Exporte ta bibliothèque ou choisis un lot plus petit.</p>':''}
            <p>Repère mémoire · ${mib(plan.pcm)} pour le décodage et les canaux d’analyse de 10 minutes stéréo à 48 kHz, hors autres buffers.</p>
            <div class="buttons"><button id="cancelBatch">Retour</button><button class="primary" id="startBatch">Lancer l’import</button></div>`);
        document.getElementById('cancelBatch').onclick=()=>app.closeModal();
        document.getElementById('startBatch').onclick=()=>{app.closeModal();start();};
    }
    // Read only the fixed, inline pure modules in build order. The worker receives
    // structured data. It does not evaluate any imported chart, title or filename.
    function family(analysis,options,signal) {
        return new Promise((resolve,reject) => {
            let worker,url,timer,settled=false;
            const finish=(error,result)=>{
                if(settled)return;
                settled=true;
                worker?.terminate();
                if(url)URL.revokeObjectURL(url);
                clearTimeout(timer);
                signal?.removeEventListener('abort',abort);
                if(error)reject(error);else resolve(result);
            };
            const abort=()=>finish(cancel());
            try {
                if(signal?.aborted)return abort();
                const parts=['core','creator','live','precision','automap'].map(id=>{
                    const script=document.getElementById('music-'+id);
                    if(script?.tagName!=='SCRIPT')throw Error('Module musical absent. Relance le jeu depuis le HTML complet.');
                    return script.textContent;
                });
                parts.push(`onmessage=e=>{
                    try {postMessage({result:PulseCore.generateChartFamily(e.data.analysis,e.data.options)});}
                    catch(error){postMessage({error:error.message});}
                };`);
                url=URL.createObjectURL(new Blob([parts.join('\n')],{type:'text/javascript'}));
                worker=new Worker(url);
                timer=setTimeout(()=>finish(Error('Création des niveaux trop longue. Réduis la durée du morceau.')),90000);
                worker.onmessage=e=>finish(e.data.error?Error(e.data.error):null,e.data.result);
                worker.onerror=e=>finish(Error('Génération locale interrompue. '+(e.message||'')));
                signal?.addEventListener('abort',abort,{once:true});
                worker.postMessage({analysis,options});
            } catch(error){finish(error);}
        });
    }
    const api={estimate,task,queue,family};
    root.PulseImportAudio=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
