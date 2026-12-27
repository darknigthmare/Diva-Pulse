"""SAV-08: open historical packs in the actual game and retain authored fields and media."""
from hashlib import sha256
import json
from pathlib import Path
from project_http import project, check, ROOT, READY, OUT

fixture = ROOT/'tests/fixtures/versions'
sources = json.loads((fixture/'origin.json').read_text())
cases = [(row['profile'],row['exporter'],fixture/row['pack']) for row in sources]
for row in sources:
    assert sha256((fixture/row['pack']).read_bytes()).hexdigest()==row['sha256']
cases.extend([
    (25,25,ROOT/'qa/v25/features/roundtrip.pulsebundle'),
    (25,25,ROOT/'qa/v25/features/read-only-rescue.pulsebundle'),
    (26,26,ROOT/'qa/v26/features/facial-rescue.pulsebundle'),
    (27,27,ROOT/'qa/v27/features/dynamics-backup.pulsebundle'),
    (28,28,ROOT/'qa/v28/features/recovery.pulsepack'),
    (28,28,ROOT/'qa/v28/features/recovery.pulsebundle')
])

PREVIEW = """async path=>{
    const a=PulseApp;
    const r=await fetch(path);
    if(!r.ok)throw Error(path);
    const file=new File([await r.blob()],path.split('/').pop());
    const binary=path.endsWith('.pulsebundle');
    const {raw,blobs}=binary?await PulseBundle.unpack(file):{raw:JSON.parse(await file.text())};
    const assets=new Map();
    for(const row of raw.assets){
        const blob=binary?blobs.get(row.id):PulseServices.base64ToBlob(row.data,row.type);
        assets.set(row.id,await PulseBundle.hashes(blob));
    }
    const commits=[];
    const off=a.store.watch(e=>{if(e.type==='commit')commits.push(e.rows)});
    window.probe={raw,assets,commits,off,before:a.songs.length};
    await a.restoreBackup(file);
    return document.getElementById('modal').open&&!!document.getElementById('confirmRestore')&&!commits.length;
}"""

COMPARE = """async()=>{
    const a=PulseApp,{raw,assets,commits,off,before}=probe;
    off();
    delete window.probe;
    if(commits.length!==1||document.getElementById('modal').open||a.songs.length!==before+raw.songs.length)
        throw Error('Commit count '+commits.length+' '+document.getElementById('toast').textContent);
    const stored=table=>commits[0].filter(([key])=>key===table).map(([,value])=>value);
    const next=stored('songs'),media=stored('assets'),settings=stored('settings');
    const ids=new Map(),failures=[];
    function bind(old,now){
        if(!now||now===old||ids.has(old)&&ids.get(old)!==now)throw Error('Missing remap '+old);
        ids.set(old,now);
    }
    raw.songs.forEach((s,i)=>{
        bind(s.id,next[i].id);
        if(s.scene?.mmd)bind(s.scene.mmd.id,next[i].scene.mmd.id);
    });
    let bytes=0,fields=0,drafts=0;
    for(const [i,row] of raw.assets.entries()){
        const asset=media[i];
        bind(row.id,asset.id);
        const copy=await a.store.get('assets',asset.id);
        if(copy.name!==row.name||copy.kind!==row.kind||
            JSON.stringify(await PulseBundle.hashes(copy.blob))!==JSON.stringify(assets.get(row.id)))
            throw Error('Media mismatch '+row.name);
        bytes+=copy.blob.size;
    }
    // A migration can add defaults. It must not lose any of the original fields.
    function subset(old,now,path){
        if(now===old||ids.has(old)&&ids.get(old)===now){fields++;return;}
        if(old&&typeof old==='object'&&now&&typeof now==='object'){
            if(Array.isArray(old)&&(!Array.isArray(now)||old.length!==now.length))
                failures.push(path+' length '+old.length+' / '+now.length);
            for(const [key,value] of Object.entries(old))subset(value,now[key],path+'.'+key);
        }else failures.push(path+' '+String(old).slice(0,60)+' / '+String(now).slice(0,60));
    }
    for(const [i,s] of raw.songs.entries()){
        const dest=await a.store.get('songs',ids.get(s.id));
        const expected=structuredClone(s);
        if(expected.scene?.autoShow){
            const show=dest.scene.autoShow;
            // Only the two derived fingerprints can change with the new IDs.
            const snapshots=PulseAutoShow.snapshots(dest.scene);
            if(!show||show.packId!==(dest.scene.mmd?.id||null)||
               show.basis!==PulseAutoShow.sourceKey(dest)||
               Object.entries(snapshots).some(([k,v])=>v!==show.snapshots[k]))
                throw Error('Inconsistent plan provenance '+i);
            expected.scene.autoShow.basis=show.basis;
            expected.scene.autoShow.snapshots=snapshots;
        }
        subset(expected,dest,'songs.'+i);
        const references=[dest.audioAsset,dest.videoAsset,...PulseDirector.assetReferences(dest.scene)].filter(Boolean);
        if(references.some(id=>!media.some(m=>m.id===id)))throw Error('Foreign media reference in '+i);
    }
    const keys=[];
    for(const group of ['drafts','directorDrafts','physicsDrafts','faceDrafts']){
        for(const entry of raw[group]||[]){
            const owner=ids.get(entry.songId);
            const prefix={drafts:'draft:',directorDrafts:'director-draft:',
                physicsDrafts:'physics-draft:',faceDrafts:'face-draft:'}[group];
            const key=prefix+owner+(group==='drafts'?':'+entry.originalId:'');
            const saved=await a.store.get('settings',key);
            if(!saved||!settings.some(s=>s.id===key)||saved.songId!==owner)throw Error('Missing '+group);
            const {id,...authored}=entry;
            subset(authored,saved,group);
            keys.push(key);
            drafts++;
        }
    }
    const replaced=raw.songs.map(s=>ids.get(s.id));
    return {songs:next.length,media:media.length,fields,bytes,drafts,failures:failures.slice(0,16),keys,replaced};
}"""

