"""MMD project, original performers, props, WebGL and archive round trip."""
from pathlib import Path
import base64
from project_http import project,check,ROOT,OUT,READY


def capture(p,t,label):
    data = p.evaluate("""t=>{
        const a=PulseApp,s=a.stage;
        s.directorPreview=t;
        s.render(t,120,{preview:true});
        delete s.directorPreview;
        const d=s.director,m=d.accessories[0],k=PulseMMDProject.pose(m.attachment,t*30);
        const parent=m.anchors[0].get('右手首').world;
        const anchor=[0,1,2].map(j=>parent[j]*k.pos[0]+parent[4+j]*k.pos[1]+parent[8+j]*k.pos[2]+parent[12+j]);
        const gl=s.gl,w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
        const pixels=new Uint8Array(4*w*h);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        let warm=0,cold=0;
        for(let y=Math.floor(h*.22);y<h*.84;y++)for(let x=Math.floor(w*.28);x<w*.72;x++){
            const offset=4*(y*w+x),r=pixels[offset],g=pixels[offset+1],b=pixels[offset+2];
            if(x>w*.5&&r>92&&r>b*1.65&&g>b*1.1)warm++;
            if(x<w*.5&&b>89&&b>r*1.45&&g>r*1.2)cold++;
        }
        if(Math.min(warm,cold)<w*h*.003)throw Error('Missing performer colour: '+warm+' / '+cold);
        return {image:s.canvas.toDataURL(),names:d.models.map(m=>m.pmx.name),
            position:[...m.root.world.slice(12,15)],anchor,
            opacity:m.parts[0].color[3],camera:d.activeCamera,err:s.gl.getError()};
    }""", t)
    (OUT/label).write_bytes(base64.b64decode(data.pop('image').split(',')[1]))
    check('Prop follows wrist at %.2f s, opacity and GPU state are valid'%t,
        data['names']==['Vela','Kilo'] and data['err']==0 and data['camera'] and
        abs(data['opacity']-(1-min(t,8-t)*.05))<1e-5 and
        max(abs(a-b) for a,b in zip(data['anchor'],data['position']))<.00001)
    return data


