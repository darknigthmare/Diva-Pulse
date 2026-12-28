"""ARC-04. Real file import paths must fail before publication, even with a valid outer document."""
import json
from project_http import project, check, READY


PROBE = r"""async()=>{
    const a=PulseApp,C=PulseCore,B=PulseBundle;
    await a.showView('settings');
    const chart=C.validateChart({id:'c',notes:[{id:'one',time:1,lane:1}]});
    const song={id:'owner',title:'import',duration:3,charts:[chart],scene:{}};
    const track={version:25,mode:'manual',duration:3,keys:[{time:2,open:.5}]};
    const owner={songId:song.id,cursor:1,updated:1};
    const json=(doc,name='music.json')=>new File([JSON.stringify(doc)],name,{type:'application/json'});
    const fixture=async name=>{
        const r=await fetch('examples/'+name);
        if(!r.ok)throw Error('Missing fixture '+name);
        return new Uint8Array(await r.arrayBuffer());
    };
    const [pmx,pmd,glb,vmd]=await Promise.all(['orbite/Vela.pmx','orbite/Kilo.pmd',
        'MANNEQUIN_QA_ANIME.glb','v19/MOTION_A.vmd'].map(fixture));
    const valid=new File([pmd],'valid.pmd');
    new DataView(pmx.buffer).setFloat32(4,2.05,true);
    new DataView(pmd.buffer).setFloat32(3,2,true);
    vmd.set(new TextEncoder().encode('Vocaloid Motion Data 0003'));
    const bytes=PulseCore.exportMIDI(chart);
    function replace(data,from,to){
        if(from.length!==to.length)throw Error('Bad patch');
        const needle=new TextEncoder().encode(from);
        const offset=data.findIndex((b,i)=>b===needle[0]&&needle.every((v,k)=>data[i+k]===v));
        if(offset<0)throw Error('Missing test token '+from);
        data.set(new TextEncoder().encode(to),offset);
    }
    replace(bytes,'"version":4','"version":9');
    replace(glb,'"2.0"','"3.0"');
    const results=[];
    const state=()=>JSON.stringify([a.song.id,a.songs,a.scores,a.catalogState,a.pendingMIDI]);
    const original=state(),before=a.song;
    const db=a.store.db,tx=db.transaction.bind(db);
    if(!(db instanceof IDBDatabase)||a.store.readOnly||!a.stage.available)throw Error('Missing WebGL2 or writer');
    window.importCounters={writes:0,commits:0};
    db.transaction=function(names,mode,...rest){
        if(mode==='readwrite')importCounters.writes++;
        return tx(names,mode,...rest);
    };
    a.store.watch(e=>{if(e.type==='commit')importCounters.commits++});
    const toast=a.toast.bind(a);
    window.importMessages=[];
    a.toast=(text,...rest)=>{importMessages.push(text);return toast(text,...rest);};
    async function rejects(label,fn,pattern){
        let error;
        try{await fn();}catch(e){error=e.message;}
        const same=before===a.song&&state()===original;
        const clean=!importCounters.writes&&!importCounters.commits;
        const open=document.getElementById('modal').open;
        if(!error||!pattern.test(error)||!same||!clean||open){
            throw Error(JSON.stringify({label,error,same,open,counts:importCounters}));
        }
        results.push(label);
    }
    const next={...chart,version:99};
    const faceTrack={...track,version:29};
    const catalog=entries=>({format:'DIVA-PULSE-CHART-CATALOG',version:1,entries});
    await rejects('chart envelope',()=>a.importChart(json({version:5,chart})),/Version de partition/);
    await rejects('nested chart',()=>a.importChart(json({version:4,chart:next})),/Version de partition/);
    await rejects('nested scene',()=>a.importChart(json({chart,scene:{faceTrack}})),/faceTrack.*[Vv]ersion/);
    await rejects('CSV',()=>a.importChart(new File(['time,laneCount\n1,0'],'bad.csv')),/CSV/);
    await rejects('MIDI',()=>a.importChart(new File([bytes],'bad.mid')),/Version de partition/);
    await rejects('catalogue',()=>a.importCatalog(json({...catalog([]),version:2})),/catalogue.*1/i);
    await rejects('catalogue chart',()=>a.importCatalog(json(catalog([{charts:[next]}]))),/Version de partition/);
    await rejects('glTF',()=>a.importModel(new File([glb],'bad.glb')),/Version glTF/);
    await rejects('PMX',()=>a.importMMDFiles([new File([pmx],'bad.pmx')]),/Version PMX/);
    await rejects('PMD',()=>a.importMMDFiles([new File([pmd],'bad.pmd')]),/Version PMD/);
    await rejects('model and VMD',()=>a.importMMDFiles([valid,new File([vmd],'bad.vmd')]),/bad\.vmd.*version/i);
    await rejects('VPD',()=>a.importMMDFiles([valid,new File(['Vocaloid Pose Data file 9000\n'],'bad.vpd')]),/bad\.vpd.*VPD/);
    for(const [label,extra,pattern] of [
        ['track',{songs:[{...song,scene:{faceTrack}}]},/scene\.faceTrack.*[Vv]ersion/],
        ['dynamic settings',{songs:[{...song,scene:{secondaryPhysics27:{version:'27'}}}]},/secondaryPhysics27.*[Vv]ersion/],
        ['facial draft',{faceDrafts:[{...owner,track,version:99}]},/faceDrafts.*[Vv]ersion/],
        ['physics draft',{physicsDrafts:[{...owner,version:99,settings:{},baseSignature:'x'}]},/physicsDrafts.*[Vv]ersion/],
        ['catalogue entry',{catalog:[{charts:[next]}]},/catalog.*partition/]
    ]){
        const raw={format:'DIVA-PULSE-LIBRARY',version:5,songs:[song],assets:[],...extra};
        await rejects('JSON '+label,()=>a.restoreBackup(json(raw,'test.pulsepack')),pattern);
        const file=new File([await B.pack(raw,[])],'test.pulsebundle');
        await rejects('binary '+label,()=>a.restoreBackup(file),pattern);
    }
    return {results,counts:importCounters};
}"""


