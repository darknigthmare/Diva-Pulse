"""ARC-01 / ARC-02. Count extensions as installed by the real standalone app."""
from project_http import project,check,READY


with project() as page:
    page.add_init_script("""(()=>{
        const layers=window.relayLayers={},calls=window.relayCalls={};
        const token=window.relayToken=Symbol('last argument');
        Object.defineProperty(window,'PulseExtensions',{configurable:true,set(api){
            const bind=api.forTarget;
            api.forTarget=app=>{
                const wrap=bind(app);
                return (name,extension)=>{
                    const key=app instanceof PulseEditor?'Editor.'+name:
                        app instanceof PulseAudioTransport?'AudioTransport.'+name:
                        app instanceof PulseAppClass?name:app.constructor.name+'.'+name;
                    if(!layers[key]){
                        layers[key]=0;
                        const base=app[name];
                        app[name]=function(...args){
                            if(args.at(-1)===token){
                                calls[key]=(calls[key]??0)+1;
                                if(key==='Editor.save')window.saveOptions=args[0];
                            }
                            return base.apply(this,args);
                        };
                    }
                    layers[key]++;
                    wrap(name,extension);
                };
            };
            Object.defineProperty(window,'PulseExtensions',{value:api,configurable:true});
        }});
    })()""")
    page.reload(wait_until='domcontentloaded')
    page.wait_for_function(READY)
    results=page.evaluate("""async()=>{
        const a=PulseApp,last=relayToken;
        await a.showView('settings',last);
        a.applySettings(last);
        a.renderSettings(last);
        a.renderLibrary(last);
        a.openModal('<h2>Relais</h2>',last);
        a.closeModal(last);
        const result=await a.run(async()=>23,'Essai',{},last);
        return {layers:relayLayers,calls:relayCalls,result};
    }""")
    print(results,flush=True)
    check("New options survive library, settings, view and modal layers",
          results["calls"]==dict(showView=1,applySettings=1,renderSettings=1,renderLibrary=1,
                                 openModal=1,closeModal=1,run=1) and results["result"]==23)

    check("All seven result extensions and both mapping extensions are installed",
          results["layers"]["finish"]>=7 and results["layers"]["publishMappedSong"]>=2)
    result=page.evaluate("""async()=>{
        const a=PulseApp,last=relayToken;
        a.settings.graphicsQuality=0;
        a.settings.hitSound=false;
        await a.showView('library');
        const chart=PulseCore.validateChart({id:'relay',difficulty:'NORMAL',notes:[
            {id:'r',time:1,lane:1}
        ]});
        a.song.charts=[chart];
        a.selectedChartId=chart.id;
        a.difficulty=chart.difficulty;
        // The third parameter is reserved for the replay supplied by enhancements.
        await a.startGame('play',null,null,last);
        a.audio.pause();
        a.audio.pausedAt=1;
        a.pressSource('test-option',1,performance.now(),last);
        a.releaseSource('test-option',performance.now());
        a.drawGame(1,performance.now(),last);
        const done=await a.finish(last);
        return {calls:relayCalls,live:done.current(),score:done.result.score,
                replay:PulseCore.simulateReplay(done.replay).score};
    }""")
    print(result,flush=True)
    check("One delivery to each original game method preserves the completion and replay",
          all(result["calls"].get(k)==1 for k in ["startGame","pressSource","drawGame","finish"])
          and result["live"] and result["score"]==result["replay"]==1000)

    result=page.evaluate("""async()=>{
        const a=PulseApp,last=relayToken;
        await a.showView('library');
        await a.showView('editor');
        const draft=a.draftKey(),opts={future:42,draftKey:'settings-to-keep'};
        await a.store.put('settings',{id:opts.draftKey,name:'untouched'});
        await a.store.put('settings',{id:draft,chart:a.editor.chart});
        a.editor.update(last);
        await a.editor.save(opts,last);
        a.editor.stop(last);
        a.audio.stop(last);
        return {draft,actual:window.saveOptions,original:opts,calls:relayCalls,
            kept:(await a.store.get('settings',opts.draftKey))?.name,
            removed:!(await a.store.get('settings',draft))};
    }""")
    print(result,flush=True)
    check("The editor relays both new options and extra arguments but owns its draft key",
          result["draft"] and result["original"]==dict(future=42,draftKey="settings-to-keep")
          and result["actual"]==dict(future=42,draftKey=result["draft"])
          and result["removed"] and result["kept"]=="untouched"
          and all(result["calls"].get(k)==1 for k in ["Editor.save","Editor.stop","Editor.update","AudioTransport.stop"]))

    # An actual versionchange in this disposable origin unblocks the other connection.
    result=page.evaluate("""async()=>{
        const a=PulseApp,s=a.store,events=[];
        await a.showView('library');
        await a.startGame('play');
        s.watch(e=>events.push(e.type));
        const db=s.db;
        const clean=['open','all','get','put','del','atomic'].every(k=>!Object.hasOwn(s,k));
        const before=a.paused;
        await new Promise((ok,fail)=>{
            const r=indexedDB.open(db.name,db.version+1);
            r.onblocked=()=>fail(Error('Previous reader refused to close'));
            r.onerror=()=>fail(r.error);
            r.onsuccess=()=>{r.result.close();ok()};
        });
        const ops=await Promise.allSettled([s.all('songs'),s.get('songs','x'),
            s.put('songs',{id:'x'}),s.del('songs','x'),s.atomic([['songs',{id:'y'}]])]);
        return {clean,before,after:a.paused,events,invalid:s.invalidated,
            badge:document.getElementById('saveStatus').textContent,
            rejected:ops.filter(v=>v.status==='rejected'&&v.reason.message===s.reason).length};
    }""")
    print(result,flush=True)
    check("One storage notification pauses the game and rejects every public data operation",
          result["clean"] and not result["before"] and result["after"] and result["invalid"]
          and result["events"].count("unavailable")==1 and result["badge"]=="STOCKAGE FERMÉ"
          and result["rejected"]==5)
