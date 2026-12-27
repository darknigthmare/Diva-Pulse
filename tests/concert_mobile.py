"""PER-01/02. A coarse pointer and DPR 3 in Chromium are simulated, not hardware."""
import os
from playwright.sync_api import sync_playwright
from scene_http import serve_build


def check(p,url):
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.goto(url)
    p.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
    p.evaluate("PulseApp.showView('settings')")
    report=p.evaluate("""()=>{
        const a=PulseApp,s=a.stage;
        if(!s.touchDisplay||!s.available||devicePixelRatio!==3)throw Error('Missing touch emulation or GL');
        const c=document.createElement('canvas');
        c.style='width:390px;height:844px;position:fixed;left:-2000px';
        document.body.append(c);
        const r=new PulseStage.Stage(c);
        r.touchDisplay=s.touchDisplay;r.concertDetails=true;r.adaptiveRendering=true;r.quality=2;
        const rows=[];
        for(const level of [0,1,2]){
            r.budget.level=level;r.render(2.2,120,{preview:true});
            const d=r.diagnostics();
            if(r.gl.getError()||c.clientWidth!==390||c.clientHeight!==844)throw Error('Mobile rendering');
            rows.push([level,d.width,d.height,d.shadowSize,d.details,d.effectBytes]);
        }
        r.gl.getExtension('WEBGL_lose_context').loseContext();
        c.remove();
        return rows;
    }""")
    assert [r[3] for r in report]==[512,256,0],report
    for i,(_,w,h,_,details,size) in enumerate(report):
        assert w*h<=[1280*720,768*432,512*288][i] and details==(i==0)
        assert abs(w/h-390/844)<.003
    assert report[0][-1]>report[1][-1]>report[2][-1]==0
    print('PASS Touch resolution limits, shadow and post texture releases',report)
    # Isolate scheduling from the time to rasterize a frame on the CI machine.
    # Run the actual frame loop, audio position, engine and HUD with an observed
    # 3D draw callback and no recursive scheduling during the observation.
    live=p.evaluate("""async()=>{
        const a=PulseApp;
        a.settings.hitSound=false;a.applySettings();
        await a.startGame('practice',{from:0,to:10,rate:1,loop:false,countClicks:false});
        a.audio.pause();
        // Simulate a healthy opening independently of the host's GPU speed.
        const b=a.stage.budget;
        b.reset();
        const original=window.requestAnimationFrame, render=a.stage.render, hud=a.drawLiveHud;
        const stamp=performance.now(),gate=a.stage.frameGate;
        let draws=0,frames=0;
        try{
            window.requestAnimationFrame=()=>0;
            a.stage.render=()=>draws++;
            a.drawLiveHud=function(ts){frames++;return hud.call(a,ts)};
            a.lastStageFrame=stamp;
            a.gameChart=PulseCore.validateChart({id:'mobile',title:'Mobile',notes:[
              {id:'1',time:.25,lane:0},{id:'2',time:.75,lane:1},{id:'3',time:4,lane:2}]});
            a.engine=new PulseCore.JudgeEngine(a.gameChart);
            for(let i=1;i<=60;i++){
                a.audio.pausedAt=i/60;
                if(i===15||i===45){a.pressSource('check',i===15?0:1);a.releaseSource('check');}
                a.frame(stamp+i*1000/60);
            }
            const first=[draws,frames,a.engine.score,document.getElementById('gameScore').textContent,!!a.frameError];
            // Simulate an unsignalled previous GPU frame. There must be no blocking
            // wait or accumulated scene submissions. Input and HUD keep running.
            const fake={TIMEOUT_EXPIRED:1,clientWaitSync(sync,flags,ms){
                if(ms)throw Error('Blocking on the GPU');return 1
            },deleteSync(){}};
            const limit=a.stage.frameGate=new PulseResources.FrameGate(fake);
            limit.token={};limit.time=stamp+1000;
            a.gameChart=PulseCore.validateChart({id:'stalled',title:'Stalled GPU',notes:[
              {id:'1',time:1.25,lane:0},{id:'2',time:1.75,lane:1},{id:'3',time:4,lane:2}]});
            a.engine=new PulseCore.JudgeEngine(a.gameChart);
            for(let i=61;i<=119;i++){
                a.audio.pausedAt=i/60;
                if(i===75||i===105){a.pressSource('check',i===75?0:1);a.releaseSource('check');}
                a.frame(stamp+i*1000/60);
            }
            if(draws!==30||frames!==119||a.engine.score!==2000||limit.skipped<56||a.frameError)
                throw Error('Stalled GPU blocked game '+[draws,frames,a.engine.score,limit.skipped]);
            // Separately simulate presentation stalls on three distinct
            // submitted frames. A frozen 3D layer still serves every note.
            limit.clear();
            b.reset();
            const oldFrame=a.stage.frame;
            a.stage.render=()=>{draws++;a.stage.frame++};
            const start=stamp+2500;
            a.gameChart=PulseCore.validateChart({id:'recovery',title:'Recovery',notes:[
              {id:'1',time:4,lane:0},{id:'2',time:4.5,lane:1},{id:'3',time:7,lane:2}]});
            a.engine=new PulseCore.JudgeEngine(a.gameChart);
            for(const step of [0,1400,2700,3900]){
                a.audio.pausedAt=step/1000;
                a.frame(start+step);
            }
            const held=draws;
            for(let i=1;i<=60;i++){
                a.audio.pausedAt=3.9+i/60;
                if(i===6||i===36){a.pressSource('check',i===6?0:1);a.releaseSource('check');}
                a.frame(start+3900+i*1000/60);
            }
            if(held!==33||draws!==held||!b.hold||frames!==183||a.engine.score!==2000||
               document.getElementById('gameScore').textContent!=='00002000'||a.frameError)
                throw Error('Slow presentation blocked game '+JSON.stringify([held,draws,b.hold,frames,a.engine.score]));
            a.stage.frame=oldFrame;
            return first;
        }finally{
            window.requestAnimationFrame=original;
            a.stage.frameGate=gate;a.stage.render=render;a.drawLiveHud=hud;
            a.pause();
        }
    }""")
    assert live==[30,60,2000,'00002000',False],live
    assert not errors,errors
    print('PASS 60 HUD updates, 30 scene requests and two judged notes at simulated 60 Hz')
    print('PASS Stalled GPU skips only the 3D layer, 59 more HUD frames and two judgments')
    print('PASS Three simulated stalls on distinct submissions keep the next 60 HUD callbacks and two COOL notes')


if __name__=='__main__':
    with serve_build() as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'])
        check(browser.new_page(viewport={'width':320,'height':568},has_touch=True,is_mobile=True,device_scale_factor=3),url)
        browser.close()
