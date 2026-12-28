/* Auto Show rehearsal. One user-started, silent loop at its 120 BPM source
 * tempo. The active song's cast, camera and transport stay untouched. */
(function(root){
    'use strict';
    function mount(panel,source){
        const $=id=>panel.querySelector('#'+id);
        const box=document.createElement('div');
        box.className='as-gesture-preview';box.hidden=true;
        box.innerHTML='<button id="asTry" type="button" aria-controls="asGestureView" aria-expanded="false">Essayer le geste</button>'+
            '<div id="asGestureView" hidden>'+
            '<canvas id="asGestureCanvas" width="600" height="360" aria-label="Répétition du geste MMD"></canvas>'+
            '<label>Image du geste<input type="range" min="0" step="1" value="0" id="asGestureFrame"></label>'+
            '<div><button id="asGesturePlay" type="button" aria-pressed="false">Lire une fois</button>'+
            '<span id="asGestureTime" aria-live="off"></span></div></div>'+
            '<p role="status" id="asGestureStatus"></p>';
        $('asGestureFile').before(box);
        const modal=panel.closest('dialog'),app=root.PulseApp,owner=app.song;
        const open=$('asTry'),view=$('asGestureView'),play=$('asGesturePlay');
        const status=$('asGestureStatus'),frame=$('asGestureFrame'),time=$('asGestureTime');
        const current=()=>modal.open&&panel.isConnected&&app.song===owner;
        let stage=null,bind=null,ready=null,generation=0,fence=null,request=0,playing=false;
        let stamp=0,lastDraw=-Infinity;
        function stop(){
            playing=false;
            play.textContent='Lire une fois';play.setAttribute('aria-pressed','false');
        }
        function release(){
            generation++;
            cancelAnimationFrame(request);request=0;
            stop();bind=null;ready=null;
            frame.disabled=play.disabled=true;
            const prev=stage;stage=null;
            if(!prev)return;
            prev.onError=prev.onRestored=null;
            if(fence&&!prev.gl.isContextLost())prev.gl.deleteSync(fence);
            fence=null;
            prev.clearCustom();prev.clearDirector();
            if(prev.gl&&!prev.gl.isContextLost())prev.gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
        function close(){
            release();
            status.textContent='';
            view.hidden=true;open.textContent='Essayer le geste';open.setAttribute('aria-expanded','false');
        }
        function fail(error){
            close();
            status.textContent=error.message||'Aperçu indisponible. Le geste reste modifiable.';
        }
        function schedule(){
            if(!request)request=requestAnimationFrame(tick);
        }
        function tick(now){
            request=0;
            if(!current()||!stage||!stage.available||!panel.open||document.hidden){stop();return;}
            if(!bind||stage.gl.isContextLost())return;
            const gl=stage.gl;
            try{
                if(fence){
                    const state=gl.clientWaitSync(fence,0,0);
                    if(state===gl.TIMEOUT_EXPIRED){schedule();return;}
                    gl.deleteSync(fence);fence=null;
                    if(state===gl.WAIT_FAILED)throw Error('Aperçu interrompu. Relance le geste.');
                }
                if(playing){
                    if(now-lastDraw<1000/30-1){schedule();return;}
                    frame.value=Math.min(Number(frame.max),Math.round((now-stamp)*.03));
                }
                const index=Number(frame.value),seconds=index/30;
                time.textContent='Image '+index+' / '+frame.max+' · '+seconds.toFixed(2)+' s';
                frame.setAttribute('aria-valuetext',time.textContent);
                stage.render(seconds,120,{preview:true});
                if(!stage?.available)return;
                lastDraw=now;
                fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
                if(!fence)throw Error('Aperçu interrompu. Relance le geste.');
                if(index>=Number(frame.max))stop();
                if(playing)schedule();
            }catch(e){fail(e);}
        }
        function refresh(){
            const {slot,clip}=source();
            if(!clip?.danceCycle||clip.motionAssetId){
                close();box.hidden=true;return;
            }
            box.hidden=false;
            if(view.hidden)return;
            if(ready!==slot.modelAssetId){load(slot.modelAssetId);return;}
            if(!bind)return;
            stop();
            const motion=bind(clip);
            if(!motion.matchedBones){fail(Error('Aucun os de danse reconnu sur ce modèle.'));return;}
            frame.max=motion._maxFrame;
            const actor=stage.custom;
            stage.modelRotation=slot.rotationY||0;
            actor.sampleDance=t=>motion.sampleDance(t+clip.danceCycle.phase*15);
            actor._maxFrame=motion._maxFrame;
            actor.loop=false;actor.procedural=true;actor.useIK=slot.ik!==false&&owner.scene.mmd.ik!==false;
            frame.disabled=play.disabled=false;
            status.textContent=motion.matchedBones+' os · 120 BPM · sans son';
            schedule();
        }
        async function load(id){
            release();
            ready=id;
            const serial=generation;
            const valid=()=>serial===generation&&current()&&panel.open&&!view.hidden;
            status.textContent='Préparation du geste…';
            try{
                const asset=await app.store.get('assets',id);
                const bytes=await asset?.blob?.arrayBuffer();
                if(!valid())return;
                if(!bytes)throw Error('Modèle du geste introuvable.');
                const textures=[];
                for(const f of owner.scene.mmd.files){
                    if(f.role!=='texture')continue;
                    const entry=await app.store.get('assets',f.id);
                    if(!valid())return;
                    if(entry?.blob)textures.push({...entry,name:f.name});
                }
                const old=$('asGestureCanvas'),canvas=old.cloneNode(false);
                old.replaceWith(canvas);
                const local=stage=new root.PulseStage.Stage(canvas);
                if(!stage.available)throw Error('Aperçu WebGL 2 indisponible. Le fichier reste exportable.');
                stage.onError=()=>{if(valid())fail(Error('Scène interrompue. Relance le geste pour reprendre à la même image.'));};
                stage.previewLimit=[840,450];stage.quality=1;stage.cameraMode='rehearsal';
                stage.cinematicLighting=true;stage.lights=true;stage.reducedEffects=!!app.settings.reducedEffects;
                stage.reduceMotion=!!app.settings.reduceMotion;
                stage.setStage(owner.scene.stage||'arena');
                await local.loadMMD(bytes,[],null,textures,asset.name);
                if(!valid()){local.clearCustom();return;}
                bind=root.PulseDanceRoutine.bind(local.custom.pmx);
                refresh();
            }catch(e){if(valid())fail(e);}
        }
        open.onclick=()=>{
            if(!view.hidden){close();return;}
            view.hidden=false;open.setAttribute('aria-expanded','true');open.textContent='Refermer le geste';
            refresh();
        };
        frame.oninput=()=>{stop();schedule();};
        play.onclick=()=>{
            if(playing){stop();return;}
            if(frame.value===frame.max)frame.value=0;
            stamp=performance.now()-Number(frame.value)*1000/30;
            playing=true;play.textContent='Pause';play.setAttribute('aria-pressed','true');schedule();
        };
        const interrupt=()=>{if(document.hidden)stop();else if(bind&&!view.hidden)schedule();};
        const toggle=()=>{if(!panel.open)close();};
        panel.addEventListener('toggle',toggle);
        document.addEventListener('visibilitychange',interrupt);
        const observer=new MutationObserver(()=>{if(!panel.isConnected||!modal.open)cleanup();});
        observer.observe(modal,{attributes:true,attributeFilter:['open'],childList:true,subtree:true});
        function cleanup(){
            observer.disconnect();release();
            document.removeEventListener('visibilitychange',interrupt);
            panel.removeEventListener('toggle',toggle);
            modal.removeEventListener('close',cleanup);
        }
        modal.addEventListener('close',cleanup);
        return refresh;
    }
    root.PulseGesturePreview={mount};
})(globalThis);
