"""V37 classic path, 4 stages × 5 timed shots, comparing every RGBA pixel."""
import os,base64,json,shutil
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright
from scene_http import serve_build, v37_reference
ref=v37_reference()
ROOT=Path(__file__).resolve().parents[1]
if not ref:
    raise SystemExit('PULSE_V37_REFERENCE must point to index.html from ea1c815')
out=Path(os.environ.get('PULSE_QA_DIR','qa/v37/scene'))/'matrix'
out.mkdir(parents=True,exist_ok=True)
with serve_build() as url, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or shutil.which("chromium"),
      args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':960,'height':540},device_scale_factor=1)
    origin=datetime(2026,1,1,tzinfo=timezone.utc)
    page.clock.install(time=origin)
    page.goto(url)
    page.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
    page.evaluate("PulseApp.showView('settings')")
    page.clock.pause_at(origin+timedelta(hours=1))
    page.add_script_tag(path=ROOT/'tools/visual_metrics.js')
    page.evaluate("""html=>{
        window.make=()=>{
            const c=document.createElement('canvas');
            c.style='width:960px;height:540px;position:fixed;left:-2000px';
            document.body.append(c);
            const s=new PulseStage.Stage(c);
            if(!s.available)throw Error(s.initError||'WebGL2 unavailable');
            s.quality=2;
            s.adaptiveRendering=false;
            return s;
        };
        window.next=make();
        const scripts=new DOMParser().parseFromString(html,'text/html').scripts;
        const script=document.createElement('script');
        script.textContent=[...scripts].find(s=>s.textContent.includes('class Stage {')).textContent;
        document.head.append(script);
        window.prev=make();
        if(prev.drawInstances || !next.drawInstances)throw Error('Stage reference');
        window.shot=(s,stage,cam,dance,t)=>{
            s.cameraMode=cam;s.dance=dance;s.setStage(stage);s.render(t,120,{preview:true});
            const g=s.gl,d=new Uint8Array(960*540*4);
            g.readPixels(0,0,960,540,g.RGBA,g.UNSIGNED_BYTE,d);
            if(g.getError())throw Error('GL');
            return d;
        };
    }""",ref)
    rows=[]
    for stage in ['arena','rooftop','sakura','orbital']:
        for cam,dance,t in [('front','pose',2.2),('high','step',3.3),('close','clap',4.5),('wide','wave',6.6),('orbit','idol',8.4)]:
            v=page.evaluate("""args=>{
                next.cinematicLighting=false;
                const a=shot(prev,...args),b=shot(next,...args);
                const metrics=PulseVisualQA.measure(a,b,960,540);
                const rounding=new Uint8Array(b);
                for(let i=0;i<rounding.length;i+=4096)rounding[i]^=1;
                const noise=PulseVisualQA.measure(b,rounding,960,540);
                const result={...metrics,baseline:prev.drawCalls,classic:next.drawCalls,
                    images:{reference:prev.screenshot(),build:next.screenshot()},
                    rounding:{...noise,accepted:PulseVisualQA.accepts(noise)}};
                if(args[1]==='front'){
                    const gl=next.gl,uniform=gl.uniform4fv;
                    try{
                        gl.uniform4fv=function(at,value){
                            const color=at===next.u.Color?[value[0]*.5,value[1]*.5,value[2]*.5,value[3]]:value;
                            return uniform.call(gl,at,color);
                        };
                        const broken=shot(next,...args),mutation=PulseVisualQA.measure(b,broken,960,540);
                        result.shaderMutation={...mutation,accepted:PulseVisualQA.accepts(mutation)};
                        result.mutated=next.screenshot();
                    }finally{gl.uniform4fv=uniform;}
                    result.original=prev.screenshot();next.cinematicLighting=true;shot(next,...args);
                    result.cinema=next.screenshot();result.enhanced=next.drawCalls;
                }
                return result;
            }""",[stage,cam,dance,t])
            for kind,raw in v.pop('images').items():
                data=base64.b64decode(raw.split(',')[1])
                name=f'{stage}-{cam}-{dance}-{kind}.png'
                (out/name).write_bytes(data)
                v[kind+'Image']=dict(path=name,sha256=sha256(data).hexdigest())
            for kind in ['original','cinema','mutated']:
                if kind in v:
                    (out/f'{stage}-{kind}.png').write_bytes(base64.b64decode(v.pop(kind).split(',')[1]))
            rows.append(dict(stage=stage,camera=cam,dance=dance,t=t,**v))
            print(rows[-1],flush=True)
    (out/'comparison.json').write_text(json.dumps(rows,indent=2))
    (out/'capture-contract.json').write_text(json.dumps(dict(schema=1,suite='classic-stage',
        build=sha256((ROOT/'index.html').read_bytes()).hexdigest(),reference=sha256(ref.encode()).hexdigest(),
        codeSha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
        browser=browser.version,viewport=[960,540],deviceScaleFactor=1,
        clock=dict(epoch=origin.isoformat(),pausedAt=(origin+timedelta(hours=1)).isoformat(),tempo=120),
        layoutSeed=514,camera='per-frame',time='explicit musical seconds',renderEngine='webgl2',
        adaptiveRendering=False,exactPixelsRequired=True,
        noiseBudget=page.evaluate('PulseVisualQA.BUDGET')),indent=2))
    browser.close()
    passed=sum(r['changed']==0 and r['baseline']==r['classic'] and r['baseline']>0 for r in rows)
    if passed!=20:
        raise AssertionError(f'Classic stage regression: {passed}/20 identical frames and draw counts')
    if not all(r['rounding']['changed']>0 and r['rounding']['accepted'] for r in rows):
        raise AssertionError('Sparse rounding must pass the explicit noise budget without being called identical')
    if sum('shaderMutation' in r and not r['shaderMutation']['accepted'] for r in rows)!=4:
        raise AssertionError('All four actual shader-uniform mutations must exceed the visual budget')
    print('PASS 20/20 V37 classic frames and draw counts match')
    print('PASS 20 bounded rounding controls accepted and 4 actual shader-uniform mutations rejected')
