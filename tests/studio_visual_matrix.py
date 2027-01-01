"""QA-08: eight complete worlds in native/Three against the pinned studio build.

This is a technical compatibility baseline, not artistic approval or an AAA claim.
Only the original procedural Ambra, Prisme and Silex are rendered; no media import.
"""
import base64
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import struct
import subprocess
import time

from playwright.sync_api import sync_playwright
from project_http import ARGS, OUT, READY, ROOT, check
from scene_http import serve_build


REFERENCE_SHA='fb9ebde01c004ec79d4e1174146ec20b8566278fd1fba51d1c701177a4621d5e'
STAGES=['arena','rooftop','sakura','orbital','foundry','cathedral','abyss','greenhouse']
NEW_WORLDS=STAGES[4:]
ENGINES=['webgl2','three']
WIDTH,HEIGHT=480,270
TIME=2.75
SEED=37
CAST=['ambra','prisme','silex']

SETUP=r"""async config=>{
    await PulseApp.showView('settings');
    const canvas=document.createElement('canvas');
    canvas.style=`width:${config.width}px;height:${config.height}px;position:fixed;left:-2000px`;
    document.body.append(canvas);
    const s=window.studioVisual=new PulseStage.Stage(canvas);
    if(!s.available||!PulseThreeStage?.Renderer)throw Error(s.initError||'Offline WebGL2/Three required');
    const known=PulseStage.AVATARS.map(a=>a.id);
    if(config.cast.some(id=>!known.includes(id)))throw Error('Missing original procedural performer');
    if(config.stages.some(id=>!PulseStage.STAGES.some(p=>p.id===id)))throw Error('Missing world preset');
    s.setCast(config.cast,'classic');
    Object.assign(s,{quality:2,cinematicLighting:true,adaptiveRendering:false,
        reducedEffects:false,reduceMotion:false,touchDisplay:false,hdrLighting:true,
        concertDetails:false,lights:true,cameraMode:'wide',dance:'pose',previewLimit:[config.width,config.height]});
    s.autoShowPlan=null;s.events=[];
    s.venue={look:'local',crowd:'off',props:false,seed:config.seed};
    window.studioRender=()=>s.render(config.time,120,{preview:true,
        opening:{width:config.width,height:config.height,tier:0}});
    window.studioSelect=({stage,engine})=>{
        s.setStage(stage);s.setRenderEngine(engine);studioRender();
    };
    window.studioWarm=()=>{
        studioRender();const d=s.diagnostics();
        return {ready:d.renderEngine===s.renderEngine&&!d.threeError&&
            (s.renderEngine!=='three'||d.three?.pendingTextures===0),diagnostics:d};
    };
    const encode=bytes=>{
        let text='';for(let i=0;i<bytes.length;i+=32768)
            text+=String.fromCharCode(...bytes.subarray(i,i+32768));
        return btoa(text);
    };
    window.studioCapture=()=>{
        studioRender();const gl=s.gl,pixels=new Uint8Array(canvas.width*canvas.height*4);
        gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        const diagnostics=s.diagnostics();
        return {png:s.screenshot(),rgba:encode(pixels),width:canvas.width,height:canvas.height,
            stage:s.stageId,engine:diagnostics.renderEngine,requested:diagnostics.requestedEngine,
            draws:s.drawCalls,eye:Array.from(s.eye),target:Array.from(s.target),
            three:s.renderEngine==='three'?s.threeRenderer.diagnostics():null,
            compiledThreePrograms:s.renderEngine==='three'?s.threeRenderer.renderer.info.programs.length:0,
            sameContext:canvas.getContext('webgl2')===gl,
            framebufferDefault:gl.getParameter(gl.FRAMEBUFFER_BINDING)===null,glError:gl.getError()};
    };
    window.studioDifference=([first,second])=>{
        const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
        const a=decode(first),b=decode(second),metrics=PulseVisualQA.measure(a,b,canvas.width,canvas.height);
        return {...metrics,accepted:PulseVisualQA.accepts(metrics)};
    };
    window.studioRounding=text=>{
        const a=Uint8Array.from(atob(text),c=>c.charCodeAt(0)),b=a.slice();
        for(let i=0;i<b.length;i+=4096)b[i]^=1;
        const metrics=PulseVisualQA.measure(a,b,canvas.width,canvas.height);
        return {...metrics,accepted:PulseVisualQA.accepts(metrics)};
    };
    window.studioMutate=()=>{
        if(s.renderEngine==='three'){
            const bridge=s.threeRenderer,original=bridge._syncMaterial;
            bridge._syncMaterial=function(material,...args){
                const result=original.call(this,material,...args);material.color.multiplyScalar(.35);return result;
            };
            window.studioRestore=()=>{bridge._syncMaterial=original;};
        }else{
            const gl=s.gl,original=gl.uniform4fv;
            gl.uniform4fv=function(at,value){
                return original.call(this,at,at===s.u.Color?
                    [value[0]*.35,value[1]*.35,value[2]*.35,value[3]]:value);
            };
            window.studioRestore=()=>{gl.uniform4fv=original;};
        }
    };
    window.studioLibrary=async()=>JSON.stringify({song:PulseApp.song,chart:PulseCore.chartSignature(PulseApp.chart),
        songs:await PulseApp.store.all('songs'),assets:(await PulseApp.store.all('assets')).map(a=>[a.id,a.kind,a.blob?.size])});
    return {cast:s.cast,backend:glInfo(s.gl)};
    function glInfo(gl){return {version:gl.getParameter(gl.VERSION),renderer:gl.getParameter(gl.RENDERER)};}
}"""


