/* Per-song face editing tools. No independent playback transport is installed
 * on the song. The isolated guide is audible only on explicit preview. */
(function(root){
    'use strict';
    const names={
        neutral:'Neutre',joy:'Joie',focus:'Détermination',gentle:'Douceur',
        surprise:'Surprise',sorrow:'Tristesse',anger:'Colère',
        up:'Regard haut',down:'Regard bas',left:'Regard gauche',right:'Regard droit',
        blink:'Clignement',MBP:'M · B · P',FV:'F · V',S:'S · Z',CH:'CH · J',L:'L · T · D'
    };
    const html=`
    <section class="acting" id="actingStudio" aria-label="Synchronisation et expressions">
      <div class="acting-head">
        <div><h3>Jeu du visage</h3><span id="actingPosition"></span></div>
        <div class="acting-row">
          <button id="faceStepBack" aria-label="Image précédente">−1</button>
          <button id="faceStepForward" aria-label="Image suivante">+1</button>
          <select id="faceFrameRate" aria-label="Images par seconde">
            <option>24</option><option>25</option><option selected>30</option><option>50</option><option>60</option>
          </select><span>i/s</span>
        </div>
      </div>
      <canvas id="actingStrip" width="1440" height="144" aria-label="Repères de bouche et expressions autour du curseur"></canvas>
      <div class="acting-row">
        <button id="faceListen" disabled>Écouter le guide</button>
        <label>Vitesse<select id="faceSpeed"><option value="1">× 1</option><option value=".75">× 0,75</option><option value=".5">× 0,5</option></select></label>
        <label>Fenêtre<select id="faceZoom"><option value="1">1 s</option><option value="3" selected>3 s</option><option value="10">10 s</option></select></label>
      </div>
      <p class="acting-hint" id="faceListenHint">Charge une voix isolée pour l’écouter au curseur. Elle reste hors du mix du jeu.</p>
      <details id="phoneticPanel">
        <summary>Importer des phonèmes</summary>
        <p>Les repères utilisent le temps de la voix. Les intervalles déjà placés ont priorité.</p>
        <label>TextGrid long, Audacity, HTK, Rhubarb ou PocketSphinx
          <input type="file" id="phoneFile" accept=".TextGrid,.txt,.tsv,.lab,.json">
        </label>
        <p id="phoneSummary" role="status"></p>
        <button id="phoneAccept" disabled>Ajouter les intervalles libres</button>
      </details>
      <details id="actingPanel">
        <summary>Expressions et regard</summary>
        <label class="check"><input id="actingAuto" type="checkbox"> Suivre les accents de la voix</label>
        <p>Avant la première clé, les accents utilisent le niveau sonore et l’expression choisie. Les clés prennent ensuite le relais au temps du morceau.</p>
        <div class="acting-grid">
          <label>Intensité globale<input id="actingGain" type="number" min="0" max="1" step=".05" value="1"></label>
          <label>Cadence des clignements<input id="actingBlink" type="number" min=".4" max="2" step=".1" value="1"></label>
        </div>
        <div class="acting-grid">
          <label>Expression au curseur<select id="actingEmotion"></select></label>
          <label>Force de la clé<input id="actingAmount" type="number" min="0" max="1" step=".05" value="1"></label>
          <label>Gauche ↔ Droite<input id="actingHorizontal" type="range" min="-1" max="1" step=".01" value="0"></label>
          <label>Bas ↔ Haut<input id="actingVertical" type="range" min="-1" max="1" step=".01" value="0"></label>
        </div>
        <div class="acting-row">
          <button id="actingSet">Poser ou actualiser la clé</button>
          <button id="actingRemove">Retirer la sélection</button>
        </div>
        <label>Clés sur le morceau<select id="actingKeys"></select></label>
        <p id="actingStatus" role="status"></p>
      </details>
      <details id="mappingPanel">
        <summary>Associer les morphs MMD</summary>
        <p>Par défaut, le nom du morph détermine sa fonction. Un choix par son est prioritaire sur l’ouverture commune. Les pistes VMD protégées restent prioritaires.</p>
        <div class="acting-grid">
          <label>Son ou expression<select id="actingChannel"></select></label>
          <label>Morph du modèle<select id="actingMorph"></select></label>
        </div>
        <p id="actingBindings" role="status"></p>
        <button id="actingExport">Exporter le visage en VMD</button>
        <p>Un fichier à 30 images/s pour le danseur choisi ou le premier rôle au curseur. Les morphs protégés sont exclus sur toute la piste.</p>
        <p id="actingExportStatus" role="status"></p>
      </details>
    </section>`;
    const frameTools=`<div class="acting-row acting-nudge">
        <label>Déplacer<select id="phoneBoundary">
          <option value="both">L’intervalle</option><option value="from">Le début</option><option value="to">La fin</option>
        </select></label>
        <button id="phoneEarlier">−1 image</button>
        <button id="phoneLater">+1 image</button>
        <label class="check"><input type="checkbox" id="phoneLink"> Lier les bords contigus</label>
    </div>`;

    function layout($){
        const host=$('faceStage25').parentElement;
        const split=document.createElement('div'),rail=document.createElement('div'),tools=document.createElement('div');
        split.className='acting-split';rail.className='acting-preview';tools.className='acting-tools';
        const panels=[$('phoneticPanel'),$('visemePanel'),$('faceKeys25').parentElement,$('actingPanel'),$('mappingPanel')];
        rail.append($('faceStage25'),$('faceGraph25'),$('faceCursor25').parentElement,$('facePreview25'),
            $('actingStudio'),$('faceLive25'));
        const options=host.querySelector('.face25-options');
        split.append(rail,tools);
        const first=options,last=$('faceImport25').parentElement;
        let item=first;
        while(item&&item!==last){
            const next=item.nextElementSibling;tools.append(item);item=next;
        }
        tools.append(...panels);
        tools.append(last);
        $('faceMessage25').before(split);
        for(const field of [$('faceGuide25'),$('phoneFile'),$('faceImport25')]){
            const label=field.parentElement;
            label.classList.add('acting-file');
            label.tabIndex=0;
            label.onkeydown=event=>{
                if(event.key==='Enter'||event.key===' '){event.preventDefault();field.click();}
            };
            field.tabIndex=-1;
        }
    }

    function install({app,owner,morphs,get,read,change,select,asset,seek,isOpen}){
        const F=root.PulseFace,P=root.PulsePhonetics,$=id=>document.getElementById(id);
        const cursor=$('faceCursor25'),stripEl=$('facePreview25');
        stripEl.insertAdjacentHTML('afterend',html);
        $('visemeList').parentElement.insertAdjacentHTML('afterend',frameTools);
        layout($);
        const strip=$('actingStrip'),clock=$('actingPosition'),listen=$('faceListen');
        const status=$('actingStatus'),channel=$('actingChannel'),morph=$('actingMorph');
        const keys=$('actingKeys'),pick=$('actingEmotion');
        const controller=new AbortController(),signal=controller.signal;
        const live=()=>!signal.aborted&&isOpen();
        let pending=null,playing=null,generation=0,fileRequest=0,frame=0,renderFrame=0,lastPaint=-1,view;
        const fps=()=>+$('faceFrameRate').value;
        const position=()=>Number(cursor.value);
        const auditionButton=$('voiceTry');
        // A temporary listening track never enters get(), read() or change().
        const shown=()=>playing?.preview||get();
        const at=t=>Math.max(0,Math.min(t,owner.duration));
        for(const mood of ['neutral',...F.EMOTIONS])pick.add(new Option(names[mood],mood));
        for(const key of F.CHANNELS)channel.add(new Option(names[key]||key,key));
        const getActing=()=>get().acting||{keys:[],auto:false,intensity:1,rate:1};
        const editorMode=()=>read().mode==='off'?'manual':read().mode;
        function stop(){
            generation++;
            const testing=playing?.preview;
            cancelAnimationFrame(frame);
            if(playing){
                playing.source.onended=null;
                try{playing.source.stop();}catch{}
                playing.source.disconnect();playing.gain.disconnect();
                playing=null;
            }
            delete listen.dataset.loading;
            listen.textContent='Écouter le guide';
            auditionButton.textContent='Essayer la sélection';
            auditionButton.setAttribute('aria-pressed','false');
            if(testing&&live())seek(position(),true);
        }
        function dispose(){
            stop();resize?.disconnect();cancelAnimationFrame(renderFrame);controller.abort();pending=null;
        }
        function paint(){
            const pixels=Math.max(360,Math.round(strip.clientWidth*2));
            if(strip.width!==pixels)strip.width=pixels;
            const track=shown(),t=position(),w=strip.width,h=strip.height;
            if(!renderFrame&&app.stage.available)renderFrame=requestAnimationFrame(()=>{
                renderFrame=0;
                if(!live()||!app.stage.available||app.stage.gl.isContextLost())return;
                const time=position();
                app.facePreviewTime=time;app.stage.faceTrack=shown();
                app.stage.render(time,owner.bpm||120,{portrait:true});
            });
            const size=Math.min(track.duration,+$('faceZoom').value);
            const start=Math.min(Math.max(0,t-size*.5),track.duration-size);
            const x=sec=>(sec-start)*w/size;
            view={start,size};
            clock.textContent=t.toFixed(3)+' s · image '+Math.round(t*fps());
            const ctx=strip.getContext('2d');
            ctx.fillStyle='#071426';ctx.fillRect(0,0,w,h);
            const tick=size>3?1:size>1?.5:.2;
            ctx.font='600 21px system-ui';ctx.textAlign='left';ctx.textBaseline='middle';
            for(let s=Math.ceil(start/tick)*tick;s<=start+size;s+=tick){
                ctx.fillStyle='#273954';ctx.fillRect(x(s),0,1,h);
                ctx.fillStyle='#a1bad0';ctx.fillText(s.toFixed(1),x(s)+6,16);
            }
            if(track.envelope){
                const e=track.envelope;
                ctx.fillStyle='#276378';
                for(let i=Math.max(0,Math.floor((start-track.offset)*e.fps));i<e.values.length;i++){
                    const u=x(i/e.fps+track.offset);if(u>w)break;
                    const dy=e.values[i]/255*36;
                    ctx.fillRect(u,h-dy,Math.max(1,w/size/e.fps-1),dy);
                }
            }
            const list=track.visemes||[];
            const selected=playing?.preview?list.findIndex(c=>c.from===playing.from):$('visemeList').selectedIndex;
            for(let i=0;i<list.length;i++){
                const v=list[i],a=x(v.from+track.offset),b=x(v.to+track.offset);
                if(a>w)break;
                if(b<0)continue;
                ctx.fillStyle=i===selected?'#ffd27a':F.VOWELS.includes(v.vowel)?'#69ebd2':'#c3abff';
                ctx.fillRect(a,40,Math.max(1,b-a-2),42);
                if(b-a>20){
                    const text=b-a>14*v.vowel.length?v.vowel:v.vowel[0];
                    ctx.fillStyle='#0a1c30';ctx.fillText(text,a+4,61,b-a-7);
                }
            }
            for(const k of track.acting?.keys||[]){
                const u=x(k.time);if(u<0||u>w)continue;
                ctx.fillStyle='#ff92c5';ctx.beginPath();
                ctx.moveTo(u,86);ctx.lineTo(u+10,96);ctx.lineTo(u,106);ctx.lineTo(u-10,96);ctx.fill();
            }
            ctx.fillStyle='#fff';ctx.fillRect(Math.min(w-3,x(t)),0,3,h);
        }
        function go(t){stop();seek(at(t));}
        strip.onclick=e=>{
            const bounds=strip.getBoundingClientRect();
            const t=at(view.start+(e.clientX-bounds.left)/bounds.width*view.size);
            const q=get(),i=q.visemes?.findIndex(c=>c.from<=t-q.offset&&t-q.offset<c.to);
            if(i>=0)select(i,false);
            go(t);
        };
        for(const [id,n] of [['faceStepBack',-1],['faceStepForward',1]]){
            $(id).onclick=()=>go((Math.round(position()*fps())+n)/fps());
        }
        $('faceFrameRate').onchange=$('faceZoom').onchange=paint;
        cursor.addEventListener('input',stop,{signal});
        function listMappings(){
            const map=get().channels||{},chosen=map[channel.value];
            morph.replaceChildren(new Option('Détection auto',''));
            for(const name of morphs)morph.add(new Option(name,name));
            if(chosen&&!morphs.includes(chosen))morph.add(new Option(chosen+' · absent',chosen));
            morph.value=chosen||'';
            morph.disabled=!morphs.length&&!chosen;
            const entries=Object.entries(map);
            $('actingBindings').textContent=entries.map(([key,name])=>
                (names[key]||key)+' → '+name+(morphs.includes(name)?'':' (absent)')).join(' · ')||
                (morphs.length?'Aucune association manuelle.':'Charger un modèle MMD pour choisir ses morphs.');
        }
        channel.onchange=listMappings;
        const exportButton=$('actingExport'),exportStatus=$('actingExportStatus');
        exportButton.disabled=!morphs.length;
        exportButton.onclick=async()=>{
            stop();exportButton.disabled=true;
            try{
                const stage=app.stage,plan=F.validate(read()),slot=plan.slot<0?stage.faceLead||0:plan.slot;
                const model=stage.director?.models?.[slot]||(slot===0?stage.custom:null);
                const result=await root.PulseFaceMotion.bake(model,plan,{slot,reduceMotion:stage.reduceMotion,
                    onProgress:async(n,total)=>{
                        if(!live())throw Error('Éditeur fermé.');
                        exportStatus.textContent='Calcul · '+Math.round(n/total*100)+' %';
                        await new Promise(resolve=>requestAnimationFrame(resolve));
                    }});
                if(!live())return;
                root.PulseServices.download(result.buffer,owner.title+'-visage-'+(slot+1)+'.vmd','application/octet-stream');
                exportStatus.textContent=result.count+' clés pour '+result.channels.length+' morphs.'+
                    (result.skipped.length?' Exclus ou absents · '+result.skipped.map(id=>names[id]||id).join(', '):'');
            }catch(e){if(live())exportStatus.textContent=e.message;}
            finally{if(live())exportButton.disabled=!morphs.length;}
        };
        morph.onchange=()=>{
            const channels={...get().channels};
            if(morph.value)channels[channel.value]=morph.value;else delete channels[channel.value];
            try{change({channels:Object.keys(channels).length?channels:undefined});}
            catch(e){$('actingBindings').textContent=e.message;}
        };
        function importSummary(){
            const allowed=pending?F.availableCues(get(),pending.cues):[];
            $('phoneAccept').disabled=!allowed.length;
            if(pending){
                const {format,cues,unknown,neutralCount,short}=pending;
                $('phoneSummary').textContent=format+' · '+allowed.length+' sur '+cues.length+
                    ' disponibles · '+(cues.length-allowed.length)+' en conflit ou hors durée · '+
                    neutralCount+' neutres · '+short+' trop courts'+
                    (unknown.length?' · inconnus ignorés '+unknown.slice(0,8).join(', '):'');
            }
            return allowed;
        }
        $('phoneFile').onchange=async e=>{
            const file=e.target.files[0];e.target.value='';
            if(!file)return;
            const request=++fileRequest;
            pending=null;$('phoneAccept').disabled=true;
            try{
                if(file.size>2097152)throw Error('Maximum de 2 Mio pour les phonèmes.');
                const txt=await file.text();
                if(!live()||request!==fileRequest)return;
                pending=P.parse(txt,file.name);
                importSummary();
            }catch(err){if(live()&&request===fileRequest)$('phoneSummary').textContent=err.message;}
        };
        $('phoneAccept').onclick=()=>{
            const free=importSummary();if(!free.length)return;
            try{
                const next=[...(get().visemes||[]),...free];
                change({mode:'viseme',visemes:next});
                select(get().visemes.findIndex(v=>v.from===free[0].from));
                pending=null;importSummary();
                $('phoneSummary').textContent=free.length+' repères ajoutés au brouillon.';
            }catch(e){$('phoneSummary').textContent=e.message;}
        };
        function nudge(direction){
            try{
                const index=$('visemeList').selectedIndex,list=[...(get().visemes||[])];
                if(!list[index])return;
                const prev=list[index],next=P.step(prev,$('phoneBoundary').value,direction,fps());
                list[index]=next;
                if($('phoneLink').checked){
                    if(list[index-1]?.to===prev.from)list[index-1]={...list[index-1],to:next.from};
                    if(list[index+1]?.from===prev.to)list[index+1]={...list[index+1],from:next.to};
                }
                change({mode:'viseme',visemes:list});
                select(index);
                $('visemeStatus').textContent='Repère déplacé · '+next.from.toFixed(4)+' – '+next.to.toFixed(4)+' s';
            }catch(e){$('visemeStatus').textContent=e.message;}
        }
        $('phoneEarlier').onclick=()=>nudge(-1);
        $('phoneLater').onclick=()=>nudge(1);
        function updateActing(next,index){
            try{
                const options={...getActing(),auto:$('actingAuto').checked,intensity:+$('actingGain').value,
                    rate:+$('actingBlink').value,keys:next};
                change({acting:options,mode:editorMode()});
                if(index!==undefined)keys.selectedIndex=Math.min(next.length-1,index);
                status.textContent=next.length+' clé(s) · '+(options.auto?'accents actifs':'accents désactivés');
            }catch(e){status.textContent=e.message;}
        }
        for(const id of ['actingAuto','actingGain','actingBlink']){
            $(id).onchange=()=>updateActing(getActing().keys,keys.selectedIndex);
        }
        $('actingSet').onclick=()=>{
            const value=+$('actingAmount').value;
            if(!$('actingAmount').reportValidity())return;
            const key={time:position(),emotion:pick.value,amount:value,x:+$('actingHorizontal').value,y:+$('actingVertical').value};
            const list=getActing().keys.filter(k=>Math.abs(k.time-key.time)>1e-6);
            list.push(key);list.sort((a,b)=>a.time-b.time);
            updateActing(list,list.indexOf(key));
        };
        $('actingRemove').onclick=()=>{
            const i=keys.selectedIndex;
            if(i>=0)updateActing(getActing().keys.filter((k,j)=>i!==j),i);
        };
        function showKey(scrub){
            const key=getActing().keys[keys.selectedIndex];if(!key)return;
            pick.value=key.emotion;$('actingAmount').value=key.amount;
            $('actingHorizontal').value=key.x;$('actingVertical').value=key.y;
            if(scrub)go(key.time);
        }
        keys.onchange=()=>showKey(true);
        $('faceSpeed').onchange=stop;
        listen.onclick=()=>audition();
        async function audition(cue=null){
            if(playing||listen.dataset.loading==='yes'){
                const same=!cue||auditionButton.getAttribute('aria-pressed')==='true';
                stop();
                if(same)return;
            }
            const token=++generation;
            listen.dataset.loading='yes';listen.textContent='Annuler';
            if(cue){
                auditionButton.setAttribute('aria-pressed','true');
                auditionButton.textContent='Annuler l’essai';
            }
            const valid=()=>live()&&token===generation;
            try{
                const ctx=await app.audio.init();
                if(!valid())return;
                const track=get(),guide=await asset(track.sourceAsset);
                if(!valid())return;
                if(!guide?.blob)throw Error('Recharger le fichier de voix isolée.');
                const buffer=await app.audio.decode(guide.blob);
                if(!valid())return;
                const start=Math.max(0,-track.offset,cue?cue.from-.25:position()-track.offset);
                const end=Math.min(start+8,buffer.duration,track.duration-track.offset,cue?cue.to+.25:Infinity);
                const len=end-start;
                if(cue&&(end<=cue.from||start>=cue.to))throw Error('Le décalage place ce son hors du morceau.');
                const preview=cue?F.validate({...track,mode:'viseme',visemes:[...(track.visemes||[]),cue]}):null;
                if(len<=0)throw Error('Le curseur dépasse le guide. Revenir avant sa fin.');
                const source=ctx.createBufferSource(),gain=ctx.createGain(),speed=+$('faceSpeed').value;
                const anchor=ctx.currentTime+.02;
                source.buffer=buffer;source.playbackRate.value=speed;
                gain.gain.value=.65;source.connect(gain);gain.connect(app.audio.gain);
                playing={source,gain,preview,from:cue?.from};
                if(cue)auditionButton.textContent='Arrêter l’essai';
                lastPaint=-1;
                source.onended=()=>{if(valid())stop();};
                source.start(anchor,start,len);
                listen.textContent='Arrêter le guide';
                const tick=()=>{
                    if(!valid())return;
                    const elapsed=Math.max(0,(ctx.currentTime-anchor)*speed);
                    const t=start+track.offset+Math.min(elapsed,len);
                    if(ctx.state!=='running'||document.hidden){stop();return;}
                    if(Math.abs(lastPaint-t)>=1/60){
                        seek(at(t),true);lastPaint=t;
                    }
                    frame=requestAnimationFrame(tick);
                };
                tick();
            }catch(e){
                if(valid()){
                    $(cue?'voiceStatus':'faceListenHint').textContent=e.message;
                    stop();
                }
            }finally{if(valid())delete listen.dataset.loading;}
        }
        document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();},{signal});
        function refresh(){
            stop();delete listen.dataset.loading;
            const q=get(),a=getActing();
            $('actingAuto').checked=a.auto;$('actingGain').value=a.intensity;$('actingBlink').value=a.rate;
            keys.replaceChildren();
            for(const k of a.keys)keys.add(new Option(k.time.toFixed(3)+' s · '+names[k.emotion],String(k.time)));
            keys.disabled=$('actingRemove').disabled=!a.keys.length;
            $('phoneEarlier').disabled=$('phoneLater').disabled=!q.visemes?.length;
            listen.disabled=q.sourceKind!=='voice-guide'||!q.sourceAsset;
            $('faceListenHint').textContent=listen.disabled?'Charger une voix isolée pour l’écouter au curseur.':
                'Écoute isolée de 8 s maximum. Le guide reste hors du mix du jeu.';
            importSummary();listMappings();paint();
        }
        const resize=root.ResizeObserver?new ResizeObserver(()=>{if(live())paint();}):null;
        resize?.observe(strip);
        return {refresh,paint,dispose,stop,audition,shown};
    }
    root.PulseActingDesk={install,label:key=>names[key]||key};
})(globalThis);
