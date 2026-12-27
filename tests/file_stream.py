"""PER-03: use a real Chromium FileSystemWritableFileStream on an isolated local volume.
Only the UI picker is substituted with the origin's own temporary file handle.
"""
from project_http import check
from resource_probe import isolated_browser

with isolated_browser() as launch:
    p=launch()
    result=p.evaluate("""async()=>{
        const directory=await navigator.storage.getDirectory();
        window.file=await directory.getFileHandle('Copie.pulsebundle',{create:true});
        const writer=await file.createWritable();
        await writer.write('ancienne copie');await writer.close();
        const job=new AbortController(),parts=[];
        const blob=new Blob([new Uint8Array(3*1048576+50)]);
        let code='';
        try{
            await PulseBundle.writeFile(file,blob,{signal:job.signal,onProgress:n=>{
                parts.push(n);job.abort();
            }});
        }catch(e){code=e.name;}
        return [code,parts,await (await file.getFile()).text()];
    }""")
    check('Cancelling a native write keeps the previous file',result==['AbortError',[1048576],'ancienne copie'])
    check('No unrelated media read while exporting a single song',p.evaluate("""async()=>{
        const blob=await (await fetch('examples/CONTROLE_120_BPM.wav')).blob();
        const ids=['a','b','unused'];
        for(const id of ids)await a.store.put('assets',{id,name:id+'.wav',kind:'audio',blob});
        for(const id of ids.slice(0,2)){
            const song={...structuredClone(a.song),id:'copy-'+id,title:'Mire '+id,
                builtin:false,demoId:null,audioAsset:id};
            await a.store.put('songs',song);
            a.songs.push(song);
        }
        const all=a.store.all.bind(a.store),get=a.store.get.bind(a.store),reads=[];
        a.store.all=s=>{if(s==='assets')throw Error('Médias sans rapport');return all(s);};
        a.store.get=(s,id)=>{if(s==='assets')reads.push(id);return get(s,id);};
        const {assets}=await a.buildBackupData(a.songs.at(-1));
        a.store.all=all;a.store.get=get;
        return assets.length===1 && reads.join(',')==='b';
    }"""))
    check('Selection button is available when supported',p.locator('#backupDirect').is_visible())
    p.evaluate("""()=>{
        window.showSaveFilePicker=async options=>{
            window.picked={name:options.suggestedName,gesture:navigator.userActivation.isActive};
            return file;
        };
    }""")
    p.click('#backupDirect')
    p.wait_for_function("!a.busy && !document.getElementById('backupDirect').disabled")
    check('Real bytes are read back before the reminder is acknowledged',p.evaluate("""async()=>{
        const fileData=await file.getFile();
        const copy=await PulseBundle.unpack(fileData);
        const state=await a.store.get('settings','backup-reminder');
        return picked.gesture && picked.name.endsWith('.pulsebundle') &&
            a.lastBundleExport?.verified && a.lastBundleExport?.bytes===fileData.size &&
            fileData.size>600000 && copy.blobs.size===2 && !copy.blobs.has('unused') &&
            state.checked>=state.exported && state.exported>0 && fileData.name==='Copie.pulsebundle';
    }"""))
    p.evaluate("""()=>{
        window.lastCheck=a.lastBundleExport;
        window.showSaveFilePicker=async()=>{throw new DOMException('Annulé','AbortError');};
    }""")
    p.click('#backupDirect')
    p.wait_for_function("!document.getElementById('backupDirect').disabled")
    check('Dismissing the picker preserves the acknowledged copy',
          p.evaluate("a.lastBundleExport===lastCheck && !a.busy"))
    result=p.evaluate("""async()=>{
        const state=await a.store.get('settings','backup-reminder');
        const other={name:'Autre.pulsebundle',createWritable:()=>file.createWritable(),
            getFile:async()=>new Blob(['corrompu'])};
        let reason;
        try{await a.exportBundle(null,{handle:other});}catch(error){reason=error.message;}
        const after=await a.store.get('settings','backup-reminder');
        return [!!reason,a.lastBundleExport===lastCheck,after.checked===state.checked,after.exported>state.exported];
    }""")
    check('Failed readback cannot stamp a newer verification date or claim success',all(result))
    p.context.close()
