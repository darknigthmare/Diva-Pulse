"""Auto Show edits and every Director lock combination in real IndexedDB."""
from project_http import OUT, ROOT, project, check, READY

with project(940,810) as p:
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        const s=a.song.scene;
        delete s.autoShow;
        Object.assign(s,{cast:PulseStage.AVATARS.slice(0,3).map(v=>v.id),
            stage:'arena',dance:'idol',spacing:1,camera:'auto',lights:true,events:[]});
        await a.store.put('songs',a.song);
        window.beforeNotes=JSON.stringify(a.song.charts);
        a.openAutoShow();
    }""")
    p.click('.as-rehearsal summary')
    p.select_option('#asPhrase','1')
    lead=p.locator('#asLead')
    before=int(lead.input_value())
    dest=(before+1)%3
    lead.select_option(str(dest))
    p.select_option('#asDancer',str(dest))
    style='step' if p.input_value('#asStyle')=='spin' else 'spin'
    p.select_option('#asStyle',style)
    p.locator('#asTravel').focus()
    p.keyboard.press('Home')
    initial=p.inner_text('#asPosition')
    p.keyboard.press('End')
    check('Lead, gesture and keyboard-controlled transition are previewed',
          'D'+str(dest+1)+' en tête' in p.inner_text('#asPosition') and 'D' in initial)
    check('Only the two draft tracks are protected',
          p.locator('#asLock-formations').is_checked() and p.locator('#asLock-choreography').is_checked()
          and not p.locator('#asLock-camera').is_checked())
    check('The preview left the stored show intact',p.evaluate("""async before=>{
        const a=PulseApp,s=await a.store.get('songs',a.song.id);
        return s.scene.autoShow.formations[1].lead===before&&a.song.scene.autoShow.formations[1].lead===before;
    }""",before))
    p.locator('.as-rehearsal').screenshot(path=OUT/'rehearsal.png')
    p.set_viewport_size(dict(width=360,height=736))
    check('No horizontal overflow in a narrow rehearsal',p.evaluate("""()=>{
        const e=document.querySelector('.as-rehearsal');
        return e.scrollWidth<=e.clientWidth+1&&e.clientWidth<=360;
    }"""))
    p.set_viewport_size(dict(width=940,height=810))
    p.fill('#asSeed','171')
    p.click('#asApply')
    p.wait_for_function('!PulseApp.busy')
    check('No chart was changed during rehearsal',p.evaluate('JSON.stringify(PulseApp.song.charts)===beforeNotes'))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('The new seed, centred lead, style and track locks survive a restart and a regeneration',
          p.evaluate("""async ([j,style])=>{
        const a=PulseApp,A=PulseAutoShow;
        await a.showView('settings');
        const stored=await a.store.get('songs',a.song.id);
        const next=A.prepare(stored,{seed:999,mood:'calm',regenerate:true});
        return stored.scene.autoShow.seed===171 && [stored,next].every(s=>{
            const p=s.scene.autoShow;
            return p.formations[1].lead===j&&p.formations[1].positions[j][0]===0&&
                p.danceTracks[j][1].style===style&&p.locks.formations&&p.locks.choreography;
        });
    }""",[dest,style]))

    p.set_input_files('#mmdZipInput',str(ROOT/'examples/orbite/Orbite.zip'))
    p.wait_for_function('!PulseApp.busy')
    p.click('#miCommit')
    p.wait_for_function('!PulseApp.busy')
    check('32 sets of manual Director edits preserved in storage and a full archive',p.evaluate("""async()=>{
        const a=PulseApp,A=PulseAutoShow;
        const clean=A.prepare(a.song,{unlock:A.TRACKS,regenerate:true});
        const fields=['stageTrack','danceTracks','formations','cameraTrack','lightTrack'];
        const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        const source=structuredClone(a.song);
        const chart=structuredClone(source.charts);
        try{
            for(let mask=0;mask<32;mask++){
                const sample=structuredClone(clean),s=sample.scene,d=s.mmdDirector;
                if(mask&1)s.stage=s.stage==='sakura'?'orbital':'sakura';
                if(mask&2)d.slots[0].clips[0].rate=1.625;
                if(mask&4)d.formations[0].positions[0][0]=-.8425;
                if(mask&8)d.cameraTrack=[{time:0,yaw:25,pitch:9,distance:11,fov:45,target:[0,1.3,1],easing:'smooth'}];
                if(mask&16)d.lightTrack=[{time:0,intensity:1.04,color:[.2,.9,1],easing:'smooth'}];
                const next=A.prepare(sample,{regenerate:true,seed:311+mask});
                await a.store.put('songs',next);
                const stored=await a.store.get('songs',sample.id),p=stored.scene.autoShow;
                if(!same(stored.charts,chart)||!same(d,stored.scene.mmdDirector)||stored.scene.stage!==s.stage)throw Error('manual '+mask);
                for(const [i,k] of A.TRACKS.entries()){
                    const locked=Boolean(mask&(1<<i));
                    if(p.locks[k]!==locked||p.overrides[k]!==locked)throw Error('lock '+mask+' '+k);
                    if(locked&&!same(p[fields[i]],clean.scene.autoShow[fields[i]]))throw Error('value '+mask+' '+k);
                }
                if(mask===31){
                    const copy=(await PulseBundle.unpack(await a.exportBundle(stored))).raw.songs[0].scene;
                    if(!same(copy.mmdDirector,d)||!same(copy.autoShow.locks,p.locks))throw Error('archive');
                }
            }
        }finally{await a.store.put('songs',source);}
        return true;
    }"""))
