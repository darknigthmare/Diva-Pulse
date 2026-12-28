"""ART-05. Film curves, manual MMD lighting, downgrade, planted feet and context loss."""
from project_http import project, ROOT, check


with project(820,600) as p:
    p.set_default_timeout(120_000)
    p.evaluate("""async()=>{
        await PulseApp.showView('settings');
        const c=document.createElement('canvas');
        c.style='width:480px;height:270px;position:fixed;left:-2000px';
        document.body.append(c);
        const s=window.s=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError||'3D');
        const gl=window.g=s.gl;
        Object.assign(s,{quality:2,concertDetails:true,cinematicLighting:true,
            lights:true,adaptiveRendering:false,venue:{look:'aurore',seed:49},
            dance:'step',cameraMode:'auto'});
        s.setStage('arena');
        s.setCast(['solea','onde','corail']);
        window.draw=(beat=5.75)=>{
            s.render(beat/2,120,{preview:true,beat});
            const e=g.getError();
            if(e||s.postError)throw Error(s.postError||e);
            return s.diagnostics();
        };
    }""")
    check('One HDR panorama and the same view at the same beat after a seek',p.evaluate("""()=>{
        const a=draw(),png=s.screenshot();
        if(!a.hdr||!a.horizon||a.horizonError||a.direction.lightTrack)return false;
        draw(23);
        if(s.screenshot()===png)return false;
        draw();
        return png===s.screenshot()&&g.getParameter(g.CURRENT_PROGRAM)===s.program&&
            g.getParameter(g.DEPTH_WRITEMASK);
    }"""))
    check('The camera does not cut on a tier change or when the panorama is dropped',p.evaluate("""()=>{
        const eye=s.eye.slice(),saved=s.horizon;
        s.adaptiveRendering=true;
        for(const level of [1,2,1,0]){
            s.budget.level=level;
            const d=draw();
            if(d.horizon!==(level===0)||s.horizon!==saved||d.direction.id!=='aurore'||
                    s.eye.some((v,i)=>Math.abs(v-eye[i])>1e-8))return false;
        }
        s.adaptiveRendering=false;
        return true;
    }"""))
    check('The horizon program is reused, then released when the effects are turned off',p.evaluate("""()=>{
        const program=s.horizon;
        const old=g.deleteProgram;
        let freed=0;
        g.deleteProgram=function(...args){freed++;return old.apply(this,args)};
        try {
            for(const look of ['lagune','aurore','braise']){
                s.venue={look,seed:49};s.setStage('arena');
                if(!draw().horizon||s.horizon!==program)return false;
            }
            s.cinematicLighting=false;
            const d=draw();
            return !s.horizon&&!d.horizon&&!d.direction&&freed===1;
        } finally {g.deleteProgram=old;s.cinematicLighting=true;}
    }"""))
    check('Contact stays above the deck, including the smaller trio and both automata feet',p.evaluate("""()=>{
        s.quality=1.5;
        let minimum=Infinity;
        for(const cast of [['solea'],['solea','onde','corail'],['ambra','prisme','silex']]){
            s.setCast(cast);
            for(const beat of [0,.5,1.25,1.75]){
                draw(beat);
                for(const r of s.rigs){
                    const ys=r.parts.legs.map(h=>{
                        const m=h.knee.shoe.world;
                        if(Math.max(Math.abs(m[1]),Math.abs(m[9]))>1e-5)throw Error('Foot angle');
                        return m[13]-.5*m[5];
                    });
                    minimum=Math.min(minimum,...ys);
                    if(Math.min(...ys)>.0402)return false;
                }
            }
        }
        return minimum>=.04;
    }"""))
    check('A missing optional GPU program preserves the 3D stage and reports the cause',p.evaluate("""()=>{
        s.lights=false;draw();s.lights=true;
        const create=PulseHorizon.create;
        try{
            PulseHorizon.create=()=>{throw Error('vertex test')};
            const d=draw();
            return s.available&&!d.horizon&&d.horizonError==='vertex test'&&s.drawCalls>50;
        }finally{PulseHorizon.create=create;}
    }"""))
    p.evaluate("""()=>{
        window.loss=g.getExtension('WEBGL_lose_context');
        s.onRestored=()=>window.restored=true;
        loss.loseContext();
    }""")
    p.wait_for_function('!s.available')
    p.evaluate('loss.restoreContext()')
    p.wait_for_function('window.restored')
    check('The driver restores the selected panorama after an actual context loss',p.evaluate("""()=>{
        const d=draw();
        return d.horizon&&!d.horizonError&&d.direction.id==='braise';
    }"""))
    p.set_input_files('#mmdZipInput',str(ROOT/'examples/orbite/Orbite.zip'))
    p.locator('#miCommit').click()
    p.wait_for_function('!PulseApp.busy&&PulseApp.stage.director?.models?.length===2')
    check('The PMM camera and authored lighting take precedence in all three venues',p.evaluate("""()=>{
        const t=PulseApp.stage,gl=t.gl,config=t.director.config;
        Object.assign(t,{cameraMode:'tour',concertDetails:true,cinematicLighting:true,
            quality:1.5,adaptiveRendering:false,lights:true});
        t.directorPreview=1.75;
        const previous=config.lightTrack;
        config.lightTrack=[{time:0,color:[.18,.53,.74],intensity:.84,direction:[.2,-1,.3]}];
        try{
            for(const look of ['lagune','braise','aurore']){
                t.venue={look,seed:218};t.setStage('arena');
                t.render(1.75,120,{preview:true});
                const light=gl.getUniform(t.program,t.u.LightColor);
                const key=t.director.activeCamera,track=t.director.activeLight;
                const d=t.diagnostics();
                if(!key||!track||!d.horizon||!d.direction.lightTrack||d.direction.fill||
                    !t.eye.every((v,i)=>v===key.eye[i])||!t.target.every((v,i)=>v===key.target[i])||
                    !light.every((v,i)=>Math.abs(v-track.color[i])<1e-5)||
                    Math.abs(gl.getUniform(t.program,t.u.LightIntensity)-.84)>1e-5||
                    gl.getUniform(t.program,t.u.Wash)[3]!==0||gl.getError())return false;
            }
            return true;
        }finally{
            config.lightTrack=previous;
            delete t.directorPreview;
        }
    }"""))
