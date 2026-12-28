"""ART-05, MMD-15, PER-01, QA-08. Real WebGL2 and HTTP preference checks.

Optionally pass PULSE_V37_REFERENCE pointing to the untouched V37 index.html
to compare RGBA on this browser, without depending on a second Git checkout.
"""
import base64
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
from scene_http import serve_build, v37_reference

output = os.getenv('PULSE_QA_DIR')

def check(page, url):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    def settings():
        page.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
        page.evaluate("PulseApp.showView('settings')")
    settings()
    switch = page.locator('#cinematicLighting')
    assert switch.is_checked()
    # Both switches write one preference object. Exercise two changes in
    # one browser task so the second click precedes the first IDB commit.
    page.evaluate("""() => {
        document.getElementById('cinematicLighting').click();
        document.getElementById('reduceMotion').click();
    }""")
    page.wait_for_function("""!PulseApp.stage.cinematicLighting && PulseApp.settings.reduceMotion
        && !document.getElementById('cinematicLighting').disabled && !document.getElementById('reduceMotion').disabled""")
    page.reload()
    settings()
    assert not switch.is_checked()
    assert page.evaluate('''async () => {
        const a=PulseApp;
        const saved=await a.store.get('settings','preferences');
        return !a.stage.cinematicLighting && saved.cinematicLighting === false && a.settings.reduceMotion && saved.reduceMotion;
    }''')
    switch.check()
    page.wait_for_function("PulseApp.stage.cinematicLighting && !document.getElementById('cinematicLighting').disabled")
    assert page.evaluate('''async () => {
        const a=PulseApp, put=a.store.put;
        try {
            a.store.put=async(...args)=>{
                if(!args[1].cinematicLighting)throw Error('QA refusal');
                return put.apply(a.store,args);
            };
            const el=document.getElementById('cinematicLighting');
            const motion=document.getElementById('reduceMotion');
            el.click(); motion.click();
            await new Promise((resolve,reject)=>{
                const timer=setTimeout(()=>reject(Error('Pending display preference')),8000);
                function poll(){
                    if(el.disabled||motion.disabled)return setTimeout(poll,10);
                    clearTimeout(timer);resolve();
                }
                poll();
            });
            const saved=await a.store.get('settings','preferences');
            return el.checked && a.stage.cinematicLighting && a.settings.cinematicLighting
                && saved.cinematicLighting && !motion.checked && !saved.reduceMotion;
        } finally { a.store.put=put; }
    }''')
    print('PASS Overlapping lighting and motion changes persist, rejection rolls back only the failed choice')

    # Use the same built code and fixed camera for every capture. The settings
    # page is idle, so the app frame loop cannot move this independent scene.
    page.evaluate('''() => {
        const canvas=document.createElement('canvas');
        canvas.style='width:960px;height:540px;position:fixed;left:-2000px';
        document.body.append(canvas);
        const s=window.probe=new PulseStage.Stage(canvas);
        if (!s.available) throw Error(s.initError || 'WebGL2 unavailable');
        s.cameraMode='front'; s.dance='pose'; s.quality=2;
        window.capture=()=>{
            const gl=s.gl;
            s.render(2.2,120,{preview:true});
            const data=new Uint8Array(960*540*4);
            gl.readPixels(0,0,960,540,gl.RGBA,gl.UNSIGNED_BYTE,data);
            if(gl.getError() || gl.getParameter(gl.FRAMEBUFFER_BINDING) || !gl.getParameter(gl.DEPTH_WRITEMASK))
                throw Error('Invalid GL state after stage pass');
            return data;
        };
    }''')
    cases = page.evaluate('''() => {
        const s=probe,g=s.gl;
        const delta=(a,b)=>a.reduce((n,x,i)=>n+(Math.abs(x-b[i])>2),0);
        const original=capture(), first=s.shadow;
        if(!first || first.size!==1024 || !s.shadowDraws || !g.getUniform(s.program,s.u.Shafts))
            throw Error('High quality lost its shadow or shaft pass');
        if(!capture().every((v,i)=>v===original[i]) || s.shadow!==first)
            throw Error('Unstable replay or unnecessary buffer allocation');
        const walk=n=>[n,...n.children.flatMap(walk)];
        const skin=walk(s.performers).filter(n=>n.material===1);
        for(const n of skin)n.material=0;
        const transmission=delta(original,capture());
        for(const n of skin)n.material=1;
        s.quality=1.5;
        const balanced=capture();
        if(s.shadow.size!==512 || g.isTexture(first.texture) || g.isFramebuffer(first.framebuffer)
            || g.getUniform(s.program,s.u.Shafts)) throw Error('High quality resources retained');
        const target=s.shadow;
        // Hold geometry, camera and AA constant to isolate the cast shadow.
        const allocate=s.shadowTarget;
        s.shadowTarget=()=>null;
        const shadow=delta(balanced,capture());
        s.shadowTarget=allocate;
        s.reducedEffects=true; capture();
        if(s.shadow || s.shadowDraws || g.isTexture(target.texture) || g.getUniform(s.program,s.u.Cinema))
            throw Error('Reduced effects still render advanced lighting');
        s.reducedEffects=false; s.quality=1;capture();
        if(s.shadow || g.getUniform(s.program,s.u.Cinema))throw Error('Economy ignored');
        s.quality=2; s.lights=false;capture();
        if(s.shadow || !s.concertFX.hidden) throw Error('Spotlights ignored off state');
        s.lights=true;
        const status=g.checkFramebufferStatus;
        try{
            g.checkFramebufferStatus=()=>g.FRAMEBUFFER_UNSUPPORTED;
            capture();
            if(s.shadow || !s.shadowUnavailable || !s.available)throw Error('No fallback on incomplete target');
        }finally{g.checkFramebufferStatus=status;}
        s.shadowUnavailable=false;
        return {skinParts:skin.length, transmission, shadow};
    }''')
    assert cases['skinParts'] > 0 and cases['transmission'] > 100 and cases['shadow'] > 500, cases
    print('PASS Skin transmission, depth shadows, resource lifetime and fallback', cases)

    levels = page.evaluate('''() => {
        const s=probe, g=s.gl, b=s.budget, rows=[];
        let now=0;
        s.adaptiveRendering=true;
        const sample=(n,ms)=>{
            for(let i=0;i<n;++i)b.observe(now+=ms,true,true);
            s.render(2.2,120,{preview:true});
            const d=s.diagnostics();
            if(g.getError() || s.canvas.clientWidth!==960 || s.canvas.clientHeight!==540)
                throw Error('Adaptive rendering changed the viewport or failed a pass');
            rows.push([d.level,d.width,d.height,d.shadowSize,!!g.getUniform(s.program,s.u.Shafts)]);
        };
        sample(1,16);
        const large=s.shadow;
        sample(8,50);
        if(g.isTexture(large.texture))throw Error('Large shadow still live');
        const small=s.shadow;
        sample(8,50);
        if(g.isFramebuffer(small.framebuffer)||s.shadowDraws)throw Error('Depth pass still active');
        sample(90,16);
        sample(90,16);
        s.adaptiveRendering=false;
        return rows;
    }''')
    full = [0,960,540,1024,True]
    light = [1,768,432,512,False]
    assert levels == [full, light, [2,576,324,0,False], light, full], levels
    print('PASS 3D resolution, shadow releases, ray suppression, recovery and fixed CSS size')

    def pictures():
        return page.evaluate('''async () => {
            const s=probe, frames={};
            for (const id of ['arena','rooftop','sakura','orbital']) {
                s.setStage(id);
                const bytes=capture();
                const hash=await crypto.subtle.digest('SHA-256',bytes);
                frames[id]={rgba:Array.from(new Uint8Array(hash)),draws:s.drawCalls};
            }
            return frames;
        }''')

    def save(name):
        if output:
            directory = Path(output)
            directory.mkdir(parents=True, exist_ok=True)
            data = page.evaluate("probe.setStage('arena'); capture(); probe.screenshot()")
            (directory / (name + '.png')).write_bytes(base64.b64decode(data.split(',')[1]))

    film = pictures()
    save('cinema')
    page.evaluate('probe.cinematicLighting=false')
    classic = pictures()
    save('classic')
    for stage in classic:
        assert classic[stage]['rgba'] != film[stage]['rgba'], stage
    print('PASS 4 distinct scene renders, draw counts including depth',
          {stage:[classic[stage]['draws'],film[stage]['draws']] for stage in classic})
    reference = v37_reference()
    if reference:
        # Load the repository's original embedded renderer, reusing the same canvas size and clock.
        page.evaluate('''html=>{
            const scripts=new DOMParser().parseFromString(html,'text/html').scripts;
            const source=[...scripts].find(s=>s.textContent.includes('class Stage {')).textContent;
            const script=document.createElement('script');script.textContent=source;document.head.append(script);
            const c=probe.canvas.cloneNode();document.body.append(c);
            const v37=new PulseStage.Stage(c);
            if(!v37.available || v37.drawInstances)throw Error('Reference stage was not loaded');
            v37.dance='pose';v37.cameraMode='front';v37.quality=2;
            window.probe=v37;
            window.capture=()=>{
                const g=v37.gl,data=new Uint8Array(960*540*4);
                v37.render(2.2,120,{preview:true});
                g.readPixels(0,0,960,540,g.RGBA,g.UNSIGNED_BYTE,data);
                if(g.getError())throw Error('Reference WebGL error');
                return data;
            };
        }''',reference)
        assert pictures() == classic, 'Classic scene differs from V37'
        print('PASS Identical V37 RGBA and draw counts at 960×540 in all four classic views')
    assert not errors, errors


if __name__ == "__main__":
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        check(browser.new_page(device_scale_factor=1), url)
        browser.close()
