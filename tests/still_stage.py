"""Silence scene motion explicitly, independently of media preference or PV review."""
from project_http import project, check, READY, OUT, ROOT

with project(800,520,reduced_motion='reduce') as p:
    p.evaluate("PulseApp.showView('settings')")
    p.locator('#plainBackdrop').check()
    p.wait_for_function("!document.getElementById('plainBackdrop').disabled && PulseApp.settings.plainBackdrop")
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('High sensitivity option survives a new session independently of the OS',p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        return a.settings.plainBackdrop && document.querySelector('#plainBackdrop').checked;
    }"""))
    p.emulate_media(reduced_motion='no-preference')
    p.evaluate("""async()=>{
        await a.selectSong(a.songs.find(s=>s.builtin).id);
    }""")
    p.set_input_files('#videoInput',str(ROOT/'examples/CLIP_CONTROLE.mp4'))
    p.wait_for_function('!a.busy && a.song.videoAsset')
    p.evaluate("""async()=>{
        const videoId=a.song.videoAsset;
        a.song.lyrics=[{time:0,text:'Sous les projecteurs'}];
        const get=a.store.get.bind(a.store);
        window.reads=0;
        a.store.get=async(...args)=>{
            if(args[1]===videoId)reads++;
            return get(...args);
        };
        window.frames=0;
        const draw=a.drawGame.bind(a);
        a.drawGame=(...args)=>{frames++;draw(...args)};
        await a.startGame('practice',{from:2,to:12,rate:1,loop:false,countClicks:false});
        window.first=a.stage.frame;
    }""")
    p.wait_for_function("frames>=8 && document.getElementById('lyrics').textContent==='Sous les projecteurs'")
    check('Active HUD and clock without video reads, stage or fallback',p.evaluate("""()=>{
        const v=document.getElementById('pvVideo');
        return !reads && !a.paused && a.audio.time>.3 && a.stage.frame===first &&
            !document.querySelector('.stage-window').offsetWidth && v.hidden && !v.getAttribute('src') &&
            a.view==='game' && a.engine && document.getElementById('notesCanvas').offsetWidth>0;
    }"""))
    p.screenshot(path=str(OUT/'still-stage.png'))
    p.evaluate("a.pause()")
    p.click('#leaveGame')
    p.wait_for_function("a.view==='library' && a.stage.frame>first")
    p.evaluate("a.startGame('pv')")
    p.wait_for_function("document.getElementById('pvVideo').readyState>=2")
    check('Viewer still loads the local clip and renders scene frames',p.evaluate("""()=>{
        const video=document.getElementById('pvVideo');
        return reads===1 && a.view==='game' && a.mode==='pv' && !a.plainGame &&
            !video.hidden && video.offsetWidth>0 && !!document.querySelector('.stage-window').offsetWidth;
    }"""))
    p.evaluate("a.showView('settings')")
    p.uncheck('#plainBackdrop')
    p.wait_for_function("!a.settings.plainBackdrop")
    p.evaluate("a.startGame('play')")
    check('Classic play can re-enable the scene and clip',p.evaluate("""()=>{
        return reads===2 && !a.plainGame && !document.getElementById('pvVideo').hidden;
    }"""))

    p.evaluate("a.showView('settings')")
    check('Quitting releases URL, decoder and pending play request',p.evaluate("""()=>{
        const v=document.getElementById('pvVideo');
        return !a.videoURL && !v.getAttribute('src') && !a.videoPlayPending && v.paused && v.hidden;
    }"""))
    p.evaluate("""async()=>{
        const id=a.song.videoAsset;
        await a.store.put('assets',{id,kind:'video',name:'broken.mp4',blob:new Blob(['broken'],{type:'video/mp4'})});
        await a.startGame('play');
    }""")
    p.wait_for_function("!a.videoURL && document.getElementById('toast').textContent.includes('illisible')")
    check('A broken clip returns to 3D with the game clock running',p.evaluate(
        "a.view==='game' && a.audio.playing && !a.paused && document.getElementById('pvVideo').hidden"))
