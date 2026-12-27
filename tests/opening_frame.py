"""PER-01 / GAME-04. Exercise cancellation on the async boundary before playback."""
from project_http import project, check


with project(840, 620) as p:
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        Object.assign(a.settings,{cinematicLighting:true,adaptiveRendering:true,graphicsQuality:1.5});
        a.applySettings();
        await a.audio.init();
        a.buffer=a.audio.ctx.createBuffer(1,a.audio.ctx.sampleRate*22,a.audio.ctx.sampleRate);
        a.bufferId=a.song.id;
        const play=a.audio.play;
        window.starts=0;
        a.audio.play=function(...args){
            starts++;
            return play.apply(this,args);
        };
        // Finish a native draw, then hold exactly the last asynchronous boundary.
        window.opening=PulseResources.openingFrame;
        PulseResources.openingFrame=async(...args)=>{
            const sample=await opening(...args);
            await new Promise(resolve=>window.releaseMeasure=resolve);
            return sample;
        };
        window.pending=a.startGame('play');
    }""")
    p.wait_for_function('!!window.releaseMeasure')
    check('The audio source is not scheduled during the opening measurement', p.evaluate(
        "!!a.stage.opening && starts===0 && !a.audio.playing"))
    check('Navigating away retains the previous view and leaves no transport', p.evaluate("""async()=>{
        await a.showView('settings');
        releaseMeasure();
        const result=await pending;
        return result===false&&!a.stage.opening&&a.view==='settings'&&!a.audio.playing&&starts===0;
    }"""))
    p.evaluate("""()=>{
        a.settings.plainBackdrop=true;
        window.first=a.stage.frame;
        window.releaseMeasure=null;
        window.pending=a.startGame('play');
    }""")
    p.wait_for_function('!!window.releaseMeasure')
    check('Settling the old menu frame for a plain take draws nothing and remains cancellable',
          p.evaluate("""async()=>{
        const waiting=!!a.stage.opening && a.stage.frame===first && !starts;
        await a.showView('settings');
        releaseMeasure();
        const result=await pending;
        a.settings.plainBackdrop=false;
        return waiting&&result===false&&!a.stage.opening&&a.stage.frame===first&&!starts;
    }"""))
    state = p.evaluate("""async()=>{
        // Force two consecutive slow measurements with real rendering and sync.
        PulseResources.openingFrame=async(...args)=>{
            const sample=await opening(...args);
            if(!sample)throw Error('Missing opening draw');
            return {ms:250,pending:false};
        };
        document.getElementById('captureRun').checked=true;
        const ok=await a.startGame('autoplay');
        window.begin=a.stage.frame;
        return {ok,starts,playing:a.audio.playing,samples:a.stage.budget.opening.length,
            hold:a.stage.budget.hold};
    }""")
    check('Two slow opening samples start one take with the original count-in',
          state['ok'] and state['starts'] == 1 and state['playing'] and state['samples'] == 2
          and state['hold'] == dict(afterMs=0, stallMs=250, stalls=2))
    p.wait_for_function('a.audio.time>0.1')
    check('The scene remains held, including during pause and resume', p.evaluate("""async()=>{
        a.pause();
        await a.resume();
        return a.stage.frame===begin&&a.audio.playing&&!!a.stage.budget.hold&&starts===2;
    }"""))
    p.evaluate("""async()=>{
        a.pause();
        a.closeModal();
        await a.showView('settings');
        a.runMeter.stop('exit');
    }""")
    summary = p.locator('#runSummary').text_content()
    print('Session', summary)
    check('The hold is explained in the session summary',
          'Décor fixé avant le décompte' in summary)
    check('A new take samples the device again and may resume animation', p.evaluate("""async()=>{
        PulseResources.openingFrame=async(...args)=>{
            await opening(...args);
            return {ms:15,pending:false};
        };
        const before=a.stage.frame;
        await a.startGame('play');
        const ok=a.stage.frame>before&&!a.stage.budget.hold&&a.audio.playing&&starts===3;
        a.pause();
        return ok;
    }"""))
