/* Optional author model catalogue. Default builds contain no external model data. */
(function(root){
    'use strict';
    root.PulseStudioModelData = null;
    const cache=new Map();
    function selection(scene,duration){
        const data=root.PulseStudioModelData;
        if(!data||scene.mmd||scene.modelAsset)return null;
        const ids=scene.cast||[];
        const chosen=ids.map(id=>data.models.find(m=>m.id===id));
        if(!chosen.length||chosen.some(m=>!m))return null;
        const files=[],assetIds=[];
        for(const m of new Set(chosen))for(const f of m.files){
            const id='studio-model/'+data.revision+'/'+m.id+'/'+f.name;
            const role=/\.(pmx|pmd)$/i.test(f.name)?'model':/\.(png|jpe?g|bmp|tga|spa|sph)$/i.test(f.name)?'texture':'notice';
            files.push({id,name:m.id+'/'+f.name,role,info:{ignoreBoundsMaterials:m.ignoreBoundsMaterials||[]}});
            assetIds.push(id);
        }
        const length=Math.max(2,duration||180);
        const slots=chosen.map((m,i)=>({modelAssetId:'studio-model/'+data.revision+'/'+m.id+'/'+m.model,
            clips:[{start:0,end:length,motionAssetId:null,loop:true,proceduralStyle:scene.dance||'idol',
                proceduralEnergy:.65,danceCycle:{version:1,beats:8,phase:i*.25,swing:false,crowd:chosen.length>1}}]}));
        return {...structuredClone(scene),mmd:{id:'studio-models/'+data.revision,files,assetIds,ik:true,physics:false},
            mmdDirector:{version:20,enabled:true,count:chosen.length,duration:length,spacing:1.7,useCamera:false,slots}};
    }
    function asset(id){
        if(cache.has(id))return cache.get(id);
        const data=root.PulseStudioModelData;
        if(!data)return null;
        for(const m of data.models)for(const f of m.files){
            const key='studio-model/'+data.revision+'/'+m.id+'/'+f.name;
            if(key!==id)continue;
            const binary=atob(f.data),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
            const item={id:key,name:m.id+'/'+f.name,kind:'mmd-local-model',blob:new Blob([bytes])};
            cache.set(key,item);
            return item;
        }
        return null;
    }
    function credits(){
        return (root.PulseStudioModelData?.models||[]).map(m=>({id:m.id,name:m.name,author:m.author,
            terms:m.terms,variant:m.variant,notice:m.notice,source:m.source}));
    }
    function mountCredits(doc){
        const data=root.PulseStudioModelData,host=doc.getElementById('settings');
        if(!data||!host||doc.getElementById('authorModels'))return;
        const panel=doc.createElement('details');panel.id='authorModels';
        const title=doc.createElement('summary');title.textContent='Modèles 3D et notices des auteurs';panel.append(title);
        for(const m of data.models){
            const heading=doc.createElement('h3');heading.textContent=m.name+' · '+m.author;
            const terms=doc.createElement('p');terms.textContent=m.variant+' — '+m.terms;
            const link=doc.createElement('a');link.textContent='Source du modèle';
            if(/^https:\/\//.test(m.source)){link.href=m.source;link.target='_blank';link.rel='noopener noreferrer';}
            const details=doc.createElement('details'),label=doc.createElement('summary'),text=doc.createElement('pre');
            label.textContent=m.noticeOriginal===false?'Informations de source disponibles':'Notice originale';details.append(label,text);text.style.whiteSpace='pre-wrap';
            details.addEventListener('toggle',async()=>{
                if(!details.open||text.textContent)return;
                const file=asset('studio-model/'+data.revision+'/'+m.id+'/'+m.notice);
                const bytes=new Uint8Array(await file.blob.arrayBuffer());
                const enc=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
                try{text.textContent=new TextDecoder(enc,{fatal:true}).decode(bytes);}
                catch{text.textContent=new TextDecoder('shift-jis').decode(bytes);}
            });
            panel.append(heading,terms,link,details);
        }
        host.append(panel);
    }
    root.PulseStudioModels={selection,asset,credits,mountCredits};
    if(typeof module!=='undefined')module.exports=root.PulseStudioModels;
})(globalThis);