def load(browser,url,reference,errors):
    page=browser.new_page(viewport=dict(width=960,height=640),device_scale_factor=1)
    page.set_default_timeout(120_000)
    page.on('pageerror',lambda error:errors.append(str(error)))
    origin=datetime(2026,1,1,tzinfo=timezone.utc)
    page.clock.install(time=origin)
    if reference is not None:
        page.route(url,lambda route:route.fulfill(content_type='text/html; charset=utf-8',body=reference))
    response=page.goto(url,wait_until='domcontentloaded')
    served=response.body();page.wait_for_function(READY)
    page.evaluate("PulseApp.showView('settings')")
    page.clock.pause_at(origin+timedelta(hours=1))
    page.add_script_tag(path=ROOT/'tools/visual_metrics.js')
    page.evaluate(SETUP,dict(width=WIDTH,height=HEIGHT,time=TIME,seed=SEED,cast=CAST,stages=STAGES))
    return page,sha256(served).hexdigest()


def warm(page,stage,engine):
    page.evaluate('studioSelect',dict(stage=stage,engine=engine))
    for _ in range(160):
        state=page.evaluate('studioWarm()')
        if state['ready']:return
        # Host-side wait: the document's animation clock remains deliberately stopped.
        time.sleep(.025)
    raise AssertionError('Renderer failed to warm: '+json.dumps(state['diagnostics']))


def save_capture(folder,name,capture):
    png=base64.b64decode(capture['png'].split(',',1)[1]);rgba=base64.b64decode(capture['rgba'])
    assert capture['width']==WIDTH and capture['height']==HEIGHT
    assert len(rgba)==WIDTH*HEIGHT*4
    assert png.startswith(b'\x89PNG\r\n\x1a\n') and struct.unpack_from('>II',png,16)==(WIDTH,HEIGHT)
    record={k:v for k,v in capture.items() if k not in ['png','rgba']}
    for kind,data in [('png',png),('rgba',rgba)]:
        path=folder/(name+'.'+kind);path.write_bytes(data)
        record[kind]=dict(path=path.name,bytes=len(data),sha256=sha256(data).hexdigest())
    return record


