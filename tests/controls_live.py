"""Real HTTP input paths. Chromium dispatches keys/touch. Gamepad snapshots are simulated."""
from project_http import project, check, OUT

with project(844,390,has_touch=True,is_mobile=True) as p:
    p.set_default_timeout(12000)
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        a.settings.showTouch=true;
        a.settings.graphicsQuality=0;
        a.settings.hitSound=false;
        a.settings.padChords=true;
        await a.selectSong(a.songs.find(s=>s.builtin).id);
        await a.startGame('practice',{from:0,to:10,rate:1,loop:false,countClicks:false});
        a.audio.pause();
        window.fresh=()=>{
            a.clearSources();
            a.audio.pausedAt=0;
            a.gameChart=PulseCore.validateChart({id:'hot',title:'Vérification',notes:[
                {time:1,lane:0,type:'hold',duration:1},{time:1,lane:1,type:'tap'},
                {time:1.5,lane:4,type:'slide'},{time:1.75,lane:4,type:'chain'},
                {time:2,lane:2,type:'tap'},{time:2,lane:3,type:'tap'},{time:2.5,lane:5,type:'slide'}
            ]});
            a.engine=new PulseCore.JudgeEngine(a.gameChart);
        };
        window.pad=index=>({id:'Pad '+index,index,connected:true,mapping:'standard',
            buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0,0,0]});
        window.main=pad(0);window.backup=pad(1);window.pads=[main,backup];
        window.reads=0;
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>{reads++;return pads}});
        fresh();
        a.audio.pausedAt=1;
        main.buttons[6].pressed=true;
        a.gamepads();a.gamepads();
    }""")
    check('L2 simultané et maintien sans répétitions',
          p.evaluate('a.engine.processed===2 && a.engine.held.size===2'))
    state=p.evaluate("""()=>{
        a.audio.pausedAt=1.5;
        backup.buttons[4].pressed=true;
        pads=[null,backup];
        a.gamepads();
        return [a.paused,a.engine.processed,a.heldSources.size,a.engine.held.size,
                a.engine.holdBonus,document.querySelectorAll('#touchControls .pressed').length];
    }""")
    check(f'Perte en plein HOLD sans événement, aucune substitution par la deuxième manette {state}',
          state == [True,2,0,0,100,0])
    check('La raison de la pause est associée à la commande de reprise',
          p.locator('#resumeGame').get_attribute('aria-describedby')=='devicePause' and
          'Manette' in p.locator('#devicePause').inner_text())
    state=p.evaluate("""async()=>{
        a.gamepads();await a.resume();a.audio.pause();a.audio.pausedAt=1.5;
        a.gamepads();a.gamepads();
        const blocked=a.engine.processed===2&&!a.engine.held.size;
        backup.buttons[4].pressed=false;
        a.gamepads();backup.buttons[4].pressed=true;
        const n=reads;a.gamepads();
        const single=reads-n;
        a.audio.pausedAt=1.75;
        backup.buttons[4].pressed=false;
        a.gamepads();
        const ignored=Object.assign(new Event('gamepaddisconnected'),{gamepad:main});
        dispatchEvent(ignored);
        return [blocked,single,a.engine.processed,a.engine.held.size,a.paused,a.engine.result().score];
    }""")
    check(f'Rebranchement, front, une lecture, chaîne à la limite et événement ancien {state}',
          state == [True,1,4,0,False,4100])
    state=p.evaluate("""()=>{
        backup.buttons[7].pressed=true;
        a.audio.pausedAt=2;a.gamepads();
        a.audio.pausedAt=2.5;
        backup.axes[0]=.61;a.gamepads();
        for(const v of [.55,.61,.45,.65]){backup.axes[0]=v;a.gamepads();}
        const hit=[a.engine.processed,a.engine.result().score,a.engine.held.size,a.engine.maxCombo];
        backup.axes[0]=.41;a.gamepads();
        backup.buttons[7].pressed=false;a.gamepads();
        return [hit,a.engine.held.size,a.engine.life];
    }""")
    check(f'R2 et stick, seuils distincts pour appui et relâchement {state}',
          state[:2]==[[7,7100,3,7],0])
    state=p.evaluate("""async()=>{
        fresh();a.audio.pausedAt=1;
        backup.buttons[9].pressed=backup.buttons[6].pressed=true;
        a.gamepads();a.gamepads();
        const frozen=a.paused && !a.engine.processed;
        backup.buttons[9].pressed=false;a.gamepads();
        await a.resume();a.audio.pause();a.audio.pausedAt=1;
        a.gamepads();const stayed=!a.paused&&!a.engine.processed;
        backup.buttons[6].pressed=false;a.gamepads();
        backup.buttons[6].pressed=true;a.gamepads();
        return [frozen,stayed,a.engine.processed];
    }""")
    check('Start a priorité sur une frappe et bloque les touches gardées après reprise',
          state == [True,True,2])
    state=p.evaluate("""()=>{
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value(){
            throw new DOMException('Gamepad Permissions Policy','SecurityError');
        }});
        a.gamepads();a.gamepads();
        return [a.paused,a.heldSources.size,document.getElementById('gamepadStatus').textContent];
    }""")
    check('Permissions Policy du navigateur ne casse pas la boucle ni le clavier',
          state[:2]==[True,0] and 'bloqué' in state[2])
    p.evaluate("""async()=>{
        await a.resume();a.audio.pause();fresh();
        a.audio.pausedAt=1;
        window.captured=[];
        for(const event of ['pointerdown','pointerup','pointercancel']){
            document.getElementById('touchControls').addEventListener(event,e=>{
                if(e.isTrusted)captured.push([e.type,e.pointerType,Number(e.target.dataset.lane)]);
            });
        }
    }""")
    session=p.context.new_cdp_session(p)
    points=[]
    for lane in range(6):
        b=p.locator(f'#touchControls [data-lane="{lane}"]').bounding_box()
        assert b and b['width'] and b['height'], b
        points.append(dict(x=b['x']+b['width']/2,y=b['y']+b['height']/2,id=lane+10))

    def touch(action,*lanes):
        session.send('Input.dispatchTouchEvent',dict(
            type='touch'+action,touchPoints=[points[i] for i in lanes]))

    p.screenshot(path=OUT/'touch-controls.png')
    touch('Start',0,1)
    check('Le dialogue de déconnexion libère la zone de frappe dès la reprise',
          p.locator('#devicePause:visible').count()==0)
    check('Deux pointeurs tactiles distincts pour un accord',
          p.evaluate('a.engine.processed===2 && a.engine.held.size===2'))
    p.keyboard.down('d')
    touch('Cancel')
    check('Une annulation tactile ne relâche pas une touche de clavier encore tenue',
          p.evaluate('a.engine.held.size===1 && a.engine.held.has(0) && a.heldSources.size===1'))
    p.evaluate('a.audio.pausedAt=1.5')
    touch('Start',4)
    p.evaluate('a.audio.pausedAt=1.75')
    touch('End')
    p.evaluate('a.audio.pausedAt=2')
    touch('Start',2,3)
    p.keyboard.up('d')
    touch('End')
    p.evaluate('a.audio.pausedAt=2.5')
    touch('Start',5)
    touch('End')
    state=p.evaluate("""()=>[a.engine.result().score,a.engine.processed,a.engine.maxCombo,a.engine.holdBonus,
        a.heldSources.size,a.engine.held.size,captured.filter(e=>e[0]==='pointerdown'&&e[1]==='touch').length]""")
    check(f'TAP, HOLD, SLIDE et CHAIN tactiles via pointeurs Chromium {state}',
          state == [7200,7,7,200,0,0,6])
    p.evaluate("""()=>{
        fresh();a.audio.pausedAt=1;
        a.settings.keys[0]='KeyQ';a.settings.chords=[];
    }""")
    for event in ('keyDown','keyUp'):
        session.send('Input.dispatchKeyEvent',dict(type=event,code='KeyQ',key='a',windowsVirtualKeyCode=65))
    p.keyboard.press('f')
    check('La touche physique Q conserve sa voie avec la lettre A, puis F via clavier QWERTY',
          p.evaluate('a.engine.processed===2 && a.engine.result().score===2000 && !a.engine.held.size'))
    p.evaluate("""()=>{
        fresh();a.audio.pausedAt=1;
        window.midi={id:'a',name:'Port A',type:'input',state:'connected'};
        window.aux={id:'b',name:'Port B',type:'input',state:'connected'};
        a.midiAccess={inputs:new Map([['a',midi],['b',aux]])};
        a.midiEnabled=true;
        a.settings.midiPort='all';a.settings.midiChannel=0;
        a.midiRouter.configure(a.settings.midiMapping,0);
        a.wireMIDIPorts();
        midi.onmidimessage({data:[144,a.settings.midiMapping[0],110],timeStamp:performance.now()});
        aux.onmidimessage({data:[144,a.settings.midiMapping[0],110],timeStamp:performance.now()});
        if(a.laneSources[0].size!==2 || a.engine.processed!==1)throw Error('MIDI overlap');
        aux.onmidimessage({data:[144,a.settings.midiMapping[0],0],timeStamp:performance.now()});
        if(a.laneSources[0].size!==1 || !a.engine.held.has(0))throw Error('MIDI overlap release');
        aux.state='disconnected';a.handleMIDIStateChange({port:aux});
    }""")
    check('Déconnexion MIDI inactive sans effet sur la piste tenue',
          p.evaluate('!a.paused&&a.engine.held.size===1&&a.engine.processed===1'))
    state=p.evaluate("""()=>{
        a.audio.pausedAt=1.5;
        midi.state='disconnected';a.handleMIDIStateChange({port:midi});
        return [a.paused,a.heldSources.size,a.midiRouter.active.size,a.engine.holdBonus];
    }""")
    check(f'Perte d’une entrée MIDI jouée pendant le maintien {state}',state==[True,0,0,100])
    p.evaluate("""async()=>{
        a.disconnectMIDI();a.closeModal();await a.showView('settings');
        main.buttons[6].pressed=backup.buttons[6].pressed=false;
        pads=[main,backup];
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>pads});
        a.gamepads();
    }""")
    p.locator('#padSelect').select_option(index=1)
    p.evaluate('backup.buttons[2].pressed=true;a.gamepads()')
    check('Choix du port et contrôle local des symboles avant le jeu',
          p.locator('#gamepadStatus').inner_text()=='Pad 1' and '□' in p.locator('#padMonitor').inner_text())
