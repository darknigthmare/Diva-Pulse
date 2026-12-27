"""Offset, timing paths and MIDI via native HTTP with controlled event clocks."""
from project_http import project,check,OUT,READY

with project(390,844,is_mobile=True,has_touch=True) as p:
    p.set_default_timeout(12000)
    p.evaluate("""async()=>{
        window.a=PulseApp;
        a.settings.graphicsQuality=0;
        await a.showView('settings');
        window.mock=()=>{
            window.at=0;
            a.audio.contextAt=()=>a.calibration.start+window.at;
        };
    }""")
    p.locator('#calibrateButton').click()
    p.wait_for_function('a.calibration && !a.busy')
    p.evaluate('mock()')
    check('Le bouton de frappe reçoit le focus clavier',p.evaluate("document.activeElement.id==='calTap'"))
    for beat,delta in enumerate([20,12,-210,6,6,7,9,10,10,160]):
        p.evaluate('v=>at=v',beat*.5+delta/1000)
        p.keyboard.press('Space')
        p.keyboard.press('d')
        if beat==8:check('Pas de validation anticipée malgré les doubles frappes',
                         p.locator('#calSave').is_disabled())
    check('Huit temps donnent la médiane +8 ms et un écart médian de 2 ms',
          'médiane +8 ms · dispersion 2 ms' in p.locator('#calibrationInfo').inner_text() and
          p.locator('#calDots i').count()==8 and p.locator('#calSave').is_enabled())
    p.locator('#calName').fill('Casque et clavier')
    for w,h in [(320,568),(390,844),(800,520),(1280,720)]:
        p.set_viewport_size(dict(width=w,height=h))
        check(f'Fenêtre de calibration à {w} × {h}',p.locator('#modal').evaluate(
            'm=>m.scrollWidth<=m.clientWidth+1&&m.offsetWidth<=innerWidth'))
        if w==390:p.screenshot(path=OUT/'calibrate.png')
    p.locator('#calSave').focus()
    p.keyboard.press('Enter')
    p.wait_for_function('!a.busy && !a.calibration && !document.getElementById("modal").open')
    check('Entrée applique la valeur et conserve les horloges visuelle et de partition',
          p.evaluate('a.settings.inputOffset===8 && a.settings.visualOffset===0 && a.settings.calibrations.items.length===1'))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    p.evaluate("window.a=PulseApp;a.showView('settings')")
    p.locator('#inputOffset').fill('-42')
    p.locator('#inputOffset').press('Tab')
    p.wait_for_function('a.settings.inputOffset===-42')
    p.locator('#recallLatency').click()
    p.wait_for_function('!a.busy && a.settings.inputOffset===8')
    check('Après relance le profil rétablit la valeur mesurée',
          p.locator('#inputOffset').input_value()=='8' and
          'Casque et clavier' in p.locator('#latencyProfile option').inner_text())
    p.locator('#calibrateButton').click()
    p.wait_for_function('a.calibration && !a.busy')
    p.evaluate("""()=>{
        window.oldClock=a.audio.contextAt;
        window.at=1.04;a.audio.contextAt=()=>a.calibration.start+at;
    }""")
    box=p.locator('#calTap').bounding_box()
    client=p.context.new_cdp_session(p)
    client.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[
        dict(x=box['x']+box['width']/2,y=box['y']+box['height']/2,id=5)]))
    p.evaluate('at=1.58')
    client.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
    p.keyboard.press('d')
    check('Tactile mesuré à la pression et série verrouillée au premier périphérique',
          p.evaluate("a.calibration.source==='touch' && a.calibration.taps.length===1 && Math.round(a.calibration.taps[0])===40"))
    p.locator('#calAgain').click()
    p.wait_for_function('!a.busy && a.calibration.taps.length===0')
    state=p.evaluate("""()=>{
        const pad={index:0,id:'pad',buttons:Array.from({length:16},()=>({pressed:false}))};
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
        for(let i=2;i<10;i++){
            at=i*.5-.024;
            pad.buttons[0].pressed=true;a.gamepads();a.gamepads();
            pad.buttons[0].pressed=false;a.gamepads();
        }
        return [a.calibration.source,a.calibration.taps.length,Math.round(a.calibration.taps[0]),a.heldSources.size];
    }""")
    check(f'Une pression par front de manette simulée {state}',state==['pad',8,-24,0])
    p.locator('#calAgain').click()
    p.wait_for_function('!a.busy && a.calibration.taps.length===0')
    state=p.evaluate("""()=>{
        window.port={id:'a',name:'A',state:'connected'};
        a.midiAccess={inputs:new Map([['a',port]])};a.midiEnabled=true;
        a.settings.midiPort='all';a.settings.midiChannel=0;
        a.midiRouter.configure(a.settings.midiMapping,0);a.wireMIDIPorts();
        for(let i=2;i<10;i++){
            at=i*.5-.032;
            for(const vel of [100,100,0])port.onmidimessage({data:[144,a.settings.midiMapping[0],vel],timeStamp:performance.now()});
        }
        return [a.calibration.source,a.calibration.taps.length,Math.round(a.calibration.taps[0]),a.heldSources.size];
    }""")
    check(f'MIDI à vélocité nulle, aucun jugement parasite {state}',state==['midi',8,-32,0])
    p.evaluate("""()=>{
        window.put=a.store.put.bind(a.store);
        a.store.put=async()=>{throw Error('refus contrôlé')};
    }""")
    p.locator('#calSave').click()
    p.wait_for_function('!a.busy&&document.getElementById("calError").textContent.includes("refus contrôlé")')
    check('Un refus de stockage conserve les mesures et la compensation précédente',
          p.evaluate('a.calibration.taps.length===8 && a.settings.inputOffset===8'))
    p.evaluate("""async()=>{
        a.store.put=put;await a.audio.ctx.suspend();a.updateCalibration();
    }""")
    check('Une suspension interdit de publier une mesure interrompue',
          p.locator('#calTap').is_disabled() and p.locator('#calSave').is_disabled() and
          'interrompue' in p.locator('#calAdvice').inner_text())
    p.locator('#closeModal').click()
    p.evaluate("""async()=>{
        a.disconnectMIDI();a.audio.contextAt=oldClock;await a.audio.ctx.resume();
        window.current=a.settings.inputOffset;
    }""")
    p.once('dialog',lambda dialog:dialog.accept())
    p.locator('#removeLatency').click()
    p.wait_for_function('!a.busy && a.settings.calibrations.items.length===0')
    check('Suppression locale du profil sans modifier le décalage actif',
          p.locator('#latencyProfiles').is_hidden() and p.evaluate('current===a.settings.inputOffset'))
    result=p.evaluate("""async()=>{
        const C=PulseCore;
        Object.assign(a.settings,{hitSound:false,graphicsQuality:0,inputOffset:100});
        await a.startGame('practice',{from:0,to:10,rate:1,loop:false,countClicks:false});
        a.audio.pause();
        const results=[];
        for(const rate of [.5,.75,1,1.25]){
            a.audio.rate=rate;a.audio.pausedAt=2+rate*.1;
            a.engine=new C.JudgeEngine({notes:[{time:2,lane:0}]});
            a.pressSource('key-Test',0);a.releaseSource('key-Test');
            results.push([rate,a.engine.counts.COOL,a.engine.result().score]);
        }
        return results;
    }""")
    check('Même compensation réelle à 50, 75, 100 et 125 %',
          result==[[v,1,1000] for v in [.5,.75,1,1.25]])