report=[]
with project(760,560) as p:
    p.evaluate("PulseApp.showView('settings')")
    owners=[]
    drafts=[]
    for profile,version,path in sorted(cases):
        label=f'{profile} / V{version} / {path.name}'
        check('No write before review '+label,p.evaluate(PREVIEW,path.relative_to(ROOT).as_posix()))
        p.click('#confirmRestore')
        p.wait_for_function('!PulseApp.busy')
        data=p.evaluate(COMPARE)
        drafts.extend(data.pop('keys'))
        owners.extend(data.pop('replaced'))
        print(label,data)
        report.append({'profile':profile,'version':version,'pack':path.name,'sha256':sha256(path.read_bytes()).hexdigest(),**data})
    # The bundle written after reboot must also contain the same full values
    # (including defaults), not merely the same owners. Compare canonical JSON.
    def fingerprint(archive):
        return p.evaluate("""async ([ids,keys,archive])=>{
            const a=PulseApp;
            const canon=(k,v)=>(v&&typeof v==='object'&&!Array.isArray(v))
                ?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v;
            const hash=v=>PulseBundle.digest(new TextEncoder().encode(JSON.stringify(v,canon)));
            const old={};
            if(archive){
                const {data,assets}=await a.buildBackupData();
                const {raw,blobs}=await PulseBundle.unpack(await PulseBundle.pack(data,assets));
                for(const row of [...raw.songs,...raw.drafts,...raw.directorDrafts,...raw.physicsDrafts,...raw.faceDrafts])
                    if(ids.includes(row.id)||keys.includes(row.id))old[row.id]=await hash(row);
                for(const [id,blob] of blobs)old[id]=await PulseBundle.hashes(blob);
            }else{
                for(const id of ids)old[id]=await hash(await a.store.get('songs',id));
                for(const key of keys)old[key]=await hash(await a.store.get('settings',key));
                for(const {id,blob} of await a.store.all('assets'))old[id]=await PulseBundle.hashes(blob);
            }
            return old;
        }""",[owners,drafts,archive])
    hashes=fingerprint(False)
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('Reopening preserves every owner and every recovery key in a new complete export',p.evaluate("""async ([ids,keys])=>{
        const a=PulseApp;
        await a.showView('settings');
        const {data,assets}=await a.buildBackupData();
        const raw=(await PulseBundle.unpack(await PulseBundle.pack(data,assets))).raw;
        const found=new Set([...raw.drafts,...raw.directorDrafts,...raw.faceDrafts,...raw.physicsDrafts].map(d=>d.id));
        return !a.quarantinedSongs.length&&ids.every(id=>raw.songs.some(s=>s.id===id))&&keys.every(k=>found.has(k));
    }""",[owners,drafts]))
    current=fingerprint(True)
    changed=[key for key,v in hashes.items() if current.get(key)!=v]
    if changed:
        print('Re-export differences',changed[:6],len(changed))
    check('Every song, draft and media block is stable in the new bundle',not changed)
    check('No overwritten owner',len(set(owners))==len(owners) and len(set(drafts))==len(drafts))
    summary={'buildSha256':sha256((ROOT/'index.html').read_bytes()).hexdigest(),'browser':p.context.browser.version,
             'scope':'Profiles 22 and 23 use the matching original media exported by V24. Other profiles use their own exporter.',
             'cases':report}
    (OUT/'history.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
    check('All checked fields, media and recovery references survived',not any(r['failures'] for r in report))
