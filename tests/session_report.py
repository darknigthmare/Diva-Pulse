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
        window.gpuCapture=a.stage.gpuMeter;
    }""")
    p.wait_for_function('PulseApp.view==="game" && !PulseApp.paused && PulseApp.stage.frame>=counter+12',timeout=45000)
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
    check('Software timing never certifies a physical device',
          data['hardware']['hardwareVerified'] is False and
          data['hardware']['softwareRenderer'] is True and data['backends']==['webgl2'])
    gpu=data['gpu']
    check('GPU timings are measured or explicitly unavailable, never inferred from CPU frames',
          gpu['scope']=='GPU scene submission commands' and
          ((gpu['supported'] and gpu['reason'] is None and gpu['milliseconds']['total']>0 and
            gpu['milliseconds']['p50']<=gpu['milliseconds']['p95']<=gpu['milliseconds']['p99']) or
           (gpu['reason'] is not None and gpu['milliseconds']['p95'] is None)))
    check('Finishing deletes pending GPU queries and detaches the optional meter',
          p.evaluate('!PulseApp.stage.gpuMeter && (!window.gpuCapture || (!gpuCapture.active && !gpuCapture.pending.length)) && PulseApp.stage.gl.getError()===0'))
    p.locator('#clearRunReport').click()
    check('Manual clear releases the download',p.locator('#runReport').is_disabled())
    p.evaluate('''()=>{
        const a=PulseApp;
        window.restoreMeter=new PulseSessionMeter.Session(a,'unspecified');
        window.contextLoss=a.stage.gl.getExtension('WEBGL_lose_context');
        if(!contextLoss)throw Error('Missing context-loss fixture extension');
        contextLoss.loseContext();
    }''')
    p.wait_for_function('!PulseApp.stage.available && PulseApp.stage.gl.isContextLost()')
    check('Context loss detaches timing immediately, without a session sample',
          p.evaluate("!PulseApp.stage.gpuMeter && restoreMeter.gpu.reason==='context-lost'"))
    p.evaluate('contextLoss.restoreContext()')
    p.wait_for_function('PulseApp.stage.available && !PulseApp.stage.gl.isContextLost() && !PulseApp.sceneRestoring')
    check('A restored context never reuses or reports old GPU timing handles',p.evaluate('''()=>{
        const r=restoreMeter.end(PulseApp,'context-test');
        return r.gpu.reason==='context-lost'&&r.gpu.milliseconds.p95===null&&
            !restoreMeter.gpu.pending.length&&!PulseApp.stage.gpuMeter&&PulseApp.stage.gl.getError()===0;
    }'''))
