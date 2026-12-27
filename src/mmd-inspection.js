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
        const rigid=parts.every(p=>p.skin?.rigid!==false);
        const singularBones=parts[0]?.skin?.singularCount||0;
        if(!rigid)warnings.push('Palette non rigide. Les sommets concernés utilisent le mélange de matrices et des normales corrigées.');
        if(singularBones)warnings.push('Os aplatis ou presque singuliers · '+singularBones+'. Une normale peut être indéterminée.');
        if(anim?.ik.unreachable)warnings.push('Une cible dépasse la portée autorisée par la longueur des segments ou les limites articulaires. Vérifie les appuis et la hauteur du bassin dans l’atelier VMD.');
        if(anim?.ik.limited)warnings.push('Limite de calcul IK atteinte sur cette pose.');
        if(m.secondaryError)warnings.push('Dynamique interrompue · '+m.secondaryError);
        if(submitted&&!stage.frameCinema)warnings.push('Éclairage cinéma inactif. Matériaux et contours simplifiés.');
        const physics=prop?'prop':!secondary?.bodies&&!secondary?.softBodies?'absent':
            m.secondaryError?'error':!secondary.canSimulate?'unsupported':
            m.secondaryWorld&&m.secondaryWorld.settings?.strength>0?'active':'off';
        return {
            slot,prop,state:!stage.available?'offline':m.root?.hidden?'hidden':submitted?'drawn':'loaded',
            lastSubmission:trace?.frame??null,
            surfaces:submitted?trace.surfaces:0,triangles:submitted?trace.triangles:0,
            sourceTriangles:m.triangles,materials:parts.length,
            textureBytes:m.textureBytes||0,textureReductions:m.textureReductions||0,
            diffuse:count(parts,p=>!!p.texture),sphere:count(parts,p=>!!p.sphereTexture),
            ramp:count(parts,p=>!!p.toonTexture),shared:count(parts,p=>!p.toonTexture&&p.ramp>0),
            edges:submitted?trace.outlines:0,rigid,singularBones,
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
        const post=!!(drawn&&stage.framePost),lit=!!(drawn&&stage.frameCinema);
        const isOn=key=>lit&&stage.frameEffects?.has(key);
        const source=list(report.project?.effects);
        const passes={
            ssao:post&&stage.postWeights?.[1]>0,
            shadow:post&&!!stage.shadow&&stage.contactShadows&&stage.contactGain>1,
            bloom:post&&stage.postWeights?.[0]>0,diffusion:post&&stage.postWeights?.[0]>0,
            toon:lit,autoluminous:lit&&actors.concat(props).some(m=>m?.packId===pack.id&&
                m.receipt?.frame===stage.frame&&m.receipt?.litSurfaces>0)
        };
        const effects=source.filter(key=>Object.hasOwn(passes,key)).map(key=>({
            key,name:root.PulseMMDProject.available[key],
            state:!list(pack.nativeEffects).includes(key)?'disabled':isOn(key)&&passes[key]?'active':'inactive'
        }));
        return {version:1,game:root.PulseCore?.VERSION,frame:stage.frame||0,webgl:!!submitted,
            drawn,instances:slots.length,cinema:lit,post,models,effects,
            ignored:strings(report.project?.ignoredEffects),remarks:strings(report.project?.warnings)};
    }
    const display=n=>n.toLocaleString('fr');
    const quantity=(n,unit)=>display(n)+' '+unit+(n>1?'s':'');
    const status={drawn:'Envoyé au GPU',hidden:'Masqué à cet instant',loaded:'Chargé, dessin non observé',
        offline:'Indisponible',unused:'En réserve'};
    const dynamics={prop:'Suit son ancrage',absent:'Aucun corps physique',error:'Calcul interrompu',
        unsupported:'Simulation non prise en charge',active:'Simulation active',off:'Simulation inactive'};
    const stateLabels={active:'Actif',inactive:'Inactif sur cette image',disabled:'Désactivé à l’import'};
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
    function open(app){
        const pack=app.song?.scene?.mmd;
        if(!pack)return app.toast('Ajoute un pack MMD à ce morceau pour consulter son diagnostic.');
        app.openModal('<div class="eyebrow">MMD / SUR CET APPAREIL</div><h2>DIAGNOSTIC DU PACK</h2>'+
            '<p>Un envoi au GPU confirme une commande de dessin. Vérifie le cadrage et le mouvement dans l’aperçu.</p>'+
            '<div class="buttons"><button id="inspectRefresh">Actualiser le relevé</button>'+
            '<button id="inspectExport">Exporter le relevé JSON</button></div>'+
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
                (data.cinema?'Éclairage cinéma':'Éclairage classique')+(data.post?' · détails de concert':''));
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
        document.getElementById('inspectExport').onclick=()=>root.PulseServices.download(JSON.stringify({
            observation:data,import:pack.compatibilityReport||null
        },null,2),'DIVA_PULSE_RELEVE_MMD.json');
        read();
    }
    const api={describe,snapshot,open};
    root.PulseMMDInspection=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis==='undefined'?window:globalThis);
