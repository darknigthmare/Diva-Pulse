/* Local VMD workspace. The renderer and draft are disposable. Publication
 * goes through the same quota, ownership and atomic preflight as VMD imports. */
(function(root){
    'use strict';
    const E=root.PulseMotionEdit,Codec=root.PulseMotionCodec,R=root.PulseRigMap;
    const M=root.PulseMMD,S=root.PulseSkeleton;
    const $=id=>document.getElementById(id);
    const label={bones:'Os',morphs:'Visage',cameras:'Caméra',lights:'Lumière',shadows:'Ombres',displays:'Visibilité et IK'};
    const color=['#67edd4','#ff9db7','#a5baff','#ffd385','#8baac3','#daaeff'];
    const degrees=180/Math.PI;
    const shown=n=>Number(n.toFixed(5));
    const choose=(el,rows,selected)=>{
        el.replaceChildren(...rows.map(([text,value])=>new Option(text,String(value))));
        if(selected!==undefined&&rows.some(r=>String(r[1])===String(selected)))el.value=String(selected);
    };
    const markup=
        '<div class="eyebrow">MMD / 30 IMAGES PAR SECONDE</div><h2>Atelier de mouvement</h2>'+
        '<div class="md-sources"><label>Modèle cible<select id="mdModel"></select></label>'+
        '<label>Danse source<select id="mdSource"></select></label><label>Caméra et lumière<select id="mdScene"></select></label>'+
        '<button id="mdLoad">Charger les pistes</button></div>'+
        '<p id="mdStatus" role="status"></p>'+
        '<div id="mdWorkspace" hidden><div class="md-grid"><section>'+
        '<div class="md-preview"><canvas id="mdStage" width="640" height="360" aria-label="Aperçu du modèle et du mouvement"></canvas>'+
        '<span id="mdPreviewStatus" role="status"></span></div>'+
        '<div class="buttons"><button id="mdPlay" aria-pressed="false">▶ Lire</button>'+
        '<button id="mdRest" aria-pressed="false">Pose neutre</button>'+
        '<label class="check"><input type="checkbox" id="mdUseCamera"> Caméra VMD</label></div>'+
        '<div class="md-cursor"><label>Image<input type="number" step="1" min="0" max="216000" id="mdFrame"></label>'+
        '<input type="range" min="0" step="1" id="mdSeek" aria-label="Parcourir la motion"><output id="mdClock"></output></div>'+
        '<canvas id="mdTracks" width="1200" height="420" tabindex="0" role="slider" aria-label="Pistes VMD, flèches pour naviguer" aria-valuemin="0"></canvas>'+
        '<div class="buttons"><button id="mdPrev">← Clé</button><button id="mdNext">Clé →</button>'+
        '<button id="mdUndo">Annuler</button><button id="mdRedo">Rétablir</button></div>'+
        '</section><section class="md-inspector"><div class="md-row"><label>Piste<select id="mdKind"></select></label>'+
        '<label id="mdNameLabel">Cible<select id="mdName"></select></label></div>'+
        '<p id="mdKeyStatus"></p><div class="md-fields" id="mdParams"></div>'+
        '<details id="mdCurveBox"><summary>Interpolation vers cette clé</summary><label>Canal<select id="mdChannel"></select></label>'+
        '<div id="mdCurve"></div></details><div class="buttons">'+
        '<button id="mdSet" class="primary">Inscrire la clé</button><button id="mdMove">Déplacer</button>'+
        '<button id="mdCopy">Copier</button><button id="mdPaste">Coller</button><button id="mdDelete">Supprimer</button></div>'+
        '<label>Destination du déplacement<input id="mdTo" type="number" min="0" max="216000" step="1"></label>'+
        '</section></div>'+
        '<details id="mdRig"><summary>Correspondance des os et proportions</summary>'+
        '<p>La pose de repos sert à convertir les axes et les longueurs. Choisis une autre cible ou corrige la rotation en degrés, puis vérifie le geste avant de l’appliquer.</p>'+
        '<div class="md-row"><label>Squelette source<select id="mdRigSource"></select></label><label>Os source<select id="mdFrom"></select></label>'+
        '<label>Os cible<select id="mdTarget"></select></label></div><div class="md-fields" id="mdCalibration"></div>'+
        '<p id="mdMapping" role="status"></p><div class="buttons"><button id="mdTestRig">Aperçu du geste</button>'+
        '<button id="mdAuto">Recalculer les alias</button><button id="mdBake">Appliquer au brouillon</button></div>'+
        '<label class="check"><input type="checkbox" id="mdPartial"> Ignorer les pistes sans cible dans la copie.</label></details>'+
        '<details id="mdProps" hidden><summary>Accessoires et points d’attache</summary>'+
        '<p>L’image courante devient une clé de l’accessoire. Le parent change à la clé, les positions intermédiaires suivent le geste.</p>'+
        '<div class="md-row"><label>Accessoire<select id="mdProp"></select></label>'+
        '<label>Ancrage<select id="mdAnchor"></select></label><label>Parent<select id="mdParent"></select></label></div>'+
        '<div class="md-fields" id="mdOffsets"></div><label class="check"><input type="checkbox" id="mdShowProp"> Visible</label>'+
        '<div class="buttons"><button id="mdPin">Inscrire l’attache</button><button id="mdUnpin">Supprimer cette clé</button></div></details>'+
        '<details id="mdFeet"><summary>Appuis et trajectoire de la racine</summary>'+
        '<p>Les appuis proposés viennent des pistes IK. Choisis au plus 450 images. Le verrouillage compense les déplacements de la racine dans le repère du modèle. La formation Director reste indépendante.</p>'+
        '<div class="md-row"><label>Appuis détectés<select id="mdDetected"></select></label>'+
        '<label>Pied<select id="mdFoot"></select></label><label>Début<input type="number" min="0" step="1" id="mdA" value="0"></label>'+
        '<label>Fin<input type="number" min="1" step="1" id="mdB" value="15"></label></div>'+
        '<div class="md-stance">'+
        '<label><input id="mdTwin" type="checkbox"> Les deux pieds</label>'+
        '<label><input id="mdSole" type="checkbox" checked> Garder l’angle de la cheville</label>'+
        '<label><input id="mdPelvis" type="checkbox" checked> Ajuster le bassin (±0,35)</label></div>'+
        '<details id="mdMarks"><summary>Repères d’appui <span id="mdMarkCount"></span></summary>'+
        '<div class="md-row"><label>Repère<select id="mdMarked"></select></label>'+
        '<label>Nom du repère<input type="text" maxlength="48" id="mdMarkLabel" placeholder="Fin du refrain"></label></div>'+
        '<div class="buttons"><button id="mdMarkSave">Marquer la plage</button>'+
        '<button id="mdMarkDrop" disabled>Supprimer le repère</button></div>'+
        '<p>Les repères accompagnent la copie dans le projet et dans la sauvegarde .pulsebundle. Le fichier VMD seul contient les clés. Marquer une plage ne modifie aucun geste.</p></details>'+
        '<div class="buttons"><button id="mdPlantTest">Essayer et mesurer</button>'+
        '<button id="mdPlantReset" hidden>Revenir au brouillon</button>'+
        '<button id="mdPlant" class="primary">Fixer l’appui</button></div>'+
        '<p id="mdReading" hidden></p>'+
        '<div id="mdMeasure" hidden><div class="md-legend"><strong>Écart à la cible</strong>'+
        '<span class="md-before">Avant</span><span class="md-after">Après</span><span id="mdScale"></span></div>'+
        '<svg id="mdDrift" viewBox="0 0 800 102" preserveAspectRatio="none" aria-hidden="true">'+
        '<path d="M0 5H800 M0 50H800 M0 95H800" class="md-guide"/><path id="mdBeforeLine" class="md-before"/>'+
        '<path id="mdAfterLine" class="md-after"/><path id="mdMark"/></svg>'+
        '<input type="range" id="mdMeasureFrame" step="1" aria-label="Image mesurée de l’appui">'+
        '<div class="md-sample"><span id="mdAtFrame"></span><button id="mdShowPose">Voir la pose</button></div></div>'+
        '<details><summary>Autres corrections</summary>'+
        '<p>Si le modèle cible ne possède pas le même contrôleur, recible le geste ou fige la position locale de la piste seule. Le pied peut alors suivre les mouvements de la racine.</p>'+
        '<div class="buttons"><button id="mdLocalFoot">Figer la piste locale</button><button id="mdStill">Danser sur place</button>'+
        '<button id="mdLoop">Refermer la trajectoire</button></div>'+
        '<div class="md-row"><label>Raccord final (images)<input type="number" id="mdSeamFrames" step="1" value="8" min="2" max="60"></label>'+
        '<button id="mdSeam">Raccorder les os et le visage au début</button></div>'+
        '<p>Le raccord remplace les clés finales de la danse. La caméra, la visibilité et les interrupteurs IK restent indépendants.</p></details></details>'+
        '<div class="md-row"><label>Danseur Director<select id="mdSlot"></select></label>'+
        '<label class="check"><input type="checkbox" id="mdActivate"> Remplacer la référence à la motion choisie sur cette piste</label></div>'+
        '<p>Les originaux restent dans le pack. Une copie de caméra devient prioritaire pour la lecture VMD. Les clés Director manuelles restent prioritaires.</p>'+
        '<div class="buttons"><button id="mdExport">Télécharger le VMD</button>'+
        '<button id="mdSave" class="primary">Enregistrer une copie</button></div></div>'+
        '<div class="buttons"><button id="mdLeave">Fermer</button></div>';

    function install(app,commit){
        const button=document.createElement('button');button.id='openMotionDesk';
        button.textContent='Atelier de mouvement · VMD';
        $('mmdPanel').append(button);
        button.onclick=()=>app.run(open,'Ouverture des pistes VMD…');
        async function open(){
            const owner=app.song,scene=owner?.scene,pack=scene?.mmd;
            if(!pack)throw Error('Ajoute un modèle PMX ou PMD pour ouvrir l’atelier.');
            const guard=JSON.stringify(scene),files=pack.files;
            const models=files.filter(f=>f.role==='model'),motions=files.filter(f=>f.role==='motion');
            const sceneFiles=files.filter(f=>f.role==='camera'||f.info?.cameraCount||f.info?.lightCount||f.info?.shadowCount);
            const director=scene.mmdDirector||root.PulseAutoShow.effectiveDirector(scene);
            app.openModal(markup);
            const modal=$('modal'),status=$('mdStatus'),workspace=$('mdWorkspace');
            modal.classList.add('motion-modal');
            let stage,session,model,source,sourceProfile,sourceName,slotTarget,measurement;
            let kind='bones',name='',frame=0,last=60,clipboard=null,previewMotion,workingKey;
            let player=0,rest=false,fence=null,retryDraw=0,closed=false,loading=false;
            const propFiles=files.filter(f=>f.role==='accessory');
            const props=()=>session.current.attachments||[];
            const current=()=>!closed&&status.isConnected&&modal.open;
            const protect=()=>{
                if(!current()||app.song!==owner||JSON.stringify(owner.scene)!==guard)
                    throw Error('La scène a changé. Rouvre l’atelier pour retrouver la version enregistrée.');
            };
            const message=(text,bad=false)=>{status.textContent=text;status.classList.toggle('path-alert',bad);};
            const bind=(id,fn,event='onclick')=>$(id)[event]=async()=>{
                try{protect();await fn();}catch(e){if(current())message(e.message,true);}
            };
            const options=group=>group.map(f=>[f.name,f.id]);
            const textureIds=files.filter(f=>f.role==='texture');
            const rigProfiles=new Map(models.filter(m=>m.info?.rig).map(m=>[m.id,m.info.rig]));
            const first=director?.slots?.[0];
            choose($('mdModel'),options(models),first?.modelAssetId);
            choose($('mdSource'),[...options(motions),['Nouvelle motion','']],first?.clips?.[0]?.motionAssetId||first?.motionAssetId);
            choose($('mdScene'),[...options(sceneFiles),['Sans piste de scène','']]);
            choose($('mdKind'),E.channels.map(k=>[label[k],k]));
            choose($('mdSlot'),Array.from({length:director?.count||1},(_,i)=>['Danseur '+(i+1),i]));
            async function asset(f){
                const row=await app.store.get('assets',f.id);
                if(!row?.blob)throw Error('Fichier absent · '+f.name);
                return row.blob;
            }
            async function parseVmd(f){
                if(!f)return E.empty();
                return root.PulseMMDProject.restoreNames(M.parseVmd(await (await asset(f)).arrayBuffer(),{full:true}),f.info);
            }
            function stop(){
                cancelAnimationFrame(player);player=0;
                if(current()){$('mdPlay').textContent='▶ Lire';$('mdPlay').setAttribute('aria-pressed','false');}
            }
            function dispose(){
                stop();
                cancelAnimationFrame(retryDraw);retryDraw=0;
                if(!stage)return;
                if(fence&&!stage.gl.isContextLost())stage.gl.deleteSync(fence);
                fence=null;stage.onRestored=stage.onError=null;stage.clearCustom();stage.clearDirector();
                stage.gl?.getExtension('WEBGL_lose_context')?.loseContext();stage=null;
            }
            function cleanup(){
                if(closed)return;
                closed=true;dispose();
                document.removeEventListener('visibilitychange',stop);
                modal.removeEventListener('cancel',cancel,true);
                $('closeModal').removeEventListener('click',cancel,true);
                modal.classList.remove('motion-modal');
            }
            function cancel(e){
                if(session?.dirty&&current()){
                    e.preventDefault();e.stopImmediatePropagation?.();message('Le brouillon contient des changements. Enregistre une copie ou choisis « Fermer et abandonner ».');
                    $('mdLeave').textContent='Fermer et abandonner';
                }
            }
            modal.addEventListener('close',cleanup,{once:true});
            modal.addEventListener('cancel',cancel,true);
            $('closeModal').addEventListener('click',cancel,true);
            document.addEventListener('visibilitychange',stop);
            bind('mdLeave',()=>{if(session?.dirty&&$('mdLeave').textContent==='Fermer'){cancel({preventDefault(){}});return;}app.closeModal();});

            const sampler=Object.create(root.PulseStage.Stage.prototype);
            function setMotion(motion=session.current){
                clearReading();$('mdPlantReset').hidden=true;
                previewMotion=M.compileMotions([motion]);
                rest=false;$('mdRest').setAttribute('aria-pressed','false');
                const actor=stage?.director?.models[0];
                if(actor)actor.directorClips[0].motion=previewMotion;
                refreshProps();
            }
            function preview(){
                if(!stage?.director?.models[0]||!stage.available||stage.gl.isContextLost()||!current())return;
                const gl=stage.gl;
                if(fence){
                    if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED){
                        if(!retryDraw)retryDraw=requestAnimationFrame(()=>{retryDraw=0;if(!player)preview();});
                        return;
                    }
                    gl.deleteSync(fence);fence=null;
                }
                stage.director.config.useCamera=$('mdUseCamera').checked;
                stage.render(frame/30,120,{preview:true});
                fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
            }
            function play(){
                if(player){stop();fields();preview();return;}
                if(frame>=last)seek(0);
                const start=performance.now(),origin=frame;
                const tick=now=>{
                    if(!current()||document.hidden){stop();return;}
                    const next=Math.min(last,origin+Math.floor((now-start)*.03));
                    if(next!==frame){frame=next;cursor();preview();}
                    if(frame>=last){stop();fields();return;}
                    player=requestAnimationFrame(tick);
                };
                player=requestAnimationFrame(tick);
                $('mdPlay').textContent='Ⅱ Pause';$('mdPlay').setAttribute('aria-pressed','true');
            }

            let trackCache,plotCache;
            function resetTracks(){
                trackCache=new Map();plotCache=null;
                for(const k of E.channels){
                    const map=new Map();
                    for(const row of session.current[k]){
                        const n=row.name||'';
                        if(!map.has(n))map.set(n,[]);
                        map.get(n).push(row);
                    }
                    for(const list of map.values())list.sort((a,b)=>a.frame-b.frame);
                    trackCache.set(k,map);
                }
            }
            const list=()=>trackCache.get(kind).get(name)||[];
            function select(next,preferred){
                stop();kind=next;$('mdKind').value=kind;
                const named=kind==='bones'||kind==='morphs';
                $('mdNameLabel').hidden=!named;
                const targets=kind==='bones'?model.bones:model.morphs;
                const names=named?[...new Set([...trackCache.get(kind).keys(),...targets.map(v=>v.name)])]:[];
                choose($('mdName'),names.map(n=>[n+' · '+(trackCache.get(kind).get(n)?.length||0),n]),preferred);
                name=$('mdName').value;
                $('mdSet').disabled=named&&!name;
                plotCache=null;cursor();fields();
            }
            function plotTracks(){
                const cv=document.createElement('canvas');
                cv.width=1200;cv.height=420;
                const ctx=cv.getContext('2d');ctx.scale(2,2);
                ctx.fillStyle='#0a1522';ctx.fillRect(0,0,600,210);
                ctx.font='600 12px system-ui';ctx.textBaseline='middle';
                E.channels.forEach((lane,i)=>{
                    const y=i*34+20;
                    if(lane===kind){ctx.fillStyle='#1b3544';ctx.fillRect(0,y-16,600,32);}
                    ctx.fillStyle=color[i];ctx.fillText(label[lane],10,y);
                    ctx.fillStyle='#263d51';ctx.fillRect(114,y,471,1);
                    const all=new Set();
                    for(const items of trackCache.get(lane).values())for(const k of items)all.add(Math.round(116+466*k.frame/last));
                    ctx.fillStyle=color[i];ctx.globalAlpha=lane===kind?.4:.9;
                    for(const x of all)ctx.fillRect(x-1,y-6,2,12);
                    ctx.globalAlpha=1;
                    if(lane===kind)for(const k of list()){
                        const x=116+466*k.frame/last;
                        ctx.beginPath();ctx.moveTo(x,y-7);ctx.lineTo(x+5,y);
                        ctx.lineTo(x,y+7);ctx.lineTo(x-5,y);ctx.fill();
                    }
                });
                return cv;
            }
            function cursor(){
                const cv=$('mdTracks'),ctx=cv.getContext('2d');
                plotCache||=plotTracks();ctx.drawImage(plotCache,0,0);
                ctx.fillStyle='#fff';ctx.fillRect(2*(116+466*frame/last),0,3,420);
                cv.setAttribute('aria-valuenow',frame);cv.setAttribute('aria-valuemax',last);
                cv.setAttribute('aria-valuetext',label[kind]+' '+name+' · image '+frame);
                $('mdSeek').max=last;$('mdSeek').value=frame;$('mdFrame').value=frame;
                $('mdClock').textContent=(frame/30).toFixed(2)+' s';
                if(measurement)locateSample();
            }
            function seek(value){
                stop();frame=Math.max(0,Math.min(216000,Math.round(Number(value)||0)));
                if(frame>last){last=frame;plotCache=null;}
                cursor();fields();preview();
            }
            function step(sign){
                const keys=list();
                const k=sign>0?keys.find(v=>v.frame>frame):keys.findLast(v=>v.frame<frame);
                if(k)seek(k.frame);
            }
            function timeline(e){
                const box=$('mdTracks').getBoundingClientRect();
                const lane=E.channels[Math.max(0,Math.min(5,Math.floor((e.clientY-box.top)/box.height*210/34)))];
                const n=((e.clientX-box.left)/box.width*600-116)*last/466;
                if(lane!==kind){
                    const groups=trackCache.get(lane);
                    let best=Infinity,preferred;
                    for(const [target,ks] of groups)for(const k of ks)if(Math.abs(k.frame-n)<best){
                        best=Math.abs(k.frame-n);preferred=target;
                    }
                    select(lane,preferred);
                }
                if(n<0)return;
                const closest=list().reduce((a,k)=>Math.abs(k.frame-n)<Math.abs(a-n)?k.frame:a,Infinity);
                seek(Math.abs(closest-n)<last/70?closest:Math.min(n,last));
            }
            function input(host,title,id,value,{min=-100000,max=100000,step=.001,onchange}={}){
                const span=document.createElement('label'),el=document.createElement('input');
                span.textContent=title;el.type='number';el.id=id;
                el.step=step;el.min=min;el.max=max;el.value=shown(value);el.onchange=onchange||null;
                span.append(el);host.append(span);return el;
            }
            const scalar=id=>{
                const v=$(id).valueAsNumber;
                if(!Number.isFinite(v)||v<Number($(id).min)||v>Number($(id).max))
                    throw Error('Valeur à corriger · '+$(id).parentElement.textContent);
                return v;
            };
            const onKey=()=>list().find(k=>k.frame===frame);
            function fields(){
                propFields();
                const k=workingKey=E.at(session.current,kind,name,frame,sampler),exact=!!onKey(),host=$('mdParams');
                $('mdKeyStatus').textContent=(exact?'Clé enregistrée':'Position interpolée')+' · '+list().length+' clé(s)';
                $('mdSet').textContent=exact?'Mettre à jour la clé':'Inscrire la clé';
                $('mdMove').disabled=$('mdDelete').disabled=!exact;$('mdPaste').disabled=clipboard?.kind!==kind;
                $('mdTo').value=Math.min(frame+1,216000);
                host.replaceChildren();
                const number=(prop,title,options)=>input(host,title,'md_'+prop,k[prop],options);
                const flag=(prop,title,value)=>{
                    const label=document.createElement('label'),el=document.createElement('input');
                    label.className='check';el.type='checkbox';el.id='md_'+prop;el.checked=value;
                    label.append(el,document.createTextNode(title));host.append(label);
                };
                for(const [prop,title] of [['pos','Position'],['rot','Angle °'],['direction','Direction'],['color','Lumière']]){
                    if(!k[prop])continue;
                    const values=prop==='rot'?(kind==='bones'?S.toEuler(k.rot):k.rot).map(v=>v*degrees):k[prop];
                    values.forEach((value,i)=>input(host,title+' '+(prop==='color'?'RVB':'XYZ')[i],'md_'+prop+i,value,
                        prop==='color'?{min:0,max:1}:{step:prop==='rot'?.25:.01}));
                }
                if(kind==='morphs')number('weight','Poids',{min:0,max:1,step:.01});
                if(kind==='cameras'){
                    number('distance','Distance MMD',{step:.1});
                    number('fov','Champ °',{min:1,max:179,step:1});flag('perspective','Perspective',k.perspective);
                }
                if(kind==='shadows'){
                    number('mode','Mode · 0 sans ombre, 1 large, 2 serré',{min:0,max:2,step:1});
                    number('distance','Distance VMD · 0 à 0,1',{min:0,max:.1,step:.00001});
                }
                if(kind==='displays'){
                    flag('visible','Visible',k.visible);
                    const states=new Map(k.ik.map(it=>[it.name,it.enabled]));
                    for(const b of model.bones)if(b.ik&&!states.has(b.name))states.set(b.name,true);
                    k.ik=[...states].map(([name,enabled])=>({name,enabled}));
                    k.ik.forEach((it,i)=>flag('ik'+i,it.name,it.enabled));
                }
                const camera=kind==='cameras',show=camera||kind==='bones';
                $('mdCurveBox').hidden=!show;
                if(show){
                    const channels=['X','Y','Z','Rotation',...(camera?['Distance','Champ de vision']:[])];
                    choose($('mdChannel'),channels.map((t,i)=>[t,i]),$('mdChannel').value);
                    curve();
                }
            }
            function curve(){
                const i=Number($('mdChannel').value),camera=kind==='cameras',key=workingKey;
                const v=Codec.curve(key,i,camera).map(x=>Math.max(0,Math.min(1,x/127)));
                $('mdCurve').replaceChildren();
                root.PulseHandles.curveEditor($('mdCurve'),v,points=>Codec.setCurve(key,i,points.map(x=>Math.round(x*127)),camera),
                    'Courbe VMD · '+$('mdChannel').selectedOptions[0].text);
            }
            function readKey(){
                const k=structuredClone(workingKey);
                for(const prop of ['pos','rot','direction','color'])if(k[prop]){
                    const v=[0,1,2].map(i=>scalar('md_'+prop+i));
                    if(prop==='rot'){
                        const angles=v.map(x=>x/degrees);
                        const old=kind==='bones'?S.toEuler(k.rot):k.rot;
                        if(angles.some((x,i)=>Math.abs(x-old[i])>1e-6))k.rot=kind==='bones'?S.fromEuler(angles):angles;
                    }else k[prop]=v;
                }
                for(const prop of ['weight','distance','fov','mode'])if(k[prop]!==undefined)k[prop]=scalar('md_'+prop);
                for(const prop of ['perspective','visible'])if(k[prop]!==undefined)k[prop]=$('md_'+prop).checked;
                if(k.ik)k.ik.forEach((it,i)=>it.enabled=$('md_ik'+i).checked);
                return k;
            }

            function refreshProps(){
                const accessories=stage?.director?.accessories||[];
                // This preview has one visible rig. Only show props for its slot.
                accessories.forEach((m,i)=>{
                    m.attachment=props()[i].animation.map(k=>({...k,slot:k.slot<0?-1:0,
                        visible:k.visible&&(k.slot<0||k.slot===Number($('mdSlot').value))}));
                });
            }
            function propFields(){
                $('mdProps').hidden=!propFiles.length;
                if(!propFiles.length)return;
                const current=props()[Number($('mdProp').value)||0];
                const k=root.PulseMMDProject.pose(current.animation,frame);
                choose($('mdAnchor'),[['Au sol',''],...model.bones.map(b=>[b.name,b.name])],k.bone);
                choose($('mdParent'),Array.from({length:director?.count||1},(_,i)=>['Danseur '+(i+1),i]),Math.max(0,k.slot));
                $('mdParent').disabled=!k.bone;
                $('mdShowProp').checked=k.visible;
                $('mdUnpin').disabled=current.animation.length<2||!current.animation.some(k=>k.frame===frame);
                const host=$('mdOffsets');
                host.replaceChildren();
                for(let j=0;j<3;j++)input(host,'Écart '+'XYZ'[j],'mdDelta'+j,k.pos[j],{step:.01});
                for(let j=0;j<3;j++)input(host,'Inclinaison '+'XYZ'[j]+' °','mdTilt'+j,k.rot[j]*degrees,{step:1});
                input(host,'Échelle','mdSize',k.scale,{min:.001,max:100,step:.01});
                input(host,'Opacité','mdOpacity',k.opacity,{min:0,max:1,step:.01});
            }
            function editProp(remove){
                const attachments=props().slice(),index=Number($('mdProp').value),old=attachments[index];
                const animation=old.animation.filter(k=>k.frame!==frame);
                if(!remove){
                    const bone=$('mdAnchor').value;
                    const key={...root.PulseMMDProject.pose(old.animation,frame),frame,bone,slot:bone?Number($('mdParent').value):-1,
                        pos:[0,1,2].map(j=>scalar('mdDelta'+j)),rot:[0,1,2].map(j=>scalar('mdTilt'+j)/degrees),
                        visible:$('mdShowProp').checked,scale:scalar('mdSize'),opacity:scalar('mdOpacity')};
                    animation.push(key);animation.sort((a,b)=>a.frame-b.frame);
                }
                attachments[index]={...old,animation};
                root.PulseMMDProject.attachment(attachments[index]);
                session.apply({...session.current,attachments});refresh('Piste de l’accessoire mise à jour.');
            }
            choose($('mdProp'),propFiles.map((f,i)=>[f.info.attachment.name||f.name,i]));
            bind('mdProp',propFields,'onchange');
            bind('mdAnchor',()=>{$('mdParent').disabled=!$('mdAnchor').value;},'onchange');
            bind('mdPin',()=>editProp(false));bind('mdUnpin',()=>editProp(true));
            bind('mdSlot',()=>{refreshProps();preview();},'onchange');
            let edits=new Map(),rows=[];
            function mapRows(){
                const rig=rigProfiles.get($('mdRigSource').value);
                rows=R.mapping(rigTracks(),rig,sourceProfile,[...edits.values()]);
                const from=$('mdFrom').value,match=rows.find(r=>r.from===from);
                const missing=rows.filter(r=>!r.to),collision=rows.find(r=>r.collision);
                $('mdMapping').textContent=(rows.length-missing.length)+' / '+rows.length+' os associés'+
                    (match?' · échelle '+shown(match.ratio)+(match.neutral?' · axes de repos calculés':' · axes source conservés'):'')+
                    (missing.length?' · sans cible '+missing.slice(0,5).map(r=>r.from).join(', '):'')+
                    (collision?' · cible en double '+collision.to:'');
                $('mdBake').disabled=$('mdTestRig').disabled=!rows.length||!!collision;
                return match;
            }
            function calibration(){
                const from=$('mdFrom').value,match=mapRows();
                const host=$('mdCalibration');
                choose($('mdTarget'),[['Ignorer la piste',''],...model.bones.map(b=>[b.name,b.name])],match?.to||'');
                host.replaceChildren();
                if(!match)return;
                const prev=edits.get(from);
                const update=()=>{
                    try{
                        const values=[0,1,2].map(i=>scalar('mdAngle'+i));
                        edits.set(from,{from,to:$('mdTarget').value,gain:scalar('mdGain'),degrees:values});
                        mapRows();
                    }catch(e){message(e.message,true);}
                };
                for(let i=0;i<3;i++)input(host,'Axe '+'XYZ'[i]+' °','mdAngle'+i,prev?.degrees[i]||0,
                    {min:-180,max:180,step:.25,onchange:update});
                input(host,'Échelle','mdGain',prev?.gain??1,{min:.01,max:10,step:.01,onchange:update});
                $('mdTarget').onchange=update;
            }
            function rigTracks(){
                const names=new Set(trackCache.get('bones').keys());
                for(const d of session.current.displays)for(const cmd of d.ik)names.add(cmd.name);
                return [...names];
            }
            function syncTools(){
                const names=[...trackCache.get('bones').keys()];
                choose($('mdFrom'),rigTracks().map(n=>[n,n]),$('mdFrom').value);calibration();
                const targets=new Set(model.bones.filter(root.PulseFootPlant.isFoot).map(b=>b.name));
                const feet=names.filter(n=>R.role(n)?.endsWith('footIK')||targets.has(n));
                choose($('mdFoot'),feet.map(n=>[n,n]),$('mdFoot').value);
                $('mdLocalFoot').disabled=$('mdPlant').disabled=$('mdPlantTest').disabled=!feet.length;
                $('mdTwin').disabled=targets.size!==2;
                if($('mdTwin').disabled)$('mdTwin').checked=false;
                const marks=session.current.stance||[];
                $('mdMarkCount').textContent='· '+marks.length;
                choose($('mdMarked'),[['Nouveau repère',''],...marks.map((k,i)=>[
                    (k.label?k.label+' · ':'')+(k.both?'Deux pieds':k.name)+' · '+k.from+'–'+k.to,i])]);
                $('mdMarkLabel').value='';
                $('mdMarkSave').disabled=!feet.length;
                $('mdMarkSave').textContent='Marquer la plage';$('mdMarkDrop').disabled=true;
                const contacts=E.detectContacts(session.current);
                choose($('mdDetected'),[['Intervalle manuel',''],...contacts.map((c,i)=>[c.name+' · '+c.from+'–'+c.to,i])]);
                $('mdDetected').onchange=()=>{
                    resetPlant();
                    const item=contacts[$('mdDetected').value];if(!item)return;
                    $('mdMarked').value='';selectMark();
                    $('mdA').value=item.from;$('mdB').value=item.to;$('mdFoot').value=item.name;seek(item.from);
                };
            }
            function remap(save){
                const result=R.remap(session.current,rows,{partial:$('mdPartial').checked});
                result.model=model.name||'Diva Pulse';
                if(save){
                    session.apply(result);
                    edits.clear();$('mdRigSource').value=slotTarget;refresh('Geste reciblé dans le brouillon.');
                }else{
                    setMotion(result);preview();
                    message('Aperçu du geste reciblé. « Appliquer au brouillon » conserve la correction.');
                }
            }
            function refresh(text){
                stop();
                resetTracks();setMotion();
                $('mdUndo').disabled=!session.undo.length;$('mdRedo').disabled=!session.redo.length;
                $('mdSave').disabled=!session.dirty;
                for(const id of ['mdModel','mdSource','mdScene','mdLoad'])$(id).disabled=session.dirty;
                $('mdLeave').textContent='Fermer';
                last=Math.max(last,frame);
                select(kind,name);syncTools();preview();
                message(text);
            }
            function watchContext(local,file){
                local.onError=()=>{
                    if(stage!==local||!current())return;
                    stop();cancelAnimationFrame(retryDraw);retryDraw=0;fence=null;
                    $('mdPreviewStatus').textContent='Aperçu 3D interrompu. Les pistes restent éditables.';
                };
                local.onRestored=async()=>{
                    if(stage!==local||!current())return;
                    $('mdPreviewStatus').textContent='Retour au brouillon…';
                    await fillPreview(local,file);
                };
            }
            // Re-create just the actor and prop buffers. Reloading the source
            // motion here would discard undo history and the current key.
            async function fillPreview(local,file,buffer){
                const token=local.contextGeneration,staged=[];
                const valid=()=>current()&&local===stage&&local.available&&
                    token===local.contextGeneration&&!local.gl.isContextLost();
                try{
                    const textures=[];
                    for(const f of textureIds){
                        if(!valid())return;
                        textures.push({name:f.name,blob:await asset(f)});
                    }
                    buffer||=await (await asset(file)).arrayBuffer();
                    if(!valid())return;
                    protect();
                    local.previewLimit=[640,360];local.quality=2;
                    local.cinematicLighting=app.settings.cinematicLighting!==false;
                    local.reducedEffects=!!app.settings.reducedEffects;local.reduceMotion=!!app.settings.reduceMotion;
                    local.setStage(scene.stage||'arena');
                    const {model:actor}=await local.loadMMD(buffer,[],null,textures,file.name,true);
                    staged.push(actor);
                    let used=actor.textureBytes||0;
                    const anchors=new Map(actor.bones.map(b=>[b.name,b]));
                    for(const f of propFiles){
                        if(!valid())return;
                        const input=await (await asset(f)).arrayBuffer();
                        if(!valid())return;
                        const {model:prop}=await local.loadMMD(input,[],null,textures,f.name,true,used);
                        staged.push(prop);
                        prop.anchors=[anchors];
                        used+=prop.textureBytes||0;
                    }
                    if(!valid())return;
                    protect();
                    const motion=rest||!previewMotion?M.compileMotions([]):previewMotion;
                    actor.directorClips=[{start:0,end:7201,rate:1,motionStart:0,loop:false,camera:true,motion}];
                    local.setMMDDirector([actor],{count:1,spacing:1,useCamera:false},staged.slice(1));
                    staged.length=0;
                    refreshProps();
                    $('mdPreviewStatus').textContent='';
                    if(!loading)preview();
                }catch(e){
                    if(valid())$('mdPreviewStatus').textContent='Aperçu indisponible · '+e.message;
                }finally{
                    for(const model of staged)local._disposeCustom(model);
                }
            }
            async function load(){
                if(loading)return;
                if(session?.dirty)throw Error('Enregistre ou annule les modifications avant de changer de source.');
                loading=true;stop();workspace.hidden=true;
                message('Lecture des fichiers locaux…');
                $('mdLoad').disabled=true;
                try{
                    const file=models.find(f=>f.id===$('mdModel').value);
                    if(!file)throw Error('Modèle absent du pack.');
                    const selected=motions.find(f=>f.id===$('mdSource').value);
                    const camera=sceneFiles.find(f=>f.id===$('mdScene').value);
                    const buffer=await (await asset(file)).arrayBuffer();
                    model=(file.kind==='pmx'?M.parsePmx:M.parsePmd)(buffer,{full:true});
                    sourceProfile=R.profile(model);slotTarget=file.id;
                    rigProfiles.set(file.id,sourceProfile);
                    const actor=await parseVmd(selected),sceneMotion=camera===selected?actor:await parseVmd(camera);
                    const actorName=actor.model||model.name||'Diva Pulse';
                    source=selected?.id||null;
                    sourceName=actorName;
                    choose($('mdRigSource'),[['Axes du VMD',''],...options(models.filter(f=>rigProfiles.has(f.id)))],
                        models.find(m=>m.info?.name===actorName)?.id||'');
                    const next=E.empty(actorName);
                    next.attachments=propFiles.map(f=>structuredClone(f.info.attachment));
                    next.stance=root.PulseFootPlant.ranges(selected?.info?.stance);
                    for(const k of ['bones','morphs','displays'])next[k]=actor[k];
                    for(const k of ['cameras','lights','shadows'])next[k]=sceneMotion[k];
                    protect();dispose();
                    session=new E.Session(next);frame=0;kind='bones';name='';clipboard=null;edits.clear();
                    last=Math.max(60,actor.maxFrame||0,sceneMotion.maxFrame||0);
                    const canvas=$('mdStage').cloneNode(false);
                    $('mdStage').replaceWith(canvas);
                    workspace.hidden=false;
                    $('mdPreviewStatus').textContent='Préparation de l’aperçu…';
                    stage=new root.PulseStage.Stage(canvas);
                    if(stage.available){
                        watchContext(stage,file);
                        await fillPreview(stage,file,buffer);
                    }else $('mdPreviewStatus').textContent='WebGL 2 indisponible. Les pistes restent éditables.';
                    if(current())refresh('À 30 images/s · '+model.name+' · ajuster puis inscrire une clé. Les sources restent intactes.');
                }finally{loading=false;if(current())$('mdLoad').disabled=false;}
            }
            function output(part){
                const source=E.split(session.current)[part];
                if(part==='actor'){
                    const label=session.current.model||sourceName;
                    try{source.model=Codec.sjis(label).length<=20?label:'Diva Pulse';}
                    catch{source.model='Diva Pulse';}
                }
                if(!E.channels.some(k=>source[k].length))throw Error('La piste est vide. Ajoute une clé avant l’export.');
                return Codec.writeVmd(source);
            }
            async function publish(){
                stop();
                if(!session.dirty||loading)return;
                const changes=session.changes,copy=[],target=session.current;
                const tag=root.PulseCore.uid().slice(0,10);
                for(const k of ['actor','scene'])if(changes[k])copy.push(new File([output(k)],'Atelier-'+tag+'-'+k+'.vmd'));
                const setting={activate:$('mdActivate').checked,slot:+$('mdSlot').value,modelId:slotTarget,sourceId:source};
                if(target.attachments!==session.base.attachments)setting.attachments=target.attachments;
                if(changes.actor&&target.stance?.length)setting.stance={version:1,ranges:target.stance};
                loading=true;$('mdSave').disabled=true;workspace.inert=true;
                message('Vérification de la copie VMD…');
                try{
                    const plan=copy.length?await app.prepareMMDImport(copy):{append:true,propsOnly:true};
                    protect();
                    if(target!==session.current||!plan.append)throw Error('Le brouillon a changé. Relance la vérification.');
                    await commit(plan,setting);
                    if(current())app.closeModal();
                }finally{loading=false;if(current()){workspace.inert=false;$('mdSave').disabled=false;}}
            }

            bind('mdLoad',load);bind('mdPlay',play);
            for(const id of ['mdModel','mdSource','mdScene'])bind(id,()=>{
                stop();workspace.hidden=true;message('Choisis « Charger les pistes » pour ouvrir cette sélection.');
            },'onchange');
            bind('mdUseCamera',preview,'onchange');
            bind('mdRest',()=>{
                stop();rest=!rest;
                const actor=stage?.director?.models[0];
                if(actor)actor.directorClips[0].motion=rest?M.compileMotions([]):previewMotion;
                $('mdRest').setAttribute('aria-pressed',String(rest));preview();
            });
            bind('mdKind',()=>select($('mdKind').value),'onchange');
            bind('mdName',()=>select(kind,$('mdName').value),'onchange');
            bind('mdChannel',curve,'onchange');
            bind('mdFrame',()=>seek($('mdFrame').value),'onchange');
            bind('mdSeek',()=>seek($('mdSeek').value),'oninput');
            $('mdTracks').onpointerdown=timeline;
            $('mdTracks').onkeydown=ev=>{
                const v={Home:0,End:last,ArrowRight:frame+(ev.shiftKey?30:1),ArrowLeft:frame-(ev.shiftKey?30:1)}[ev.key];
                if(v!==undefined){ev.preventDefault();seek(v);}
                if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){
                    ev.preventDefault();select(E.channels[(E.channels.indexOf(kind)+(ev.key==='ArrowDown'?1:5))%6]);
                }
            };
            bind('mdPrev',()=>step(-1));bind('mdNext',()=>step(1));
            bind('mdSet',()=>{session.set(kind,readKey(),onKey());refresh('Clé inscrite dans le brouillon.');});
            bind('mdCopy',()=>{clipboard={kind,k:readKey()};$('mdPaste').disabled=false;message('Clé copiée. Choisis l’image de destination.');});
            bind('mdPaste',()=>{
                const copy={...clipboard.k,frame};
                if(copy.name)copy.name=name;
                session.set(kind,copy);refresh('Clé collée.');
            });
            bind('mdMove',()=>{
                const target=$('mdTo').valueAsNumber;
                session.set(kind,{...onKey(),frame:target},onKey());frame=target;refresh('Clé déplacée.');
            });
            bind('mdDelete',()=>{session.set(kind,null,onKey());refresh('Clé supprimée du brouillon.');});
            bind('mdUndo',()=>{session.back();refresh('Modification annulée.');});
            bind('mdRedo',()=>{session.forward();refresh('Modification rétablie.');});
            bind('mdRigSource',()=>{edits.clear();calibration();},'onchange');
            bind('mdFrom',()=>{calibration();select('bones',$('mdFrom').value);},'onchange');
            bind('mdAuto',()=>{edits.clear();calibration();setMotion();preview();});
            bind('mdTestRig',()=>remap(false));bind('mdBake',()=>remap(true));
            const contact=()=>({name:$('mdFoot').value,from:$('mdA').valueAsNumber,to:$('mdB').valueAsNumber,
                both:$('mdTwin').checked,sole:$('mdSole').checked,pelvis:$('mdPelvis').checked});
            const markIndex=()=>$('mdMarked').value===''?-1:Number($('mdMarked').value);
            function selectMark(){
                resetPlant();
                const mark=session.current.stance?.[markIndex()];
                $('mdMarkSave').textContent=mark?'Mettre à jour le repère':'Marquer la plage';
                $('mdMarkDrop').disabled=!mark;
                $('mdMarkLabel').value=mark?.label||'';
                if(!mark)return;
                $('mdDetected').value='';
                $('mdA').value=mark.from;$('mdB').value=mark.to;$('mdFoot').value=mark.name;
                $('mdSole').checked=mark.sole;$('mdPelvis').checked=mark.pelvis;
                $('mdTwin').checked=mark.both&&!$('mdTwin').disabled;
                seek(mark.from);
                if(!$('mdFoot').value||mark.both&&$('mdTwin').disabled)
                    message('Piste du repère absente de ce modèle. Choisis le pied correspondant avant de mesurer.',true);
                else message('Repère retrouvé. Mesure l’appui sur la pose actuelle.');
            }
            bind('mdMarked',selectMark,'onchange');
            bind('mdMarkSave',()=>{
                const mark={...contact(),label:$('mdMarkLabel').value};
                session.apply(root.PulseFootPlant.annotate(session.current,mark,markIndex()));
                frame=mark.from;refresh('Repère ajouté au brouillon. Les os sont inchangés.');
            });
            bind('mdMarkDrop',()=>{
                session.apply(root.PulseFootPlant.annotate(session.current,null,markIndex()));
                refresh('Repère supprimé du brouillon. Les os sont inchangés.');
            });
            const num=v=>v.toLocaleString('fr',{maximumFractionDigits:5});
            function clearReading(){
                $('mdMeasure').hidden=true;$('mdReading').hidden=true;measurement=null;
            }
            function resetPlant(){
                if(!$('mdPlantReset').hidden){setMotion();preview();message('Retour au brouillon.');}
                clearReading();
            }
            function locateSample(){
                const input=$('mdMeasureFrame'),i=Math.min(measurement.length-1,Math.max(0,frame-measurement[0].frame));
                const s=measurement[i],x=800*i/(measurement.length-1);
                const text='Image '+s.frame+' · '+num(s.before)+' → '+num(s.after)+' · Bassin '+num(s.offset)+
                    (s.missed?' · Limite atteinte':'');
                $('mdMark').setAttribute('d','M'+x+' 0V102');
                $('mdAtFrame').textContent=text;
                input.value=s.frame;input.setAttribute('aria-valuetext',text);
                $('mdMeasure').classList.toggle('is-outside',s.frame!==frame);
            }
            function measureDrift(result){
                measurement=result.samples;
                const {before,after,from,to}=result.report,peak=Math.max(before,after,.0001);
                const line=key=>measurement.map((s,i)=>(i?'L':'M')+(i*800/(to-from)).toFixed(3)+
                    ' '+(95-90*s[key]/peak).toFixed(3)).join('');
                $('mdScale').textContent='0 – '+num(peak)+' MMD';
                $('mdBeforeLine').setAttribute('d',line('before'));
                $('mdAfterLine').setAttribute('d',line('after'));
                const input=$('mdMeasureFrame');input.min=from;input.max=to;
                $('mdMeasure').hidden=false;locateSample();
            }
            bind('mdMeasureFrame',()=>seek($('mdMeasureFrame').valueAsNumber),'oninput');
            bind('mdShowPose',()=>{
                seek($('mdMeasureFrame').valueAsNumber);
                $('mdTracks').focus({preventScroll:true});
                $('mdStage').scrollIntoView({block:'center'});
            });
            function plant(save){
                const selection=contact(),readout=$('mdReading');
                stop();resetPlant();
                let result;
                try{result=root.PulseFootPlant.plant(session.current,model,sampler,selection);}
                catch(err){readout.textContent=err.message;readout.classList.add('path-alert');readout.hidden=false;throw err;}
                const {report:r}=result;
                const score=(r.frames-r.unreached)+'/'+r.frames+' images';
                const word=r.unreached?'Appui partiel':'Appui stabilisé';
                const text=word+' · '+score+(save?' dans le brouillon.':' en aperçu. Le brouillon reste intact.');
                if(r.to>last){last=r.to;plotCache=null;}
                if(save){
                    session.apply(result.state);
                    kind='bones';name=selection.name;frame=r.firstMiss??r.from;refresh(text);
                }else{
                    setMotion(result.state);seek(r.firstMiss??r.from);
                    $('mdPlantReset').hidden=false;
                }
                message(text,!!r.unreached);
                readout.textContent=(save?'Brouillon':'Essai')+' · '+r.from+'–'+r.to+' · '+score+
                    ' · Écart maximal à la cible '+num(r.before)+' → '+num(r.after)+' unité MMD.'+
                    (selection.sole?' Rotation résiduelle '+num(r.degrees)+'°.':'')+
                    (selection.pelvis?(r.center?' Bassin déplacé sur '+r.corrections+' images, maximum '+num(r.maxPelvis)+'.':' Aucun bassin compatible.'):'')+
                    (r.unreached?' Première limite à l’image '+r.firstMiss+'. Raccourcis la plage ou rapproche la racine.':'');
                readout.classList.toggle('path-alert',!!r.unreached);readout.hidden=false;
                measureDrift(result);
            }
            bind('mdPlantTest',()=>plant(false));bind('mdPlant',()=>plant(true));
            bind('mdPlantReset',resetPlant);
            for(const id of ['mdFoot','mdA','mdB','mdSole','mdTwin','mdPelvis'])
                bind(id,resetPlant,'onchange');
            bind('mdLocalFoot',()=>{
                const selected=contact();
                session.apply(E.lockContact(session.current,selected,sampler,false));
                kind='bones';name=selected.name;frame=selected.from;refresh('Position locale figée. Vérifie le mouvement de la racine.');
            });
            for(const [id,mode] of [['mdStill','stationary'],['mdLoop','loop']])
                bind(id,()=>{session.apply(E.rootMotion(session.current,mode,sampler));refresh('Trajectoire modifiée dans le brouillon.');});
            bind('mdSeam',()=>{
                session.apply(E.closePose(session.current,$('mdSeamFrames').valueAsNumber,sampler));
                refresh('Raccord appliqué au brouillon. Vérifie la fin de la boucle.');
            });
            bind('mdSave',publish);
            bind('mdExport',()=>{
                const part=['bones','morphs','displays'].includes(kind)?'actor':'scene';
                root.PulseServices.download(output(part),'Diva-Pulse-'+part+'.vmd','application/octet-stream');
                message(part==='actor'?'Danse, visage, visibilité et IK exportés.':'Caméra, lumières et ombres exportées.');
            });
            try{await load();}catch(e){message(e.message,true);}
        }
    }
    root.PulseMotionDesk={install};
})(globalThis);
