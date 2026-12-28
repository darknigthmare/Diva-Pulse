"""PER-04: repeat import, manual edits, practice and verified file writes in one tab."""
import os
from project_http import check
from resource_probe import isolated_browser, observe, stats, save_report

cycles = int(os.getenv('PULSE_CYCLES','80'))
if cycles<10 or cycles%10:
    raise ValueError('PULSE_CYCLES must be a positive multiple of ten, at least ten')
seconds = float(os.getenv('PULSE_PLAY_SECONDS','.05'))
if not .05 <= seconds <= 60:
    raise ValueError('PULSE_PLAY_SECONDS must be between .05 and 60')
report={'cycles':cycles,'warmup':5,'playSecondsPerCycle':seconds,'samples':[]}

SETUP = """async()=>{
    Object.assign(a.settings,{autoShowImport:false,autoFaceImport:false,autoMapImport:false,
        autoMapCatalog:false,audioMatchImport:false,hitSound:true,reduceMotion:true,
        plainBackdrop:true,showTouch:false,spatialAudio:true,graphicsQuality:1,adaptiveRendering:true});
    a.applySettings();
    const directory=await navigator.storage.getDirectory();
    window.output=await directory.getFileHandle('Endurance.pulsebundle',{create:true});
    const wav=await (await fetch('examples/CONTROLE_120_BPM.wav')).blob();
    window.revision=new File([wav],'Endurance.wav',{type:'audio/wav'});
    const watch=window.watch={started:0,ended:0,clock:0,voices:0,readback:0,maxWaitMs:0,loops:0,seconds:0};
    // Keep an observer on each native source only until its end event. A
    // disconnected JS wrapper can otherwise be collected before delivery.
    const pending=new Map(),api=AudioBufferSourceNode.prototype;
    const original=api.start,stop=api.stop;
    watch.peakPending=0;
    api.start=function(...args){
        this.addEventListener('ended',()=>{watch.ended++;pending.delete(this);},{once:true});
        const ok=original.apply(this,args);watch.started++;
        pending.set(this,{index:watch.started,cycle:watch.readback+1,start:this.context.currentTime,
            duration:this.buffer?.duration,args});
        watch.peakPending=Math.max(watch.peakPending,pending.size);
        return ok;
    };
    api.stop=function(...args){
        const result=stop.apply(this,args);
        if(pending.has(this))Object.assign(pending.get(this),{stoppedAt:this.context.currentTime,argsStop:args});
        return result;
    };
    window.pendingSources=()=>({sources:[...pending.values()].slice(0,20),count:pending.size,
        context:a.audio.ctx?.state,now:a.audio.ctx?.currentTime});
    window.inspectSession=()=>({
        ...watch,playing:a.audio.playing,source:!!a.audio.source,playingEditor:a.editor.listening,
        activeVoices:a.feedback33.sounds.voices.size,soundBuffers:a.feedback33.sounds.cache.size,
        songBuffers:a.buffers.size,held:a.heldSources.size,storageListeners:a.store.listeners.size,
        scoreCount:a.scores.length,activeCharts:a.song.charts.length,
        copies:a.songs.filter(s=>s.title==='Endurance').length,open:!!document.querySelector('dialog[open]')
    });
}"""
STEP = """async ([number,seconds])=>{
    // Same exact media and same mutable chart on each pass. The expected library size is constant.
    const C=PulseCore,ed=a.editor;
    const r=await a.importAudio(revision,{quiet:true,auto:false});
    if(!r.songId||a.song.id!==r.songId)throw Error('Import '+number);
    await a.showView('editor');
    if(!a.chart){
        ed.load(C.validateChart({id:'endurance',title:'Endurance',difficulty:'NORMAL',source:'manual',
            notes:[{id:'one',time:.48,lane:1,x:.4,y:.4},{id:'two',time:2.1,lane:2,x:.7,y:.48}]}));
    }
    const before=structuredClone(ed.chart),x=number%2?.28:.34;
    ed.chart.notes[0].x=x;ed.commit(before);
    await ed.save();
    const entered=await a.startGame('practice',{from:2,to:5,rate:1,loop:true,countClicks:false});
    if(entered===false||!a.audio.playing)throw Error('Transport '+number);
    // Display and audio devices may tick at different frequencies.
    const t=a.audio.time,start=performance.now(),contextStart=a.audio.ctx.currentTime;
    do{
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(performance.now()-start>2000 || !a.audio.playing)throw Error('Clock '+number);
    }while(a.audio.time-t<.05);
    watch.maxWaitMs=Math.max(watch.maxWaitMs,Math.round(performance.now()-start));
    watch.clock++;
    if(a.feedback33.sounds.play({rating:'COOL',note:{lane:1,type:'tap'}},a.settings))watch.voices++;
    a.pressSource('soak',1);a.releaseSource('soak');
    while(a.audio.ctx.currentTime-contextStart<seconds){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(performance.now()-start>seconds*2000+3000||!a.audio.playing||a.view!=='game')
            throw Error('Playback interruption '+number);
    }
    watch.seconds+=a.audio.ctx.currentTime-contextStart;
    watch.loops+=a.practiceTakes.length;
    a.pause();
    if(a.audio.playing||!a.paused)throw Error('Pause '+number);
    await a.resume();
    if(!a.audio.playing||a.paused)throw Error('Resume '+number);
    await a.showView('settings');
    await a.exportBundle(null,{handle:output});
    if(!a.lastBundleExport.verified)throw Error('File '+number);
    const copy=await PulseBundle.unpack(await output.getFile());
    const saved=copy.raw.songs.find(s=>s.id===r.songId);
    if(!saved||saved.charts.length!==1||saved.charts[0].notes[0].x!==x||
        !copy.blobs.has(saved.audioAsset))throw Error('Contents '+number);
    watch.readback++;
}"""


