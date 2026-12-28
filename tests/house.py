"""ART-02, ART-04, ART-05. Venue persistence, real draws, reaction isolation and framing."""
import base64
import json
from project_http import project, check, OUT, READY

with project(1120,742) as p:
    p.evaluate("PulseApp.showView('wardrobe')")
    if not p.locator('#venuePanel').evaluate('d=>d.open'):
        p.locator('#venuePanel summary').click()
    p.locator('#venueLook').select_option('braise')
    p.locator('#venueCrowd').select_option('small')
    p.locator('#venueSeed').fill('151')
    p.locator('#venueNext').click()
    p.locator('#venueSave').click()
    p.wait_for_function('!PulseApp.busy && PulseApp.stage.venue?.seed===152')
    p.evaluate("PulseApp.showView('settings')")
    expected={'look':'braise','crowd':'small','seed':152,'props':True}
    check('Song export includes the venue settings', expected==p.evaluate("""async()=>{
        const a=PulseApp,r=await PulseBundle.unpack(await a.exportBundle(a.song));
        return r.raw.songs[0].scene.venue;
    }"""))
    p.reload()
    p.wait_for_function(READY)
    p.evaluate("PulseApp.showView('wardrobe')")
    check('Reload restores the controls and the selected look',
          p.evaluate('PulseApp.stage.venue')==expected and p.locator('#venueSeed').input_value()=='152')
    p.evaluate("PulseApp.showView('settings')")
    data=p.evaluate("""()=>{
        const c=document.createElement('canvas');
        c.style='width:640px;height:360px;position:fixed;left:-2000px';
        document.body.append(c);
        const s=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError||'WebGL2 required');
        s.dance='pose';s.quality=1.5;s.concertDetails=true;
        const g=s.gl,log=Object.freeze([{rating:'COOL',time:5.86},{rating:'FINE',time:5.92}]);
        const draw=(options={})=>{
            s.render(6,120,{preview:true,...options});
            const e=g.getError();
            if(e)throw Error('WebGL '+e);
            return s.diagnostics().audience;
        };
        const frame=()=>{
            const img=new Uint8Array(c.width*c.height*4);
            g.readPixels(0,0,c.width,c.height,g.RGBA,g.UNSIGNED_BYTE,img);
            return img;
        };
        const diff=(a,b)=>{
            let count=0;
            for(let i=0;i<a.length;i+=4){
                if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])count++;
            }
            return count;
        };
        const shots={},stats=[];
        let last,contrast=Infinity;
        for(const look of ['lagune','braise','aurore']){
            s.venue={look,seed:37};s.setStage('arena');
            for(const camera of ['front','high','close','orbit','wide']){
                s.cameraMode=camera;
                const d=draw(),n=s.house.guests.filter(g=>!g.body.hidden);
                if(n.length!==d.guests||s.classicAudience.some(a=>!a.hidden))throw Error('Duplicate audience');
                const actors=s.rigs.map(r=>[r.world[12],r.world[13]+1.24,r.world[14]]);
                for(const {o} of [...n,...s.house.props.filter(v=>!v.base.hidden)]){
                    if(!PulseHouse.visible(o,s.eye,actors))throw Error('Camera obstruction');
                }
                stats.push({look,camera,...d,instances:s.instanceCount,batches:s.instanceDraws});
                if(camera==='wide'){
                    shots[look]=s.screenshot();
                    const current=frame();
                    if(last)contrast=Math.min(contrast,diff(current,last));
                    last=current;
                }
            }
        }
        const baseline=draw(),a=frame(),active=draw({audienceLog:log,combo:32}),b=frame();
        if(baseline.cheer!==0||active.cheer<=0||active.glow<=baseline.glow)throw Error('Missing reaction');
        const impact=diff(a,b);
        const g1=s.house.guests.find(v=>!v.body.hidden),matrix=Array.from(g1.arms[0].cuff.world);
        const before=g1.arms[0].cuff.glow;
        draw({beat:12.5,audienceLog:log,combo:32});
        const motion=g1.arms[0].cuff.world.some((v,i)=>Math.abs(v-matrix[i])>.001);
        if(!motion||g1.arms[0].cuff.glow>=before)throw Error('Wrist motion must follow the supplied chart beat');
        draw({audienceLog:log,combo:32});
        const rewind=diff(b,frame());
        s.reduceMotion=true;
        const calm=draw(),paused=frame();
        draw({audienceLog:log,combo:32});
        const calmDiff=diff(paused,frame());
        // The actors still breathe and move. Compare only the visible scenery across beats.
        function decor(n){
            if(n.hidden)return [];
            return [n.world,n.color,n.glow,...n.children.map(decor)];
        }
        const fixed=JSON.stringify(decor(s.environment));
        draw({beat:17.2,audienceLog:log,combo:32});
        if(JSON.stringify(decor(s.environment))!==fixed)throw Error('Motion in calm set');
        s.reduceMotion=false;s.adaptiveRendering=true;
        s.budget.level=1;const reduced=draw();
        s.budget.level=2;
        if(draw()||s.classicAudience.some(n=>n.hidden))throw Error('Performance tier');
        s.budget.level=0;s.adaptiveRendering=false;
        s.cinematicLighting=false;
        if(draw())throw Error('Classic compatibility');
        const legacy=frame();
        s.setStage('arena');draw();
        const restored=diff(legacy,frame());
        s.cinematicLighting=true;s.lights=false;
        if(draw()||!s.concertFX.hidden)throw Error('Lights off');
        s.lights=true;s.venue={crowd:'off',props:false};s.setStage('arena');
        const empty=draw();
        return {stats,contrast,shots,impact,rewind,calm,calmDiff,baseline,reduced,restored,empty};
    }""")
    for name,png in data.pop('shots').items():
        (OUT/f'venue-{name}.png').write_bytes(base64.b64decode(png.split(',')[1]))
    (OUT/'venue.json').write_text(json.dumps(data,indent=2))
    check('Three distinct looks with five angles each, camera clearance and bounded instanced batches',
          len(data['stats'])==15 and data['contrast']>30000 and all(d['batches']<=7 for d in data['stats']))
    check('Camera frustum removes off-screen guests',
          max(d['guests'] for d in data['stats'])>min(d['guests'] for d in data['stats']))
    check(f"Judgments affect {data['impact']} pixels and repeated time is exact",data['impact']>150 and data['rewind']==0)
    check('Calm mode ignores hits and chart beat for scenery',
          data['calm']['cheer']==0 and data['calmDiff']==0)
    check('Adaptive tier reduces audience and property switches remove it',
          0<data['reduced']['guests']<data['baseline']['guests'] and
          data['empty']['guests']==0 and data['empty']['props']==0)
    check('Switching to classic restores the old palette and crowd',data['restored']==0)