def main():
    path=os.environ.get('PULSE_STUDIO_REFERENCE')
    if not path:raise SystemExit('PULSE_STUDIO_REFERENCE must name index.html from commit 5953cd8')
    reference=Path(path).read_bytes()
    if sha256(reference).hexdigest()!=REFERENCE_SHA:
        raise SystemExit('The studio reference must match the pinned fb9ebde0 SHA-256')
    folder=OUT/'studio-visual';folder.mkdir(parents=True,exist_ok=True)
    errors=[];rows=[];mutations=[]
    with serve_build() as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=ARGS)
        try:
            previous,old_hash=load(browser,url,reference,errors)
            current,build_hash=load(browser,url,None,errors)
            if old_hash!=REFERENCE_SHA:raise AssertionError('The reference document served has a different hash')
            libraries=[page.evaluate('studioLibrary()') for page in [previous,current]]
            for engine in ENGINES:
                for stage in STAGES:
                    captures=[]
                    for page in [previous,current]:
                        warm(page,stage,engine);captures.append(page.evaluate('studioCapture()'))
                    old,new=captures
                    for capture in captures:
                        if capture['engine']!=engine or capture['stage']!=stage or capture['draws']<=0 or not capture['sameContext'] or not capture['framebufferDefault'] or capture['glError']:
                            raise AssertionError('Wrong renderer, stage or GL state: '+json.dumps({k:v for k,v in capture.items() if k not in ['png','rgba']}))
                        if engine=='three' and (not capture['three']['rendered'] or capture['compiledThreePrograms']<1):
                            raise AssertionError('The actual compiled Three renderer must be drawing')
                    difference=current.evaluate('studioDifference',[old['rgba'],new['rgba']])
                    rounding=current.evaluate('studioRounding',new['rgba'])
                    name=engine+'-'+stage
                    row=dict(engine=engine,stage=stage,camera='wide',dance='pose',time=TIME,
                        reference=save_capture(folder,name+'-reference',old),
                        build=save_capture(folder,name+'-build',new),comparison=difference,rounding=rounding)
                    rows.append(row)
                    print('FRAME',engine,stage,json.dumps(difference),flush=True)
                    if stage in NEW_WORLDS:
                        current.evaluate('studioMutate()')
                        try:broken=current.evaluate('studioCapture()')
                        finally:current.evaluate('studioRestore()')
                        restored=current.evaluate('studioCapture()')
                        mutation=current.evaluate('studioDifference',[new['rgba'],broken['rgba']])
                        recovery=current.evaluate('studioDifference',[new['rgba'],restored['rgba']])
                        mutations.append(dict(engine=engine,stage=stage,
                            kind='three-material-color' if engine=='three' else 'native-shader-color-uniform',
                            metrics=mutation,restored=recovery,
                            image=save_capture(folder,name+'-mutation',broken),
                            restoredImage=save_capture(folder,name+'-restored',restored)))
            stable=[page.evaluate('studioLibrary()')==before for page,before in zip([previous,current],libraries)]
            report=dict(schema=1,suite='studio-eight-worlds',build=build_hash,reference=REFERENCE_SHA,
                referenceCommit='5953cd8',codeSha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
                browser=browser.version,viewport=[WIDTH,HEIGHT],deviceScaleFactor=1,
                clock=dict(epoch='2026-01-01T00:00:00+00:00',pausedAt='2026-01-01T01:00:00+00:00'),
                cast=CAST,layoutSeeds=dict(legacy=514,extensions=7319),venueSeed=SEED,tempo=120,time=TIME,camera='wide',dance='pose',
                adaptiveRendering=False,quality=2,cinematicLighting=True,concertDetails=False,hdrLighting=True,
                budget=current.evaluate('PulseVisualQA.BUDGET'),rows=rows,mutations=mutations,libraryUnchanged=stable,
                scope='Technical compatibility of the pinned procedural cast and eight worlds in native WebGL2/Three under Chromium SwiftShader. This is not artistic AAA approval, Project DIVA fidelity, real MMD asset approval or a physical GPU benchmark.')
            report['sourceFingerprints']={name:sha256((ROOT/name).read_bytes()).hexdigest()
                for name in ['tests/studio_visual_matrix.py','tools/visual_metrics.js','vendor/three-source.json']}
            # Persist the measured evidence even when a comparison fails.
            (folder/'comparison.json').write_text(json.dumps(report,indent=2)+'\n')
            expected={(engine,stage) for engine in ENGINES for stage in STAGES}
            check('All 16 native/Three world views are present with valid GL output',
                  len(rows)==16 and {(r['engine'],r['stage']) for r in rows}==expected)
            check('Every world matches the pinned studio build within the declared pixel budget',
                  all(row['comparison']['accepted'] for row in rows))
            check('Sparse one-level rounding is detected and accepted without being called identical',
                  all(row['rounding']['changed']>0 and row['rounding']['peak']==1 and row['rounding']['accepted'] for row in rows))
            check('Actual native shader and Three material mutations are rejected on all four new worlds',
                  len(mutations)==8 and all(m['metrics']['changed']>0 and not m['metrics']['accepted'] for m in mutations))
            check('Restoring each actual render mutation restores the original pixel result',
                  all(m['restored']['accepted'] for m in mutations))
            check('The song, chart and persistent library stay unchanged in both documents',all(stable))
            if errors:raise AssertionError(errors[:5])
            print('BUILD',build_hash,flush=True)
            print('REPORT',folder/'comparison.json',flush=True)
        finally:browser.close()


if __name__=='__main__':main()
