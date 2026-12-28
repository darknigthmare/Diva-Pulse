"""ARC-01. Exercise the installed song pipeline against a real IDBDatabase."""
from project_http import project, check


with project() as page:
    probe=page.evaluate("""async()=>{
        const a=PulseApp,s=a.store,db=s.db;
        if(!s.persistent||s.readOnly||!(db instanceof IDBDatabase))throw Error('Missing writer');
        await a.showView('settings');
        const make=id=>({id,title:'Study '+id,duration:12,bpm:120,charts:[
            PulseCore.validateChart({id:'c',notes:[{time:1,lane:1},{time:7,lane:2}]})
        ],scene:{stage:'arena',dance:'step',camera:'auto',events:[]}});
        const data=await (await fetch('examples/orbite/Kilo.pmd')).blob();
        const cast=make('owner');
        cast.scene.mmd={id:'pack',assetIds:['actor'],files:[
            {id:'actor',name:'Kilo.pmd',role:'model',info:{}}]};
        await s.atomic([['assets',{id:'actor',blob:data}],['songs',cast],
            ['settings',{id:'temp'}],['scores',{id:'old',score:40}]]);
        Object.assign(a.settings,{mmdDefaultSourceId:'owner',autoShowImport:true});
        const events=[],counts={},ids=[];
        s.watch(e=>events.push(e.type));
        const build=PulseAutoShow.prepare;
        PulseAutoShow.prepare=(song,opts)=>{
            counts[song.id]=(counts[song.id]??0)+1;
            return build(song,opts);
        };
        let abort=true,success=0,beforeComplete=true;
        const x=make('one'),y=make('two');
        const transaction=db.transaction.bind(db);
        db.transaction=function(names,mode,...args){
            const tx=transaction(names,mode,...args);
            if(mode!=='readwrite')return tx;
            const operations=[];
            ids.push(operations);
            const objectStore=tx.objectStore.bind(tx);
            const seen=new Set();
            tx.objectStore=name=>{
                const target=objectStore(name);
                if(seen.has(name))return target;
                seen.add(name);
                for(const method of ['put','delete']){
                    const exec=target[method].bind(target);
                    target[method]=(...params)=>{
                        const id=method==='put'?params[0].id:params[0];
                        operations.push([method,name,id]);
                        const req=exec(...params);
                        if(method==='put'&&id==='one')req.addEventListener('success',()=>{
                            success++;
                            beforeComplete&&=!x.scene.mmd&&!y.scene.mmd&&!s.committed('songs','one');
                            if(abort)tx.abort();
                        });
                        return req;
                    };
                }
                return target;
            };
            return tx;
        };
        const batch=()=>s.atomic([['songs',x],['songs',y],['scores',{id:'new',score:77}]],
            {deletes:[['settings','temp'],['scores','old']]});
        let failed;
        try{await batch();}catch(e){failed=e.name;}
        const rollback=!!failed&&events.join()==='write-error'&&!x.scene.mmd&&!y.scene.mmd
            &&!await s.get('songs','one')&&!await s.get('songs','two')&&!await s.get('scores','new')
            &&(await s.get('scores','old')).score===40&&!!await s.get('settings','temp');
        abort=false;
        await batch();
        const saved=await s.get('songs','two');
        const retry=events.join()==='write-error,commit,delete,delete'
            &&x.scene.mmd?.id==='pack'&&y.scene.autoShow?.packId==='pack'&&saved.scene.mmd?.id==='pack'
            &&!await s.get('settings','temp')&&!await s.get('scores','old')&&(await s.get('scores','new')).score===77;
        const same=ids.length===2&&JSON.stringify(ids[0])===JSON.stringify(ids[1]);
        const original=make('three');
        const pending=s.put('songs',original);
        // The slow cast read must not let this second operation finish first.
        original.scene.camera='close';
        const second=s.put('songs',{...make('three'),title:'newer'});
        await Promise.all([pending,second]);
        const ordered=original.scene.camera==='close'&&!original.scene.mmd&&
            (await s.get('songs','three')).title==='newer'&&s.committed('songs','three').title==='newer';
        const restored=make('copy');
        await s.atomic([['songs',restored],['settings',{id:'review'}]]);
        const detached=make('last');
        await s.atomic([['songs',detached]],{deletes:[['assets','actor']]});
        return {success,beforeComplete,rollback,retry,ordered,same,operations:ids[0],counts,
            restored:!restored.scene.mmd,deleted:!detached.scene.mmd&&!await s.get('assets','actor')};
    }""")
    print(probe,flush=True)
    check("Aborting after a successful native request preserves all rows and both working copies",
          probe["success"]==2 and probe["beforeComplete"] and probe["rollback"])
    check("The same two removals and three puts reach storage on retry",
          probe["retry"] and probe["same"] and probe["operations"]==[
              ["delete","settings","temp"],["delete","scores","old"],["put","songs","one"],
              ["put","songs","two"],["put","scores","new"]])
    check("Each song runs Auto Show once per attempt, even for an individual put",
          probe["counts"]==dict(one=2,two=2,three=2,copy=1,last=1))
    check("A slow lookup cannot roll back a newer edit or overtake another save",probe["ordered"])
    check("A restore and a cast being deleted cannot silently pass assets to another song",
          probe["restored"] and probe["deleted"])
