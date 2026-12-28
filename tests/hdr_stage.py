"""ART-05 / PER-02. Read the actual half-float FBO before tone mapping, including fallbacks."""
import base64
import json
from project_http import project, check, OUT, READY

with project(880,620) as p:
    p.evaluate("PulseApp.showView('settings')")
    p.locator('#concertOptics summary').click()
    for name in ['hdrLighting','ambientOcclusion','deckReflections','contactShadows']:
        p.locator('#'+name).uncheck()
        p.wait_for_function('id=>!document.getElementById(id).disabled && !PulseApp.stage[id]',arg=name)
    p.locator('#haloIntensity').fill('1.45')
    p.wait_for_function("!haloIntensity.disabled && PulseApp.stage.haloIntensity===1.45")
    p.reload()
    p.wait_for_function(READY)
    p.evaluate("PulseApp.showView('settings')")
    check('Optics stored separately from concert, lighting and motion',
        p.evaluate("""()=>{const s=PulseApp.stage;return s.haloIntensity===1.45&&
        !s.hdrLighting&&!s.ambientOcclusion&&!s.contactShadows&&!s.deckReflections&&
        s.cinematicLighting&&s.concertDetails&&haloAmount.textContent==='145 %'}"""))
    result=p.evaluate("""()=>{
        const c=document.createElement('canvas');
        c.style='width:640px;height:360px;position:fixed;left:-2000px';
        document.body.append(c);
        const s=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError||'WebGL2 required');
        s.setStage('arena');s.cameraMode='front';s.dance='pose';s.quality=2;s.concertDetails=true;
        const g=s.gl, draw=()=>{
            s.render(2.2,120,{preview:true});
            if(s.postError||g.getError())throw Error(s.postError||'WebGL failure');
            return s.diagnostics();
        };
        const full=draw(),post=s.post;
        if(!full.hdr)throw Error('Missing float rendering: '+full.hdrFallback);
        const shot=s.screenshot();
        let args;
        const compose=post.compose.bind(post);
        post.compose=(...a)=>{args=a;compose(...a)};
        draw();
        const t=post.targets[0],{w,h}=t;
        const pixels=new Float32Array(w*h*4);
        g.bindFramebuffer(g.FRAMEBUFFER,t.fbo);
        g.readPixels(0,0,w,h,g.RGBA,g.FLOAT,pixels);
        g.bindFramebuffer(g.FRAMEBUFFER,null);
        if(g.getError())throw Error('Cannot read HDR');
        let peak=0,above=0;
        for(let i=0;i<pixels.length;i+=4){
            const value=Math.max(pixels[i],pixels[i+1],pixels[i+2]);
            if(!Number.isFinite(value))throw Error('Non finite HDR');
            peak=Math.max(peak,value);
            if(value>1)above++;
        }
        const frame=(contacts,dir)=>{
            s.contactShadows=contacts;s.vmdDirection=dir;compose(...args,[0,0,0]);
            const data=new Uint8Array(w*h*4);
            g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,data);return data;
        };
        const off=frame(false),left=frame(true,[-.8,.6,0]),right=frame(true,[.8,.6,0]);
        s.contactGain=1.25;
        const strong=frame(true,[-.8,.6,0]),stillOff=frame(false);
        s.contactGain=1;
        let changed=0,alternate=0,enhanced=0;
        for(let i=0;i<off.length;i+=4){
            if(off[i+3]!==left[i+3]||off[i+3]!==right[i+3])throw Error('Contact coverage');
            let a=0,b=0;
            for(let k=i;k<i+3;k++){
                if(left[k]>off[k]||right[k]>off[k])throw Error('Brighter contact');
                if(stillOff[k]!==off[k]||strong[k]>left[k])throw Error('Shadow override ignored settings');
                if(strong[k]<left[k])enhanced++;
                a+=off[k]-left[k]; b+=Math.abs(left[k]-right[k]);
            }
            if(a)changed++;
            if(b)alternate++;
        }
        post.compose=compose;
        s.haloIntensity=0;s.ambientOcclusion=false;s.deckReflections=false;
        const direct=draw();
        if(s.postWeights.some(Boolean))throw Error('Optics disabled');
        s.haloIntensity=1;s.ambientOcclusion=true;s.deckReflections=true;
        s.adaptiveRendering=true;s.touchDisplay=true;s.budget.level=0;
        const compact=draw();
        s.touchDisplay=false;s.adaptiveRendering=false;
        s.hdrLighting=false;
        const disabled=draw();
        s.hdrLighting=true;post.supported=false;
        const missing=draw();
        post.supported=true;
        s.hdrLighting=false;draw();
        const status=g.checkFramebufferStatus;
        let calls=0,rejected;
        g.checkFramebufferStatus=function(...a){
            if(++calls===1){
                rejected=this.getParameter(this.FRAMEBUFFER_BINDING);
                return this.FRAMEBUFFER_UNSUPPORTED;
            }
            return status.call(this,...a);
        };
        const failed=(()=>{
            try{
                s.hdrLighting=true;
                const f=draw(),fb=post.targets[0].fbo;
                draw();
                if(g.isFramebuffer(rejected)||fb!==post.targets[0].fbo||calls!==4)throw Error('FBO leak or retry loop');
                return f;
            }finally{g.checkFramebufferStatus=status}
        })();
        // 1440 × 810 fits the 14 MiB compact budget only in 8-bit.
        post.resize(1440,810,{hdr:true,compact:true});
        const capped=post.fallback,bytes=post.bytes;
        post.release();
        return {shot,peak,above,full,changed,alternate,enhanced,direct,compact,disabled,missing,failed,capped,bytes};
    }""")
    (OUT/'hdr-arena.png').write_bytes(base64.b64decode(result.pop('shot').split(',')[1]))
    (OUT/'hdr.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    check(f"Scene peak {result['peak']:.2f} with {result['above']} pixels over white",result['above']>100)
    check(f"Directional contact darkens {result['changed']} pixels, {result['alternate']} change with direction",
          result['changed']>100 and result['alternate']>100)
    check('MME Shadow increases directional contact separately from occlusion and respects off',
          result['enhanced']>100)
    for name,broad,passes in [('full',True,7),('compact',False,4),('direct',True,1)]:
        d=result[name]
        w,h=d['width'],d['height']
        expected=w*h*12+16*((w+3)//4)*((h+3)//4)+(16*((w+7)//8)*((h+7)//8) if broad else 0)
        check(f'{name} {passes} passes, {expected} bytes',d['hdr'] and d['postPasses']==passes and d['postBytes']==expected)
    for name,reason in [('disabled',''),('missing','format flottant indisponible'),('failed','cible 16 bits refusée')]:
        f=result[name]
        check('8-bit fallback '+name,f['details'] and not f['hdr'] and f['hdrFallback']==reason and f['postPasses']==4)
    check('Compact budget enforced',result['capped']=='budget mémoire' and result['bytes']<=14*1048576)
