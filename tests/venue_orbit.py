"""ART-02 / ART-05. Inspect actor coverage and note contrast across an entire turn.
PULSE_VENUE_DEGREES=1 requests every degree instead of the CI sweep.
"""
import base64
from hashlib import sha256
import json
import os
from project_http import OUT, ROOT, check, project


SETUP=r"""async()=>{
    const app=PulseApp;
    const c=document.createElement('canvas'),notes=document.getElementById('notesCanvas');
    c.style='width:480px;height:270px;position:fixed;left:-2000px';
    document.body.append(c);
    // Capture the real chart layer once, at judgement. Nothing is re-rendered
    // between placements except the stage. Both HUD choices use the same chart.
    Object.assign(app.settings,{visualOffset:0,inputOffset:0,noteScale:1,showTouch:false,
        approachSpeed:1,reducedEffects:false});
    await app.showView('game');
    app.mode='play';app.paused=true;app.bursts=[];
    const width=notes.clientWidth,height=notes.clientHeight,rect=app.rect(width,height);
    const chart=Array.from({length:6},(_,lane)=>({
        id:'l'+lane,time:1+lane*.015,lane,x:[.19,.5,.81][lane%3],y:lane<3?.25:.75,
        type:lane===0?'hold':lane===4?'chain':lane===5?'slide':'tap',duration:.4
    }));
    app.gameChart=PulseCore.validateChart({id:'turn',offset:0,notes:chart});
    app.engine=new PulseCore.JudgeEngine(app.gameChart,{noFail:true});
    const before=JSON.stringify([app.gameChart,app.engine.result()]);
    function surface(){
        const copy=document.createElement('canvas');
        copy.width=width;copy.height=height;
        return copy.getContext('2d',{willReadFrequently:true});
    }
    const panels=[false,true].map(value=>{
        app.settings.contrastNotes=value;app.applySettings();app.drawGame(1.09,7800);
        const ctx=surface();
        ctx.drawImage(notes,0,0,width,height);
        return ctx.canvas;
    });
    if(before!==JSON.stringify([app.gameChart,app.engine.result()]))throw Error('Score changed');
    await app.showView('settings');
    const ctx=surface();
    const linear=Array.from({length:256},(_,n)=>n<=10?n/3294.6:((n/255+.055)/1.055)**2.4);
    const radius=Math.floor(Math.max(16,Math.min(28,rect.width*.023))*.72);
    const pixels=chart.map(n=>{
        const x=Math.round(rect.x+n.x*rect.width),y=Math.round(rect.y+n.y*rect.height),ids=[];
        for(let dy=-radius;dy<radius;dy++)for(let dx=-radius;dx<radius;dx++)
            if(dx*dx+dy*dy<=radius*radius)ids.push(4*((y+dy)*width+(x+dx)));
        return ids;
    });
    function contrast(panel){
        ctx.drawImage(c,0,0,width,height);
        ctx.drawImage(panel,0,0);
        const rgba=ctx.getImageData(0,0,width,height).data;
        return pixels.map(ids=>{
            const lum=ids.map(i=>.2126*linear[rgba[i]]+.7152*linear[rgba[i+1]]+.0722*linear[rgba[i+2]]);
            lum.sort((a,b)=>a-b);
            const p=t=>lum[Math.floor(lum.length*t)]+.05;
            return +(p(.94)/p(.25)).toFixed(2);
        });
    }
    const s=new PulseStage.Stage(c);
    if(!s.available)throw Error(s.initError||'WebGL2 required');
    const gl=s.gl;
    Object.assign(s,{quality:1.5,concertDetails:true,cinematicLighting:true,lights:true,
        dance:'pose',cameraMode:'tour',adaptiveRendering:false});
    s.setCast(['solea']);
    const actual=new Uint8Array(480*270*4),solo=actual.slice();
    const clear=gl.clearColor;
    function frame(look,angle,scene,exportImage){
        if(!s.venue||s.venue.look!==look||s.stageId!==scene){
            s.venue={look,crowd:'full',seed:49};
            s.setStage(scene);
        }
        const beat=angle*64/360;
        s.render(0,120,{preview:true,beat});
        if(c.width!==480||c.height!==270||!s.horizonActive)throw Error(s.horizonError||'Viewport or panorama');
        gl.readPixels(0,0,480,270,gl.RGBA,gl.UNSIGNED_BYTE,actual);
        const ratios=panels.map(contrast);
        const image=exportImage?ctx.canvas.toDataURL():null;
        const stats={angle,look,scene,ratios,draws:s.drawCalls,batches:s.instanceDraws,triangles:s.trianglesSubmitted,
            blocked:s.screenedSets,guests:s.houseReport.guests,props:s.houseReport.props};
        const sky=window.PulseHorizon;
        try{
            // Same camera, rig, lighting and shadow pass. The empty background
            // has zero alpha, so only fully covered actor pixels enter the mask.
            window.PulseHorizon=null;
            gl.clearColor=()=>clear.call(gl,0,0,0,0);
            s.environment.hidden=true;
            s.render(0,120,{preview:true,beat});
            gl.readPixels(0,0,480,270,gl.RGBA,gl.UNSIGNED_BYTE,solo);
        } finally {
            s.environment.hidden=false;gl.clearColor=clear;window.PulseHorizon=sky;
        }
        let area=0,covered=0,peak=0;
        for(let i=0;i<solo.length;i+=4){
            if(solo[i+3]!==255)continue;
            area++;
            const delta=Math.max(Math.abs(solo[i]-actual[i]),Math.abs(solo[i+1]-actual[i+1]),Math.abs(solo[i+2]-actual[i+2]));
            if(delta>24)covered++;
            if(delta>peak)peak=delta;
        }
        if(gl.getError()!==0)throw Error('WebGL error');
        return {...stats,area,covered,peak,image};
    }
    window.measureVenue=([look,angles,scene,capture])=>angles.map(a=>
        frame(look,a,scene,capture&&a%90===0));
    return {viewport:[width,height],stage:[480,270],renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)};
}"""