with project(1000,690) as p:
    p.evaluate("PulseApp.showView('settings')")
    p.set_input_files('#mmdZipInput',str(ROOT/'examples/orbite/Orbite.zip'))
    p.wait_for_function("!PulseApp.busy")
    if not p.locator('#miCommit').count():
        raise AssertionError(p.inner_text('#toast'))
    check('Both models and PMM controls visible before storage, local texture resolved',
        p.locator('[data-import-model]:checked').count()==2 and p.locator('#miCommit').is_enabled()
        and 'PMM 2' in p.inner_text('#modal') and 'Signal' in p.inner_text('#modal')
        and p.evaluate('!PulseApp.song.scene.mmd'))
    p.click('#miCommit')
    p.wait_for_function("!PulseApp.busy")
    if not p.evaluate('!!PulseApp.stage.director?.accessories?.length'):
        raise AssertionError(p.evaluate('[PulseApp.lastMMDDiagnostic,document.getElementById("toast").innerText]'))
    check('Generated VMD, camera, textures, rig and controls stored atomically',
        p.evaluate("""()=>{
            const s=PulseApp.song.scene,pack=s.mmd;
            return pack.files.filter(f=>f.role==='motion').length===2 &&
                pack.files.some(f=>f.role==='camera') && pack.files.some(f=>f.role==='accessory') &&
                pack.files.some(f=>f.role==='texture') && pack.files.every(f=>!f.name.endsWith('pmm')) &&
                pack.nativeEffects.includes('bloom') && pack.nativeEffects.includes('ssao') &&
                s.mmdDirector.count===2 && s.autoShow.overrides.camera && s.autoShow.overrides.lighting;
        }"""))
    first=capture(p,0,'orbit-front.png')
    turn=capture(p,1.25,'orbit-verse.png')
    end=capture(p,4,'orbit-camera.png')
    repeat=capture(p,1.25,'orbit-scrub.png')
    check('Two camera poses, moving attachment and deterministic backward seek',
          first['camera']!=end['camera'] and first['anchor']!=turn['anchor'] and turn==repeat)
    check('Native EMM lighting affects the frame and honours reduced effects',p.evaluate("""()=>{
        const s=PulseApp.stage,settings={quality:s.quality,concertDetails:s.concertDetails,
            cinematicLighting:s.cinematicLighting,nativeEffects:s.nativeEffects,reducedEffects:s.reducedEffects};
        try{
            Object.assign(s,{quality:3,concertDetails:true,cinematicLighting:true,directorPreview:1});
            function draw(reduced,list){
                s.reducedEffects=reduced;s.nativeEffects=new Set(list);s.render(1);
                return s.canvas.toDataURL();
            }
            const list=['ssao','bloom','toon','autoluminous'];
            return draw(false,[])!==draw(false,list)&&draw(true,[])===draw(true,list)&&!s.gl.getError();
        }finally{Object.assign(s,settings);delete s.directorPreview;}
    }"""))
    shadows=p.evaluate("""()=>{
        const s=PulseApp.stage,g=s.gl;
        Object.assign(s,{quality:3,concertDetails:true,cinematicLighting:true,lights:true,
            directorPreview:1,adaptiveRendering:false,reduceMotion:false});
        const tracks=s.director.models.flatMap(m=>m.directorClips.map(c=>c.motion));
        const frame=(keys,calm=false)=>{
            for(const motion of tracks)motion.shadowTracks=keys;
            s.reduceMotion=calm;
            s.render(1,120,{preview:true});
            const b=new Uint8Array(g.drawingBufferWidth*g.drawingBufferHeight*4);
            g.readPixels(0,0,g.drawingBufferWidth,g.drawingBufferHeight,g.RGBA,g.UNSIGNED_BYTE,b);
            if(g.getError())throw Error('Shadow pass invalid');
            return {b,d:s.diagnostics()};
        };
        const tween=[{mode:1,frame:0,distance:.005},{mode:2,frame:60,distance:.0175}];
        const diff=(a,b)=>{
            let changed=0;
            for(let i=0;i<a.b.length;i+=4)
                if([0,1,2].some(j=>a.b[i+j]!==b.b[i+j]))changed++;
            return changed;
        };
        const a=frame(tween),fb=s.shadow.framebuffer;
        const b=frame([{mode:1,frame:0,distance:.01125}]);
        const c=frame([{mode:2,frame:0,distance:.01125}]);
        const d=frame([{mode:1,frame:0,distance:.04}]);
        const calm=frame(tween,true);
        const reused=s.shadow.framebuffer===fb;
        const zero=frame([{mode:0,frame:0,distance:.01}]);
        const gone=!g.isFramebuffer(fb);
        const again=frame(tween);
        const none=frame([]);
        return {width:a.d.shadowSpan,mode:a.d.shadowMode,zoom:c.d.shadowSpan,calm:calm.d.shadowSpan,
            stable:diff(a,b),zoomPixels:diff(a,c),rangePixels:diff(b,d),reused,gone,
            zero:zero.d.shadowSize,reload:diff(a,again),reset:none.d.shadowSpan};
    }""")
    print(shadows)
    check('Shadow VMD interpolation, previous mode and first frame in reduced motion',
          abs(shadows['width']-10)<1e-5 and shadows['mode']==1 and shadows['stable']==0
          and shadows['calm']>shadows['width']>shadows['zoom'])
    check('Shadow coverage and distance visibly change the same paused scene',
          min(shadows['rangePixels'],shadows['zoomPixels'])>40)
    check('One framebuffer for both modes, released on off, same result on return',
          shadows['reused'] and shadows['gone'] and shadows['zero']==0
          and shadows['reload']==0 and shadows['reset']==10)
    p.reload()
    p.wait_for_function(READY)
    p.evaluate("PulseApp.showView('settings')")
    p.wait_for_function("!!PulseApp.stage.director?.accessories?.length")
    check('Reopening the document restores animation and its parent',turn==capture(p,1.25,'orbit-reload.png'))
    check('Archive contains converted assets, attachment, exact IK track and parent v2',
          p.evaluate("""async()=>{
              const a=PulseApp,parsed=await PulseBundle.unpack(await a.exportBundle(a.song));
              const s=parsed.raw.songs[0].scene;
              const files=s.mmd.files,prop=files.find(f=>f.role==='accessory');
              return s.mmd.compatibilityReport.project.pmm===2 &&
                prop.info.attachment.animation[0].bone==='右手首' &&
                s.mmdDirector.slots.every(slot=>files.some(f=>f.id===slot.motionAssetId&&f.info.ikCount===2)) &&
                s.mmd.assetIds.length===files.length;
          }"""))
