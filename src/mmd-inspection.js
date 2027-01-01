/* One snapshot of the current pack. Readiness, submitted geometry, animation,
   secondary physics and optional passes are separate observations. */
(function(root){
    'use strict';
    const list=a=>Array.isArray(a)?a:[];
    const strings=a=>list(a).filter(s=>typeof s==='string').slice(0,200);
    const count=(arr,test)=>arr.reduce((n,x)=>n+Number(test(x)),0);
    const changed=(a,b)=>{
        if(a.weight!==undefined)return Math.abs(a.weight-b.weight)>1e-6;
        if(a.pos?.some((x,i)=>Math.abs(x-b.pos[i])>1e-6))return true;
        if(!a.rot)return false;
        // Antipodal unit quaternions describe the same rotation.
        return a.rot.some((x,i)=>Math.abs(x-b.rot[i])>1e-6)&&
            a.rot.some((x,i)=>Math.abs(x+b.rot[i])>1e-6);
    };
    function trackInfo(tracks,targets){
        let total=0,matched=0,moving=0;
        for(const [name,keys] of tracks||[]){
            if(!keys.length)continue;
            total++;
            if(!targets?.has(name))continue;
            matched++;
            if(keys.length>1&&keys.some(k=>changed(keys[0],k)))moving++;
        }
        return {total,matched,moving};
    }
    function describe(m,stage,slot,prop){
        const pmx=m.pmx,parts=m.parts,trace=m.receipt;
        const physical=stage.threeActive===true;
        const submitted=!!(stage.available&&trace?.frame!=null&&trace.frame===stage.frame);
        const chains=list(m.ikStats?.chains),clip=m.sampledMotion||m;
        const anim=prop||m.sampledFrame==null?null:{
            frame:m.sampledFrame,sceneFrame:m.sampledScene,
            procedural:!!clip.procedural,
            bones:trackInfo(clip.boneTracks,m.boneIndexes||new Map(m.bones.map(b=>[b.name,b]))),
            expressions:trackInfo(clip.morphTracks,m.morphByName),
            activeExpressions:m.activeExpressions||0,
            ik:{chains:chains.length,converged:count(chains,k=>k.converged),limited:!!m.ikStats?.limited,
                unreachable:count(chains,k=>!!k.outOfReach),
                residual:chains.reduce((n,k)=>Math.max(n,k.residual),0),
                details:chains.map(k=>({...k,name:m.bones[k.bone]?.name||''}))},
            camera:!!m.activeCamera,light:!!m.sceneLight,shadow:m.sceneShadow?.mode??null
        };
        const secondary=root.PulseSecondaryPhysics?.inspect(pmx.physics);
        const warnings=[...strings(m.warnings),...strings(secondary?.warnings)];
        const pbrConfigured=count(parts,p=>!!p.materialPBR),pbrActive=physical&&submitted?pbrConfigured:0;
        if(pbrConfigured&&!physical)warnings.push('Réglages PBR conservés, mais non appliqués par le rendu classique.');
        const rigid=parts.every(p=>p.skin?.rigid!==false);
        const singularBones=parts[0]?.skin?.singularCount||0;
        if(!rigid)warnings.push('Palette non rigide. Les sommets concernés utilisent le mélange de matrices et des normales corrigées.');
        if(singularBones)warnings.push('Os aplatis ou presque singuliers · '+singularBones+'. Une normale peut être indéterminée.');
        if(anim?.ik.unreachable)warnings.push('Une cible dépasse la portée autorisée par la longueur des segments ou les limites articulaires. Vérifie les appuis et la hauteur du bassin dans l’atelier VMD.');
        if(anim?.ik.limited)warnings.push('Limite de calcul IK atteinte sur cette pose.');
        if(m.secondaryError)warnings.push('Dynamique interrompue · '+m.secondaryError);
        if(submitted&&physical)warnings.push('Three.js : matériaux physiques. Toon, sphères et contours MMD ne sont pas dessinés dans ce mode.');
        else if(submitted&&!stage.frameCinema)warnings.push('Éclairage cinéma inactif. Matériaux et contours simplifiés.');
        const physics=prop?'prop':!secondary?.bodies&&!secondary?.softBodies?'absent':
            m.secondaryError?'error':!secondary.canSimulate?'unsupported':
            m.secondaryWorld&&m.secondaryWorld.settings?.strength>0?'active':'off';
        return {
            slot,prop,renderer:physical?'three':'webgl2',state:!stage.available?'offline':m.root?.hidden?'hidden':submitted?'drawn':'loaded',
            lastSubmission:trace?.frame??null,
            surfaces:submitted?trace.surfaces:0,triangles:submitted?trace.triangles:0,
            sourceTriangles:m.triangles,materials:parts.length,
            textureBytes:m.textureBytes||0,textureReductions:m.textureReductions||0,
            diffuse:count(parts,p=>!!p.texture),sphere:count(parts,p=>!!p.sphereTexture),
            ramp:count(parts,p=>!!p.toonTexture),shared:count(parts,p=>!p.toonTexture&&p.ramp>0),
            edges:submitted?trace.outlines:0,rigid,singularBones,
            pbrConfigured,pbrActive,pbrNormalMaps:pbrActive?count(parts,p=>!!p.materialPBR?.normalSource):0,
            pbrRoughnessMaps:pbrActive?count(parts,p=>!!p.materialPBR?.roughnessSource):0,
            anim,attachment:prop?{keys:m.attachment?.length||0}:null,physics,
            bodies:secondary?.bodies||0,layers:secondary?.clothLayers||0,
            clothDeformed:!!m.clothActive,warnings:[...new Set(warnings)]
        };
    }
    function snapshot(pack,stage){
        const report=pack.compatibilityReport||{};
        const files=list(pack.files).filter(f=>f.role==='model'||f.role==='accessory');
        const actors=stage.director?.models||[stage.custom],props=stage.director?.accessories||[];
        const submitted=stage.available&&!stage.gl?.isContextLost?.();
        const models=files.map(file=>{
            const prop=file.role==='accessory';
            const check=list(prop?report.accessories:report.models).find(x=>x.name===file.name);
            const slots=[];
            if(submitted)(prop?props:actors).forEach((m,i)=>{
                if(m?.pmx&&m.packId===pack.id&&file.name===m.name)slots.push(describe(m,stage,i+1,prop));
            });
            return {name:file.name,format:String(file.kind||'').toUpperCase(),prop,
                imported:true,checked:!!check,missingTextures:check?.missingTextures??null,
                warnings:strings(check?.warnings),slots};
        });
        const slots=models.flatMap(m=>m.slots);
        const drawn=slots.filter(s=>s.state==='drawn').length;
        const physical=stage.threeActive===true;
        const post=!!(!physical&&drawn&&stage.framePost),lit=!!(drawn&&(physical||stage.frameCinema));
        const isOn=key=>!physical&&lit&&stage.frameEffects?.has(key);
        const source=list(report.project?.effects);
        const passes={
            ssao:post&&stage.postWeights?.[1]>0,
            shadow:post&&!!stage.shadow&&stage.contactShadows&&stage.contactGain>1,
            bloom:post&&stage.postWeights?.[0]>0,diffusion:post&&stage.postWeights?.[0]>0,
            toon:!physical&&lit,autoluminous:!physical&&lit&&actors.concat(props).some(m=>m?.packId===pack.id&&
                m.receipt?.frame===stage.frame&&m.receipt?.litSurfaces>0)
        };
        const effects=source.filter(key=>Object.hasOwn(passes,key)).map(key=>({
            key,name:root.PulseMMDProject.available[key],
            state:!list(pack.nativeEffects).includes(key)?'disabled':physical?'unavailable':isOn(key)&&passes[key]?'active':'inactive'
        }));
        return {version:1,game:root.PulseCore?.VERSION,frame:stage.frame||0,webgl:!!submitted,
            renderer:physical?'three':'webgl2',drawn,instances:slots.length,cinema:lit,post,models,effects,
            ignored:strings(report.project?.ignoredEffects),remarks:[...strings(report.project?.warnings),
                ...(physical?['Les équivalents MME natifs sont disponibles en rendu Classique V37. Three.js utilise sa propre chaîne physique.']:[])]};
    }
    const display=n=>n.toLocaleString('fr');
    const quantity=(n,unit)=>display(n)+' '+unit+(n>1?'s':'');
    const status={drawn:'Envoyé au GPU',hidden:'Masqué à cet instant',loaded:'Chargé, dessin non observé',
        offline:'Indisponible',unused:'En réserve'};
    const dynamics={prop:'Suit son ancrage',absent:'Aucun corps physique',error:'Calcul interrompu',
        unsupported:'Simulation non prise en charge',active:'Simulation active',off:'Simulation inactive'};
    const stateLabels={active:'Actif',inactive:'Inactif sur cette image',disabled:'Désactivé à l’import',unavailable:'Indisponible avec Three.js'};
    function add(parent,tag,text='',cls=''){
        const el=document.createElement(tag);
        if(cls)el.className=cls;
        el.textContent=text;
        parent.append(el);
        return el;
    }
    function stats(panel,rows){
        const dl=add(panel,'dl','','inspection-stats');
        for(const [label,value] of rows){
            add(dl,'dt',label);add(dl,'dd',value);
        }
    }
    function notes(panel,items){
        if(!items.length)return;
        const block=add(panel,'details');
        add(block,'summary','Détails et limites · '+items.length);
        const ul=add(block,'ul');
        for(const text of items)add(ul,'li',text);
    }
    function instance(host,m,s,webgl){
        const card=add(host,'article','','inspection-card');
        const caption=add(card,'div','','inspection-top');
        const slot=s?(m.prop?'Accessoire ':'Danseur ')+s.slot:(m.prop?'Accessoire':'Modèle');
        add(caption,'span',slot+' · '+m.format,'inspection-id');
        const word=s?.state||(webgl?'unused':'offline');
        add(caption,'span',status[word],'inspection-state '+word);
        add(card,'h3',m.name);
        const missing=m.missingTextures;
        const rows=[['Import',!m.checked?'Enregistré · ancien contrôle':missing?'Enregistré · '+quantity(missing,'texture')+' à compléter':'Enregistré · ressources vérifiées']];
        if(s){
            rows.push(['Rendu',s.renderer==='three'?'Three.js · matériaux physiques':'WebGL 2 classique']);
            if(s.pbrConfigured)rows.push(['Réglages PBR',s.pbrActive+' / '+s.pbrConfigured+' actifs · '+s.pbrNormalMaps+' normales · '+s.pbrRoughnessMaps+' rugosités']);
            rows.push(['Dessin',s.state==='drawn'?display(s.triangles)+' / '+display(s.sourceTriangles)+' triangles · '+s.surfaces+' surfaces':
                'Aucun envoi sur la dernière image']);
            const a=s.anim;
            if(a){
                const tracks=a.bones.moving+a.expressions.moving;
                const origin=a.procedural?'Danse générée':a.bones.total+a.expressions.total?'VMD':'Pose';
                rows.push(['Animation',origin+' · '+quantity(tracks,'piste')+' avec variation · image '+display(Math.floor(a.frame))],
                    ['Associations',a.bones.matched+'/'+a.bones.total+' os · '+a.expressions.matched+'/'+a.expressions.total+' expressions']);
                if(a.ik.chains){
                    rows.push(['IK',a.ik.converged+'/'+a.ik.chains+' cibles atteintes'+
                        (a.ik.unreachable?' · '+a.ik.unreachable+' hors de portée':'')]);
                    if(a.ik.residual>.0001)rows.push(['Écart maximal',
                        a.ik.residual.toLocaleString('fr',{maximumFractionDigits:5})+' en unités du modèle']);
                }
                if(a.activeExpressions)rows.push(['Expressions',quantity(a.activeExpressions,'expression')+' en cours']);
                if(a.camera||a.light||a.shadow!==null)rows.push(['Scène VMD',
                    [a.camera&&'caméra',a.light&&'lumière',a.shadow!==null&&'ombres '+a.shadow].filter(Boolean).join(' · ')]);
            }else if(s.attachment)rows.push(['Animation',quantity(s.attachment.keys,'clé')+' de fixation']);
            else rows.push(['Animation','Pas encore échantillonnée']);
            rows.push(['Physique',dynamics[s.physics]+(s.bodies?' · '+s.bodies+' corps':'')+
                (s.layers?' · '+quantity(s.layers,'nappe')+(s.clothDeformed?' en mouvement':''):'')],
                ['Matières',s.diffuse+' avec texture · '+quantity(s.sphere,'sphère')+' · '+quantity(s.edges,'contour')],
                ['Dégradés',s.ramp+' en fichier · '+s.shared+' en commun'],
                ['Textures GPU',(s.textureBytes/1048576).toLocaleString('fr',{maximumFractionDigits:2})+' Mio · '+quantity(s.textureReductions,'réduction')]);
        }else rows.push(['Scène',webgl?'Aucune instance chargée pour ce fichier.':'WebGL 2 indisponible sur cet appareil.']);
        stats(card,rows);
        notes(card,[...new Set([...m.warnings,...(s?.warnings||[])])]);
    }
    function bindOutlines(stage,pack){
        const surface=root.PulseMMDSurface||(typeof require==='function'&&require('./mmd-surface.js'));
        const models=stage.director?.models||[stage.custom];
        for(const m of models){
            if(!m?.pmx)continue;
            const file=pack?.files?.find(f=>f.role==='model'&&f.name===m.name);
            m.outlineStyle=file?.info?.outlineStyle===undefined?undefined:surface.outlineStyle(file.info.outlineStyle);
            surface.applyOutlines(m,m.outlineStyle);
        }
    }
    function outlineFiles(pack,changes){
        const surface=root.PulseMMDSurface||(typeof require==='function'&&require('./mmd-surface.js'));
        if(!Array.isArray(changes)||changes.length>4)throw Error('Liste de modèles invalide.');
        const edits=new Map();
        for(const {id,style} of changes){
            if(edits.has(id)||!pack.files.some(f=>f.id===id&&f.role==='model'))throw Error('Modèle de contours inconnu ou dupliqué.');
            edits.set(id,surface.outlineStyle(style));
        }
        return pack.files.map(file=>{
            if(!edits.has(file.id))return file;
            const info={...file.info},style=edits.get(file.id);
            if(style.materials.length)info.outlineStyle=style;else delete info.outlineStyle;
            return {...file,info};
        });
    }
    async function saveOutlines(app,owner,guard,changes){
        if(app.song!==owner||JSON.stringify(owner.scene)!==guard)throw Error('La scène a changé. Rouvre l’atelier avant d’enregistrer.');
        const scene=owner.scene,files=outlineFiles(scene.mmd,changes);
        const candidate={...owner,scene:{...scene,mmd:{...scene.mmd,files}}};
        await app.store.atomic([['songs',candidate]]);
        // A late transaction never replaces a newer scene or opens a stale dialog.
        if(JSON.stringify(owner.scene)!==guard)return false;
        owner.scene=candidate.scene;
        if(app.song===owner)bindOutlines(app.stage,owner.scene.mmd);
        return app.song===owner;
    }
    async function openOutlines(app){
        const owner=app.song,pack=owner?.scene?.mmd,surface=root.PulseMMDSurface;
        if(!pack)throw Error('Ajoute un pack MMD avant de régler ses contours.');
        const guard=JSON.stringify(owner.scene),files=pack.files.filter(f=>f.role==='model');
        if(!files.length)throw Error('Aucun modèle MMD dans ce pack.');
        const definitions=new Map(),drafts=new Map();
        for(const f of files){
            const live=(app.stage.director?.models||[app.stage.custom]).find(m=>m?.packId===pack.id&&m.name===f.name);
            let pmx=live?.pmx;
            if(!pmx){
                const asset=await app.store.get('assets',f.id);
                if(!asset?.blob)throw Error('Modèle absent : '+f.name);
                const data=await asset.blob.arrayBuffer();
                pmx=f.kind==='pmd'?root.PulseMMD.parsePmd(data,{full:true}):root.PulseMMD.parsePmx(data,{full:true});
            }
            definitions.set(f.id,pmx);drafts.set(f.id,surface.outlineStyle(f.info?.outlineStyle));
        }
        if(app.song!==owner||JSON.stringify(owner.scene)!==guard)throw Error('La scène a changé pendant l’ouverture de l’atelier.');
        app.openModal('<div class="eyebrow">MMD / MATÉRIAUX</div><h2>ATELIER DES CONTOURS</h2>'+
            '<p>La largeur multiplie le contour du modèle et ses morphs. Les masques de sommets restent ceux du fichier. Les réglages sont propres à ce morceau.</p>'+
            '<fieldset id="outlineWorkspace"><label>Modèle<select id="outlineModel"></select></label>'+
            '<label>Matériau<select id="outlineMaterial"></select></label><p id="outlineSource"></p>'+
            '<label class="check"><input type="checkbox" id="outlineEnabled"> Afficher le contour de ce matériau</label>'+
            '<label>Largeur ×<input id="outlineWidth" type="number" min="0" max="4" step="0.05"></label>'+
            '<label>Opacité ×<input id="outlineOpacity" type="number" min="0" max="1" step="0.05"></label>'+
            '<label class="check"><input id="outlineOwnColor" type="checkbox"> Choisir une couleur à la place de celle du modèle</label>'+
            '<label>Couleur<input id="outlineColor" type="color"></label>'+
            '<div class="buttons"><button id="outlineReset">Rétablir ce matériau</button><button id="outlinePreview">Prévisualiser</button>'+
            '<button id="outlineExport">Exporter les réglages JSON</button><button id="outlineImport">Importer des réglages JSON</button></div>'+
            '<input id="outlineFile" type="file" accept=".json,application/json" hidden></fieldset>'+
            '<p id="outlineStatus" role="status" aria-live="polite"></p>'+
            '<img id="outlineImage" alt="Aperçu de la scène avec les contours du brouillon" style="width:100%;height:auto" hidden>'+
            '<div class="buttons"><button id="outlineSave" class="primary">Enregistrer</button><button id="outlineCancel">Annuler</button></div>');
        const $=id=>document.getElementById(id),modal=$('modal'),status=$('outlineStatus');
        modal.classList.add('mmd-import-modal');
        let closed=false,saving=false;
        const current=()=>!closed&&status.isConnected&&modal.open;
        const protect=()=>{if(!current()||app.song!==owner||JSON.stringify(owner.scene)!==guard)throw Error('La scène a changé. Ferme puis rouvre l’atelier.');};
        const message=(text,bad=false)=>{status.textContent=text;status.classList.toggle('mmd-alert',bad);};
        const cleanup=()=>{if(closed)return;closed=true;modal.removeEventListener('close',closeHandler);bindOutlines(app.stage,app.song?.scene?.mmd);};
        // A replaced dialog dispatches its earlier close after the new content is installed.
        function closeHandler(){if(!modal.open||!status.isConnected)cleanup();}
        modal.addEventListener('close',closeHandler);
        const changes=()=>[...drafts].map(([id,style])=>({id,style}));
        const chosen=()=>({id:$('outlineModel').value,index:Number($('outlineMaterial').value)});
        const choice=()=>{const {id,index}=chosen();return drafts.get(id).materials.find(row=>row.index===index)||{index,enabled:true,width:1,opacity:1,color:null};};
        function fields(){
            const {id,index}=chosen(),m=definitions.get(id).materials[index],edge=surface.baseMaterial(m).edge,row=choice();
            $('outlineSource').textContent=edge?'Contour du fichier · largeur '+edge.size+' · masques et morphs conservés.':
                'Ce matériau ne déclare aucun contour. Les réglages ne créent pas un nouveau masque.';
            $('outlineEnabled').checked=row.enabled;$('outlineEnabled').disabled=!edge;
            $('outlineWidth').value=row.width;$('outlineOpacity').value=row.opacity;
            $('outlineOwnColor').checked=row.color!==null;$('outlineColor').value=row.color||'#111827';
            $('outlineColor').disabled=row.color===null;
            for(const id of ['outlineWidth','outlineOpacity','outlineOwnColor'])$(id).disabled=!edge;
        }
        function materials(){
            const id=$('outlineModel').value;
            $('outlineMaterial').replaceChildren(...definitions.get(id).materials.map((m,i)=>new Option(m.name||'Matériau '+(i+1),i)));
            fields();
        }
        function read(){
            const {id,index}=chosen(),width=$('outlineWidth'),opacity=$('outlineOpacity');
            if(!width.value||!opacity.value||!width.checkValidity()||!opacity.checkValidity())throw Error('Largeur entre 0 et 4, opacité entre 0 et 1 attendues.');
            const row={index,enabled:$('outlineEnabled').checked,width:Number(width.value),opacity:Number(opacity.value),
                color:$('outlineOwnColor').checked?$('outlineColor').value:null};
            const materials=drafts.get(id).materials.filter(r=>r.index!==index);
            if(!row.enabled||row.width!==1||row.opacity!==1||row.color!==null)materials.push(row);
            drafts.set(id,surface.outlineStyle({version:1,materials}));
            $('outlineColor').disabled=!$('outlineOwnColor').checked;
            message('Brouillon modifié. Prévisualise puis enregistre, ou annule pour conserver les réglages précédents.');
        }
        const bind=(id,fn,event='onclick')=>$(id)[event]=async()=>{try{protect();await fn();}catch(e){if(current())message(e.message,true);}};
        $('outlineModel').replaceChildren(...files.map(f=>new Option(f.name,f.id)));
        bind('outlineModel',materials,'onchange');bind('outlineMaterial',fields,'onchange');
        for(const id of ['outlineEnabled','outlineWidth','outlineOpacity','outlineOwnColor','outlineColor'])bind(id,read,'onchange');
        bind('outlineReset',()=>{
            const {id,index}=chosen();drafts.set(id,{version:1,materials:drafts.get(id).materials.filter(row=>row.index!==index)});
            fields();message('Contour du modèle rétabli dans le brouillon.');
        });
        bind('outlinePreview',()=>{
            read();bindOutlines(app.stage,{...pack,files:outlineFiles(pack,changes())});
            app.stage.render(app.audio?.time||0,owner.bpm,{preview:true});
            $('outlineImage').src=app.stage.canvas.toDataURL('image/png');$('outlineImage').hidden=false;
            message('Aperçu du brouillon. Aucun réglage enregistré.');
        });
        bind('outlineExport',()=>{
            read();const id=$('outlineModel').value,file=files.find(f=>f.id===id);
            root.PulseServices.download(JSON.stringify({format:'diva-pulse-outline-style',version:1,model:file.name,style:drafts.get(id)},null,2),'DIVA_PULSE_CONTOURS.json');
        });
        bind('outlineImport',()=>$('outlineFile').click());
        bind('outlineFile',async()=>{
            const file=$('outlineFile').files[0];$('outlineFile').value='';if(!file)return;
            if(file.size>1048576)throw Error('Réglages JSON limités à 1 Mio.');
            const raw=JSON.parse(await file.text());protect();
            const id=$('outlineModel').value,model=files.find(f=>f.id===id);
            if(raw.format!=='diva-pulse-outline-style'||raw.version!==1||raw.model!==model.name)throw Error('Ces réglages ne correspondent pas au modèle choisi.');
            const style=surface.outlineStyle(raw.style);
            if(style.materials.some(row=>row.index>=definitions.get(id).materials.length))throw Error('Matériau absent du modèle.');
            drafts.set(id,style);fields();message('Réglages importés dans le brouillon. Prévisualise ou enregistre pour les appliquer.');
        },'onchange');
        bind('outlineSave',async()=>{
            if(saving)return;read();saving=true;$('outlineWorkspace').disabled=true;$('outlineSave').disabled=true;$('outlineCancel').disabled=true;
            try{
                const active=await saveOutlines(app,owner,guard,changes());
                if(active&&current()){cleanup();app.closeModal();app.toast('Contours enregistrés pour ce morceau.');}
            }finally{saving=false;if(current()){$('outlineWorkspace').disabled=false;$('outlineSave').disabled=false;$('outlineCancel').disabled=false;}}
        });
        bind('outlineCancel',()=>{cleanup();app.closeModal();});
        materials();
        const cinema=app.stage.cinematicLighting!==false&&!app.stage.reducedEffects&&app.stage.quality>1;
        const ready=app.stage.available&&app.stage.renderEngine!=='three'&&cinema;
        $('outlinePreview').disabled=!ready;
        message(!app.stage.available?'WebGL 2 indisponible. Les réglages restent éditables et enregistrables.':app.stage.renderEngine==='three'?
            'Le mode Three.js ne dessine pas ces contours. Choisis Classique V37 dans les réglages pour les prévisualiser.':!cinema?
            'Active Rendu cinéma et la qualité Équilibrée ou Haute pour prévisualiser les contours.':
            'L’aperçu utilise le rendu classique et les réglages de caméra actuels. Aucun changement avant Enregistrer.');
        $('outlineModel').focus();
    }
    function open(app){
        const pack=app.song?.scene?.mmd;
        if(!pack)return app.toast('Ajoute un pack MMD à ce morceau pour consulter son diagnostic.');
        app.openModal('<div class="eyebrow">MMD / SUR CET APPAREIL</div><h2>DIAGNOSTIC DU PACK</h2>'+
            '<p>Un envoi au GPU confirme une commande de dessin. Vérifie le cadrage et le mouvement dans l’aperçu.</p>'+
            '<div class="buttons"><button id="inspectRefresh">Actualiser le relevé</button>'+
            '<button id="inspectExport">Exporter le relevé JSON</button><button id="inspectContours">Personnaliser les contours</button><button id="inspectMaterials">Personnaliser les matériaux PBR</button></div>'+
            '<p id="inspectSummary" role="status"></p><div id="inspectModels"></div>');
        document.getElementById('modal').classList.add('mmd-import-modal');
        const host=document.getElementById('inspectModels'),summary=document.getElementById('inspectSummary');
        let data;
        function read(){
            if(app.song?.scene?.mmd!==pack)return app.closeModal();
            data=snapshot(pack,app.stage);
            summary.textContent='Image '+display(data.frame)+' · '+quantity(data.models.length,'fichier')+' · GPU '+data.drawn+' / '+data.instances;
            host.replaceChildren();
            const top=add(host,'section','','inspection-looks');
            add(top,'h3','Éclairage et effets');
            add(top,'p',!data.webgl?'Scène de secours':!data.drawn?'Aucun dessin MMD observé sur cette image.':
                (data.renderer==='three'?'Three.js · éclairage physique':data.cinema?'Éclairage cinéma':'Éclairage classique')+(data.post?' · détails de concert':''));
            if(data.effects.length)stats(top,data.effects.map(e=>[e.name,stateLabels[e.state]]));
            if(data.ignored.length)add(top,'p','Effets ignorés · '+data.ignored.join(', '),'inspection-ignored');
            notes(top,data.remarks);
            const grid=add(host,'div','','inspection-grid');
            for(const model of data.models){
                if(!model.slots.length)instance(grid,model,null,data.webgl);
                for(const slot of model.slots)instance(grid,model,slot,data.webgl);
            }
            if(pack.compatibilityReport){
                const raw=add(host,'details');
                add(raw,'summary','Contrôle d’origine à l’import');
                raw.ontoggle=()=>{
                    if(raw.open&&!raw.querySelector('pre'))add(raw,'pre',JSON.stringify(pack.compatibilityReport,null,2),'mmd-report');
                };
            }
        }
        document.getElementById('inspectRefresh').onclick=read;
        document.getElementById('inspectContours').onclick=()=>app.run(()=>openOutlines(app),'Ouverture des contours…');
        document.getElementById('inspectMaterials').onclick=()=>app.run(()=>root.PulseMMDMaterials.open(app),'Ouverture des matériaux…');
        document.getElementById('inspectExport').onclick=()=>root.PulseServices.download(JSON.stringify({
            observation:data,import:pack.compatibilityReport||null
        },null,2),'DIVA_PULSE_RELEVE_MMD.json');
        read();
    }
    const api={describe,snapshot,open,bindOutlines,outlineFiles,saveOutlines,openOutlines};
    root.PulseMMDInspection=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis==='undefined'?window:globalThis);
