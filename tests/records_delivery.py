"""Replay and rank a real take on a frozen transport. Browser keyboard and IndexedDB."""
from project_http import project,check,READY

with project(880,620) as p:
    p.set_default_timeout(16000)
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        a.settings.hitSound=false;a.settings.graphicsQuality=0;
        a.settings.chords=[{code:'KeyQ',lanes:[0,1]}];
        a.settings.padChords=true;
        const chart=PulseCore.validateChart({id:'delivery',difficulty:'NORMAL',notes:[
            {id:'h',time:1,lane:0,type:'hold',duration:1},{id:'b',time:1,lane:1},
            {id:'c',time:2,lane:3}
        ]});
        a.song.charts=[chart];a.selectedChartId=chart.id;a.difficulty=chart.difficulty;
        window.take=async()=>{
            if(a.view==='results')await a.showView('library');
            await a.startGame('play');
            a.audio.pause();a.audio.pausedAt=1;
        };
        window.end=async()=>{
            a.audio.pausedAt=3;a.engine.update(3);const done=await a.finish();
            return [done.eligible,done.newRecord,done.result.score,done.replay.chordAssist,
                PulseCore.simulateReplay(JSON.parse(JSON.stringify(done.replay))).score,
                (await a.store.all('scores')).map(s=>s.score),a.v3State.sessions.at(-1).mode,
                !!document.getElementById('careerResult')];
        };
        await take();
    }""")
    p.keyboard.down('d')
    p.keyboard.down('f')
    p.keyboard.up('f')
    p.evaluate("a.engine.update(1.1);a.audio.pausedAt=1.05")
    # Force the stale presentation sample which used to erase the settled
    # delivery time when the browser painted between these two operations.
    p.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))")
    check('Le rafraîchissement tardif conserve les vingt points déjà attribués',
          p.evaluate('a.engine.lastTime===1.1&&a.engine.holdBonus===20'))
    p.keyboard.up('d')
    p.evaluate("a.audio.pausedAt=2")
    p.keyboard.press('k')
    result=p.evaluate('end()')
    check(f'Accord manuel classé avec les aides disponibles mais inutilisées {result}',
          result==[True,True,3020,False,3020,[3020],'play',True])
    check('Le relâchement après le calcul du bonus garde ses deux instants',
          p.evaluate("""()=>a.lastReplay.inputs.some(e=>!e.down&&e.time===1.1&&e.judgedAt===1.05)"""))
    saved=p.evaluate('JSON.stringify(a.lastReplay)')
    p.evaluate('take()')
    p.keyboard.down('q')
    p.evaluate('a.audio.pausedAt=2')
    p.keyboard.up('q')
    p.keyboard.press('k')
    result=p.evaluate('end()')
    check(f'Raccourci assisté rejouable, record et XP protégés {result}',
          result==[False,False,3200,True,3200,[3020],'chords',False] and
          'ACCORD ASSISTÉ' in p.locator('#resultMode').inner_text())
    result=p.evaluate("""async()=>{
        await take();
        const pad={id:'Pad',index:0,connected:true,buttons:Array.from({length:16},()=>({pressed:false}))};
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
        pad.buttons[6].pressed=true;a.gamepads();
        a.audio.pausedAt=2;pad.buttons[6].pressed=false;a.gamepads();
        pad.buttons[1].pressed=true;a.gamepads();
        pad.buttons[1].pressed=false;a.gamepads();
        return end();
    }""")
    check('Gâchette assistée séparée de la prise manuelle',
          result==[False,False,3200,True,3200,[3020],'chords',False])
    result=p.evaluate("""async tape=>{
        a.pendingReplay=PulseCore.validateReplay(JSON.parse(tape));
        await a.startGame('replay');a.audio.pause();
        for(const t of [.5,1.04,1.07,1.12,2.1,3])a.advanceReplay(t);
        const done=await a.finish();
        return [done.eligible,done.result.score,done.result.maxCombo,done.result.holdBonus];
    }""",saved)
    check(f'Lecture de la prise réelle avec une autre cadence {result}',
          result==[False,3020,3,20])
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('Un seul record persiste et l’historique distingue les aides',
          p.evaluate("""async()=>JSON.stringify((await PulseApp.store.all('scores')).map(s=>s.score))==='[3020]'&&
            PulseApp.v3State.sessions.map(s=>s.mode).join(',')==='play,chords,chords'"""))
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        a.store.put=async()=>{throw Error('Écriture refusée pour le test')};
    }""")
    before=p.locator('#padChords').is_checked()
    p.locator('#padChords').click()
    p.wait_for_function("document.getElementById('toast').textContent.includes('Écriture refusée')")
    check('Le refus de sauvegarde laisse la gâchette et le réglage précédents intacts',
          p.locator('#padChords').is_checked()==before==p.evaluate('!!a.settings.padChords'))