def measure(page, session, step):
    try:
        page.wait_for_function('watch.started===watch.ended && pendingSources().count===0',timeout=15000)
    except Exception:
        print('Missing end events', step, page.evaluate('pendingSources()'), page.evaluate('inspectSession()'),flush=True)
        raise
    state = page.evaluate('inspectSession()')
    check('All sources ended, no held input, no scores and one song after cycle '+str(step),
          not any(state[v] for v in ['playing','source','playingEditor','held','activeVoices','scoreCount','open'])
          and state['activeCharts']==state['copies']==state['songBuffers']==1)
    sample = {'cycle':step, **stats(session,collect=True), **state}
    report['samples'].append(sample)
    print(sample,flush=True)


with isolated_browser() as launch:
    p=launch()
    session=p.context.new_cdp_session(p)
    p.evaluate(SETUP)
    for step in range(1,report['warmup']+1):
        p.evaluate(STEP,[step,.05])
    measure(p,session,0)
    with observe(p,report,'endurance',interval=1 if seconds>=1 else .1):
        for step in range(1,cycles+1):
            p.evaluate(STEP,[step+report['warmup'],seconds])
            if step%10==0:
                measure(p,session,step)
    session.detach()
    save_report(p,report,'long-session.json')
    first,*rest=report['samples']
    last=rest[-1]
    total=cycles+report['warmup']
    check('Audible graph, chart edit, advancing time and archive reread on every cycle',
          last['clock']==last['readback']==last['voices']==total and last['ended']>=3*total)
    check('Minimum play time reached and practice loops restarted when expected',
          last['seconds']>=seconds*cycles and (seconds<6 or last['loops']>=cycles))
    check('No new listeners or detached document retained after collection',
          all(row['documents']==1 and row['jsEventListeners']<=first['jsEventListeners']+2 and
              row['nodes']<=first['nodes']+15 and row['storageListeners']==first['storageListeners'] for row in rest))
    check('No excess heap, backing store or sound bank after collection',
          all(row['heapMiB']<=first['heapMiB']+5 and row['buffersMiB']<=first['buffersMiB']+2
              and row['soundBuffers']<=96 for row in rest))
    p.context.close()
