"""ART-01. Original characters, full pose hierarchy, local textures and context recovery."""
from hashlib import sha256
import base64
from project_http import project,check,OUT

with project(880,640) as p:
    p.evaluate("""async()=>{
        await PulseApp.showView('settings');
        const c=document.createElement('canvas');
        c.style='width:768px;height:432px;position:fixed;left:-2000px';
        document.body.append(c);
        const s=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError||'WebGL2 required');
        s.concertDetails=true;
        s.cinematicLighting=true;
        s.dance='pose';s.quality=1.5;
        const g=s.gl;
        window.actors=PulseEnsemble.cast.map(a=>a.id);
        window.band={s,c,g};
        window.pose=(time=4.2)=>{
            s.render(time,124,{preview:true});
            const ids=new Set(),textures=new Set(),hands=[];
            for(const r of s.rigs){
                const walk=n=>{
                    if(!n.world.every(Number.isFinite))throw Error('World transform '+n.name);
                    if(n.texture){
                        if(!g.isTexture(n.texture))throw Error('Missing fabric');
                        textures.add(n.texture);
                    }
                    n.children.forEach(walk);
                };
                ids.add(r.avatar.id);
                walk(r);
                for(const arm of r.parts.arms)hands.push(...arm.elbow.world.slice(12,15));
                if(!r.parts.legs.every(h=>h.knee.shoe.world[13]>.01))throw Error('Floor');
            }
            if(ids.size!==textures.size||!ids.size||g.getError())throw Error('Draw failure');
            return {png:c.toDataURL(),hands};
        };
    }""")
    results={}
    for index,name in enumerate(['ambra','prisme','silex','trio']):
        data=p.evaluate("""([index,name])=>{
            const {s}=band;
            const trio=name==='trio';
            s.cameraMode=trio?'front':'close';
            s.venue={look:['braise','lagune','aurore','lagune'][index],seed:92};
            s.setStage(['rooftop','arena','sakura','orbital'][index]);
            s.setCast(trio?actors:[name],['classic','neon','snow']);
            return pose();
        }""",[index,name])
        image=base64.b64decode(data['png'].split(',')[1])
        (OUT/f'band-{name}.png').write_bytes(image)
        results[name]=sha256(image).hexdigest()
        print(name,len(image))
    check('Four different rendered views',len(set(results.values()))==4)
    check('Seven moves, four costume sets, all three actors, no new material per wardrobe change',
          p.evaluate("""()=>{
        const {s,g}=band,old=g.createTexture.bind(g);
        let fresh=0,poses=new Set();
        g.createTexture=()=>{fresh++;return old()};
        for(const costume of ['classic','snow','neon','noir'])s.setCast(actors,costume);
        for(const dance of ['pose','step','idol','reach','wave','clap','spin']){
            s.dance=dance;
            const frame=pose(3.47);
            poses.add(JSON.stringify(frame.hands));
        }
        g.createTexture=old;
        return !fresh&&poses.size>=5;
    }"""))
    check('Speech and blinking use the light panels',p.evaluate("""()=>{
        const r=band.s.rigs[1], iris=r.parts.eyes[0].iris;
        const apply=(open,blink)=>PulseEnsemble.expression(r,{open,blink,gaze:.5,vertical:0,lift:0,smile:.5,soften:0});
        apply(0,0);
        const height=iris.s[1],meter=r.parts.meters[1].s[1];
        apply(1,1);
        return iris.s[1]<height*.2&&r.parts.meters[1].s[1]>meter*3;
    }"""))
    p.evaluate("""()=>{
        band.loss=band.g.getExtension('WEBGL_lose_context');
        band.s.onRestored=()=>band.restored=true;
        band.loss.loseContext();
    }""")
    p.wait_for_function('!band.s.available')
    p.evaluate("band.loss.restoreContext()")
    p.wait_for_function('band.restored')
    check('Prints and rig links rebuilt by the actual context restoration',
          p.evaluate("pose().hands.length===18 && band.s.rigs.every(r=>actors.includes(r.avatar.id))"))
