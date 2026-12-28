"""ART-05 / PER-01/02. Compare each depth effect on an actual WebGL framebuffer."""
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from scene_http import serve_build


def check(p, url):
    errors=[]
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url)
    boot='window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy'
    p.wait_for_function(boot)
    p.evaluate("PulseApp.showView('settings')")
    p.locator('#concertDetails').uncheck()
    p.wait_for_function('!PulseApp.stage.concertDetails && !document.querySelector("#concertDetails").disabled')
    p.reload()
    p.wait_for_function(boot)
    assert p.evaluate('PulseApp.stage.concertDetails===false')
    p.evaluate("PulseApp.showView('settings')")
    print('PASS Concert detail switch persists independently from lighting')
    result=p.evaluate("""()=>{
        const c=document.createElement('canvas');
        c.style='width:640px;height:360px;position:fixed;left:-2000px';
        document.body.append(c);
        const s=window.probe=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError||'WebGL2 required');
        s.setStage('arena');s.cameraMode='front';s.dance='pose';s.quality=2;s.concertDetails=true;
        const g=s.gl, draw=()=>s.render(2.2,120,{preview:true});
        draw();
        if(s.postError)throw Error(s.postError);
        const diag=s.diagnostics(), shot=s.screenshot();
        const original=s.post.compose.bind(s.post);
        const current=s.post.targets[0].color;
        let params;
        s.post.compose=(...a)=>{params=a;original(...a)};
        draw();
        if(current!==s.post.targets[0].color)throw Error('Target reallocated within one resolution');
        const read=()=>{
            const pixels=new Uint8Array(640*360*4);
            g.readPixels(0,0,640,360,g.RGBA,g.UNSIGNED_BYTE,pixels);
            if(g.getError()||g.getParameter(g.FRAMEBUFFER_BINDING)||g.getParameter(g.CURRENT_PROGRAM)!==s.program
              ||!g.isEnabled(g.BLEND)||!g.isEnabled(g.DEPTH_TEST))throw Error('GL state');
            return pixels;
        };
        const frame=weights=>{original(...params,weights);return read()};
        const base=frame([0,0,0]),counts=[];
        for(const weights of [[1,0,0],[0,1,0],[0,0,1]]){
            const data=frame(weights);let changed=0;
            for(let i=0;i<data.length;i+=4){
                if(data[i+3]!==base[i+3])throw Error('Coverage changed');
                const delta=data[i]+data[i+1]+data[i+2]-base[i]-base[i+1]-base[i+2];
                if(weights[1]?delta<-2:delta>2)changed++;
            }
            counts.push(changed);
        }
        s.post.compose=original;
        const wash=()=>Array.from(g.getUniform(s.program,s.u.Wash));
        const first=wash();s.render(3,120,{preview:true});
        if(first[3]<=0||wash()[0]===first[0])throw Error('Static concert lighting');
        s.reduceMotion=true;draw();
        if(wash()[3]!==0)throw Error('Moving light in calm mode');
        s.reduceMotion=false;
        const all=[...s.post.targets];s.adaptiveRendering=true;s.budget.level=1;draw();
        if(s.post.bytes || all.some(t=>g.isFramebuffer(t.fbo)||g.isTexture(t.color)||(t.depth&&g.isTexture(t.depth))))
            throw Error('Post textures retained');
        s.budget.level=0;s.concertDetails=false;draw();
        const off=s.screenshot();
        s.concertDetails=true;s.reducedEffects=true;draw();
        if(s.diagnostics().details||s.diagnostics().effectBytes)throw Error('Reduced effects');
        s.reducedEffects=false;s.cinematicLighting=false;draw();
        if(s.diagnostics().details||s.diagnostics().effectBytes)throw Error('Classic scene');
        s.cinematicLighting=true;
        const check=g.checkFramebufferStatus;
        g.checkFramebufferStatus=()=>g.FRAMEBUFFER_INCOMPLETE_ATTACHMENT;
        try{draw()}finally{g.checkFramebufferStatus=check}
        if(!s.postError||s.post.bytes||g.getError())throw Error('Framebuffer fallback');
        return {diag,shot,off,counts};
    }""")
    for key in ['shot','off']:
        data=base64.b64decode(result.pop(key).split(',')[1])
        if os.getenv('PULSE_QA_DIR'):
            (Path(os.environ['PULSE_QA_DIR'])/f'post-{key}.png').write_bytes(data)
    assert result['diag']['details'] and all(n>100 for n in result['counts']),result
    print('PASS Bloom, occlusion and floor reflection independently affect RGB', result['counts'])
    print('PASS Wash changes with time, calm light, target reuse, release, state and incomplete framebuffer fallback')
    p.evaluate("(window.loss=probe.gl.getExtension('WEBGL_lose_context')).loseContext()")
    p.wait_for_function("!probe.available")
    p.evaluate("loss.restoreContext()")
    p.wait_for_function("probe.available")
    assert p.evaluate("""()=>{
        probe.render(2.2,120,{preview:true});
        return probe.diagnostics().details && !probe.gl.getError();
    }""")
    assert not errors,errors
    print('PASS Post targets rebuilt after context restoration')


if __name__=='__main__':
    with serve_build() as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        check(browser.new_page(),url)
        browser.close()
