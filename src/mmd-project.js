/* PMM, DirectX and MME preflight. There is deliberately no script or URL loader. */
(function(root){
    'use strict';
    const Codec=root.PulseMotionCodec||(typeof require==='function'&&require('./motion-codec.js'));
    const M=root.PulseMMD||(typeof require==='function'&&require('./mmd-core.js'));
    const K=root.PulseMMDCompat||(typeof require==='function'&&require('./mmd-compat.js'));
    const fileName=f=>f.webkitRelativePath||f.name;
    const base=name=>K.pathKey(name).split('/').pop();
    const MB=1048576;
    const available={bloom:'Halo lumineux',diffusion:'Diffusion',autoluminous:'Émission',
        ssao:'Occlusion ambiante',toon:'Dégradé toon',shadow:'Ombres de contact'};
    function effects(input){
        if(!input?.byteLength||input.byteLength>256*1024)throw Error('EMM vide ou trop grand (256 Kio).');
        let text;
        try{text=new TextDecoder('utf-8',{fatal:true}).decode(input);}
        catch{text=new TextDecoder('shift-jis').decode(input);}
        const active=new Set(),skipped=new Set();
        for(const row of text.split(/\r?\n/)){
            if(!row.trim()||/^\s*[;#[]/.test(row))continue;
            const rhs=row.slice(row.indexOf('=')+1).split(';')[0].trim();
            const file=rhs.split(/[\\/]/).pop().replace(/"/g,'');
            if(!/\.fx(?:sub)?$/i.test(file))continue;
            const name=file.split('.')[0].toLowerCase();
            if(Object.hasOwn(available,name)&&/^[a-z]+\.fx$/i.test(file))active.add(name);
            else if(skipped.size<24)skipped.add(file.slice(0,80));
        }
        return {active:[...active],skipped:[...skipped]};
    }
    function nativeMotion(model,index){
        const aliases=[],taken=new Set(),mapping=new Map();
        for(const group of [model.bones,model.morphs])for(const k of group)taken.add(k.name);
        // Long PMM names cannot be stored verbatim in a 15-byte VMD field.
        // Store a reversible alias next to the generated, strictly valid file.
        for(const group of [model.bones,model.morphs])for(const k of group){
            if(!mapping.has(k.name)){
                const original=k.name;
                if(!original)throw Error('PMM · piste sans nom.');
                let name=original;
                if(Codec.sjis(original).length>15){
                    let i=aliases.length;
                    do{name='DP_'+i++;}while(taken.has(name));
                    taken.add(name);aliases.push([name,original]);
                }
                mapping.set(original,name);
            }
            k.name=mapping.get(k.name);
        }
        for(const display of model.displays)for(const ik of display.ik)ik.name=mapping.get(ik.name)||ik.name;
        const label=model.name&&Codec.sjis(model.name).length<=20?model.name:'PMM '+(index+1);
        return {buffer:Codec.writeVmd({...model,model:label}),aliases};
    }
    function restoreNames(motion,info){
        if(!info?.aliases?.length)return motion;
        const aliases=new Map(info.aliases);
        for(const group of [motion.bones,motion.morphs,...motion.displays.map(d=>d.ik)])
            for(const k of group)k.name=aliases.get(k.name)||k.name;
        return motion;
    }
    async function prepare(source,checkpoint=()=>{}){
        checkpoint();
        const candidates=source.filter(f=>/\.(pmm|x|emm)$/i.test(f.name));
        if(!candidates.length)return null;
        const pmm=candidates.filter(f=>/\.pmm$/i.test(f.name));
        if(pmm.length>1)throw Error('Choisis un seul projet PMM par import.');
        const files=source.filter(f=>!candidates.includes(f)),extra=new Map(),warnings=[];
        const special={version:1,warnings,models:[],accessories:[],effects:[],ignoredEffects:[]};
        const actors=files.filter(f=>/\.pm[dx]$/i.test(f.name)),shapes=candidates.filter(f=>/\.x$/i.test(f.name));
        const matched=new Set();
        function find(list,path){
            const matches=list.filter(f=>base(fileName(f))===base(path));
            if(matches.length>1)throw Error('Plusieurs fichiers nommés '+path+'. Conserve seulement celui du projet.');
            return matches[0];
        }
        let bytes=files.reduce((n,f)=>n+f.size,0);
        const append=(data,name,info,first=false)=>{
            if((bytes+=data.byteLength)>180*MB||files.length>=200)throw Error('Pack converti hors des limites (180 Mio, 200 fichiers).');
            const file=new File([data],name,{type:'application/octet-stream'});
            extra.set(file,info);first?files.unshift(file):files.push(file);
        };
        for(const f of candidates.filter(f=>/\.emm$/i.test(f.name))){
            checkpoint();
            if(f.size>256*1024)throw Error('EMM limité à 256 Kio.');
            const names=effects(await f.arrayBuffer());
            special.effects.push(...names.active);
            special.ignoredEffects.push(...names.skipped);
        }
        special.effects=[...new Set(special.effects)];
        if(special.ignoredEffects.length)warnings.push('Effets sans équivalent ignorés · '+special.ignoredEffects.join(', '));
        let document;
        if(pmm.length){
            if(pmm[0].size>48*MB)throw Error('PMM limité à 48 Mio.');
            const buffer=await pmm[0].arrayBuffer(),skeletons=new Map();
            if(new Uint8Array(buffer)[23]===49){
                for(const f of actors.filter(f=>/\.pmd$/i.test(f.name))){
                    const m=M.parsePmd(await f.arrayBuffer(),{full:true});
                    skeletons.set(f,{bones:m.bones,pmmMorphNames:m.pmmMorphNames});
                }
            }
            document=root.PulsePMM.parseProject(buffer,{skeleton:path=>skeletons.get(find(actors,path))});
            special.pmm=document.version;
            special.frames=document.maxFrame;
            special.loop=document.loop;
            warnings.push(...document.warnings);
            if(document.begin||document.end!==document.maxFrame)warnings.push('Plage de lecture de l’éditeur ignorée.');
            const {cameras,lights,shadows}=document;
            append(Codec.writeVmd({cameras,lights,shadows}),'PMM-Scene.vmd',{pmmScene:true},true);
            for(const [index,model] of document.models.entries()){
                checkpoint();
                const f=find(actors,model.path);
                if(!f)throw Error('Projet PMM · modèle manquant. Ajoute '+(model.path||model.name)+' avec ses textures.');
                const motionName='PMM-'+(index+1)+'.vmd';
                const {buffer,aliases}=nativeMotion(model,index);
                append(buffer,motionName,{aliases,pmmIndex:model.index});
                special.models.push({index:model.index,name:fileName(f),motionName,aliases:aliases.length});
            }
            if(special.models.some(m=>m.aliases))warnings.push('Noms longs conservés par alias. Garde le pack pour les restaurer.');
        }
        let propVertices=0,propTriangles=0;
        async function convert(f,accessory=null){
            checkpoint();
            if(f.size>24*MB)throw Error('DirectX .x limité à 24 Mio par objet.');
            const mesh=root.PulseDirectX.parseX(await f.arrayBuffer());
            warnings.push(...mesh.warnings);
            const name=fileName(f)+(accessory?'.'+accessory.index:'')+'.pmx';
            const info={origin:'x'};
            if(actors.length){
                propVertices+=mesh.vertices.length;propTriangles+=mesh.triangles;
                if(propVertices>180000||propTriangles>250000||special.accessories.length>=16)
                    throw Error('Accessoires trop lourds. Garde au plus 16 objets, 180 000 sommets et 250 000 triangles.');
                const animation=accessory?accessory.animation.map(k=>{
                    const slot=document.models.findIndex(m=>m.index===k.parent);
                    const bone=slot<0?'':document.models[slot].boneNames[k.bone];
                    if(k.parent>=0&&(slot<0||!bone))throw Error('Accessoire PMM · os ou modèle parent absent pour '+accessory.name+'.');
                    return {...k,slot,bone:bone||''};
                }):[{frame:0,slot:-1,bone:'',visible:true,opacity:1,pos:[0,0,0],rot:[0,0,0],scale:1,shadow:true}];
                info.attachment={name:accessory?.name||fileName(f),animation};
                special.accessories.push({name,frames:animation.length,anchor:animation[0].bone});
            }
            append(root.PulseDirectX.rigidPmx(mesh,name),name,info);
            await new Promise(resolve=>setTimeout(resolve,0));
        }
        for(const accessory of document?.accessories||[]){
            const f=find(shapes,accessory.path);
            if(!f)throw Error('Projet PMM · ajoute aussi l’accessoire '+(accessory.path||accessory.name)+'.');
            matched.add(f);await convert(f,accessory);
        }
        for(const f of shapes)if(!matched.has(f))await convert(f);
        if(!files.length)throw Error('Ajoute un modèle ou projet avec ces réglages.');
        return {files,extra,special};
    }

    function setup(scene,special,duration){
        if(!special)return;
        const pack=scene.mmd,files=pack.files;
        pack.nativeEffects=special.effects;
        pack.warnings=[...new Set([...pack.warnings,...special.warnings])];
        if(!special.models.length&&!special.accessories.length)return;
        const models=files.filter(f=>f.role==='model'),motions=files.filter(f=>f.role==='motion');
        if(special.models.some(m=>!models.some(f=>f.name===m.name)))
            throw Error('Sélectionne tous les modèles du projet PMM.');
        const pairs=special.models.length?special.models:models.map((m,i)=>({name:m.name,motionName:motions[i]?.name}));
        const slots=pairs.map(item=>{
            const modelAssetId=models.find(f=>f.name===item.name).id;
            const motionAssetId=motions.find(f=>f.name===item.motionName)?.id||null;
            if(item.motionName&&!motionAssetId)throw Error('Motion PMM absente · '+item.motionName);
            const clips=motionAssetId?[{start:0,end:duration,motionAssetId,loop:special.loop!==false,camera:true}]:[];
            return {modelAssetId,motionAssetId,clips};
        });
        // PMM centre bones already contain each dancer's absolute displacement.
        const formations=special.models.length?[{time:0,positions:slots.map(()=>[0,0,0])}]:[];
        scene.mmdDirector=root.PulseDirector.normalizeDirector({enabled:true,count:slots.length,duration,slots,formations,
            projectFrames:special.frames||0,projectLoop:special.loop===true});
        if(scene.autoShow){
            for(const k of special.models.length?['choreography','formations','camera','lighting']:['choreography']){
                scene.autoShow.locks[k]=true;
                scene.autoShow.overrides[k]=true;
            }
        }
    }
    function describe(summary){
        if(!summary)return '';
        const parts=[];
        if(summary.pmm)parts.push('PMM '+summary.pmm+' · '+summary.frames+' images à 30 i/s. Les pistes de la scène et la distribution seront reprises dans Director.');
        if(summary.accessories.length)parts.push('Accessoires · '+summary.accessories.map(p=>p.name+' ('+(p.anchor||'scène')+')').join(', ')+'.');
        if(summary.effects.length)parts.push('Équivalents natifs en mode cinéma · '+summary.effects.map(k=>available[k]).join(', ')+'. Aucun script exécuté.');
        return [...parts,...summary.warnings].join(' ');
    }
    function attachment(value){
        const arr=value?.animation;
        if(!Array.isArray(arr)||!arr.length||arr.length>10000)throw Error('Animation de l’accessoire absente ou trop longue.');
        const valid=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=100000);
        let last=-1;
        for(const k of arr){
            if(!Number.isInteger(k.frame)||k.frame<=last||k.frame>2592000||
               !Number.isInteger(k.slot)||k.slot< -1||k.slot>3||typeof k.bone!=='string'||k.bone.length>1024||
               !valid(k.pos)||!valid(k.rot)||!Number.isFinite(k.opacity)||k.opacity<0||k.opacity>1||
               !Number.isFinite(k.scale)||Math.abs(k.scale)>10000||typeof k.visible!=='boolean')
                throw Error('Clé d’accessoire invalide.');
            last=k.frame;
        }
        return arr;
    }
    function pose(animation,frame){
        let lo=0,hi=animation.length;
        while(lo+1<hi){
            const mid=(hi+lo)>>1;
            if(animation[mid].frame<=frame)lo=mid;else hi=mid;
        }
        const a=animation[lo],b=animation[hi];
        if(!b||a.slot!==b.slot||a.bone!==b.bone)return a;
        const t=Math.max(0,(frame-a.frame)/(b.frame-a.frame));
        const mix=(x,y)=>x+(y-x)*t;
        return {...a,opacity:mix(a.opacity,b.opacity),scale:mix(a.scale,b.scale),
            pos:a.pos.map((v,i)=>mix(v,b.pos[i])),rot:a.rot.map((v,i)=>mix(v,b.rot[i]))};
    }
    const outlineStyle=value=>(root.PulseMMDSurface||(typeof require==='function'&&require('./mmd-surface.js'))).outlineStyle(value);
    const materialStyle=(value,files)=>(root.PulseMMDMaterials||(typeof require==='function'&&require('./mmd-materials.js'))).normalize(value,files);
    const api={available,effects,prepare,restoreNames,setup,describe,attachment,pose,nativeMotion,outlineStyle,materialStyle};
    root.PulseMMDProject=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
