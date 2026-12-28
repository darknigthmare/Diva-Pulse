"""AutoMap worker/abort contract, browser, native HTTP, real audio fixture."""
from project_http import project,check,ROOT

with project(840,550) as p:
    corpus=ROOT/'examples/v24/audio-corpus'
    p.locator('#audioInput').set_input_files([corpus/(key+'.wav') for key in ['binary','swing','ternary']])
    p.locator('#cancelBatch').click()
    check('Batch preflight can be declined without starting an import',p.evaluate("""()=>{
        const a=PulseApp;
        return !a.busy && !a.songs.some(x=>x.title==='binary') && !document.getElementById('modal').open;
    }"""))
    p.evaluate("""async()=>{
        const a=PulseApp;await a.showView('settings');
        window.clickFile=new File([await (await fetch('examples/v24/audio-corpus/binary.wav')).blob()],'Beat.wav');
        window.mark=async()=>JSON.stringify([a.songs.length,(await a.store.all('assets')).map(x=>x.id),(await a.store.all('songs')).map(x=>x.id)]);
        window.initial=await mark();
        window.realProgress=a.mappingProgress;
    }""")
    for step in ['Identification','Décodage','Vérification des correspondances','Analyse spectrale',
                 'Construction des cinq','Vérification des sources','Enregistrement de l’audio']:
        result=p.evaluate("""async step=>{
            const a=PulseApp,control=new AbortController();
            let aborted=false;
            a.mappingProgress=(v,t)=>{realProgress.call(a,v,t);if(t.startsWith(step))control.abort()};
            try{await a.importAudio(clickFile,{auto:true,signal:control.signal})}
            catch(e){if(e.name!=='AbortError')throw e;aborted=true}
            finally{a.mappingProgress=realProgress}
            return aborted && await mark()===initial;
        }""",step)
        check('No write after cancellation at '+step,result)
    check('Pending native decode releases the UI on cancellation and cannot publish late',p.evaluate("""async()=>{
        const a=PulseApp,original=a.audio.decode,control=new AbortController();
        let aborted=false,release;
        a.audio.decode=()=>new Promise(resolve=>{release=resolve;control.abort()});
        try{await Promise.race([a.importAudio(clickFile,{signal:control.signal}),new Promise((_,no)=>setTimeout(()=>no(Error('timeout')),2500))])}
        catch(e){if(e.name!=='AbortError')throw e;aborted=true}
        finally{a.audio.decode=original;release()}
        return aborted && await mark()===initial;
    }"""))
    check('Worker runs independently, supports termination and reproduces all five mappings',p.evaluate("""async()=>{
        const a=PulseApp,signal=new AbortController();
        const decoded=await a.audio.decode(clickFile),analysis=await a.audio.analyze(decoded);
        const opts={seed:10},base=PulseCore.generateChartFamily(analysis,opts),snapshot=JSON.stringify(analysis);
        const late=PulseImportAudio.family(analysis,opts,signal.signal);
        signal.abort();
        let cancelled=false;
        try{await late}catch(e){cancelled=e.name==='AbortError'}
        const generate=PulseCore.generateChartFamily;
        PulseCore.generateChartFamily=()=>{throw Error('Generation ran on UI thread')};
        try{
            let ticks=0;
            const timer=setInterval(()=>ticks++,0);
            const next=await a.prepareMapping({title:'Contrôle',analysis},null,opts);
            clearInterval(timer);
            return cancelled && ticks>0 && next.charts.length===5 && next.familyId===base.familyId
                && snapshot===JSON.stringify(analysis)
                && next.charts.every((c,i)=>JSON.stringify(c.notes)===JSON.stringify(base.charts[i].notes));
        } finally {PulseCore.generateChartFamily=generate}
    }"""))
    check('Successful import commits once and matching the same audio does not overwrite charts',p.evaluate("""async()=>{
        const a=PulseApp;
        let commits=0;
        const stop=a.store.watch(e=>{if(e.type==='commit'&&e.rows.some(([s])=>s==='assets'))commits++});
        const r=await a.importAudio(clickFile,{auto:true}),source=JSON.stringify(a.song.charts);
        const again=await a.importAudio(clickFile,{auto:true});
        stop();
        return r.generated===5 && again.status==='reused' && commits===1 && source===JSON.stringify(a.song.charts);
    }"""))
