"""HTTP / Chromium HUD regression, with a controlled musical clock and simulated viewports."""
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from scene_http import serve_build, v37_reference

screens = os.getenv('PULSE_QA_DIR')

def two_holds(page, url):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    origin = datetime(2026, 1, 1, tzinfo=timezone.utc)
    page.clock.install(time=origin)
    page.goto(url)
    page.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
    page.evaluate('''async()=>{
        const a=PulseApp;
        Object.assign(a.settings,{earlyLate:true,holdGauge:true,showTouch:true,hitSound:false,
            inputOffset:0,vfxIntensity:0,reducedEffects:true,judgmentProfile:'precision'});
        a.applySettings();
        await a.startGame('practice',{from:0,to:10,rate:1,loop:false,countClicks:false});
        a.audio.pause();a.audio.pausedAt=0;
    }''')
    # Capture the same short-lived judgment on each viewport without extending its lifetime.
    page.clock.pause_at(origin + timedelta(hours=1))
    page.evaluate('''()=>{
        const a=PulseApp;
        a.gameChart=PulseCore.validateChart({id:'hud',title:'HUD',offset:0.1,notes:[
            {id:'a',lane:0,time:1,type:'hold',duration:3,x:.2,y:.6},
            {id:'b',lane:1,time:1.5,type:'hold',duration:2,x:.4,y:.4},
            {id:'c',lane:2,time:2,x:.7,y:.55},
            {id:'d',lane:3,time:2.4,x:.4,y:.4},
            {id:'e',lane:4,time:2.8,type:'slide',x:.65,y:.7}
        ]});
        a.engine=new PulseCore.JudgeEngine(a.gameChart,{judgmentProfile:'precision'});
        a.engine.press(0,1.1);a.engine.press(1,1.56);a.audio.pausedAt=1.8;
    }''')
    page.clock.run_for(96)
    assert not errors, errors
    # Compare the data the player sees. The placement and timing bar are new.
    values = page.evaluate('''() => {
        const get=id=>document.getElementById(id);
        return {
            score:get('gameScore').textContent, accuracy:get('gameAccuracy').textContent,
            life:get('lifeFill').style.width, combo:get('combo').firstChild.textContent,
            judgment:get('judgment').textContent.split(' · ')[0], clock:get('gameClock').textContent,
            holds:[...document.querySelectorAll('.hold-cell34:not([hidden])')].map(e=>e.textContent),
        };
    }''')
    return values, errors


def check(page, url, expected):
    actual, errors = two_holds(page, url)
    if expected is not None:
        assert actual == expected, (actual, expected)
        print('PASS V37 HUD values at 1.8 s', actual)
    assert page.locator('#gameAccuracy').inner_text() == '87.50%'
    assert page.locator('#combo').inner_text() == '2'
    assert page.locator('#judgment').inner_text() == 'FINE'
    assert page.locator('#timingValue').inner_text() == 'AVANCE · 40 ms'
    assert page.locator('#holdMeter34 .hold-cell34:visible').count() == 2
    assert page.evaluate('''()=>{
        const style=getComputedStyle(document.getElementById('timingFeedback'));
        return Math.abs(parseFloat(style.getPropertyValue('--marker'))-30)<.001 &&
            parseFloat(style.getPropertyValue('--target'))===25;
    }''')
    print('PASS Offset, precision profile, simultaneous holds, score accuracy and combo')
    snapshot = page.evaluate('JSON.stringify([PulseApp.engine.result(),PulseApp.gameChart,PulseApp.replayInputs])')
    for width,height in ((1280,720),(390,844),(800,520),(320,568),(568,320),(2560,1080)):
        page.set_viewport_size({'width':width,'height':height})
        page.clock.run_for(16)
        issues = page.evaluate('''()=>{
            const nodes=[...document.querySelectorAll(
                '#gameModeLabel,#gameTitle,#gameDifficulty,#gameScore,#gameAccuracy,.hud-life,#pauseButton,'+
                '#comboBox,#practiceProgress,#hitReadout,.hold-cell34:not([hidden]),#touchControls button,.game-bottom')];
            const issues=[];
            for(const [i,n] of nodes.entries()){
                const r=n.getBoundingClientRect();
                if(!r.width||!r.height||r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1)
                    issues.push('bounds: '+(n.id||n.className));
                for(const m of nodes.slice(0,i)){
                    const q=m.getBoundingClientRect();
                    if(r.left<q.right&&r.right>q.left&&r.top<q.bottom&&r.bottom>q.top)
                        issues.push((n.id||n.className)+' / '+(m.id||m.className));
                }
            }
            return issues;
        }''')
        if screens:
            page.screenshot(path=str(Path(screens)/f'hud-{width}x{height}.png'))
        assert not issues,(width,height,issues)
        print(f'PASS {width}x{height} · no overlap or clipping')
    assert page.evaluate('JSON.stringify([PulseApp.engine.result(),PulseApp.gameChart,PulseApp.replayInputs])') == snapshot
    page.set_viewport_size({'width':390,'height':844})
    page.evaluate('PulseApp.engine.press(2,2.117); PulseApp.audio.pausedAt=2.117')
    page.clock.run_for(32)
    assert page.locator('#timingValue').inner_text() == 'RETARD · 17 ms'
    hold = page.locator('#holdMeter34').bounding_box()
    page.clock.fast_forward(525)
    assert page.locator('#hitReadout').is_hidden()
    assert page.locator('#holdMeter34').bounding_box() == hold
    page.evaluate('PulseApp.settings.earlyLate=false;PulseApp.engine.press(3,2.5);PulseApp.audio.pausedAt=2.5')
    page.clock.run_for(32)
    assert page.locator('#timingFeedback').is_hidden() and page.locator('#judgment').inner_text() == 'COOL'
    page.evaluate('PulseApp.settings.earlyLate=true;PulseApp.audio.pausedAt=3.1')
    page.clock.run_for(32)
    assert page.locator('#timingFeedback').is_hidden() and page.locator('#judgment').inner_text() == 'MISS'
    assert page.locator('#comboBox').is_hidden()
    page.evaluate('''()=>{
        const a=PulseApp;
        a.gameChart=PulseCore.validateChart({id:'danger',title:'Danger',notes:
            Array.from({length:6},(_,i)=>({id:String(i),time:1+i*.25,lane:i%4,type:'tap'}))});
        a.engine=new PulseCore.JudgeEngine(a.gameChart);a.audio.pausedAt=3;
    }''')
    page.clock.run_for(32)
    assert page.locator('#lifeLabel').inner_text() == 'VIE !'
    assert page.locator('.life-track').get_attribute('aria-valuenow') == '43'
    assert page.locator('#lifeValue').inner_text() == '17%'
    page.evaluate("PulseApp.engine=null;PulseApp.mode='pv';PulseApp.lastJudgment=null")
    page.clock.run_for(32)
    assert page.locator('#gameStats').is_hidden() and page.locator('#hitReadout').is_hidden()
    assert not errors,errors
    print('PASS Read-only display, late hit, timeout, hidden timing, MISS, broken combo, low life and PV')


if __name__ == "__main__":
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
                  '--autoplay-policy=no-user-gesture-required'])
        reference = v37_reference()
        expected = None
        if reference:
            baseline = browser.new_page(reduced_motion='reduce')
            baseline.route(url, lambda route: route.fulfill(content_type='text/html; charset=utf-8', body=reference))
            expected, _ = two_holds(baseline, url)
            if screens:
                baseline.screenshot(path=str(Path(screens)/'v37-hud-1280x720.png'))
            baseline.close()
        check(browser.new_page(reduced_motion='reduce'), url, expected)
        browser.close()
