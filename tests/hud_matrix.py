"""V37 frame comparison of the real HUD, notes and localized effects on a fixed clock."""
import base64
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
import os
from playwright.sync_api import sync_playwright
from project_http import OUT, READY, ARGS
from scene_http import serve_build, v37_reference

VIEWPORTS=[(320,568),(390,844),(568,320),(800,520),(1280,720)]
TAKES=['lead','hold','late','slide','miss','concert']
out=OUT/'hud'
out.mkdir(parents=True,exist_ok=True)
reference=v37_reference()
if not reference:
    raise SystemExit('PULSE_V37_REFERENCE must point to the V37 standalone build from ea1c815')


def load(browser,url,old,errors):
    page=browser.new_page(viewport={'width':960,'height':540},device_scale_factor=1)
    page.on('pageerror',lambda e: errors.append(str(e)))
    origin=datetime(2026,1,1,tzinfo=timezone.utc)
    page.clock.install(time=origin)
    if old:
        page.route(url,lambda route: route.fulfill(content_type='text/html; charset=utf-8',body=reference))
    page.goto(url)
    # The pinned 37.0.0 page predates the end-of-boot signal. Its last
    # asynchronous migration (v28) and live layer (v34) must both be ready.
    original_ready = ('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && '
                      'document.documentElement.dataset.v28Ready==="true" && !PulseApp.busy')
    page.wait_for_function(original_ready if old else READY)
    page.evaluate("PulseApp.showView('settings')")
    page.clock.pause_at(origin+timedelta(hours=1))
    page.add_style_tag(content='*,*::after,*::before{transition:none!important;animation:none!important}')
    page.evaluate("""old=>{
        const a=PulseApp,$=id=>document.getElementById(id);
        Object.assign(a.settings,{hitSound:false,earlyLate:true,holdGauge:true,
            reduceMotion:false,reducedEffects:false,vfxIntensity:1,graphicsQuality:2,
            inputOffset:0,visualOffset:0,showTouch:true,cinematicLighting:false,
            concertDetails:false,hdrLighting:false,adaptiveRendering:false,useVideo:false});
        if(!old)a.settings.hudSkin='v37';
        a.applySettings();
        if(!old&&!a.referenceHud.active)throw Error('Missing reference layout');
        a.showView('game');
        a.mode='play';a.paused=false;
        $('gameTitle').textContent='Orbite';
        $('gameModeLabel').textContent='LIVE';
        $('gameDuration').textContent='00:16';
        $('gameDifficulty').textContent='NORMAL';
        $('pauseButton').blur();
        $('touchControls').hidden=false;
        a.song={...a.song,duration:16,lyrics:[{time:1.55,text:'Lumière sur la scène'},{time:2.5,text:''}]};
        a.gameChart=PulseCore.validateChart({id:'hud-proof',offset:.1,difficulty:'NORMAL',notes:[
            {id:'a',lane:0,time:1,type:'hold',duration:3,x:.2,y:.6},
            {id:'b',lane:1,time:1.5,type:'hold',duration:2,x:.4,y:.4},
            {id:'c',lane:2,time:2,x:.7,y:.55},
            {id:'d',lane:3,time:2.4,x:.4,y:.4},
            {id:'e',lane:4,time:2.8,type:'slide',x:.65,y:.7},
            {id:'f',lane:4,time:3.2,type:'chain',x:.5,y:.7,duration:.3},
            ...Array.from({length:7},(_,i)=>({id:'m'+i,lane:i%4,time:4+i*.25,x:.2+i*.08,y:.4}))
        ]});
        let ts=10000;
        window.captureTake=name=>{
            ts+=1500;
            const e=a.engine=new PulseCore.JudgeEngine(a.gameChart,{noFail:true});
            const time={lead:-.25,hold:1.66,late:2.23,slide:2.98,miss:5.86,concert:2.53}[name];
            for(const [lane,start] of [[0,1.1],[1,1.56],[2,2.117],[3,2.5],[4,2.91]])
                if(start<=time)e.press(lane,start);
            e.update(time);
            a.feedback33.effects.clear();a.bursts=[];
            const hit=e.events.at(-1);
            a.lastJudgment=hit?{...hit,when:ts-84}:null;
            if(hit)a.consumeFeedback33(hit,ts-84);
            a.audio.pausedAt=time;
            const concert=name==='concert';
            document.querySelector('.stage-window').style.visibility=concert?'visible':'hidden';
            if(concert){
                a.stage.quality=2;a.stage.cameraMode='front';a.stage.dance='pose';
                a.stage.autoShowPlan=null;a.stage.events=[];
                a.stage.setStage('arena');a.stage.render(2.2,120,{preview:true});
            }
            a.drawGame(time,ts);a.drawHoldGauges34(ts);
            return {judgment:$('judgment').textContent,score:$('gameScore').textContent,
                combo:$('combo').textContent,life:$('lifeFill').style.width,
                gauges:$('holdMeter34').innerText,results:e.result()};
        };
    }""",old)
    return page


def different(page,a,b):
    if a==b:
        return {'changed':0,'peak':0}
    return page.evaluate("""async frames=>{
        const [p,q]=await Promise.all(frames.map(async raw=>{
            const image=await createImageBitmap(new Blob([Uint8Array.from(atob(raw),c=>c.charCodeAt(0))],
                {type:'image/png'}));
            const ctx=new OffscreenCanvas(image.width,image.height).getContext('2d');
            ctx.drawImage(image,0,0);
            image.close();
            return ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data;
        }));
        let changed=0,peak=0,x0=innerWidth,y0=innerHeight,x1=0,y1=0;
        for(let i=0;i<p.length;i+=4){
            const d=Math.max(...[0,1,2,3].map(j=>Math.abs(p[i+j]-q[i+j])));
            if(d){
                const x=(i/4)%innerWidth,y=Math.floor(i/4/innerWidth);
                changed++;peak=Math.max(peak,d);x0=Math.min(x,x0);x1=Math.max(x,x1);
                y0=Math.min(y,y0);y1=Math.max(y,y1);
            }
        }
        return {changed,peak,area:[x0,y0,x1,y1]};
    }""",[base64.b64encode(frame).decode() for frame in (a,b)])


with serve_build() as url,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=ARGS)
    errors=[]
    pages=[load(browser,url,old,errors) for old in (True,False)]
    rows=[]
    for w,h in VIEWPORTS:
        for page in pages:
            page.set_viewport_size({'width':w,'height':h})
        for name in TAKES:
            data=[page.evaluate('captureTake',name) for page in pages]
            assert data[0]==data[1],(w,h,name,{k:[x[k] for x in data] for k in data[0] if data[0][k]!=data[1][k]})
            a,b=(page.screenshot() for page in pages)
            diff=different(pages[1],a,b)
            row=dict(width=w,height=h,take=name,judgment=data[1]['judgment'],
                     reference=sha256(a).hexdigest(),build=sha256(b).hexdigest(),**diff)
            rows.append(row)
            if diff['changed'] or w==1280 or (w==390 and name=='hold'):
                (out/f'{w}-{name}-main.png').write_bytes(a)
                (out/f'{w}-{name}-build.png').write_bytes(b)
            print(w,h,name,data[1]['judgment'],diff)
    browser.close()
    assert not errors,errors
    (out/'comparison.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
    assert all(r['changed']==0 and r['peak']==0 for r in rows)
    print('PASS',len(rows),'complete frames including the V37 HUD, notes, timing, holds, effects and a live scene')
