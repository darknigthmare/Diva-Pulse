/* Compare lighting and framing without committing the song or moving its transport. */
(function(root){
    'use strict';
    const byId=id=>document.getElementById(id);
    const programs=root.PulseStageDirection.PROGRAMS;
    const looks=root.PulseHouse.LOOKS;

    function describe(app){
        const id=byId('venueLook').value;
        const program=programs[id];
        const description=program?
            program.description+' Montage automatique sur '+program.bars+' mesures de quatre temps.':
            'Couleurs et montage du décor choisi.';
        byId('venueDirection').textContent=description+
            (app.stage.available?'':' Les réglages 3D seront conservés pour une prochaine ouverture avec WebGL 2.');
        byId('venueTry').disabled=!app.stage.available;
    }

    function open(app){
        const owner=app.song;
        if(!owner||!byId('venueSeed').reportValidity()||!app.stage.available)return;
        const options=root.PulseHouse.normalize({
            look:byId('venueLook').value,seed:byId('venueSeed').valueAsNumber,
            crowd:byId('venueCrowd').value,props:byId('venueProps').checked
        });
        let look=options.look==='local'?'lagune':options.look;
        const modal=byId('modal');
        app.openModal(`
            <section class="venue-preview">
                <header><div class="eyebrow">MODULES / DÉCOR</div><h2>Repérage de scène</h2></header>
                <div class="venue-swatches" role="group" aria-label="Ambiance de l’aperçu">
                    ${Object.entries(programs).map(([id,p])=>`<button type="button" data-look="${id}"
                        style="--dawn:${looks[id].a};--dusk:${looks[id].b}" aria-pressed="false">${p.title}</button>`).join('')}
                </div>
                <div class="venue-frame">
                    <canvas id="venueShot" aria-label="Vue de la scène, sans son"></canvas>
                    <span id="venueLens"></span>
                </div>
                <p id="venueIntent"></p>
                <label class="venue-check"><input id="venueAuto" type="checkbox"> Suivre le montage de cette ambiance</label>
                <label class="venue-slider">Angle de vue <output for="venueAngle" id="venueAngleValue"></output>
                    <input id="venueAngle" type="range" min="0" max="360" value="180" step="1"></label>
                <label class="venue-slider">Temps du cycle <output for="venueBeat" id="venueBeatValue"></output>
                    <input id="venueBeat" type="range" min="0" max="32" value="0" step="0.25"></label>
                <p role="status" id="venueMessage"></p>
                <footer><button type="button" id="venueBack">Retour</button>
                    <button type="button" id="venuePNG" disabled>Image PNG</button>
                    <button type="button" id="venueKeep">Choisir cette ambiance</button>
                </footer>
            </section>`);
        const box=modal.querySelector('.venue-preview');
        const $=id=>box.querySelector('#'+id);
        const angle=$('venueAngle'),beat=$('venueBeat'),auto=$('venueAuto'),canvas=$('venueShot');
        const save=$('venuePNG'),message=$('venueMessage');
        const buttons=[...box.querySelectorAll('button[data-look]')];
        const current=()=>modal.open&&box.isConnected&&app.song===owner&&app.venuePreview===box;
        const abort=new AbortController();
        const on=(item,event,fn)=>item.addEventListener(event,fn,{signal:abort.signal});
        let stage=null,request=0,observer=null,failed=false;
        app.venuePreview=box;
        function stop(){
            abort.abort();
            observer?.disconnect();
            cancelAnimationFrame(request);
            if(app.venuePreview===box)app.venuePreview=null;
            if(stage){
                stage.onError=stage.onRestored=null;
                const gl=stage.gl;
                if(gl&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
                stage=null;
            }
        }
        function close(){
            stop();
            app.closeModal();
            byId('venueTry').focus({preventScroll:true});
        }
        on(modal,'close',()=>{if(!current())stop();});
        on($('venueBack'),'click',close);
        on($('venueKeep'),'click',()=>{
            if(!current())return close();
            byId('venueLook').value=look;
            describe(app);
            close();
            byId('venueSave').focus();
            app.toast('Ambiance choisie. Appuie sur « Appliquer au morceau » pour l’enregistrer.');
        });
        on(save,'click',()=>{
            if(!current()||!stage?.available||save.disabled)return;
            const link=document.createElement('a');
            link.href=stage.screenshot();
            link.download='Diva-Pulse-'+look+'-'+(auto.checked?'montage':angle.value+'deg')+'.png';
            link.click();
        });

        const calm=!!(app.settings.reduceMotion||app.stage.reduceMotion);
        const still=calm||!!app.stage.reducedEffects;
        const imported=app.stage.custom||app.stage.director;
        if(still)auto.disabled=beat.disabled=true;
        function fail(){
            save.disabled=true;
            message.textContent='Aperçu 3D interrompu. Ferme cette fenêtre et réessaie. Le morceau est intact.';
            failed=true;
        }
        function draw(){
            request=0;
            if(!current())return stop();
            try {
                if(!stage){
                    stage=new root.PulseStage.Stage(canvas);
                    if(!stage.available||!stage.instancing)return fail();
                    stage.previewLimit=[960,540];
                    stage.concertDetails=true;
                    stage.reduceMotion=still;
                    stage.reducedEffects=!!app.stage.reducedEffects;
                    stage.adaptiveRendering=false;
                    stage.spacing=owner.scene.spacing||1;
                    stage.dance=owner.scene.dance||'pose';
                    stage.setCast(owner.scene.cast,owner.scene.costumes);
                    stage.onError=fail;
                    stage.onRestored=()=>{failed=false;refresh();};
                }
                if(!stage.available||failed)return;
                if(stage.venue?.look!==look){
                    stage.venue={...options,look};
                    stage.setStage(owner.scene.stage);
                }
                const value=beat.valueAsNumber;
                stage.cameraMode=auto.checked?'auto':'tour';
                stage.render(value/2,120,{preview:true,beat:value,
                    orbitAngle:auto.checked?null:angle.valueAsNumber});
                if(!stage.available)return fail();
                const settings=stage.reducedEffects?'Effets réduits. Le panorama et les lumières restent désactivés.':
                    stage.horizonError?'Panorama indisponible sur cet appareil.':
                    still?'Mouvements réduits. Choisis une vue fixe avec le curseur.':
                    'Aperçu fixe à 120 BPM. Le morceau et ses pistes caméra restent intacts.';
                message.textContent=(imported?'Modèles personnels remplacés par la troupe dans cet aperçu. ':'')+settings;
                save.disabled=false;
            } catch {fail();}
        }
        function refresh(){
            const p=programs[look];
            beat.max=p.bars*4;
            angle.disabled=auto.checked;
            const text=angle.value+'°',step=Number(beat.value).toLocaleString('fr-FR')+' / '+beat.max;
            $('venueAngleValue').value=auto.checked?'Auto':text;
            $('venueBeatValue').value=step;
            angle.setAttribute('aria-valuetext',text);
            beat.setAttribute('aria-valuetext',step);
            $('venueLens').textContent=p.title+'  ·  '+(auto.checked?'Montage':text);
            $('venueIntent').textContent=p.description;
            for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.look===look));
            save.disabled=true;
            if(!request)request=requestAnimationFrame(draw);
        }
        for(const button of buttons)on(button,'click',()=>{
            const fraction=Number(beat.value)/Number(beat.max);
            look=button.dataset.look;
            beat.max=programs[look].bars*4;
            beat.value=fraction*Number(beat.max);
            refresh();
        });
        on(angle,'input',refresh);
        on(beat,'input',refresh);
        on(auto,'change',refresh);
        if(root.ResizeObserver){
            observer=new ResizeObserver(refresh);
            observer.observe(box.querySelector('.venue-frame'));
        }
        refresh();
    }
    root.PulseVenueDesk={describe,open};
})(globalThis);
