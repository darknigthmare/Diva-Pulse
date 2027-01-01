"""UX-02/04. Real keyboard events over HTTP with a silent WAV and a downloaded chart."""
import io
import json
import os
from pathlib import Path
import wave
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError
from scene_http import serve_build


def silent_wav():
    data = io.BytesIO()
    with wave.open(data, 'wb') as wav:
        wav.setparams((1, 2, 22050, 0, 'NONE', ''))
        wav.writeframes(bytes(22050 * 2 * 6))
    return dict(name='Test clavier.wav', mimeType='audio/wav', buffer=data.getvalue())


def check(p, url):
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url)
    p.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
    press = p.keyboard.press

    def wait_bindings(condition):
        try:
            p.wait_for_function(condition)
        except PlaywrightTimeoutError as error:
            state=p.evaluate("""()=>({keys:PulseApp.settings.keys,busy:PulseApp.busy,
                remapping:PulseApp.remapping??null,active:document.activeElement?.outerHTML.slice(0,200),
                warning:document.querySelector('#toast')?.innerText})""")
            raise AssertionError('Keyboard remapping did not settle: '+json.dumps(state,ensure_ascii=False)) from error

    def go(selector, backwards=False):
        for _ in range(160):
            if p.evaluate('s=>document.activeElement.matches(s)', selector):
                return
            press('Shift+Tab' if backwards else 'Tab')
        raise AssertionError('Cannot reach ' + selector)

    def activate(selector, backwards=False):
        go(selector, backwards)
        press('Space')

    def type_value(value):
        press('Control+a')
        p.keyboard.type(value)

    songs = p.locator('#songList')
    assert 'button "NEON PROMISE" [pressed]' in songs.aria_snapshot(), songs.aria_snapshot()
    activate('#songList button:nth-child(2)')
    p.wait_for_function('!PulseApp.busy && document.activeElement.matches("#songList button[aria-pressed=true]:nth-child(2)")')
    assert p.evaluate("PulseApp.view==='library' && PulseApp.song.id===document.activeElement.dataset.songId")
    activate('#autoMapQuick')
    p.wait_for_function('!PulseApp.busy && !PulseApp.settings.autoMapImport')
    go('#addAudio', True)
    # The system file chooser is outside the browser test. Check that the
    # keyboard activates the correct input and supply the WAV via Playwright.
    p.evaluate('''() => document.getElementById('audioInput').addEventListener('click', e=>{
        e.preventDefault();window.chooserOpened=e.target.id;
    },{once:true})''')
    press('Enter')
    assert p.evaluate("window.chooserOpened==='audioInput'")
    p.locator('#audioInput').set_input_files(silent_wav())
    p.wait_for_selector('#importLogClose')
    assert 'BILAN DE L’IMPORT' in p.locator('#modal').aria_snapshot()
    press('Escape')
    p.wait_for_function("!PulseApp.busy && PulseApp.song.title==='Test clavier' && !document.getElementById('modal').open")
    print('PASS Keyboard selection, focus retained, file input, import and labelled dialog')
    activate('.nav[data-view=editor]', True)
    p.wait_for_function("PulseApp.view==='editor' && document.activeElement.matches('#editor h2')")
    assert p.locator('.nav[aria-current=page]').inner_text() == 'STUDIO'
    activate('#keyboardNotes summary')
    go('#entryTime')
    type_value('1.01')
    press('Enter')
    p.wait_for_function('PulseApp.editor.chart.notes.length===1')
    assert 'Triangle' in p.locator('#entryReport').aria_snapshot()
    assert p.evaluate('PulseApp.editor.chart.notes[0].time===1')
    press('Enter')
    assert 'déjà présente' in p.locator('#entryReport').inner_text()
    type_value('2')
    go('#entryLane')
    press('End')
    activate('#entryAdd')
    assert p.evaluate("!PulseApp.editor.listening && PulseApp.editor.note.type==='slide' && PulseApp.editor.note.lane===5")
    activate('#entryPrev')
    assert 'Note 1 sur 2' in p.locator('#entryReport').inner_text()
    activate('#entryEdit')
    assert p.evaluate("document.activeElement.id==='noteTime'")
    type_value('1.125')
    press('Tab')
    assert p.evaluate('PulseApp.editor.chart.notes[0].time===1.125')
    assert '1,125 s' in p.locator('#entryReport').aria_snapshot()
    assert p.locator('#entryTime').input_value() == '1.125'
    for w,h in [(390,844),(800,520),(1280,800)]:
        p.set_viewport_size(dict(width=w, height=h))
        assert p.locator('#keyboardNotes').evaluate("""panel=>{
            const b=panel.getBoundingClientRect();
            return b.left>=0 && b.right<=innerWidth+1 && panel.scrollWidth<=panel.offsetWidth+1;
        }"""), (w,h)
    if os.getenv('PULSE_QA_DIR'):
        p.locator('#keyboardNotes').screenshot(path=str(Path(os.environ['PULSE_QA_DIR'])/'studio-keyboard.png'))
    print('PASS Keyboard creation, snapped time, duplicate, slide, navigation and precise edit at three sizes')
    activate('#editorSave', True)
    p.wait_for_function('!PulseApp.busy && !PulseApp.editor.dirty')
    go('#editorExport')
    with p.expect_download() as save:
        press('Enter')
    chart=json.loads(save.value.path().read_bytes())
    assert [(n['time'],n['lane']) for n in chart['notes']]==[(1.125,0),(2,5)]
    saved=p.evaluate("""async()=>{
        const a=PulseApp,s=await a.store.get('songs',a.song.id);
        return s.charts.find(c=>c.id===a.editor.chart.id)?.notes;
    }""")
    assert saved==chart['notes']
    print('PASS Actual persisted notes equal the JSON exported by keyboard')
    activate('.nav[data-view=settings]',True)
    p.wait_for_function("document.activeElement.matches('#settings h1')")
    activate('.settings-shortcuts button:nth-child(2)')
    assert p.evaluate("document.activeElement.id==='graphicsQuality'")
    go('#adaptiveRendering')
    press('Space')
    p.wait_for_function("!document.getElementById('adaptiveRendering').disabled && !PulseApp.settings.adaptiveRendering")
    p.reload()
    p.wait_for_function("window.PulseApp && document.documentElement.dataset.live34Ready==='true' && !PulseApp.busy")
    assert not p.evaluate('PulseApp.settings.adaptiveRendering')
    activate('.nav[data-view=settings]')
    p.wait_for_function("document.activeElement.matches('#settings h1')")
    activate('.settings-shortcuts button:nth-child(3)')
    assert p.evaluate("document.activeElement.matches('#keyBindings button')")
    press('Enter')
    press('Tab')
    assert p.evaluate("PulseApp.remapping===undefined && PulseApp.settings.keys[0]==='KeyD'")
    go('#keyBindings .binding:first-child button', True)
    press('Enter')
    # Hold a full-record preference write across the key exchange. The second
    # save must include the first change in the actual persisted object.
    p.evaluate("""()=>{
        const store=PulseApp.store, put=store.put;
        store.put=async(...args)=>{
            store.put=put;
            await new Promise(resolve=>window.finishPreference=resolve);
            return put.apply(store,args);
        };
        document.querySelector('#adaptiveRendering').click();
    }""")
    press('f')
    p.evaluate('finishPreference()')
    # Continue only when commit and reconstruction have restored the keyboard target.
    wait_bindings("""!PulseApp.busy && PulseApp.settings.keys[0]==='KeyF' &&
        PulseApp.settings.adaptiveRendering &&
        document.activeElement.matches('#keyBindings .binding:first-child button')""")
    saved=p.evaluate("PulseApp.store.get('settings','preferences')")
    assert saved['adaptiveRendering'] and saved['keys'][:2]==['KeyF','KeyD']
    assert p.evaluate("PulseApp.settings.keys[1]==='KeyD'")
    assert 'Triangle, touche F' in p.locator('#keyBindings').aria_snapshot()
    press('Enter')
    wait_bindings("PulseApp.remapping===0 && document.activeElement.matches('#keyBindings button')")
    press('F2')
    wait_bindings("PulseApp.remapping===undefined && !PulseApp.busy && document.activeElement.matches('#keyBindings button')")
    assert p.evaluate("PulseApp.settings.keys[0]==='KeyF' && document.activeElement.matches('#keyBindings button')")
    assert 'réservée' in p.locator('#toast').inner_text()
    print('PASS Tab exits remapping, key exchange, reserved key rejection and accessible key name')
    # Script the Gamepad API, including edges and a disconnect, at a frozen
    # audio cursor. This checks the actual app router, not a physical device.
    state = p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('library');
        const s=a.songs.find(s=>s.builtin);
        await a.selectSong(s.id);
        a.settings.hitSound=false;
        await a.startGame('practice',{from:0,to:10,rate:1,loop:false,countClicks:false});
        a.audio.pause();
        const pad={id:'QA Pad',buttons:Array.from({length:16},()=>({pressed:false})),axes:[0,0,0,0]};
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
        const events=[];
        a.gameChart=PulseCore.validateChart({id:'pad',title:'Pad',notes:Array.from({length:6},(_,lane)=>({
            id:String(lane),time:1+lane,lane,type:lane<4?'tap':'slide'
        }))});
        a.engine=new PulseCore.JudgeEngine(a.gameChart);
        for(const [lane,button] of [3,2,0,1,4,5].entries()){
            a.audio.pausedAt=1+lane;
            pad.buttons[button].pressed=true;
            a.gamepads();a.gamepads();
            events.push(a.engine.processed);
            if(lane===5)break;
            pad.buttons[button].pressed=false;
            a.gamepads();
        }
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});
        dispatchEvent(new Event('gamepaddisconnected'));
        return [events,a.engine.score,a.paused,a.heldSources.size,a.engine.held.size];
    }""")
    assert state == [[1,2,3,4,5,6],6000,True,0,0], state
    assert p.locator('#resumeGame').is_visible()
    print('PASS Simulated gamepad covers six lanes without repeats, release and pause on disconnect')
    assert not errors, errors
    print('PASS Settings shortcut moves focus and adaptive rendering choice survives a reload')


if __name__ == '__main__':
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--disable-webgl','--autoplay-policy=no-user-gesture-required'])
        check(browser.new_page(), url)
        browser.close()
