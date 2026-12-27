"""SAV-06/09/11 and ARC-04. Native Chromium transactions, file downloads, storage cap and GL."""
from pathlib import Path
from tempfile import TemporaryDirectory
from project_http import project, check, READY

with TemporaryDirectory() as temp, project(quota=2*1024*1024) as p:
    p.evaluate("PulseApp.showView('settings')")
    check('Chart and replay reject future versions before publishing', p.evaluate("""async()=>{
        const a=PulseApp,c=a.chart,before=JSON.stringify(a.song),errors=[];
        const probe=async f=>{try{await f()}catch(e){errors.push(e.message)}};
        for(const doc of [{...c,version:9},{format:'Other',chart:c},
            {...c,scene:{mmdDirector:{version:52,slots:[]}}}])
            await probe(()=>a.importChart(new File([JSON.stringify(doc)],'Test.pulse.json')));
        await probe(()=>PulseCore.validateReplay({format:'DIVA-PULSE-REPLAY',version:7,chart:c,inputs:[]}));
        return errors.length===4 && errors.every(e=>/version|format/i.test(e)) && JSON.stringify(a.song)===before;
    }"""))
    check('A GLB remains drawable throughout failed GPU load and native abort',p.evaluate("""async()=>{
        const a=PulseApp,s=a.stage,g=s.gl;
        const b=await (await fetch('examples/MANNEQUIN_QA_ANIME.glb')).blob();
        await a.importModel(new File([b],'first.glb'));
        const first=s.custom,id=a.modelLoaded,vao=first.geos[0].vao,store=a.store,db=store.db;
        const before=(await store.all('assets')).length;
        const rejected=async f=>{try{await f();return false}catch{return true}};
        const tx=db.transaction.bind(db);
        let aborted=false;
        db.transaction=(names,mode,...etc)=>{
            const t=tx(names,mode,...etc);
            if(mode==='readwrite' && [...names].includes('assets')){
                const req=t.objectStore('songs').get(a.song.id);
                req.onsuccess=()=>{t.abort();aborted=true};
            }
            return t;
        };
        const failed=await rejected(()=>a.importModel(new File([b],'next.glb')));
        db.transaction=tx;
        const refused=await rejected(()=>a.importModel(new File(['broken'],'broken.glb')));
        s.render(.25,120,{preview:true});
        return failed && aborted && refused && g.isVertexArray(vao) && s.custom===first
            && id===a.modelLoaded && a.song.scene.modelAsset===id && g.getError()===g.NO_ERROR
            && (await store.get('songs',a.song.id)).scene.modelAsset===id && (await store.all('assets')).length===before;
    }"""))
    p.select_option('#backupDays','7')
    p.wait_for_function("!PulseApp.busy && !document.querySelector('#backupDays').disabled")
    result=p.evaluate("""async()=>{
        const a=PulseApp,store=a.store,changed={...a.song,title:'Must not be committed'};
        let error;
        try{await store.atomic([['songs',changed],['assets',{id:'overflow',blob:new Blob([new Uint8Array(8*1024*1024)]),data:new Uint8Array(8*1024*1024)}]])}
        catch(e){error=[e.name,e.message]}
        const old=await store.get('songs',a.song.id);
        return {error,intact:old.title===a.song.title && !(await store.get('assets','overflow'))};
    }""")
    check('A limited Chromium profile raises quota and rolls back both stores',
          (result.get('error') or [None])[0]=='QuotaExceededError' and 'Stockage plein' in result['error'][1] and result['intact'])
    with p.expect_download() as info:
        p.locator('#backupFull').click()
    saved=Path(temp)/'Secours.pulsebundle'
    info.value.save_as(saved)
    p.wait_for_function('!PulseApp.busy')
    check('Export remains available when the writing quota is reached',
          saved.read_bytes().startswith(b'PULSEB25') and p.evaluate("""async()=>{
              const a=PulseApp,clock=await a.store.get('settings','backup-reminder');
              return !clock?.checked && a.lastBundleExport.assets>0;
          }"""))
    damaged=bytearray(saved.read_bytes())
    damaged[-1]^=1
    p.locator('#backupFile').set_input_files(dict(name='broken.pulsebundle',mimeType='application/octet-stream',
                                                   buffer=bytes(damaged)))
    p.wait_for_function("!PulseApp.busy && document.querySelector('#backupLog').textContent.includes('interrompu')")
    check('A corrupt export cannot silence the reminder', p.evaluate("""async()=>{
        const r=await PulseApp.store.get('settings','backup-reminder');
        return !r.checked && r.days===7 && PulseBackupReminder.due(r,r.since+604800000);
    }"""))
    p.locator('#backupFile').set_input_files(saved)
    p.wait_for_function("!PulseApp.busy && document.querySelector('#backupLog').textContent.includes('Copie intègre')")
    p.reload()
    p.wait_for_function(READY)
    p.wait_for_function("document.querySelector('#backupDays').value==='7'")
    check('File re-read, verification date and previous model survive reload',p.evaluate("""async()=>{
        const a=PulseApp,r=await a.store.get('settings','backup-reminder');
        return r?.checked>0 && !PulseBackupReminder.due(r,Date.now()) && a.stage.custom?.name==='first.glb';
    }"""))
    p.evaluate("PulseApp.showView('settings')")
    p.select_option('#backupDays','0')
    p.wait_for_function('!PulseApp.busy')
    check('Local reminders can be disabled',p.evaluate("""async()=>{
        const r=await PulseApp.store.get('settings','backup-reminder');
        return !r.days && !PulseBackupReminder.due(r,Date.now()+1e10);
    }"""))
