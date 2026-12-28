/* Calibrate the complete listening and input path. Never persist hardware identifiers. */
(function(root){
    'use strict';
    const $=id=>document.getElementById(id);
    const SOURCE={key:'Clavier',pad:'Manette',touch:'Tactile',mouse:'Souris',pen:'Stylet',midi:'MIDI'};
    const LIMIT=8;
    const MIN_SAMPLES=8;
    const COUNT=40;
    const INTERVAL=.5;
    const median=sorted=>(sorted[Math.floor(sorted.length/2)]+sorted[Math.floor((sorted.length-1)/2)])/2;
    const ms=n=>(Math.round(n)>0?'+':'')+Math.round(n)+' ms';
    function measure(taps){
        if(!taps.length)return {offset:0,dispersion:0,ready:false};
        const center=median([...taps].sort((a,b)=>a-b));
        const dispersion=median(taps.map(t=>Math.abs(t-center)).sort((a,b)=>a-b));
        return {offset:Math.round(center)||0,dispersion:Math.round(dispersion),ready:taps.length>=MIN_SAMPLES};
    }
    function sample(series,clock,source){
        const dt=clock-series.start,index=Math.round(dt/INTERVAL);
        if(!Object.hasOwn(SOURCE,source)||!Number.isFinite(dt)||index<2||index>=COUNT)return 'outside';
        if(series.source&&series.source!==source)return 'mixed';
        if(series.indices.has(index))return 'repeat';
        series.source=source;
        series.indices.add(index);
        series.taps.push((dt-index*INTERVAL)*1000);
        return 'tap';
    }
    function valid(raw){
        return !!raw && raw.version===1 && Array.isArray(raw.items) && raw.items.length<=LIMIT &&
            raw.items.every(p=>p && typeof p.name==='string' && p.name.length<=36 && p.name.trim()===p.name &&
                p.name.length>0 && !/[\u0000-\u001f\u007f]/.test(p.name) &&
                Number.isInteger(p.offset) && Math.abs(p.offset)<=250 && typeof p.outputClock==='boolean' &&
                (!('steadyAudio' in p)||typeof p.steadyAudio==='boolean') &&
                Object.hasOwn(SOURCE,p.source) && Number.isInteger(p.dispersion) && p.dispersion>=0 && p.dispersion<=250 &&
                Number.isInteger(p.count) && p.count>=MIN_SAMPLES && p.count<=COUNT-2) &&
            new Set(raw.items.map(p=>p.name.toLowerCase())).size===raw.items.length;
    }
    function prepare(settings,series,name){
        const {offset,dispersion,ready}=measure(series.taps);
        if(!ready)throw Error('Frappe sur au moins huit clics.');
        const changes={inputOffset:offset};
        const label=name.trim();
        if(label){
            const items=[...(settings.calibrations?.items||[])];
            if(items.some(p=>p.name.toLowerCase()===label.toLowerCase()))throw Error('Ce nom est déjà utilisé. Choisis un autre nom ou laisse le champ vide.');
            if(items.length>=LIMIT)throw Error('Huit profils existent déjà. Laisse le nom vide pour appliquer uniquement cette mesure.');
            items.push({name:label,source:series.source,offset,dispersion,count:series.taps.length,
                outputClock:!!settings.outputClock,...(series.steadyAudio?{steadyAudio:true}:{})});
            changes.calibrations={version:1,items};
            if(!valid(changes.calibrations))throw Error('Nom de profil invalide.');
        }
        return changes;
    }
    function bufferInfo(status,outputClock){
        const {requested,active,baseMs,pending,fallback}=status;
        const messages=[];
        if(baseMs!==null)messages.push('Latence de base annoncée ≈ '+String(baseMs).replace('.',',')+' ms, hors délai du casque.');
        else if(active!==null)messages.push('Latence de base non fournie par le navigateur.');
        if(pending)messages.push('Changement à la prochaine ouverture du jeu. Recalibre ensuite tes frappes.');
        else if(fallback&&requested)messages.push('Option refusée par le navigateur. Réserve par défaut active.');
        if(requested&&!fallback){
            messages.push('Le navigateur peut adapter la durée. Les sons de frappe peuvent arriver plus tard.');
            if(!outputClock)messages.push('Essaie aussi la synchronisation sur la sortie audio estimée.');
        }else if(active===null)messages.push('À essayer si le son se coupe. La réserve peut retarder les sons de frappe.');
        return messages.join(' ');
    }
    function renderProfiles(app){
        const status=app.audio.buffering();
        $('audioBufferInfo').textContent=bufferInfo(status,app.settings.outputClock);
        const items=app.settings.calibrations?.items||[];
        const container=$('latencyProfiles');
        if(!container)return;
        container.hidden=!items.length;
        const el=$('latencyProfile'),previous=el.value;
        el.replaceChildren(...items.map(p=>new Option(p.name+' · '+ms(p.offset),p.name)));
        if(items.some(p=>p.name===previous))el.value=previous;
        const selected=()=>items.find(p=>p.name===el.value);
        el.onchange=()=>{
            const p=selected();
            $('latencyDetail').textContent=!p?'':SOURCE[p.source]+' · '+p.count+' frappes · dispersion '+p.dispersion+
                ' ms · '+(p.outputClock?'sortie estimée':'horloge audio')+
                (p.steadyAudio?' · réserve demandée de 40 ms':' · réserve par défaut')+
                (status.active!==null&&status.active!==!!p.steadyAudio?' · autre réserve en cours':
                 p.outputClock===!!app.settings.outputClock&&p.offset===app.settings.inputOffset&&
                 !!p.steadyAudio===status.requested?' · appliqué':'');
        };
        el.onchange();
        $('recallLatency').onclick=()=>app.run(async()=>{
            const p=selected();if(!p)return;
            await app.savePreferences({inputOffset:p.offset,outputClock:p.outputClock,steadyAudio:!!p.steadyAudio});
            app.applySettings();app.renderSettings();
            app.toast(app.audio.buffering().pending?'Profil enregistré. Rouvre le jeu pour changer la réserve.':
                'Profil appliqué · '+p.name+' · '+ms(p.offset));
        },'Chargement du profil…');
        $('removeLatency').onclick=()=>app.run(async()=>{
            const p=selected();if(!p)return;
            if(!root.confirm('Supprimer le profil « '+p.name+' » ? La compensation actuelle sera conservée.'))return;
            await app.savePreferences({calibrations:{version:1,items:items.filter(i=>i!==p)}});
            renderProfiles(app);
            (items.length===1?$('calibrateButton'):el).focus();
            app.toast('Profil supprimé. Compensation conservée.');
        },'Suppression du profil…');
    }

    function markup(app){
        return '<section class="cal-studio"><div class="eyebrow">RÉGLAGES AUDIO · 120 BPM</div>'+
            '<h2>Frappe sur le clic.</h2><p>Écoute deux clics, puis marque au moins huit temps. Utilise Espace, une touche de jeu, la manette, un clavier MIDI connecté ou la cible tactile.</p>'+
            (app.audio.buffering().pending?'<p>La mesure utilise encore la réserve actuelle. Rouvre le jeu pour tester la nouvelle.</p>':'')+
            '<div class="cal-center"><button id="calTap" type="button" aria-label="Frapper sur le clic" autofocus>'+
            '<span id="calibrationPulse" aria-hidden="true"></span>FRAPPER</button>'+
            '<div><div class="eyebrow">COMPENSATION ACTUELLE</div><strong>'+ms(app.settings.inputOffset)+'</strong>'+
            '<p id="calibrationInfo"></p><div id="calProgress" aria-hidden="true">'+
            '<i></i>'.repeat(MIN_SAMPLES)+'</div></div></div>'+
            '<div class="cal-scale" aria-hidden="true"><div id="calDots"></div><span>En avance</span><span>Sur le temps</span><span>En retard</span></div>'+
            '<p id="calAdvice" role="status"></p><p class="muted">Une valeur positive retire le retard de tes frappes. Le décalage visuel et les notes restent inchangés.</p>'+
            '<label>Nom du profil (facultatif)<input id="calName" maxlength="36" placeholder="Par ex. Casque USB et manette" autocomplete="off"></label>'+
            '<p class="muted">Un nom permet de retrouver cette mesure dans les réglages. Laisse vide pour appliquer sans créer de profil.</p>'+
            '<p id="calError" role="alert" hidden></p>'+
            '<div class="buttons"><button id="calSave" class="primary" disabled>Appliquer</button>'+
            '<button id="calAgain">Recommencer</button></div></section>';
    }
    function stop(app){
        if(!app.calibration)return;
        const series=app.calibration;
        app.calibration=null;
        for(const node of series.oscillators){
            try{node.stop();}catch(_){/* Already ended. */}
            node.disconnect();
        }
        app.midiRouter?.clear();
    }
    async function open(app){
        const request={};
        app.calibrationRequest=request;
        app.stopPreview?.();
        await app.audio.init();
        if(request!==app.calibrationRequest||document.hidden)return;
        const ctx=app.audio.ctx;
        if(ctx?.state!=='running')throw Error('Sortie audio suspendue. Réactive le son et relance la mesure.');
        renderProfiles(app);
        const name=app.calibration?$('calName')?.value:'';
        stop(app);
        app.midiLearn=null;
        app.midiRouter?.clear();
        app.openModal(markup(app));
        $('calName').value=name||'';
        const c=app.calibration={
            start:ctx.currentTime+.6,steadyAudio:app.audio.buffering().active,
            oscillators:[],taps:[],indices:new Set(),source:null,
            lastCount:-1,ended:false,invalid:false
        };
        for(let i=0;i<COUNT;i++){
            const o=ctx.createOscillator(),g=ctx.createGain(),at=c.start+i*INTERVAL;
            o.frequency.value=i%4===0?1100:800;
            g.gain.setValueAtTime(0,ctx.currentTime);
            g.gain.setValueAtTime(.18,at);
            g.gain.exponentialRampToValueAtTime(.0001,at+.06);
            o.connect(g);g.connect(ctx.destination);
            o.onended=()=>{o.disconnect();g.disconnect();};
            o.start(at);o.stop(at+.07);
            c.oscillators.push(o);
        }
        const target=$('calTap');
        target.onpointerdown=e=>{
            if(e.button!==0||e.isPrimary===false)return;
            e.preventDefault();
            target.focus({preventScroll:true});
            tap(app,e.timeStamp,Object.hasOwn(SOURCE,e.pointerType)?e.pointerType:'mouse');
        };
        // Keyboard/assistive clicks have no pointerdown.
        target.onclick=e=>{if(e.detail===0)tap(app,e.timeStamp,'key');};
        $('calAgain').onclick=()=>app.run(()=>open(app),'Nouvelle mesure…');
        $('calSave').onclick=()=>app.run(async()=>{
            if(app.calibration!==c || c.invalid)return;
            const error=$('calError');
            error.hidden=true;
            try{
                const changes=prepare(app.settings,c,$('calName').value);
                await app.savePreferences(changes);
                if(c===app.calibration){
                    app.closeModal();
                    app.renderSettings();
                    app.toast('Compensation appliquée · '+ms(changes.inputOffset));
                }
            }catch(err){
                if(c!==app.calibration)throw err;
                error.textContent='Mesure non enregistrée. '+err.message;
                error.hidden=false;
                error.scrollIntoView({block:'nearest'});
            }
        },'Enregistrement de la calibration…');
        draw(app);
        target.focus({preventScroll:true});
    }
    function interrupt(app){
        const c=app.calibration;
        if(!c||c.invalid)return;
        c.invalid=true;
        for(const o of c.oscillators){try{o.stop();}catch(_){/* Ended. */}}
        $('calAdvice').textContent='Mesure interrompue. Réactive le son puis choisis Recommencer.';
        $('calSave').disabled=true;
        $('calTap').disabled=true;
        $('calibrationPulse').style.opacity='.18';
    }
    function tap(app,stamp,source='key'){
        const c=app.calibration;
        if(!c||c.invalid||app.busy)return;
        if(document.hidden||app.audio.ctx?.state!=='running'){interrupt(app);return;}
        const result=sample(c,app.audio.contextAt(stamp),source);
        if(result==='mixed'){
            const advice='Série au '+SOURCE[c.source].toLowerCase()+'. Recommence pour changer de périphérique.';
            if($('calAdvice').textContent!==advice)$('calAdvice').textContent=advice;
        }
        if(result==='tap')draw(app);
    }
    function draw(app){
        const c=app.calibration;
        if(!c||c.invalid||!$('calibrationPulse'))return;
        if(document.hidden||app.audio.ctx?.state!=='running'){interrupt(app);return;}
        const t=app.audio.contextAt()-c.start;
        const ended=t>=(COUNT-.5)*INTERVAL;
        const pulse=t>=0&&!ended&&t%INTERVAL<.11&&!app.isMotionReduced?.();
        if(pulse!==c.pulse){
            c.pulse=pulse;
            $('calibrationPulse').style.opacity=pulse?'1':'.2';
        }
        const n=c.taps.length;
        if(c.lastCount===n&&c.ended===ended)return;
        c.lastCount=n;c.ended=ended;
        const {offset,dispersion,ready}=measure(c.taps);
        $('calSave').disabled=!ready;
        $('calibrationInfo').textContent=(n?SOURCE[c.source]+' · '+n+' frappe'+(n>1?'s':'')+' · médiane '+ms(offset)+' · dispersion '+dispersion+' ms':'Deux clics pour écouter')+
            (ended?' · série terminée':'');
        const message=!ready?(ended?'Série trop courte. Choisis Recommencer.':'Après les deux clics, garde un rythme régulier.'):
            dispersion>35?'Les frappes sont dispersées. Essaie une nouvelle série avant de valider.':
            'Mesure prête. Appliquer remplace la compensation de saisie.';
        if($('calAdvice').textContent!==message)$('calAdvice').textContent=message;
        const bars=$('calProgress').children;
        for(let i=0;i<bars.length;i++)bars[i].classList.toggle('filled',i<n);
        const dots=$('calDots');
        if(dots.childElementCount<n){
            const point=document.createElement('i');
            point.style.left=(50+c.taps.at(-1)/5)+'%';
            dots.append(point);
        }
    }
    const api={measure,sample,valid,prepare,bufferInfo,renderProfiles,open,stop,interrupt,tap,draw};
    root.PulseCalibration=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
