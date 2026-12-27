"""ANI-10. MMD without VMD, private rehearsal, stage and non-destructive publication."""
import base64
import hashlib
from project_http import OUT, READY, ROOT, check, project


def load(page):
    return page.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        window.cues=JSON.stringify(a.song.charts);
        const files=await Promise.all(['orbite/Vela.pmx','relais/Aube.pmx','orbite/Kilo.pmd','orbite/Tissu.tga'].map(
            async k=>new File([await (await fetch('examples/'+k)).arrayBuffer()],k.split('/').at(-1))));
        const s=a.song.scene;
        Object.assign(s,{stage:'arena',dance:'idol',spacing:1,camera:'auto',lights:true,events:[]});
        delete s.autoShow;
        await a.importMMDFiles(files);
        window.initial=JSON.stringify(a.song.scene);
        const original=PulseStage.Stage.prototype.render;
        window.submitted=0;
        PulseStage.Stage.prototype.render=function(...args){
            const result=original.apply(this,args);
            if(this.canvas.id==='asGestureCanvas'){
                window.preview=this;submitted++;window.sampled=this.custom?.sampledFrame;
            }
            return result;
        };
        a.openAutoShow();
        return [s===a.song.scene,a.stage.director?.models?.length,a.lastMMDDiagnostic?.slice(0,2),
            a.song.scene.autoShow?.director?.slots?.map(x=>x.clips.length),a.song.scene.autoShow?.overrides];
    }""")


def seek(page,n):
    page.evaluate("""n=>{
        const el=document.querySelector('#asGestureFrame');
        el.value=n;
        el.dispatchEvent(new Event('input',{bubbles:true}));
    }""",n)
    page.wait_for_function('t=>Math.abs(window.sampled-t)<.01',arg=n)


def snap(page,filename):
    data=page.evaluate("""()=>{
        const s=a.stage,p=a.song.scene.autoShow,d=p.danceTracks[0][1];
        const time=d.start+(d.end-d.start)*.65;
        s.directorPreview=time;
        try{s.render(time,120,{preview:true})}finally{delete s.directorPreview;}
        const beat=PulseAutoShow.beatAt(p,time);
        const cast=s.director.models.map((m,i)=>{
            const q=m.sampledMotion;
            const c=PulseDirector.clipState(m.directorClips,time).current;
            const frame=PulseDanceRoutine.local(c,beat)*30;
            return {name:m.pmx.name,matched:q.matchedBones,cycle:q.cycle,actual:m.sampledFrame,frame,
                    residual:Math.max(...m.ikStats.chains.map(q=>q.residual))};
        });
        return {cast,error:s.gl.getError(),png:s.canvas.toDataURL()};
    }""")
    pixels=base64.b64decode(data.pop('png').split(',')[1])
    (OUT/filename).write_bytes(pixels)
    print(data)
    assert not data['error']
    return data['cast'],hashlib.sha256(pixels).hexdigest()


with project(920,780) as p:
    p.set_default_timeout(45000)
    state=load(p)
    print(state)
    check('Importing only local models and a texture creates three dance tracks',state[1]==3 and min(state[3])>=2)
    p.click('.as-rehearsal summary')
    p.select_option('#asPhrase','1')
    p.select_option('#asDancer','0')
    p.select_option('#asStyle','clap')
    p.fill('#asDelay','.25')
    p.press('#asDelay','Tab')
    p.focus('#asEnergy')
    p.keyboard.press('End')
    p.click('#asTry')
    p.wait_for_function('window.submitted>0')
    check('Silent preview starts at the first key and uses its own stage',
          p.evaluate('preview!==a.stage&&sampled===0&&!preview.gl.getError()&&!a.game'))
    seek(p,15)
    p.locator('#asGestureView').screenshot(path=OUT/'rehearsal-clap.png')
    first=p.evaluate('submitted')
    p.wait_for_timeout(225)
    check('Paused inspection draws no additional frames',p.evaluate('submitted')==first)
    p.click('#asGesturePlay')
    p.wait_for_function('sampled>17')
    p.click('#asGesturePlay')
    check('Play and pause use a single clock',p.get_attribute('#asGesturePlay','aria-pressed')=='false')
    seek(p,27)
    p.evaluate("""()=>{
        window.failed=preview;
        preview.gl.getExtension('WEBGL_lose_context').loseContext();
    }""")
    p.wait_for_function("document.getElementById('asGestureStatus').textContent.includes('interrompue')")
    p.click('#asTry')
    p.wait_for_function('window.preview!==failed&&sampled===27')
    check('Context loss preserves the chosen frame, pose and delay',
          p.input_value('#asStyle')=='clap' and float(p.input_value('#asDelay'))==.25)
    for i,style in [(1,'reach'),(2,'step'),(0,'clap')]:
        p.select_option('#asDancer',str(i))
        p.select_option('#asStyle',style)
        p.wait_for_function('n=>preview.custom?.pmx.name===n&&sampled===27',arg=['Vela','Aube','Kilo'][i])
        check('Current preview model '+str(i)+' has 18 recognized channels',
              '18 os' in p.inner_text('#asGestureStatus'))
    seek(p,0)
    with p.expect_download() as job:
        p.click('#asGestureFile')
    target=OUT/job.value.suggested_filename
    job.value.save_as(target)
    result=p.evaluate("""bytes=>{
        const m=PulseMMD.parseVmd(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)).buffer,{full:true});
        const pose=preview.custom.sampleDance(0);
        const start=m.bones.filter(k=>k.frame===0);
        return [m.model,m.bones.length,start.length,start.every(k=>{
            const x=pose.get(k.name);
            return x&&Math.hypot(...x.pos.map((v,i)=>v-k.pos[i]))<1e-6&&
                Math.hypot(...x.rot.map((v,i)=>v-k.rot[i]))<1e-6;
        })];
    }""",base64.b64encode(target.read_bytes()).decode())
    print('VMD',result)
    check('Actual download contains the same time-shifted pose as the preview',result[1:]==[2178,18,True])
    check('Preview and export leave notes, scene and the three source files unchanged',
          p.evaluate('JSON.stringify(a.song.charts)===cues&&JSON.stringify(a.song.scene)===initial'))
    p.set_viewport_size(dict(width=390,height=844))
    seek(p,33)
    p.locator('#asGestureView').screenshot(path=OUT/'rehearsal-phone.png')
    check('The inspector fits on a phone',
          p.evaluate("['.as-rehearsal','#asGestureView','#asGestureControls'].every(s=>{const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth+1;})"))
    p.set_viewport_size(dict(width=920,height=780))
    p.click('#asApply')
    p.wait_for_function("!a.busy&&!document.getElementById('modal').open&&preview.gl.isContextLost()")
    check('Saving closes the preview and retains the other tracks and the source chart',
          p.evaluate("""()=>{
              const x=a.song.scene.autoShow,c=x.director.slots[0].clips[1];
              return c.proceduralEnergy===1&&c.danceCycle.phase===-.25&&x.locks.choreography&&
                     JSON.stringify(a.song.charts)===cues&&a.song.scene.mmd.files.length===4;
          }"""))
    first=snap(p,'ensemble-gesture.png')
    check('Each visible model actually follows the plan phase on the stage',
          all(m['matched']==18 and abs(m['actual']-m['frame'])<.001 and m['residual']<.0002 for m in first[0]))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    p.evaluate("window.a=PulseApp;a.showView('settings')")
    p.wait_for_function('a.stage.director?.models.length===3')
    second=snap(p,'ensemble-gesture-reopen.png')
    check('Cold read gives the same phases, stances and rendered frame',first==second)

    # A user can keep an already arranged, frozen clip and explicitly give
    # its gestures to the newly imported actors. No source VMD is replaced.
    p.evaluate("""async()=>{
        const s=a.song.scene,p=s.autoShow;
        p.director=null;p.mode='manual';
        p.locks=Object.fromEntries(PulseAutoShow.TRACKS.map(k=>[k,true]));
        await a.store.put('songs',a.song);
        window.signedTracks=()=>JSON.stringify(['cameraTrack','lightTrack','formations','danceTracks',
            'stageTrack','locks','overrides','sections'].map(k=>a.song.scene.autoShow[k]));
        window.signed=signedTracks();
        a.openAutoShow();
    }""")
    p.click('.as-rehearsal summary')
    p.click('#asCastGestures')
    check('Assigning the frozen gestures can be inspected without publication',
          p.is_visible('#asTry') and p.evaluate('!a.song.scene.autoShow.director&&signedTracks()===signed'))
    p.click('#closeModal')
    p.evaluate("a.openAutoShow()")
    p.click('.as-rehearsal summary')
    p.click('#asCastGestures')
    p.click('#asApply')
    p.wait_for_function("!a.busy&&!document.getElementById('modal').open&&a.stage.director?.models?.length===3")
    check('Casting and saving preserve all five frozen tracks, protection and time slices',
          p.evaluate("signedTracks()===signed&&a.song.scene.autoShow.mode==='manual'"))
    third=snap(p,'ensemble-gesture-frozen.png')
    check('An explicitly recast show returns to the same pose',third==second)
