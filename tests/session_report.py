"""PER-01 / QA-03. Measure an actual local AudioContext and one emulated touch surface."""
from project_http import project, check, OUT
import json

with project(800,520,has_touch=True,is_mobile=True,device_scale_factor=1.5) as p:
    p.evaluate("PulseApp.showView('settings')")
    p.locator('#sessionPanel summary').click()
    p.locator('#runDevice').select_option('emulated')
    p.locator('#captureRun').check()
    check('Opt-in before the next game only',p.locator('#runReport').is_disabled())
    p.evaluate("""async()=>{
        const a=PulseApp;
        a.settings.graphicsQuality=1;
        a.applySettings();
        await a.audio.init();
        a.buffer=a.audio.ctx.createBuffer(1,a.audio.ctx.sampleRate*25,a.audio.ctx.sampleRate);
        a.bufferId=a.song.id;
        await a.startGame('practice',{from:0,to:22,rate:1,loop:false});
        window.counter=a.stage.frame;
    }""")
    p.wait_for_function('PulseApp.view==="game" && !PulseApp.paused && PulseApp.stage.frame>=counter+4',timeout=45000)
    p.evaluate("""async()=>{
        const a=PulseApp;
        a.pressSource('touch-138',2,performance.now());
        a.releaseSource('touch-138');
        a.pause();
        await a.resume();
        window.counter=a.stage.frame;
    }""")
    p.wait_for_function('!PulseApp.paused && PulseApp.stage.frame>=counter+3',timeout=45000)
    p.evaluate("""async()=>{const a=PulseApp;await a.finish();await a.showView('settings')}""")
    check('Capture stops after finishing and leaves the next game unarmed',
          not p.locator('#captureRun').is_checked() and p.locator('#runReport').is_enabled())
    if not p.locator('#sessionPanel').evaluate('d=>d.open'):
        p.locator('#sessionPanel summary').click()
    with p.expect_download() as save:
        p.locator('#runReport').click()
    path=OUT/'session.json'
    save.value.save_as(path)
    data=json.loads(path.read_text())
    check('Export uses measured intervals and labels the machine explicitly',
          data['classification']=='emulated' and data['mode']=='practice' and data['pauses']==1 and
          data['displayMs']['total']>=4 and data['sceneMs']['total']>=3 and
          data['sceneMs']['p50']<=data['sceneMs']['p95']<=data['sceneMs']['p99'] and
          data['inputs']==['touch'] and '138' not in ''.join(data['inputs']))
    check('No inferred underrun count when the audio counters are unavailable',
          data['audio'] is not None or 'non mesurables' in p.inner_text('#runSummary'))
    p.locator('#clearRunReport').click()
    check('Manual clear releases the download',p.locator('#runReport').is_disabled())