def overview(rows):
    coverage=max(rows,key=lambda x:x['covered']/max(1,x['area']))
    return dict(frames=len(rows),minActor=min(r['area'] for r in rows),
                maxObscured=coverage['covered'],worstAngle=coverage['angle'],
                maxFraction=round(coverage['covered']/max(1,coverage['area']),6),
                minContrast=[min(min(r['ratios'][i]) for r in rows) for i in [0,1]],
                maxDraws=max(r['draws'] for r in rows),maxTriangles=max(r['triangles'] for r in rows),
                maxBatches=max(r['batches'] for r in rows),maxHidden=max(r['blocked'] for r in rows),
                maxGuests=max(r['guests'] for r in rows),maxProps=max(r['props'] for r in rows))


def test():
    step=int(os.getenv('PULSE_VENUE_DEGREES','15'))
    if step not in (1,2,3,5,10,15,20,30):
        raise ValueError('Choose an integer step which evenly divides a turn')
    angles=range(0,360,step)
    samples=[]
    with project(640,360) as p:
        p.set_default_timeout(120_000)
        meta=p.evaluate(SETUP)
        meta.update(engine=p.context.browser.version,step=step,
                    build=sha256((ROOT/'index.html').read_bytes()).hexdigest())
        print(meta,flush=True)
        for look in ('lagune','braise','aurore'):
            group=[]
            for first in range(0,len(angles),12):
                batch=list(angles[first:first+12])
                rows=p.evaluate("config=>measureVenue(config)",[look,batch,'arena',True])
                for row in rows:
                    img=row.pop('image')
                    if img:
                        (OUT/f'venue-{look}-{row["angle"]}.png').write_bytes(base64.b64decode(img.partition(',')[2]))
                group.extend(rows)
                samples.extend(rows)
                print(look,batch[-1],overview(rows),flush=True)
            meta[look]=overview(group)
        # A lantern used to cross the shoes between two samples of the CI sweep.
        if step>1:
            edge=p.evaluate("config=>measureVenue(config)",['aurore',[97,98,99,276,277,278],'arena',False])
            check('Lamps clear the shoes near 98 and 277 degrees',
                  min(r['area'] for r in edge)>=1000 and overview(edge)['maxFraction']<.01)
    (OUT/'venue-orbit.json').write_text(json.dumps({**meta,'samples':samples},indent=2)+'\n')
    print(overview(samples))
    check('All three full orbits keep the performer in frame with no major occlusion',
          len(samples)==len(angles)*3 and min(r['area'] for r in samples)>=1000
          and overview(samples)['maxFraction']<.01 and min(meta[k]['maxHidden'] for k in ('lagune','braise','aurore'))>0)
    check('Actual six-lane targets stay legible in the high contrast HUD',overview(samples)['minContrast'][1]>=4.5)
    check('Draw budget includes the panorama, scenery and shadows',
          max(r['batches'] for r in samples)<=7 and max(r['draws'] for r in samples)<360
          and max(r['triangles'] for r in samples)<140_000)


if __name__=='__main__':
    test()
