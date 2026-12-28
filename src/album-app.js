/* Cartes de nuit. A single preview source, no durable writes before Add. */
(function(root){
    'use strict';
    const $=id=>document.getElementById(id);
    const O=root.PulseOriginalScore,Live=root.PulseAlbumLive,S=root.PulseServices;
    const cancelled=()=>new DOMException('Préparation annulée. La bibliothèque est intacte.','AbortError');
    function record(id,preview,signal,progress=()=>{}){
        return new Promise((resolve,reject)=>{
            let worker,url,timer,settled=false;
            const finish=(error,value)=>{
                if(settled)return;
                settled=true;
                worker?.terminate();
                if(url)URL.revokeObjectURL(url);
                if(timer)clearTimeout(timer);
                signal.removeEventListener('abort',cancel);
                if(error)reject(error);else resolve(value);
            };
            const cancel=()=>finish(cancelled());
            try{
                if(signal.aborted)return cancel();
                const scripts=['album-score','album-synth'].map(key=>{
                    const script=$(key);
                    if(script?.tagName!=='SCRIPT')throw Error('Studio audio absent du fichier de jeu.');
                    return script.textContent;
                });
                scripts.push(`onmessage=({data:{id,preview}})=>{
                    try{
                        const score=PulseOriginalScore.compose(id);
                        const mix=PulseAlbumSynth.render(score,{preview,onProgress:value=>postMessage({value})});
                        const buffer=PulseAlbumSynth.wave(mix);
                        postMessage({buffer},[buffer]);
                    }catch(error){postMessage({error:error.message});}
                }`);
                url=URL.createObjectURL(new Blob([scripts.join('\n')],{type:'text/javascript'}));
                worker=new Worker(url);
                worker.onmessage=({data})=>{
                    if(data.error)finish(Error(data.error));
                    else if(data.buffer)finish(null,data.buffer);
                    else progress(data.value);
                };
                worker.onerror=()=>finish(Error('Le navigateur n’a pas pu lancer le studio audio.'));
                worker.onmessageerror=()=>finish(Error('Réponse incomplète du studio audio.'));
                timer=setTimeout(()=>finish(Error('Préparation audio trop longue. Essaie de nouveau.')),120000);
                signal.addEventListener('abort',cancel,{once:true});
                worker.postMessage({id,preview});
            }catch(error){finish(error);}
        });
    }
    const installed=(app,track)=>app.songs.find(s=>s.release?.id==='cartes-de-nuit'&&
        s.release.track===track.id&&s.release.version===1);
    function reveal(app){
        $('searchSongs').value='';
        if(app.favoriteFilter)$('filterFavorite').click();
        else app.renderLibrary();
        const card=$('songList').querySelector('.song-card.active');
        card?.focus({preventScroll:true});
        card?.scrollIntoView({block:'nearest'});
    }
    async function add(app,track){
        const copy=installed(app,track);
        if(copy){
            await app.selectSong(copy.id);
            reveal(app);
            return copy;
        }
        app.store.assertWritable();
        const job=new AbortController(),{signal}=job;
        app.analysisAbort=job;
        $('cancelAnalysis').hidden=false;
        const check=()=>{if(signal.aborted)throw cancelled();};
        try{
            app.mappingProgress(0,'Préparation de la session stéréo…');
            await app.audio.init();
            check();
            const wave=await record(track.id,false,signal,
                t=>app.mappingProgress(t*.76,'Enregistrement des instruments et du mixage…'));
            const file=new File([wave],track.title+'.wav',{type:'audio/wav'});
            app.mappingProgress(.77,'Vérification de la piste…');
            const hash=await S.fingerprint(file);
            check();
            const buffer=await app.audio.decode(file);
            check();
            app.mappingProgress(.86,'Montage des cinq niveaux et du clip…');
            const score=O.compose(track.id);
            const song=Live.song(app,score,{id:root.PulseCore.uid(),assetId:root.PulseCore.uid(),
                hash,waveform:S.wave(buffer),seconds:(wave.byteLength-44)/128000});
            check();
            const asset={id:song.audioAsset,blob:file,name:file.name,kind:'audio',hash};
            await app.publishMappedSong(song,buffer,asset,null,signal);
            reveal(app);
            app.toast(track.title+' · Le clip et les cinq niveaux sont prêts.');
            return song;
        }finally{
            if(app.analysisAbort===job)app.analysisAbort=null;
            $('mappingProgress').hidden=true;
        }
    }

    // Three original sleeve motifs. All content in this view comes from the
    // fixed score index. Imported song names never enter its markup.
    const sleeves={
        quai:'<circle cx="71" cy="33" r="20" fill="#ffb356"/><path fill="#623246" d="M0 50h12V27h9v16h4V19h10v33h13V38h9v20h13V48h16V36h14v64H0z"/><path d="M1 54h98M10 100l49-46m34 46L61 54M24 89h62M36 77h41M45 68h25M52 61h14M4 28h13m12-6h3" stroke="#ffe0a2" stroke-width="2"/>',
        parhelie:'<circle cx="50" cy="50" r="30" fill="#77ffe0"/><circle cx="60" cy="40" r="25" fill="#194473"/><g stroke="#86ffe6" stroke-width="1.7" fill="none" transform="rotate(-28 50 50)"><ellipse cx="50" cy="50" rx="54" ry="15"/><ellipse cx="50" cy="50" rx="47" ry="40" stroke-dasharray="3 4"/></g><circle cx="83" cy="70" r="7" fill="#ffe2a6"/>',
        verre:'<g fill="none" stroke="#dbceff" stroke-width="1.3">'+Array.from({length:11},(_,i)=>
            '<ellipse cx="50" cy="50" rx="41" ry="16" transform="rotate('+i*16+' 50 50)"/>').join('')+
            '</g><path fill="#fff6c4" d="M50 25l5 20 20 5-20 5-5 20-5-20-20-5 20-5z"/>'
    };
    function tile(app,t,i){
        const score=O.compose(t.id),has=!!installed(app,t);
        const length=app.formatTime(score.duration),size=(score.duration*128000/1048576).toFixed(1).replace('.',',');
        return `<article class="album-song" style="--sleeve:${t.color}">
          <svg class="art-${t.id}" aria-hidden="true" viewBox="0 0 100 100">${sleeves[t.id]}</svg>
          <div class="album-song-head"><small>0${i+1} · ${t.style}</small>
            <h3>${t.title}</h3><span>${length} · ${t.tempo} · ${t.meter}/4</span></div>
          <p>${t.summary}</p>
          <div class="album-buttons">
            <button type="button" class="listen" aria-pressed="false" aria-label="Écouter ${t.title} pendant 12 secondes" data-hear="${t.id}">Écouter 12 s</button>
            <button type="button" class="keep" aria-label="${has?'Ouvrir':'Ajouter'} ${t.title}" data-keep="${t.id}">${has?'Ouvrir':'+ Ajouter · '+size+' Mio'}</button>
          </div></article>`;
    }
    function install(app){
        let now=null;
        const state=app.album={open:false};
        const opener=$('openAlbum');
        function stop(){
            const old=now;
            if(!old)return;
            now=null;
            old.job.abort();
            if(old.source){
                old.source.onended=null;
                try{old.source.stop();}catch{}
                old.source.disconnect();
            }
            old.button.textContent='Écouter 12 s';
            old.button.setAttribute('aria-pressed','false');
            old.button.setAttribute('aria-label','Écouter '+old.track.title+' pendant 12 secondes');
            old.status.textContent='';
        }
        async function hear(button,track){
            const same=now?.button===button;
            stop();
            if(same)return;
            const job=new AbortController(),status=$('albumStatus');
            const state=now={button,job,status,track};
            button.setAttribute('aria-pressed','true');
            button.setAttribute('aria-label','Arrêter '+track.title);
            button.textContent='Annuler';
            status.textContent='Préparation de l’extrait…';
            const valid=()=>now===state&&button.isConnected&&$('modal').open&&!document.hidden;
            try{
                await app.audio.init();
                if(!valid())return;
                const wave=await record(track.id,true,job.signal);
                if(!valid())return;
                const ctx=app.audio.ctx;
                const buffer=await ctx.decodeAudioData(wave);
                if(!valid())return;
                const source=state.source=ctx.createBufferSource();
                source.buffer=buffer;
                source.connect(app.audio.gain);
                source.onended=()=>{if(now===state)stop();};
                source.start();
                button.textContent='Arrêter';
                status.textContent='Extrait · '+track.title;
            }catch(error){
                if(now!==state)return;
                stop();
                status.textContent=error.message;
            }finally{
                if(now===state&&!state.source)stop();
            }
        }
        function open(){
            if(app.view!=='library'||app.busy)return;
            stop();
            app.stopMappingPreview();
            app.stopPreview();
            app.openModal(`<section class="night-cards">
                <div class="eyebrow">Diva Pulse · Trois titres originaux</div>
                <h2>Cartes de nuit</h2>
                <p>Un clip et cinq niveaux par morceau. Les extraits sont joués sans enregistrer. L’ajout crée une piste stéréo dans cette bibliothèque.</p>
                <div class="album-list">${O.album.map((t,i)=>tile(app,t,i)).join('')}</div>
                <p id="albumStatus" role="status"></p>
            </section>`);
            state.open=true;
            for(const button of $('modal').querySelectorAll('[data-hear]')){
                const track=O.album.find(t=>t.id===button.dataset.hear);
                button.onclick=()=>hear(button,track);
            }
            for(const button of $('modal').querySelectorAll('[data-keep]')){
                const track=O.album.find(t=>t.id===button.dataset.keep);
                button.onclick=()=>{
                    stop();
                    app.closeModal();
                    app.run(()=>add(app,track),track.title);
                };
            }
            $('modal').querySelector('[data-hear]')?.focus({preventScroll:true});
        }
        opener.onclick=open;
        $('modal').addEventListener('close',()=>{
            state.open=$('modal').open&&!!$('albumStatus');
            if(!state.open||!now?.button.isConnected)stop();
        });
        document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
        root.addEventListener('pagehide',stop);
    }
    root.PulseAlbum={install};
})(globalThis);
