/* Voluntary, in-memory timing report. Never schedules playback or reads song data. */
(function(root){
    'use strict';
    class Samples{
        constructor(size=4096){
            this.values=new Float32Array(size);
            this.total=0;this.max=0;this.stalls=0;
        }
        add(ms){
            if(!Number.isFinite(ms)||ms<0)return;
            this.values[this.total%this.values.length]=ms;
            this.max=Math.max(this.max,ms);this.total++;
            if(ms>50)this.stalls++;
        }
        summary(){
            const ordered=this.values.slice(0,Math.min(this.total,this.values.length)).sort();
            const p=x=>ordered.length?Math.round(ordered[Math.ceil(x*ordered.length)-1]*100)/100:null;
            return {total:this.total,window:ordered.length,p50:p(.5),p95:p(.95),p99:p(.99),
                max:this.total?Math.round(this.max*100)/100:null,over50:this.stalls};
        }
    }
    function audioStats(ctx){
        try{
            const counters=ctx?.playbackStats;
            if(!counters)return null;
            const result={};
            for(const k of ['underrunDuration','underrunEvents','glitchDuration','glitchCount','totalDuration','totalFramesDuration'])
                if(Number.isFinite(counters[k]))result[k]=counters[k];
            return Object.keys(result).length?result:null;
        }catch{return null}
    }
    function hardwareInfo(gl){
        const info={renderer:null,vendor:null,webgl:null,softwareRenderer:null,hardwareVerified:false};
        try{
            if(!gl||gl.isContextLost())return info;
            const debug=gl.getExtension('WEBGL_debug_renderer_info');
            info.renderer=gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL||gl.RENDERER);
            info.vendor=gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL||gl.VENDOR);
            info.webgl=gl.getParameter(gl.VERSION);
            info.softwareRenderer=/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(info.renderer||'')?true:debug&&info.renderer?false:null;
        }catch{/* Driver information can be deliberately hidden. */}
        return info;
    }
    class GpuSamples{
        constructor(gl){
            this.gl=gl;this.pending=[];this.active=null;this.values=new Samples();
            this.disjointEvents=0;this.disjoint=false;this.discarded=0;this.skipped=0;
            try{this.extension=gl?.getExtension('EXT_disjoint_timer_query_webgl2')}catch{/* Optional. */}
            this.reason=this.extension?null:'timer-extension-unavailable';
        }
        clear(){
            for(const q of this.pending){
                if(!this.gl.isContextLost()&&this.gl.isQuery(q))this.gl.deleteQuery(q);
                this.discarded++;
            }
            this.pending=[];
        }
        poll(){
            const g=this.gl,e=this.extension;
            if(!e||this.reason)return;
            if(g.isContextLost()){this.reason='context-lost';this.clear();return;}
            if(g.getParameter(e.GPU_DISJOINT_EXT)){
                if(!this.disjoint)this.disjointEvents++;
                this.disjoint=true;this.values=new Samples();this.clear();return;
            }
            this.disjoint=false;
            while(this.pending.length&&g.getQueryParameter(this.pending[0],g.QUERY_RESULT_AVAILABLE)){
                const q=this.pending.shift(),ns=g.getQueryParameter(q,g.QUERY_RESULT);
                g.deleteQuery(q);
                if(Number.isFinite(ns)&&ns>=0)this.values.add(ns/1e6);
                else this.discarded++;
            }
        }
        begin(){
            this.poll();
            const g=this.gl,e=this.extension;
            if(this.reason||this.disjoint||this.active||this.pending.length>=8||g.getQuery(e.TIME_ELAPSED_EXT,g.CURRENT_QUERY)){
                this.skipped++;return null;
            }
            const q=g.createQuery();
            if(!q){this.skipped++;return null;}
            g.beginQuery(e.TIME_ELAPSED_EXT,q);this.active=q;return q;
        }
        end(q){
            if(!q||this.active!==q)return;
            this.active=null;
            if(this.gl.isContextLost()){this.reason='context-lost';this.discarded++;this.clear();return;}
            this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);this.pending.push(q);
        }
        summary(){
            this.poll();
            return {supported:!!this.extension,reason:this.reason,scope:'GPU scene submission commands',
                disjointEvents:this.disjointEvents,discarded:this.discarded,pending:this.pending.length,
                skipped:this.skipped,milliseconds:this.values.summary()};
        }
        fail(){
            this.reason='timer-error';this.values=new Samples();
            try{this.dispose()}catch{this.pending=[];this.active=null;}
        }
        lose(){
            // Context loss invalidates names immediately. Do not retain them
            // until the next sample: a paused take may already be restored.
            this.reason='context-lost';this.values=new Samples();
            this.discarded+=this.pending.length+(this.active?1:0);
            this.pending=[];this.active=null;this.disjoint=false;
        }
        dispose(){
            if(this.active){
                const q=this.active;this.active=null;
                if(!this.gl.isContextLost()){
                    if(this.gl.getQuery(this.extension.TIME_ELAPSED_EXT,this.gl.CURRENT_QUERY)===q)this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
                    if(this.gl.isQuery(q))this.gl.deleteQuery(q);
                }
                this.discarded++;
            }
            this.clear();
        }
    }
    class Session{
        constructor(app,classification){
            this.classification=classification;
            this.ctx=app.audio.ctx;
            this.start=audioStats(this.ctx);
            this.mode=app.mode;
            this.pauses=this.interruptions=this.disconnects=0;
            this.display=new Samples();this.animation=new Samples();this.submit=new Samples();
            this.sceneInterval=new Samples();
            this.tiers=[0,0,0];this.peakBytes=0;this.draws=0;this.lodSavings=0;
            this.previous=this.previousScene=null;
            this.frame=app.stage.frame;
            this.sceneHold=app.stage.budget?.hold||null;
            this.opening=app.stage.budget?.opening||[];
            this.skipped=app.stage.frameGate?.skipped||0;
            this.inputs=new Set();
            this.hardware=hardwareInfo(app.stage.gl);this.backends=new Set();this.peakThreeBytes=0;
            this.gpu=new GpuSamples(app.stage.gl);
            if(this.gpu.extension)app.stage.gpuMeter=this.gpu;
            this.onPad=()=>this.disconnects++;
            this.state=()=>{if(this.ctx?.state==='suspended'||this.ctx?.state==='interrupted')this.interruptions++};
            root.addEventListener?.('gamepaddisconnected',this.onPad);
            this.ctx?.addEventListener?.('statechange',this.state);
        }
        input(source){
            const name=String(source).split(/[:-]/)[0];
            this.inputs.add(['keyboard','key','touch','pad','pointer','midi','gamepad','mouse'].includes(name)?name:'autre');
        }
        suspend(){this.previous=this.previousScene=null;this.pauses++}
        sample(ts,app){
            if(app.paused||app.busy||root.document?.hidden){
                this.previous=this.previousScene=null;
                return;
            }
            if(this.previous!==null)this.display.add(ts-this.previous);
            this.previous=ts;
            const s=app.stage;
            if(s.budget?.hold&&!this.sceneHold)this.sceneHold={...s.budget.hold};
            if(!s.available||this.frame===s.frame)return;
            this.frame=s.frame;
            this.backends.add(s.threeActive?'three':'webgl2');
            if(this.previousScene!==null)this.sceneInterval.add(ts-this.previousScene);
            this.previousScene=ts;
            this.animation.add(s.animationMs);
            this.submit.add(s.submissionMs);
            const tier=Math.max(s.forcedTier||0,s.adaptiveRendering?s.budget.level:0);
            this.tiers[tier]++;
            this.draws=Math.max(this.draws,s.drawCalls||0);
            this.lodSavings+=s.trianglesSaved||0;
            const m=s.resources();
            const three=s.threeActive?s.threeRenderer?.diagnostics():null;
            this.peakThreeBytes=Math.max(this.peakThreeBytes,(three?.geometryBytes||0)+(three?.textureBytes||0));
            this.peakBytes=Math.max(this.peakBytes,m.geometryBytes+m.textureBytes+
                (s.post?.bytes||0)+(s.shadow?.size||0)**2*4);
        }
        end(app,reason){
            root.removeEventListener?.('gamepaddisconnected',this.onPad);
            this.ctx?.removeEventListener?.('statechange',this.state);
            const after=audioStats(this.ctx);
            let gpu;
            try{gpu=this.gpu.summary()}catch{this.gpu.fail();gpu=this.gpu.summary()}
            try{this.gpu.dispose()}catch{this.gpu.fail();gpu=this.gpu.summary()}
            finally{if(app.stage.gpuMeter===this.gpu)app.stage.gpuMeter=null;}
            let audio=null;
            if(this.start&&after&&this.ctx===app.audio.ctx){
                const values={};
                for(const key of Object.keys(this.start)){
                    const delta=after[key]-this.start[key];
                    if(Number.isFinite(delta)&&delta>=0)values[key]=delta;
                }
                if(Object.keys(values).length)audio=values;
            }
            return {format:'diva-pulse.session',version:1,classification:this.classification,
                viewport:[root.innerWidth,root.innerHeight],dpr:root.devicePixelRatio||1,
                touch:!!app.stage.touchDisplay,mode:this.mode,reason,
                hardware:this.hardware,backends:[...this.backends],gpu,
                inputs:[...this.inputs],disconnects:this.disconnects,pauses:this.pauses,
                contextInterruptions:this.interruptions,sampleRate:this.ctx?.sampleRate||null,
                audio,buffering:app.audio.buffering?.()??null,outputClock:!!app.settings?.outputClock,
                displayMs:this.display.summary(),sceneMs:this.sceneInterval.summary(),
                animationMs:this.animation.summary(),submissionMs:this.submit.summary(),
                skippedSceneFrames:Math.max(0,(app.stage.frameGate?.skipped||0)-this.skipped),
                sceneHold:this.sceneHold,opening:this.opening,
                levels:this.tiers,peakModelAndEffectBytes:this.peakBytes,maxDrawCalls:this.draws,
                trianglesSaved:this.lodSavings,models:app.stage.available?app.stage.resources().models:0,
                peakThreeGeometryAndTextureBytes:this.peakThreeBytes,
                memoryScope:'Estimates; Three environment, shadows and driver overhead excluded. Native and Three allocations can coexist.'};
        }
    }
    function install(app){
        const $=id=>root.document.getElementById(id);
        const box=$('captureRun');
        const output=$('runSummary');
        let session=null,last=null;
        const show=()=>{
            $('runReport').disabled=!last;
            if(!last){output.textContent=box.checked?'La prochaine partie sera mesurée.':'Aucun relevé dans cette fenêtre.';return}
            const d=last.displayMs,scene=last.sceneMs;
            const values=[d.p50,d.p95,d.p99].map(x=>x??'—').join(' / ');
            const audio=last.audio?.underrunEvents??last.audio?.glitchCount;
            output.textContent=d.total?
                d.total+' intervalles affichés · médiane / p95 / p99 en ms sur les '+d.window+' derniers · '+values+
                '. Scène 3D p95 · '+(scene.p95??'—')+' ms. Images par palier · '+last.levels.join(' / ')+
                '. GPU p95 · '+(last.gpu.milliseconds.p95??'non mesurable')+
                (last.hardware.softwareRenderer?'. Rendu logiciel détecté':'')+
                (last.sceneHold?.afterMs===0?'. Décor fixé avant le décompte':
                    last.sceneHold?'. Décor fixé après '+(last.sceneHold.afterMs/1000).toFixed(1)+' s de jeu':'')+
                '. Pauses · '+last.pauses+'. Interruptions du contexte audio · '+last.contextInterruptions+
                (audio==null?'. Sous-alimentations audio non mesurables ici.':'. Incidents audio signalés · '+audio+'.'):
                'Partie trop courte pour mesurer la cadence.';
        };
        function stop(reason){
            if(!session)return;
            const done=session;session=null;
            try{last=done.end(app,reason);show()}
            catch{output.textContent='Mesure interrompue. Relancer le relevé pour la prochaine partie.'}
        }
        app.runMeter={
            begin(){
                stop('restart');
                if(!box.checked)return;
                session=new Session(app,$('runDevice').value);
                box.checked=false;
            },
            sample(ts){
                if(!session)return;
                if(app.view!=='game')stop('exit');
                else session.sample(ts,app);
            },
            input:source=>session?.input(source),pause:()=>session?.suspend(),stop
        };
        box.addEventListener('change',show);
        $('clearRunReport').onclick=()=>{last=null;box.checked=false;show()};
        $('runReport').onclick=()=>{
            if(last)root.PulseServices.download(JSON.stringify(last,null,2),'DIVA_PULSE_SESSION.json');
        };
        show();
    }
    const api={Session,Samples,GpuSamples,hardwareInfo,audioStats,install};
    root.PulseSessionMeter=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis==='undefined'?window:globalThis);
