"""One uninterrupted HTTP journey for Bible §§3–10, with native audio interruption.
The audio is a local silent fixture, the note times for scoring are controlled.
"""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import wave
from project_http import project, check, READY, OUT

pcm=BytesIO()
with wave.open(pcm,'wb') as audio:
    audio.setparams((1,2,16000,0,'NONE',''))
    audio.writeframes(bytes(12*16000*2))

with project(880,620) as p, TemporaryDirectory() as temp:
    p.evaluate("PulseApp.settings.autoMapImport=false; PulseApp.settings.autoFaceImport=false")
    p.locator('#audioInput').set_input_files(dict(name='Révision.wav',mimeType='audio/wav',buffer=pcm.getvalue()))
    p.wait_for_function("!PulseApp.busy && PulseApp.song.title==='Révision'")
    check('Import local, édition et enregistrement de la partition',p.evaluate("""async()=>{
        const a=PulseApp,c=PulseCore;
        a.closeModal();
        await a.showView('editor');
        const ed=a.editor;
        ed.load(c.validateChart({id:'bible-chart',source:'manual',title:'Essai',difficulty:'NORMAL',notes:[]}));
        const before=structuredClone(ed.chart);
        ed.chart.notes=[{id:'one',time:1,lane:1},{id:'two',time:2,lane:2}];
        ed.commit(before);
        await ed.save();
        await a.showView('wardrobe');
        const owner=await a.store.get('songs',a.song.id);
        window.journey={id:a.song.id,notes:JSON.stringify(owner.charts[0].notes)};
        return owner.charts[0].notes.length===2 && owner.duration===12 && !!owner.audioAsset;
    }"""))
    check('Import des médias et ouverture du montage',p.evaluate("""async()=>{
        const a=PulseApp,files=[];
        for (const name of ['PENDULE.pmx','ANCRAGE.vmd'])
            files.push(new File([await (await fetch('examples/v27/'+name)).blob()],name));
        const pack=await a.importMMDFiles(files);
        journey.model=pack.files.find(f=>f.role==='model').id;
        journey.motion=pack.files.find(f=>f.role==='motion').id;
        const director=PulseDirector.normalizeDirector({version:20,count:1,duration:12,
          slots:[{modelAssetId:journey.model,motionAssetId:journey.motion,clips:[
            {id:'verse',start:0,end:12,motionAssetId:journey.motion,motionStart:.1,rate:1.25}]}],
          cameraTrack:[{time:0,yaw:25},{time:4,yaw:-20}],lightTrack:[{time:1,intensity:.8}],
          formations:[{time:1,positions:[[.5,0,1]]}]});
        const rows=PulseDirectorEdit.publication(a.song,director,pack.id);
        await a.store.atomic(rows);Object.assign(a.song,rows[0][1]);
        await a.openMMDDirector();
        return !!document.querySelector('#dSave') && a.song.scene.mmdDirector.cameraTrack[0].yaw===25;
    }"""))
    p.locator('#dSave').click()
    p.wait_for_function('!PulseApp.busy && !document.querySelector("#modal").open')
    p.evaluate("""async()=>{
        const a=PulseApp;
        a.settings.noFail=false;a.settings.inputOffset=0;a.settings.reduceMotion=true;a.applySettings();
        await a.showView('library');
        if(await a.startGame('play')===false)throw Error('démarrage');
        await a.audio.ctx.suspend();
    }""")
    p.wait_for_function('PulseApp.paused && !!document.querySelector("#resumeGame")')
    check('Une interruption audio exige une reprise explicite',p.evaluate("""async()=>{
        const a=PulseApp;await a.audio.ctx.resume();
        return a.paused && !a.audio.playing && a.view==='game' && a.audio.ctx.state==='running';
    }"""))
    p.locator('#resumeGame').click()
    p.wait_for_function('!PulseApp.paused && PulseApp.audio.playing')
    check('La prise normale produit le résultat attendu et un replay reproductible',p.evaluate("""async()=>{
        const a=PulseApp;
        window.setClock=t=>{a.audio.pause();a.audio.pausedAt=t};
        for(const lane of [1,2]){
            setClock(lane);a.pressSource('bible',lane);
            setClock(lane+.01);a.releaseSource('bible');
        }
        setClock(4);a.engine.update(4);
        const end=await a.finish();
        journey.records=JSON.stringify(await a.store.all('scores'));
        return end.result.score===2000 && PulseCore.simulateReplay(end.replay).score===2000
            && JSON.parse(journey.records).some(x=>x.songId===journey.id && x.score===2000);
    }"""))
    p.locator('#watchReplay').click()
    p.wait_for_function("!PulseApp.busy && PulseApp.mode==='replay' && PulseApp.view==='game'")
    check('Visionnage et aide conservent le record normal',p.evaluate("""async()=>{
        const a=PulseApp;
        setClock(4);a.advanceReplay(4);const watched=await a.finish();
        await a.showView('library');await a.startGame('autoplay');
        setClock(4);a.engine.update(4);await a.finish();
        await a.showView('settings');
        return watched.result.score===2000 && JSON.stringify(await a.store.all('scores'))===journey.records;
    }"""))
    with p.expect_download() as info:
        p.evaluate("async()=>{await PulseApp.exportBundle(PulseApp.song)}")
    saved=Path(temp)/'repetition.pulsebundle'
    info.value.save_as(saved)
    original=p.evaluate('journey')
    p.reload()
    p.wait_for_function(READY)
    p.evaluate("PulseApp.showView('settings')")
    p.locator('#backupInput').set_input_files(saved)
    p.wait_for_selector('#confirmRestore')
    p.locator('#confirmRestore').click()
    p.wait_for_function("!PulseApp.busy && !document.querySelector('#modal').open")
    p.reload()
    p.wait_for_function(READY)
    check('Restauration en copie des notes, des références, des clés et du score après rechargement',
          p.evaluate("""async old=>{
        const a=PulseApp,copies=a.songs.filter(s=>s.title==='Révision'),s=copies.find(s=>s.id!==old.id);
        if(copies.length!==2||!s)return false;
        await a.selectSong(s.id);
        const d=s.scene.mmdDirector,k=d.slots[0],assets=s.scene.mmd.files;
        return s.charts.length===1 && JSON.stringify(s.charts[0].notes)===old.notes
            && k.modelAssetId!==old.model && k.motionAssetId!==old.motion
            && assets.find(f=>f.role==='model').id===k.modelAssetId
            && assets.find(f=>f.role==='motion').id===k.clips[0].motionAssetId
            && (await a.store.get('assets',s.audioAsset)).blob.size===384044
            && d.cameraTrack[1].yaw===-20 && d.lightTrack[0].intensity===.8
            && d.formations[0].positions[0][0]===.5 && k.clips[0].rate===1.25
            && a.scores.some(r=>r.songId===s.id && r.score===2000)
            && a.stage.director?.models?.length===1 && a.stage.gl.getError()===0;
    }""",original))
