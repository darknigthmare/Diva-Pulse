"""Automatic framing with four actual skinned meshes and world-space movement."""
import base64
import hashlib
import json
from project_http import project,check,ROOT,OUT
from model_corpus import IMPORT

SETUP="""async()=>{
    const a=window.a=PulseApp,s=window.s=a.stage;
    const scene=structuredClone(a.song.scene),d=scene.mmdDirector;
    const slots=Array.from({length:4},(_,i)=>({...d.slots[i%2],scale:[1,.8,1.18,1][i]}));
    const positions=[[-2.25,0,-.4],[-.75,0,0],[.75,0,.2],[2.25,0,-.4]];
    scene.mmdDirector=PulseDirector.normalizeDirector({...d,count:4,slots,useCamera:false,
        formations:[{time:0,lead:1,positions}],cameraTrack:[],cuts:[]});
    delete scene.autoShow;
    a.modelLoaded=null;
    await PulseV10.applyDirector(a,scene);
    const actors=window.performers=s.director.models;
    if(actors.length!==4)throw Error('Missing cast '+a.lastMMDDiagnostic);
    for(const [i,m] of actors.entries()){
        const clip=m.directorClips[0],motion=structuredClone(clip.motion);
        // Keep the 8 s PMM choreography. Add a travelling root to each VMD,
        // well beyond the standing envelopes of the Director formations.
        const root=m.pmx.bones.find(b=>b.parent<0).name;
        const shift=(frame,x,y,z)=>({name:root,frame,pos:[x,y,z],rot:[0,0,0,1]});
        const dx=[-20,-6,9,21][i],dy=[8,1,6,0][i],dz=[9,14,12,23][i];
        motion.boneTracks.set(root,[shift(0,0,0,0),shift(90,dx,dy,dz),shift(180,dx*.55,dy*.1,dz*.7),shift(240,0,0,0)]);
        m.directorClips=[{...clip,start:0,end:8,motionStart:0,rate:1,loop:false,sourceBpm:null,motion}];
    }
    const show=s.autoShowPlan=PulseAutoShow.generate({...a.song,scene});
    Object.assign(show.overrides,{formations:true,choreography:true,camera:false});
    s.adaptiveRendering=false;s.quality=1;s.lights=false;s.cinematicLighting=false;
    s.previewLimit=[560,315];s.secondarySettings=PulseSecondaryPhysics.normalize({enabled:false});
    s.environment.hidden=true;
    window.authored=JSON.stringify([s.director.config,show]);
    return [actors.map(m=>[m.pmx.name,m.pmx.vertexCount]),s.director.accessories.length];
}"""

CAPTURE="""([time,aspect,calm,save])=>{
    const G=PulseStage.math,gl=s.gl,submit=gl.uniformMatrix4fv;
    s.reduceMotion=calm;
    s.canvas.style='position:fixed;left:-2500px;width:'+aspect[0]+'px;height:'+aspect[1]+'px';
    let vp,world;
    gl.uniformMatrix4fv=function(location,transpose,value){
        submit.call(this,location,transpose,value);
        if(location===s.u.Model)world=Array.from(value);
        if(location===s.u.MVP&&!vp&&world){
            const m=gl.getUniform(s.program,s.u.MVP);
            vp=Array.from(G.mul(m,G.inv(world)));
        }
    };
    try{s.render(time,120,{preview:true,pv:true});}finally{gl.uniformMatrix4fv=submit;}
    const actors=performers.map(m=>{
        const mesh=m.pmx,pos=m.vertexMorphed?m.vertexScratch:mesh.positions;
        const {joints,weights}=mesh;
        let outside=0,margin=0,units=0,max=-Infinity;
        for(let i=0;i<mesh.vertexCount;i++){
            // Independently skin the actual model positions, including sparse
            // facial displacements, before applying the submitted GPU matrix.
            let x=0,y=0,z=0;
            for(let k=4*i;k<4*i+4;k++){
                if(weights[k]<=0)continue;
                const j=joints[k],b=mesh.bones[j].pos,a=m.bones[j].world;
                const u=pos[i*3]-b[0],v=pos[i*3+1]-b[1],w=pos[i*3+2]-b[2];
                x+=(a[0]*u+a[4]*v+a[8]*w+a[12])*weights[k];
                y+=(a[1]*u+a[5]*v+a[9]*w+a[13])*weights[k];
                z+=(a[2]*u+a[6]*v+a[10]*w+a[14])*weights[k];
            }
            const c=axis=>vp[axis]*x+vp[4+axis]*y+vp[8+axis]*z+vp[12+axis];
            const w=c(3),edge=Math.max(Math.abs(c(0)/w),Math.abs(c(1)/w));
            if(w<=0||Math.abs(c(2))>=w||edge>1)outside++;
            if(edge>.941)margin++;
            max=Math.max(max,edge);units++;
        }
        return {outside,margin,units,max,shown:!m.root.hidden&&!!m.receipt.surfaces};
    });
    const data={time,aspect,calm,actors,eye:s.eye,pose:vp,error:gl.getError()};
    if(save)data.png=s.canvas.toDataURL();
    return data;
}"""

