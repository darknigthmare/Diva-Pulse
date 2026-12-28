/* Optional VMD ensemble. The preflight and the saved scene use the same
 * aliases, rest poses, clip IDs and Director loader. No temporary writes. */
(function(root){
    'use strict';
    const R=root.PulseRigMap||(typeof require==='function'&&require('./rig-map.js'));
    const D=root.PulseDirector||(typeof require==='function'&&require('./director-core.js'));
    const $=id=>document.getElementById(id);
    const actors=files=>files.filter(f=>f.role==='model'&&f.info?.rig);
    const dances=files=>files.filter(f=>f.role==='motion'&&f.info?.motionFeatures?.boneNames?.length&&!f.invalid);
    const manual=project=>!!(project?.models?.length||project?.accessories?.length);
    function heading(rig){
        if(!rig.basis)return null;
        const axis=R.rotate(rig.basis,[1,0,0]);
        return Math.hypot(axis[0],axis[2])>.25?Math.atan2(-axis[2],axis[0])*180/Math.PI:null;
    }
    function inspect(files,choice){
        const models=actors(files);
        if(models.length<2||models.length>4)throw Error('Choisis de deux à quatre modèles pour un geste commun.');
        const source=models.find(m=>m.id===choice.rig),motion=dances(files).find(m=>m.id===choice.motion);
        if(!source||!motion)throw Error('Choisis un squelette de référence et une motion VMD du pack.');
        const features=motion.info.motionFeatures;
        if(features.truncated)throw Error('La motion contient trop de pistes pour vérifier ce transfert.');
        if(new Set(models.map(m=>m.name)).size!==models.length)throw Error('Les modèles doivent avoir des noms de fichier distincts.');
        const rows=[],sourceRig=R.describe(source.info.rig),sourceIK=new Set(source.info.ikNames);
        for(const target of models){
            const name=target.name;
            const map=R.mapping([...features.boneNames,...(features.ikNames||[])],source.info.rig,target.info.rig);
            const missing=map.filter(m=>!m.to||!m.neutral||m.collision).map(m=>m.from);
            const morphs=new Set(target.info.morphNames);
            const expressions=(features.morphNames||[]).filter(n=>!morphs.has(n));
            const toggles=new Set(features.ikNames),targetIK=new Set(target.info.ikNames);
            for(const row of map)if(toggles.has(row.from)&&row.to&&
                    (!targetIK.has(row.to)||!sourceIK.has(sourceRig.resolve(row.from)?.name)))
                missing.push(row.from);
            if(missing.length||expressions.length){
                const examples=[...new Set([...missing,...expressions])].slice(0,4);
                throw Error(name+' · Correspondance manquante ou ambiguë pour '+examples.join(', ')+'. Retire ce modèle ou corrige la motion dans l’atelier.');
            }
            const aliases=map.filter(m=>!m.exact).length;
            const start=heading(sourceRig),end=heading(R.describe(target.info.rig));
            const delta=start==null||end==null?null:((start-end+540)%360-180);
            rows.push({name,aliases,matched:map.length,expressions:features.morphNames?.length||0,delta});
        }
        return {source,motion,models,rows};
    }
    function setup(scene,choice,duration){
        const {models,motion,source,rows}=inspect(scene.mmd.files,choice);
        const slots=models.map((m,i)=>({
            rotationY:choice.align&&rows[i].delta!=null?rows[i].delta:0,
            modelAssetId:m.id,motionAssetId:motion.id,ik:true,
            clips:[{start:0,end:duration,motionAssetId:motion.id,loop:true,rigSource:source.name}]
        }));
        scene.mmdDirector=D.normalizeDirector({enabled:true,count:slots.length,duration,
            spacing:slots.length===2?1.95:1.55,useCamera:false,slots});
        if(scene.autoShow){
            for(const key of ['choreography','formations']){
                scene.autoShow.locks[key]=true;
                scene.autoShow.overrides[key]=true;
            }
        }
        return scene;
    }
    function visible(files,selected){
        return files.filter(e=>e.role==='model'?selected.includes(e.name):
            !e.invalid&&!e.decodeError);
    }
    async function preview(stage,plan,selected,choice,duration){
        const files=visible(plan.entries,selected);
        const assets=new Map(files.map(f=>[f.id,f]));
        const scene=setup({mmd:{id:'shared-preview',assetIds:[...assets.keys()],files}},choice,duration);
        const draft={song:{duration},stage,store:{get:(store,id)=>store==='assets'?assets.get(id):undefined}};
        await root.PulseV10.applyDirector(draft,scene);
    }
    function read(){
        return $('miTogether')?.checked?{rig:$('miBody').value,motion:$('miDance').value,align:$('miTurn').checked}:null;
    }
    function prepare(plan,changed){
        if(manual(plan.report.project)||actors(plan.entries).length<2||!dances(plan.entries).length)return;
        const box=document.createElement('section');
        box.id='miShare';
        box.innerHTML='<label class="check"><input type="checkbox" id="miTogether"> Jouer la même danse sur les modèles choisis</label>'+
            '<div id="miEnsemble" hidden><div class="mi-sources"><label>Motion VMD<select id="miDance"></select></label>'+
            '<label>Modèle de référence<select id="miBody"></select></label></div>'+
            '<label class="check"><input type="checkbox" id="miTurn" checked> Aligner les orientations de repos</label>'+
            '<p>La troupe suit une boucle et garde ses proportions. Tu peux modifier chaque piste dans Director après import.</p>'+
            '<p role="status" id="miMatches"></p></div>';
        $('miCount').before(box);
        const input=$('miDance');
        for(const m of dances(plan.entries))input.add(new Option(m.name,m.id));
        $('miTogether').onchange=changed;
        input.onchange=()=>{$('miBody').selectedIndex=-1;changed();};
        $('miBody').onchange=changed;
        $('miTurn').onchange=changed;
    }
    function update(plan,selected){
        if(!$('miTogether'))return true;
        $('miEnsemble').hidden=!$('miTogether').checked;
        if(!$('miTogether').checked)return true;
        const files=visible(plan.entries,selected),models=actors(files);
        const select=$('miBody'),old=select.value;
        const motion=dances(files).find(m=>m.id===$('miDance').value);
        const matching=models.filter(m=>motion?.info?.model&&m.info.name===motion.info.model);
        const automatic=matching.length===1?matching[0].id:'';
        const chosen=models.some(m=>m.id===old)?old:automatic;
        select.replaceChildren(new Option('Choisir le modèle de départ',''),
            ...models.map(m=>new Option(m.name,m.id)));
        select.value=chosen;
        const status=$('miMatches');
        try{
            const {rows}=inspect(files,read());
            status.className='';
            status.replaceChildren();
            for(const r of rows){
                const row=document.createElement('span');
                const heading=$('miTurn').checked?r.delta==null?' · axe inconnu':' · '+Math.round(r.delta)+'°':'';
                row.textContent=r.name+' · '+r.matched+' os dont '+r.aliases+' alias · '+r.expressions+' expressions'+heading;
                status.append(row);
            }
            return true;
        }catch(e){status.className='mmd-alert';status.textContent=e.message;return false;}
    }
    const api={inspect,setup,manual,preview,read,prepare,update};
    root.PulseSharedMotion=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
