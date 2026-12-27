"""V37 classic path, 4 stages × 5 timed shots, comparing every RGBA pixel."""
import os,base64,json,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from scene_http import serve_build, v37_reference
ref=v37_reference()
if not ref:
    raise SystemExit('PULSE_V37_REFERENCE must point to index.html from ea1c815')
out=Path(os.environ.get('PULSE_QA_DIR','qa/v37/scene'))/'matrix'
out.mkdir(parents=True,exist_ok=True)
with serve_build() as url, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or shutil.which("chromium"),
      args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':960,'height':540},device_scale_factor=1)
    page.goto(url)
    page.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
    page.evaluate("PulseApp.showView('settings')")
    page.evaluate("""html=>{
        window.make=()=>{
            const c=document.createElement('canvas');
            c.style='width:960px;height:540px;position:fixed;left:-2000px';
            document.body.append(c);
            const s=new PulseStage.Stage(c);
            if(!s.available)throw Error(s.initError||'WebGL2 unavailable');
            s.quality=2;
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
                let changed=0, peak=0;
                for(let i=0;i<a.length;i+=4){
                    const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),
                        Math.abs(a[i+2]-b[i+2]),Math.abs(a[i+3]-b[i+3]));
                    if(d)changed++;peak=Math.max(d,peak);
                }
                const result={changed,peak,baseline:prev.drawCalls,classic:next.drawCalls};
                if(args[1]==='front'){
                    result.original=prev.screenshot();next.cinematicLighting=true;shot(next,...args);
                    result.cinema=next.screenshot();result.enhanced=next.drawCalls;
                }
                return result;
            }""",[stage,cam,dance,t])
            for kind in ['original','cinema']:
                if kind in v:
                    (out/f'{stage}-{kind}.png').write_bytes(base64.b64decode(v.pop(kind).split(',')[1]))
            rows.append(dict(stage=stage,camera=cam,dance=dance,t=t,**v))
            print(rows[-1],flush=True)
    (out/'comparison.json').write_text(json.dumps(rows,indent=2))
    browser.close()
    passed=sum(r['changed']==0 and r['baseline']==r['classic'] and r['baseline']>0 for r in rows)
    if passed!=20:
        raise AssertionError(f'Classic stage regression: {passed}/20 identical frames and draw counts')
    print('PASS 20/20 V37 classic frames and draw counts match')