def run(p):
    p.evaluate("PulseApp.showView('settings')")
    p.evaluate(IMPORT,'orbite/Orbite.zip')
    details=p.evaluate(SETUP)
    print('Cast',details)
    check('Four different Director slots and one anchored stage accessory',
          len(details[0])==4 and details[1]==1 and all(n>0 for _,n in details[0]))
    rows=[]
    for aspect in [[800,450],[390,844],[480,480]]:
        for calm in [False,True]:
            for time in [3,0,1.5,4.125,7.99,3]:
                row=p.evaluate(CAPTURE,[time,aspect,calm,time==3])
                if 'png' in row:
                    frame=base64.b64decode(row.pop('png').split(',')[1])
                    file=OUT/f'camera-{aspect[0]}-{int(calm)}.png'
                    file.write_bytes(frame)
                rows.append(row)
            result=rows[-6:]
            worst=max(a['max'] for r in result for a in r['actors'])
            missing=sum(a['outside'] for r in result for a in r['actors'])
            print(aspect,calm,'max',worst,'outside',missing)
    report={'build':hashlib.sha256((ROOT/'index.html').read_bytes()).hexdigest(),
            'cast':details[0],'rows':rows}
    (OUT/'camera-stage.json').write_text(json.dumps(report,indent=2)+'\n')
    check('Actual projection matrices include each animated vertex of every visible performer',
          all(not r['error'] and all(a['shown'] and not a['outside'] and not a['margin']
          for a in r['actors']) for r in rows))
    check('The camera remains above the floor and ahead of the set',
          all(r['eye'][1]>=1.249 and r['eye'][2]>=3.999 for r in rows))
    check('Reduced motion preserves one fixed view throughout each aspect ratio',
          all(r['pose']==rows[i-i%6]['pose'] for i,r in enumerate(rows) if r['calm']))
    check('Reverse seeks do not accumulate a zoom and the automatic plan and custom stage remain intact',
          all(rows[i]['pose']==rows[i+5]['pose'] for i in range(0,len(rows),6)) and
          p.evaluate('JSON.stringify([s.director.config,s.autoShowPlan])===authored'))

    props=p.evaluate("""()=>{
        const cam=PulseStage.math,d=s.director,m=d.accessories[0],slot=d.models[0];
        const animation=m.attachment,override=s.autoShowPlan.overrides,config=d.config;
        const old=config.cameraTrack;
        function draw(){
            s.render(3,120,{preview:true,pv:true});
            return s.eye.slice();
        }
        try{
            s.reduceMotion=false;
            const key={...animation[0],frame:0,slot:-1,scale:1,rot:[0,0,0],opacity:1,visible:false};
            m.attachment=[key];
            const initial=draw();
            key.pos=cam.point(cam.inv(slot.root.world),initial);
            const hidden=draw();
            key.visible=true;
            const corrected=draw(),box=PulseCameraBounds.worldBox(m);
            const gap=(p,b)=>Math.hypot(...p.map((v,i)=>Math.max(0,Math.abs(v-b.centre[i])-b.half[i])));
            override.camera=true;
            config.cameraTrack=PulseDirector.normalizeTrack([{time:0,target:[0,1.3,1],pitch:12,yaw:25,fov:33,distance:5}]);
            const manual=draw();
            return {before:gap(initial,box),after:gap(corrected,box),
                hidden:JSON.stringify(initial)===JSON.stringify(hidden),
                manual:JSON.stringify(manual)===JSON.stringify(s.director.activeCamera.eye)};
        }finally{
            m.attachment=animation;override.camera=false;config.cameraTrack=old;
        }
    }""")
    print('Lens',props,flush=True)
    check('An actual Signal.x accessory placed at the lens pushes the automatic shot clear',
          props['before']<.2 and props['after']>=.34 and props['hidden'])
    check('An authored Director shot remains authoritative',props['manual'])

    # Exercise the actual Stage projection, including the authored VMD roll
    # and orthographic lens. No editing or rewrite of camera source keys.
    p.evaluate("""()=>{
        s.director.config.useCamera=true;
        for(const m of performers){
            const c=m.directorClips[0];c.camera=true;
            c.motion.cameraTracks=[{frame:0,distance:-3,pos:[0,12,0],rot:[.1,.2,1.2],fov:25,perspective:true}];
        }
        s.autoShowPlan.overrides.camera=true;
        window.sourceKeys=JSON.stringify(performers.map(m=>m.directorClips[0].motion.cameraTracks));
    }""")
    policies=[]
    for perspective in [True,False]:
        p.evaluate('(value)=>{for(const m of performers)m.directorClips[0].motion.cameraTracks[0].perspective=value}',perspective)
        p.evaluate("window.sourceKeys=JSON.stringify(performers.map(m=>m.directorClips[0].motion.cameraTracks))")
        for aspect in [[800,450],[390,844]]:
            p.evaluate("s.groupFraming='auto'")
            original=p.evaluate(CAPTURE,[3,aspect,False,False])
            p.evaluate("s.groupFraming='all'")
            safe=p.evaluate(CAPTURE,[3,aspect,False,False])
            check('Opt-in group framing encloses all actual vertices with '+('perspective' if perspective else 'orthographic')+' roll at '+str(aspect),
                  not safe['error'] and all(a['shown'] and not a['outside'] and not a['margin'] for a in safe['actors']))
            p.evaluate("s.groupFraming='off'")
            restored=p.evaluate(CAPTURE,[3,aspect,False,False])
            check('Disabling safety restores the exact authored projection',original['pose']==restored['pose'])
            policies.append({'perspective':perspective,'aspect':aspect,'original':original,'safe':safe})
        check('Group framing never rewrites authored camera keys',p.evaluate('sourceKeys===JSON.stringify(performers.map(m=>m.directorClips[0].motion.cameraTracks))'))
    p.evaluate("s.groupFraming='all'")
    still=[p.evaluate(CAPTURE,[t,[390,844],True,False]) for t in [0,3,7.99]]
    check('Safety retains the fixed reduced-motion view',all(r['pose']==still[0]['pose'] for r in still))
    p.evaluate("async()=>{await a.savePreferences({groupFraming:'all'});a.applySettings()}")
    check('The explicit group camera preference is persisted and reflected in settings',
          p.evaluate("async()=> (await a.store.get('settings','preferences')).groupFraming==='all' && document.getElementById('groupFraming').value==='all'"))
    (OUT/'group-framing.json').write_text(json.dumps({'build':report['build'],'policies':policies,'still':still},indent=2)+'\n')


if __name__=='__main__':
    with project(880,720) as page:
        run(page)
