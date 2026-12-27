"""ANI-06, ANI-08, ANI-09, ANI-10. HTTP, saved protection choices and WebGL pose sampling."""
import os
from playwright.sync_api import sync_playwright
from scene_http import serve_build


def check(page, url):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)
    boot = 'window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy'
    page.wait_for_function(boot)
    page.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        a.settings.autoShowImport=false;
        delete a.song.scene.autoShow;
        Object.assign(a.song.scene,{stage:'sakura',camera:'close',dance:'wave',lights:false,spacing:1.3});
        window.originalCharts=JSON.stringify(a.song.charts);
        a.openAutoShow();
    }""")
    assert page.locator('#modal [id^="asLock-"]:checked').count() == 5
    page.locator('#asApply').click()
    page.wait_for_function('!PulseApp.busy && !document.getElementById("modal").open')
    assert page.evaluate("""async()=>{
        const a=PulseApp,s=(await a.store.get('songs',a.song.id)).scene;
        return s.camera==='close' && PulseAutoShow.TRACKS.every(k=>s.autoShow.locks[k] && s.autoShow.overrides[k]);
    }""")
    page.evaluate("PulseApp.openAutoShow()")
    page.locator('#asLock-camera').uncheck()
    page.locator('#asApply').click()
    page.wait_for_function('!PulseApp.busy && !document.getElementById("modal").open')
    assert page.evaluate("""async()=>{
        const a=PulseApp,s=(await a.store.get('songs',a.song.id)).scene;
        return s.camera==='close' && PulseAutoShow.TRACKS.every(k=>s.autoShow.overrides[k]===(k!=='camera'))
            && JSON.stringify(a.song.charts)===originalCharts;
    }""")
    print('PASS First-generation manual protection, explicit camera unlock and unmodified charts on HTTP')

    values = page.evaluate("""()=>{
        const c=document.createElement('canvas');
        c.style='width:480px;height:270px;position:fixed;left:-2000px';
        document.body.append(c);
        const s=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError||'WebGL2 required');
        s.autoShowPlan=PulseAutoShow.generate({id:'expressions',duration:16,bpm:120,charts:[],scene:{cast:['one']}});
        s.cameraMode='close';
        s.autoShowPlan.overrides.camera=true;
        const {eyes,mouth}=s.rigs[0].parts;
        const frame=t=>{
            s.render(t,120,{preview:true});
            const data=new Uint8Array(480*270*4),gl=s.gl;
            gl.readPixels(0,0,480,270,gl.RGBA,gl.UNSIGNED_BYTE,data);
            if(gl.getError())throw Error('WebGL error in facial pass');
            return {lid:eyes[0].white.s[1],open:mouth.s[1],data};
        };
        const before=frame(1.7);
        frame(11.6);
        const after=frame(1.7);
        s.faceTrack=PulseFace.validate({mode:'off',duration:16});
        const neutral=frame(1.7);
        s.faceTrack=PulseFace.validate({mode:'manual',duration:16,keys:[{time:1,open:.8},{time:2,open:.8}]});
        const manual=frame(1.7);
        s.faceTrack=null;
        s.reduceMotion=true;
        const calm=frame(1.7);
        return {closed:before.lid,neutral:neutral.lid,calm:calm.lid,manual:manual.open,
            seek:before.data.every((x,i)=>x===after.data[i]),
            blinkDrawn:before.data.some((x,i)=>x!==neutral.data[i]),
            mouthDrawn:manual.data.some((x,i)=>x!==neutral.data[i])};
    }""")
    assert values['closed'] < .005 and values['neutral'] == values['calm'] == .135, values
    assert values['manual'] > .07 and all(values[k] for k in ('seek', 'blinkDrawn', 'mouthDrawn')), values
    assert not errors, errors
    print('PASS Built-in blink and authored mouth affect pixels, seek is exact, motion reduction keeps eyes open')


if __name__ == '__main__':
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        check(browser.new_page(device_scale_factor=1), url)
        browser.close()
