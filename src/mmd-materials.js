/* Explicit, non-destructive PBR choices. Additional maps come only from pack blobs. */
(function(root){
    'use strict';
    const presets={custom:{name:'Personnalisé',roughness:.62,metalness:0},skin:{name:'Peau',roughness:.54,metalness:0},
        hair:{name:'Cheveux',roughness:.33,metalness:0},fabric:{name:'Tissu',roughness:.78,metalness:0},metal:{name:'Métal',roughness:.24,metalness:.78}};
    const K=()=>root.PulseMMDCompat||(typeof require==='function'&&require('./mmd-compat.js'));
    function normalize(value,files=null,count=4096){
        if(value===undefined)return {version:1,materials:[]};
        if(!value||value.version!==1||!Array.isArray(value.materials)||value.materials.length>4096)throw Error('Réglages PBR inconnus ou trop nombreux.');
        const seen=new Set(),textures=new Map();
        for(const f of files||[])if(f.role==='texture'){
            const key=K().pathKey(f.name);textures.set(key,textures.has(key)?null:f.name);
        }
        const reference=name=>{
            if(name===null)return null;
            if(typeof name!=='string')throw Error('Carte PBR invalide.');
            const key=K().pathKey(name);
            if(files&&!textures.get(key))throw Error('Carte absente ou ambiguë dans le pack : '+name);
            return files?textures.get(key):name;
        };
        const materials=value.materials.map(row=>{
            if(!row||!Number.isInteger(row.index)||row.index<0||row.index>=count||seen.has(row.index)||
                !Object.hasOwn(presets,row.preset)||![row.roughness,row.metalness].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
                !Number.isFinite(row.normalScale)||row.normalScale<0||row.normalScale>4||!['opengl','directx'].includes(row.normalY))
                throw Error('Matériau PBR invalide. Rugosité/métal 0–1, force des normales 0–4 attendus.');
            seen.add(row.index);
            return {index:row.index,preset:row.preset,roughness:row.roughness,metalness:row.metalness,normalScale:row.normalScale,
                normalY:row.normalY,normalTexture:reference(row.normalTexture),roughnessTexture:reference(row.roughnessTexture)};
        });
        return {version:1,materials:materials.sort((a,b)=>a.index-b.index)};
    }
    function filesWithStyles(pack,changes){
        if(!Array.isArray(changes)||changes.length>4)throw Error('Liste de modèles PBR invalide.');
        const edits=new Map();
        for(const {id,style} of changes){
            if(edits.has(id)||!pack.files.some(f=>f.id===id&&f.role==='model'))throw Error('Modèle PBR inconnu ou dupliqué.');
            edits.set(id,normalize(style,pack.files));
        }
        return pack.files.map(f=>{
            if(!edits.has(f.id))return f;
            const info={...f.info},style=edits.get(f.id);
            if(style.materials.length)info.materialStyle=style;else delete info.materialStyle;
            return {...f,info};
        });
    }
    const bindings=new WeakMap(),caches=new WeakMap();
    async function bind(app,pack=app.song?.scene?.mmd){
        const stage=app.stage,owner=app.song,generation=stage.contextGeneration,token={};
        bindings.set(stage,token);
        const current=()=>bindings.get(stage)===token&&app.stage===stage&&app.song===owner&&!stage.gl?.isContextLost?.()&&
            stage.contextGeneration===generation&&owner?.scene?.mmd?.id===pack?.id;
        let cache=caches.get(stage);
        if(!cache||cache.pack!==pack?.id||cache.generation!==generation){cache={pack:pack?.id,generation,sources:new Map()};caches.set(stage,cache);}
        const models=stage.director?.models||[stage.custom],pending=[],requested=new Map();
        for(const m of models){
            if(!m?.pmx)continue;
            const file=pack?.files?.find(f=>f.role==='model'&&f.name===m.name);
            const style=normalize(file?.info?.materialStyle,pack?.files,m.parts.length);
            pending.push({m,style});
            for(const row of style.materials)for(const name of [row.normalTexture,row.roughnessTexture])if(name){
                const f=pack.files.find(f=>f.role==='texture'&&f.name===name);requested.set(f.id,f);
            }
        }
        await Promise.all([...requested].map(async([id,file])=>{
            if(cache.sources.has(id))return;
            const asset=await app.store.get('assets',id);
            if(!asset?.blob)throw Error('Carte PBR absente du stockage : '+file.name);
            if(current())cache.sources.set(id,{pulseMaterialSource:true,blob:asset.blob,tga:/\.tga$/i.test(file.name)});
        }));
        if(!current())return false;
        const source=name=>name?cache.sources.get(pack.files.find(f=>f.role==='texture'&&f.name===name).id):null;
        for(const {m,style} of pending){
            const rows=new Map(style.materials.map(row=>[row.index,row]));
            m.materialStyle=style;
            m.parts.forEach((part,index)=>{
                const row=rows.get(index);
                if(row)part.materialPBR={...row,normalSource:source(row.normalTexture),roughnessSource:source(row.roughnessTexture)};
                else delete part.materialPBR;
            });
        }
        for(const id of cache.sources.keys())if(!requested.has(id))cache.sources.delete(id);
        return true;
    }
    async function save(app,owner,guard,changes){
        if(app.song!==owner||JSON.stringify(owner.scene)!==guard)throw Error('La scène a changé. Rouvre l’atelier des matériaux.');
        const scene=owner.scene,files=filesWithStyles(scene.mmd,changes),candidate={...owner,scene:{...scene,mmd:{...scene.mmd,files}}};
        const required=new Set(files.flatMap(f=>f.info?.materialStyle?.materials||[]).flatMap(r=>[r.normalTexture,r.roughnessTexture]).filter(Boolean));
        await Promise.all([...required].map(async name=>{
            const file=files.find(f=>f.role==='texture'&&f.name===name),asset=await app.store.get('assets',file.id);
            if(!asset?.blob)throw Error('Carte PBR absente du stockage : '+name);
        }));
        if(app.song!==owner||JSON.stringify(owner.scene)!==guard)throw Error('La scène a changé pendant le contrôle des cartes.');
        await app.store.atomic([['songs',candidate]]);
        if(JSON.stringify(owner.scene)!==guard)return false;
        owner.scene=candidate.scene;
        if(app.song===owner)await bind(app);
        return app.song===owner;
    }
    async function open(app){
        const owner=app.song,pack=owner?.scene?.mmd;
        if(!pack)throw Error('Ajoute un pack MMD avant de régler ses matériaux.');
        const guard=JSON.stringify(owner.scene),files=pack.files.filter(f=>f.role==='model'),definitions=new Map(),drafts=new Map();
        if(!files.length)throw Error('Aucun modèle PMX/PMD dans ce pack.');
        for(const f of files){
            const live=(app.stage.director?.models||[app.stage.custom]).find(m=>m?.packId===pack.id&&m.name===f.name);
            let pmx=live?.pmx;
            if(!pmx){const asset=await app.store.get('assets',f.id);if(!asset?.blob)throw Error('Modèle absent : '+f.name);
                const b=await asset.blob.arrayBuffer();pmx=f.kind==='pmd'?root.PulseMMD.parsePmd(b,{full:true}):root.PulseMMD.parsePmx(b,{full:true});}
            definitions.set(f.id,pmx);drafts.set(f.id,normalize(f.info?.materialStyle,pack.files,pmx.materials.length));
        }
        if(app.song!==owner||JSON.stringify(owner.scene)!==guard)throw Error('La scène a changé pendant l’ouverture.');
        app.openModal('<div class="eyebrow">MMD / RENDU PHYSIQUE</div><h2>ATELIER DES MATÉRIAUX</h2>'+
            '<p>Choisis un preset ou des valeurs personnalisées. La géométrie, les textures de couleur et leurs morphs restent ceux du modèle.</p>'+
            '<fieldset id="materialWorkspace"><label>Modèle<select id="materialModel"></select></label>'+
            '<label>Matériau<select id="materialPart"></select></label><label>Preset<select id="materialPreset"></select></label>'+
            '<label>Rugosité<input id="materialRoughness" type="number" min="0" max="1" step="0.01"></label>'+
            '<label>Métal<input id="materialMetalness" type="number" min="0" max="1" step="0.01"></label>'+
            '<label>Carte de normales du pack<select id="materialNormal"></select></label>'+
            '<label>Convention des normales<select id="materialNormalY"><option value="opengl">OpenGL · +Y</option><option value="directx">DirectX · −Y</option></select></label>'+
            '<label>Force des normales<input id="materialNormalScale" type="number" min="0" max="4" step="0.05"></label>'+
            '<label>Carte de rugosité du pack · canal vert<select id="materialRoughnessMap"></select></label>'+
            '<p>Les cartes utilisent les UV du modèle. La rugosité multiplie le canal vert de la carte, en données linéaires. Aucune carte manquante n’est créée ni devinée.</p>'+
            '<div class="buttons"><button id="materialPreview">Prévisualiser</button><button id="materialReset">Rétablir ce matériau</button>'+
            '<button id="materialExport">Exporter les réglages JSON</button><button id="materialImport">Importer des réglages JSON</button></div>'+
            '<input id="materialFile" type="file" accept=".json,application/json" hidden></fieldset>'+
            '<p id="materialStatus" role="status" aria-live="polite"></p><img id="materialImage" alt="Aperçu du matériau physique" style="width:100%;height:auto" hidden>'+
            '<div class="buttons"><button id="materialSave" class="primary">Enregistrer</button><button id="materialCancel">Annuler</button></div>');
        const $=id=>document.getElementById(id),modal=$('modal'),status=$('materialStatus');
        modal.classList.add('mmd-import-modal');let closed=false,saving=false;
        const current=()=>!closed&&status.isConnected&&modal.open;
        const protect=()=>{if(!current()||app.song!==owner||JSON.stringify(owner.scene)!==guard)throw Error('La scène a changé. Ferme puis rouvre l’atelier.');};
        const message=(text,bad=false)=>{status.textContent=text;status.classList.toggle('mmd-alert',bad);};
        const cleanup=()=>{if(closed)return;closed=true;modal.removeEventListener('close',onClose);bind(app).catch(e=>app.toast(e.message,true));};
        function onClose(){if(!modal.open||!status.isConnected)cleanup();}
        modal.addEventListener('close',onClose);
        const changes=()=>[...drafts].map(([id,style])=>({id,style}));
        const selection=()=>({id:$('materialModel').value,index:Number($('materialPart').value)});
        function fields(){
            const {id,index}=selection(),row=drafts.get(id).materials.find(r=>r.index===index);
            $('materialPreset').value=row?.preset||'source';
            $('materialRoughness').value=row?.roughness??.62;$('materialMetalness').value=row?.metalness??0;
            $('materialNormalScale').value=row?.normalScale??1;$('materialNormalY').value=row?.normalY||'opengl';
            $('materialNormal').value=row?.normalTexture||'';$('materialRoughnessMap').value=row?.roughnessTexture||'';
            for(const name of ['materialRoughness','materialMetalness','materialNormalScale','materialNormalY','materialNormal','materialRoughnessMap'])$(name).disabled=!row;
        }
        function parts(){const m=definitions.get($('materialModel').value);$('materialPart').replaceChildren(...m.materials.map((v,i)=>new Option(v.name||'Matériau '+(i+1),i)));fields();}
        function read(){
            const {id,index}=selection(),preset=$('materialPreset').value,materials=drafts.get(id).materials.filter(r=>r.index!==index);
            if(preset!=='source'){
                for(const name of ['materialRoughness','materialMetalness','materialNormalScale'])if(!$(name).value||!$(name).checkValidity())throw Error('Valeur PBR hors limites.');
                materials.push({index,preset,roughness:Number($('materialRoughness').value),metalness:Number($('materialMetalness').value),
                    normalScale:Number($('materialNormalScale').value),normalY:$('materialNormalY').value,
                    normalTexture:$('materialNormal').value||null,roughnessTexture:$('materialRoughnessMap').value||null});
            }
            drafts.set(id,normalize({version:1,materials},pack.files,definitions.get(id).materials.length));
            message('Brouillon modifié. Prévisualise puis enregistre, ou annule.');
        }
        const action=(id,fn,event='onclick')=>$(id)[event]=async()=>{try{protect();await fn();}catch(e){if(current())message(e.message,true);}};
        $('materialModel').replaceChildren(...files.map(f=>new Option(f.name,f.id)));
        $('materialPreset').replaceChildren(new Option('Source · sans réglage PBR supplémentaire','source'),...Object.entries(presets).map(([id,p])=>new Option(p.name,id)));
        const textures=pack.files.filter(f=>f.role==='texture');
        for(const id of ['materialNormal','materialRoughnessMap'])$(id).replaceChildren(new Option('Aucune carte',''),...textures.map(f=>new Option(f.name,f.name)));
        action('materialModel',parts,'onchange');action('materialPart',fields,'onchange');
        action('materialPreset',()=>{
            const p=presets[$('materialPreset').value];
            if(p){$('materialRoughness').value=p.roughness;$('materialMetalness').value=p.metalness;}
            read();fields();
        },'onchange');
        for(const id of ['materialRoughness','materialMetalness','materialNormalScale','materialNormalY','materialNormal','materialRoughnessMap'])action(id,read,'onchange');
        action('materialReset',()=>{$('materialPreset').value='source';read();fields();});
        action('materialPreview',async()=>{
            read();if(!await bind(app,{...pack,files:filesWithStyles(pack,changes())}))throw Error('Aperçu remplacé par une autre scène.');protect();
            const s=app.stage;
            for(let i=0;i<30;i++){s.render(app.audio?.time||0,owner.bpm,{preview:true,opening:{width:640,height:360,tier:0}});
                if(s.threeActive)break;await new Promise(r=>setTimeout(r,20));protect();}
            if(!s.threeActive)throw Error(s.threeError||'Rendu Three.js non observé.');
            $('materialImage').src=s.canvas.toDataURL('image/png');$('materialImage').hidden=false;message('Aperçu Three.js du brouillon. Aucun réglage enregistré.');
        });
        action('materialExport',()=>{read();const id=$('materialModel').value;
            root.PulseServices.download(JSON.stringify({format:'diva-pulse-material-style',version:1,model:files.find(f=>f.id===id).name,style:drafts.get(id)},null,2),'DIVA_PULSE_MATERIAUX.json');});
        action('materialImport',()=>$('materialFile').click());
        action('materialFile',async()=>{
            const file=$('materialFile').files[0];$('materialFile').value='';if(!file)return;
            if(file.size>1048576)throw Error('Réglages JSON limités à 1 Mio.');
            const raw=JSON.parse(await file.text());protect();const id=$('materialModel').value;
            if(raw.format!=='diva-pulse-material-style'||raw.version!==1||raw.model!==files.find(f=>f.id===id).name)throw Error('Ces réglages ne correspondent pas au modèle choisi.');
            drafts.set(id,normalize(raw.style,pack.files,definitions.get(id).materials.length));fields();message('Réglages importés dans le brouillon.');
        },'onchange');
        action('materialSave',async()=>{
            if(saving)return;read();saving=true;$('materialWorkspace').disabled=true;$('materialSave').disabled=true;$('materialCancel').disabled=true;
            try{if(await save(app,owner,guard,changes())&&current()){cleanup();app.closeModal();app.toast('Matériaux enregistrés pour ce morceau.');}}
            finally{saving=false;if(current()){$('materialWorkspace').disabled=false;$('materialSave').disabled=false;$('materialCancel').disabled=false;}}
        });
        action('materialCancel',()=>{cleanup();app.closeModal();});parts();
        const ready=app.stage.available&&app.stage.renderEngine==='three'&&app.stage.cinematicLighting!==false&&!app.stage.reducedEffects&&app.stage.quality>1;
        $('materialPreview').disabled=!ready;
        message(ready?'Les matériaux physiques utilisent Three.js. Les fichiers d’origine restent intacts.':
            'Pour prévisualiser, choisir Cinéma détaillé · Three.js, Rendu cinéma et la qualité Équilibrée ou Haute. Le mode classique ignore ces réglages PBR.');
        $('materialModel').focus();
    }
    root.PulseMMDMaterials={presets,normalize,filesWithStyles,bind,save,open};
    if(typeof module!=='undefined')module.exports=root.PulseMMDMaterials;
})(globalThis);
