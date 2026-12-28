"""Annotate a PMM motion, save an unchanged VMD copy and restore its project."""
from project_http import project, check, READY

with project(880,720) as p:
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        const zip=new File([await (await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip');
        await a.importMMDFiles([zip]);
        const id=a.song.scene.mmdDirector.slots[0].motionAssetId;
        await a.saveMotionSync({[id]:{bpm:125,firstBeat:.125,loopBeats:8}});
        const src=a.song.scene.mmd.files.find(m=>m.id===id);
        window.base={id,scene:JSON.stringify(a.song.scene),sync:structuredClone(src.info.sync)};
        document.getElementById('openMotionDesk').click();
    }""")
    p.wait_for_function('!a.busy && !mdWorkspace.hidden')
    p.click('#mdFeet summary')
    p.select_option('#mdDetected','0')
    p.check('#mdTwin')
    p.click('#mdMarks summary')
    p.fill('#mdMarkLabel','Refrain · Appui à deux')
    p.click('#mdMarkSave')
    check('An annotation only touches the draft',p.locator('#mdMarked option').count()==2
          and p.is_enabled('#mdSave') and p.evaluate('JSON.stringify(a.song.scene)===base.scene'))
    p.click('#mdMarkSave')
    check('Duplicate intervals are refused and do not enter undo history',
          'existe déjà' in p.inner_text('#mdStatus') and p.locator('#mdMarked option').count()==2)
    p.select_option('#mdMarked','0')
    p.fill('#mdMarkLabel','Balcon <舞台>')
    p.fill('#mdA','13')
    p.uncheck('#mdSole')
    p.click('#mdMarkSave')
    p.select_option('#mdMarked','0')
    check('A label, switches, frame and double support remain editable',
          p.input_value('#mdMarkLabel')=='Balcon <舞台>' and p.input_value('#mdFrame')=='13'
          and not p.is_checked('#mdSole') and p.is_checked('#mdTwin'))
    p.click('#mdMarkDrop')
    check('Removal is undoable',p.locator('#mdMarked option').count()==1)
    p.click('#mdUndo')
    check('Undo recovers the mark',p.locator('#mdMarked option').count()==2)
    p.check('#mdActivate')
    p.click('#mdSave')
    p.wait_for_function('!modal.open||!mdSave.disabled')
    if p.evaluate('modal.open'):
        raise AssertionError(p.inner_text('#mdStatus'))
    check('The re-exported motion keeps all frames, curves, switches and the confirmed beat grid',
          p.evaluate("""async()=>{
              const s=a.song.scene,id=s.mmdDirector.slots[0].motionAssetId;
              const m=id=>s.mmd.files.find(f=>f.id===id).info;
              const bytes=async id=>await (await a.store.get('assets',id)).blob.arrayBuffer();
              const parse=async id=>PulseMMD.parseVmd(await bytes(id),{full:true});
              const b=await parse(base.id),o=await parse(id);
              for(const k of ['bones','morphs','displays']){
                  const ordering=(x,y)=>x.frame-y.frame||String(x.name).localeCompare(String(y.name));
                  if(JSON.stringify(o[k].sort(ordering))!==JSON.stringify(b[k].sort(ordering)))throw Error(k);
              }
              return id!==base.id&&!m(base.id).stance&&m(id).stance.ranges.length===1&&
                  JSON.stringify(m(id).sync)===JSON.stringify(base.sync);
          }"""))
    check('The backup checks mark versions, lengths and boolean fields before any write',
          p.evaluate("""async()=>{
             const B=PulseBundle;
             const file=new File([await a.exportBundle(a.song)],'Appuis.pulsebundle');
             const {raw}=await B.unpack(file),original=structuredClone(raw);
             const t=raw.songs[0].scene.mmd.files.find(m=>m.info?.stance);
             if(!t)return false;
             window.savedLabel=t.info.stance.ranges[0].label;
             const all=structuredClone(t.info.stance);
             for(const bad of [{version:9},{ranges:Array(130).fill({})},
                 {ranges:[{...all.ranges[0],sole:1}]},{ranges:[{...all.ranges[0],from:61}]}]){
                t.info.stance={...all,...bad};
                try{B.validateLibrary(raw);return false;}catch(e){if(!/stance|appui/.test(e.message))throw e;}
             }
             B.validateLibrary(original);
             window.before=a.songs.map(s=>s.id);
             await a.restoreBackup(file);
             return modal.open&&!!document.getElementById('confirmRestore');
          }"""))
    p.click('#confirmRestore')
    p.wait_for_function('!a.busy&&!modal.open&&a.songs.length>before.length')
    check('New IDs still point to the named stance and validated BPM',
          p.evaluate("""async()=>{
            const restored=a.songs.find(s=>!before.includes(s.id));
            const id=restored.scene.mmdDirector.slots[0].motionAssetId;
            const meta=restored.scene.mmd.files.find(m=>m.id===id)?.info;
            const mark=meta?.stance?.ranges[0];
            const oldRecord=await a.store.get('songs',before.find(old=>a.songs.find(s=>s.id===old)?.scene?.mmd?.assetIds.includes(base.id)));
            return oldRecord&&!oldRecord.scene.mmd.assetIds.includes(id)&&id!==base.id&&
                mark?.label===savedLabel&&mark.from===13&&mark.both&&!mark.sole&&meta.sync.bpm===125;
          }"""))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('Both projects retain the annotations after a cold read',
          p.evaluate("""async()=>{
            const projects=PulseApp.songs.filter(s=>s.scene?.mmd?.files?.some(f=>
                f.info?.stance?.ranges?.some(k=>k.label==='Balcon <舞台>')));
            return projects.length===2&&new Set(projects.map(s=>s.scene.mmdDirector.slots[0].motionAssetId)).size===2;
          }"""))
