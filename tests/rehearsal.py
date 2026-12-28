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
    p.select_option('#asPhrase','2')
    if not p.is_visible('#asClosest'):
        p.select_option('#asPhrase','3')
    p.click('#asClosest')
    check('The minimum-distance control jumps to the actual rehearsal clock',
          p.inner_text('#asPair').split(' à ')[-1] in p.inner_text('#asPosition'))
    p.locator('.as-rehearsal').screenshot(path=OUT/'rehearsal-gap.png')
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
    records=p.evaluate("""async()=>{
        const a=PulseApp,A=PulseAutoShow;
        const clean=A.prepare(a.song,{unlock:A.TRACKS,regenerate:true});
        const fields=['stageTrack','danceTracks','formations','cameraTrack','lightTrack'];
        const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        const ids=[],source=structuredClone(a.song);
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
                const file=new File([await a.exportBundle(stored)],'Verrous-'+mask+'.pulsebundle');
                const {raw}=await PulseBundle.unpack(file),original=raw.songs[0].scene;
                if(!same(original.mmdDirector,d)||!same(original.autoShow,p))throw Error('archive '+mask);
                const before=a.songs.length;
                await a.restoreBackup(file);
                if(!modal.open||!document.getElementById('confirmRestore'))throw Error('preview '+mask);
                await document.getElementById('confirmRestore').onclick();
                if(modal.open||a.songs.length!==before+1)throw Error('commit '+mask+' '+toast.textContent);
                const copy=await a.store.get('songs',a.songs.at(-1).id),scene=copy.scene,plan=scene.autoShow;
                if(scene.mmd.id===original.mmd.id||plan.packId!==scene.mmd.id)throw Error('pack '+mask);
                const toOld=new Map([[scene.mmd.id,original.mmd.id]]);
                for(const [index,f] of scene.mmd.files.entries()){
                    const old=original.mmd.files[index];
                    if(old.name!==f.name||f.id===old.id||toOld.has(f.id))throw Error('asset '+mask+' '+index);
                    toOld.set(f.id,old.id);
                }
                const canonical=(key,val)=>{
                    if(typeof val==='string')return toOld.get(val)||val;
                    if(!val||typeof val!=='object'||Array.isArray(val))return val;
                    return Object.fromEntries(Object.keys(val).sort().map(k=>[k,val[k]]));
                };
                const ensure=(a,b,k)=>{
                    const left=JSON.stringify(a,canonical),right=JSON.stringify(b,canonical);
                    if(left===right)return;
                    let i=0;
                    while(i<left.length&&left[i]===right[i])i++;
                    throw Error(k+' '+mask+' at '+i+' '+left.slice(i-36,i+80)+' ≠ '+right.slice(i-36,i+80));
                };
                ensure(d,scene.mmdDirector,'Director');
                ensure({...p,snapshots:A.snapshots(scene),basis:A.sourceKey(copy)},plan,'Auto Show');
                ensure(s.stage,scene.stage,'décor');
                const nextScene=A.prepare(copy,{seed:600+mask,regenerate:true,mood:'calm'}).scene;
                ensure(d,nextScene.mmdDirector,'nouvelle génération');
                ensure(plan.locks,nextScene.autoShow.locks,'verrous');
                ensure(plan.overrides,nextScene.autoShow.overrides,'priorités');
                const active=A.effectiveDirector(nextScene);
                if(mask&2)ensure(d.slots,active.slots,'motion');
                if(mask&4)ensure(d.formations,active.formations,'positions');
                if(mask&8)ensure(scene.mmdDirector.cameraTrack,active.cameraTrack,'caméra');
                if(mask&16)ensure(scene.mmdDirector.lightTrack,active.lightTrack,'lumière');
                for(const [i,k] of A.TRACKS.entries())if(mask&(1<<i)){
                    ensure(p[fields[i]],nextScene.autoShow[fields[i]],'protection '+k);
                    const unlocked=A.prepare(copy,{unlock:[k],seed:121+mask,regenerate:true}).scene;
                    ensure(d,unlocked.mmdDirector,'copie déverrouillée '+k);
                    for(const other of A.TRACKS){
                        const flag=other!==k&&p.locks[other];
                        if(unlocked.autoShow.locks[other]!==flag||unlocked.autoShow.overrides[other]!==flag)
                            throw Error('Déverrouillage voisin '+mask+' '+k+' '+other);
                    }
                }
                ids.push([copy.id,mask,await PulseBundle.digest(new TextEncoder().encode(JSON.stringify(scene)))]);
            }
        }finally{await a.store.put('songs',source);}
        return ids;
    }""")
    check('32 lock sets restored through 32 full archives with new owners and new media IDs', len(records)==32)
    check('All 80 single unlocks preserved the other tracks and every authored Director key',
          sum(mask.bit_count() for _,mask,_ in records)==80)
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('All 32 scene digests, lock masks and manual overrides survived a cold read',
          p.evaluate("""async records=>{
        const a=PulseApp,A=PulseAutoShow;
        await a.showView('settings');
        for(const [id,mask,digest] of records){
            const copy=await a.store.get('songs',id);
            if(!copy||await PulseBundle.digest(new TextEncoder().encode(JSON.stringify(copy.scene)))!==digest)return false;
            const plan=A.prepare(copy,{regenerate:true,seed:1701}).scene.autoShow;
            for(const [i,k] of A.TRACKS.entries()){
                const locked=Boolean(mask&(1<<i));
                if(plan.locks[k]!==locked||plan.overrides[k]!==locked)return false;
            }
        }
        return true;
    }""",records))
