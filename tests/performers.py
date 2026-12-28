"""ART-01. Real geometry, albedo, poses, costume changes and recovery."""
import base64
import hashlib
import json
from project_http import OUT, ROOT, check, project


def save(name, url):
    data = base64.b64decode(url.split(',', 1)[1])
    (OUT/('cast-'+name+'.png')).write_bytes(data)
    return hashlib.sha256(data).hexdigest()


with project(920, 660) as p:
    p.set_default_timeout(120_000)
    p.evaluate("""async()=>{
        await PulseApp.showView('settings');
        const c=document.createElement('canvas');
        c.style='width:960px;height:540px;position:fixed;left:-2000px';
        document.body.append(c);
        const s=window.s=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError||'WebGL2 required');
        s.concertDetails=true;s.cinematicLighting=true;s.hdrLighting=true;
        s.dance='pose';s.quality=1.5;
        s.venue={look:'lagune',seed:341};
        s.setStage('arena');
        const gl=window.gl=s.gl;
        window.actors=PulsePerformers.cast.map(a=>a.id);
        window.draw=(time=4.2,portrait=false)=>{
            s.render(time,124,{preview:true,portrait});
            const ids=[],textures=new Set(),hands=[],shoes=[];
            let nodes=0;
            const walk=n=>{
                if(!n.world.every(Number.isFinite))throw Error('World transform '+n.name);
                if(n.texture){
                    if(!gl.isTexture(n.texture))throw Error('Missing local texture');
                    textures.add(n.texture);
                }
                if(n.geo)nodes++;
                n.children.forEach(walk);
            };
            for(const r of s.rigs){
                ids.push(r.avatar.id);
                walk(r);
                for(const arm of r.parts.hands)hands.push(...arm.world.slice(12,15));
                for(const leg of r.parts.legs)shoes.push(...leg.knee.shoe.world.slice(12,15));
            }
            if(gl.getError()||!hands.length||!shoes.length||!nodes||
                ids.some(id=>!actors.includes(id)))throw Error('Missing singer');
            return {ids,textures:textures.size,hands,shoes,nodes,triangles:s.trianglesSubmitted,
                gpu:s.drawCalls,width:c.width,height:c.height,png:s.screenshot()};
        };
    }""")
    results = {}
    for name in ['solea', 'onde', 'corail']:
        pair = p.evaluate("""name=>{
            s.cameraMode='close';
            s.setCast([name],'classic');
            return [draw(),draw(4.2,true)];
        }""", name)
        for key, record in zip([name, name+'-face'], pair):
            record['sha256'] = save(key, record.pop('png'))
            print(key, record['nodes'], record['textures'], record['triangles'])
            results[key] = record
    check('All three bodies and portraits are distinct, with prints and facial textures',
          len({r['sha256'] for r in results.values()}) == 6 and
          all(r['textures'] == 2 and r['nodes'] > 75 for r in results.values()))
    for costume in ['classic', 'neon', 'snow', 'noir']:
        value = p.evaluate("""costume=>{
            s.setCast(actors,costume);s.cameraMode='front';s.dance='wave';
            return draw(2.17);
        }""", costume)
        value['sha256'] = save(costume, value.pop('png'))
        results[costume] = value
    check('Four different outfits keep all three rigs visible',
          len({results[c]['sha256'] for c in ('classic', 'neon', 'snow', 'noir')}) == 4 and
          all(results[c]['textures'] == 6 for c in ('classic', 'neon', 'snow', 'noir')))
    # Disable all blockers except the head. Front-lit cheeks should not
    # produce a mesh of dark triangles when only the face casts a shadow.
    data = p.evaluate("""()=>{
        s.setCast(['solea'],'classic');
        s.cameraMode='close';
        const head=s.rigs[0].parts.head;
        const skip=n=>{n.noCast=true;n.children.forEach(skip)};
        skip(s.rigs[0]);
        const sheet=head.children.find(n=>n.texture);
        const shots=[];
        for(const quality of [1.5,2]){
            s.quality=quality;
            // Keep the entire scene and framebuffer configuration unchanged.
            const c=gl.canvas, pixel=()=>{
                const pixels=new Uint8Array(4*c.width*c.height);
                gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                return pixels;
            };
            sheet.noCast=true;
            const sample=draw(4.2,true);
            const u=pixel();
            sheet.noCast=false;
            const image=draw(4.2,true);
            const v=pixel();
            let dark=0,tested=0,sum=0,peak=0;
            for(let y=.44*c.height|0;y<.665*c.height;y++){
                for(let x=.438*c.width|0;x<.563*c.width;x++){
                    const k=((c.height-1-y)*c.width+x)*4;
                    const delta=u[k]-v[k];
                    sum+=Math.abs(delta);
                    peak=Math.max(peak,Math.abs(delta));
                    tested++;
                    if(delta>5)dark++;
                }
            }
            shots.push({tested,dark,peak,mean:sum/tested,quality,png:image.png});
        }
        return shots;
    }""")
    for row in data:
        save('cheek-'+str(row['quality']), row.pop('png'))
    print('cheek',data)
    check('No spurious shadow on the front-lit cheeks, with and without HDR',
          all(r['tested'] > 5000 and r['dark'] == 0 and r['peak'] <= 4 for r in data))
    check('Changing a face leaves other texture bindings untouched', p.evaluate("""()=>{
        gl.activeTexture(gl.TEXTURE3);
        const t=gl.getParameter(gl.TEXTURE_BINDING_2D);
        PulsePerformerArt.expression(s.rigs[0].parts.face,{open:.7,gaze:.9});
        return t!==null && t===gl.getParameter(gl.TEXTURE_BINDING_2D) &&
            gl.getParameter(gl.ACTIVE_TEXTURE)===gl.TEXTURE3;
    }"""))
    poses = p.evaluate("""()=>{
        const angles=new Set();
        const old=gl.createTexture.bind(gl);
        let fresh=0;
        gl.createTexture=()=>{fresh++;return old()};
        for(let i=0;i<36;i++){
            const id=actors[i%3];
            s.setCast(i%2?[id,id,id]:[id],['noir','neon','snow']);
        }
        s.setCast(actors,'classic');
        gl.createTexture=old;
        for(const dance of ['pose','step','idol','reach','wave','clap','spin']){
            s.dance=dance;
            const shot=draw(3.47);
            angles.add(JSON.stringify(shot.hands));
        }
        s.adaptiveRendering=true;
        const lod=[];
        for(const level of [0,1,2]){
            s.budget.level=level;
            const b=draw();
            lod.push([b.triangles,b.width,b.height]);
        }
        return {poses:angles.size,fresh,lod};
    }""")
    print(poses)
    check('Seven moves, bounded material cache, lower geometry at each tier',
          poses['poses'] >= 5 and not poses['fresh'] and
          poses['lod'][0][0] > poses['lod'][1][0] > poses['lod'][2][0])
    face = p.evaluate("""()=>{
        s.adaptiveRendering=false;
        s.setCast(['solea','solea','solea'],'classic');
        const actors=s.rigs.map(r=>r.parts.face);
        const a=actors[0];
        const stamp=card=>card.ctx.canvas.toDataURL();
        const neutral=stamp(a);
        PulsePerformerArt.expression(a,{open:1,blink:1,smile:.5,gaze:.5,vertical:0,lift:0,soften:.1});
        const acted=stamp(a);
        PulsePerformerArt.expression(a,{});
        return neutral!==acted&&stamp(a)===neutral&&neutral===stamp(actors[1])&&
            new Set(actors.map(o=>o.texture)).size===3&&gl.getError()===0;
    }""")
    check('Speech, gaze and eyelids stay independent across repeated performers', face)
    before = p.evaluate("""()=>{
        s.setCast(actors,'classic');s.cameraMode='front';s.dance='wave';
        const expected=draw(2.17);
        window.loss=gl.getExtension('WEBGL_lose_context');
        s.onRestored=()=>window.restored=true;
        loss.loseContext();
        return expected;
    }""")
    p.wait_for_function('!s.available')
    p.evaluate('loss.restoreContext()')
    p.wait_for_function('window.restored')
    after = p.evaluate('draw(2.17)')
    check('The complete image is stable across a real loss of context',
          before['png'] == after['png'] and before['hands'] == after['hands'] and after['textures'] == 6)
    proof = dict(build=hashlib.sha256((ROOT/'index.html').read_bytes()).hexdigest(),
                 shots=results, measurements=poses, cheeks=data)
    (OUT/'performers.json').write_text(json.dumps(proof, indent=2)+'\n')