with project() as page:
    counts=page.evaluate(PROBE)
    print(counts,flush=True)
    check("22 rejected imports keep selections, songs and scores without any readwrite transaction",
          len(counts['results'])==22 and counts['counts']==dict(writes=0,commits=0))

    # A rejected replay must not select the other song whose identity it carries.
    other=page.evaluate("PulseApp.songs.find(s=>s.id!==PulseApp.song.id&&s.demoId).demoId")
    replay=dict(format='DIVA-PULSE-REPLAY',version=2,demoId=other,inputs=[],
                chart=dict(notes=[dict(time=1,lane=0)]))
    page.set_input_files('#replayInput',dict(name='test.json',mimeType='application/json',
                                              buffer=json.dumps(replay).encode()))
    page.wait_for_function(READY)
    check("Replay version fails before switching songs or opening a player",
          page.evaluate("""id=>PulseApp.song.demoId!==id&&importMessages.at(-1)?.includes('Version de replay')
            &&!importCounters.writes&&!importCounters.commits&&!document.getElementById('modal').open""",other))

    def face_file(data):
        page.set_input_files('#faceImport25',dict(name='voice.pulseface.json',mimeType='application/json',
                                                   buffer=json.dumps(data).encode()))
        page.wait_for_function(READY)
        page.evaluate("async()=>{await PulseApp.faceDraftWrite}")

    page.evaluate("PulseApp.openFaceTrack()")
    page.wait_for_selector('#faceSave25')
    raw=dict(format='DIVA-PULSE-FACE',version=25,
             track=dict(mode='manual',version=25,duration=3,keys=[dict(time=2,open=.72)]))
    face_file(raw)
    check("Accepted face file populates only the recoverable draft",page.evaluate("""async()=>{
        const a=PulseApp,d=await a.getFaceRecovery(a.song);
        const stored=await a.store.get('settings','face-draft:'+a.song.id);
        window.beforeFace=JSON.stringify([d,stored,a.song,a.stage.faceTrack]);
        window.faceWrites=JSON.stringify(importCounters);
        return stored?.track?.keys[0]?.open===.72&&d?.track?.keys[0]?.open===.72
            &&a.stage.faceTrack.keys[0].open===.72&&!a.song.scene.faceTrack;
    }"""))
    for data,reason in [
        ({**raw,'version':29},'DIVA-PULSE-FACE'),
        ({**raw,'track':{**raw['track'],'version':99}},'Version de piste'),
        ({**raw,'track':{**raw['track'],'emotion':'joy'}},'minimale V27'),
        ({**raw,'track':{**raw['track'],'format':'unknown'}},'Format de piste')
    ]:
        page.evaluate("importMessages.length=0")
        face_file(data)
        check("Face editor and saved work survive "+reason,page.evaluate("""async reason=>{
            const a=PulseApp,d=await a.getFaceRecovery(a.song);
            const stored=await a.store.get('settings','face-draft:'+a.song.id);
            return importMessages.at(-1)?.includes(reason)&&beforeFace===JSON.stringify([d,stored,a.song,a.stage.faceTrack])
                &&faceWrites===JSON.stringify(importCounters)&&document.getElementById('modal').open
                &&!document.getElementById('faceImport25').value;
        }""",reason))
    raw['track']['keys'][0]['open']=.28
    face_file(raw)
    check("A corrected file with the same name can be retried",page.evaluate("""async()=>{
        const a=PulseApp;
        return (await a.getFaceRecovery(a.song)).track.keys[0].open===.28&&!a.song.scene.faceTrack;
    }"""))
