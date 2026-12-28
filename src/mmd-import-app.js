/* V21 explicit preflight, local ZIP, disposable renderer preview and reusable cast. */
(function(root){'use strict';
const C=root.PulseCore,M=root.PulseMMD,K=root.PulseMMDCompat,P=root.PulseMMDPackage,A=root.PulseMMDAudit,$=id=>document.getElementById(id),MB=1024*1024;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function install(app){
 const shared=root.PulseSharedMotion;
 const wrap=(name,fn)=>{const old=app[name].bind(app);app[name]=(...args)=>fn(old,...args);};
 let active=null,preview=null,animation=null,fence=null;
 function disposePreview(){
  if(animation!==null)cancelAnimationFrame(animation);
  animation=null;
  if(!preview)return;
  const {gl}=preview;
  if(fence&&!gl.isContextLost())gl.deleteSync(fence);
  fence=null;
  preview.onError=null;
  preview.clearCustom();preview.clearDirector();
  if(gl&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
  preview=null;
 }
 function animatePreview(stage){
  // The import panel is only a preview. Its CSS size and the main stage are unchanged.
  const gl=stage.gl;
  stage.previewLimit=[800,450];
  const start=performance.now();
  let last=start;
  function submit(time){
   stage.render(time,120,{preview:true});
   fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
   gl.flush();
   if(fence)animation=requestAnimationFrame(frame);
  }
  function frame(now){
   if(stage!==preview||!stage.available||gl.isContextLost()||!stage.canvas.isConnected||!$('modal').open)return;
   if(now-last<70||document.hidden){animation=requestAnimationFrame(frame);return;}
   // Never block the UI or queue a second draw behind a slow GPU.
   const status=gl.clientWaitSync(fence,0,0);
   if(status===gl.TIMEOUT_EXPIRED){animation=requestAnimationFrame(frame);return;}
   gl.deleteSync(fence);fence=null;
   if(status===gl.WAIT_FAILED)return;
   last=now;submit((now-start)/1000);
  }
  submit(0);
 }
 wrap('openModal',(old,...args)=>{disposePreview();active=null;$('modal').classList.remove('mmd-import-modal');return old(...args);});
 wrap('closeModal',old=>{disposePreview();active=null;$('modal').classList.remove('mmd-import-modal');return old();});
 async function decodeTexture(file){
  if(/\.tga$/i.test(file.name)){const im=K.parseTGA(await file.arrayBuffer());return {width:im.width,height:im.height};}
  const bm=await root.PulseResources.bitmap(file);
  try{return {width:bm.width,height:bm.height};}
  finally{bm.close?.();}
 }
 // Supplementary motions use the same local parsers, but never the replacement
 // transaction. Hold the validated files separately from the editable UI report.
 const supplements=new WeakMap(),saving=new WeakSet();
 async function prepareSupplement(song,sceneVersion,entries,report){
  const pack=song.scene?.mmd;
  if(!pack?.files?.some(f=>f.role==='model'))throw Error('Aucun modèle PMX/PMD. Importe le modèle et ses textures avant d’ajouter une animation ou une pose.');
  if(entries.some(f=>!['vmd','vpd'].includes(f.kind)))throw Error('Pour compléter le pack, choisir uniquement des fichiers VMD ou VPD.');
  if(entries.some(f=>f.kind==='vmd'&&![f.info.motionCount,f.info.morphCount,f.info.cameraCount,f.info.lightCount,f.info.shadowCount,f.info.displayCount].some(Boolean)))
   throw Error('VMD sans clé utilisable.');
  const files=pack.files,ids=new Set(pack.assetIds),paths=new Set(files.map(f=>K.pathKey(f.name)));
  if(ids.size!==files.length||pack.assetIds.length!==files.length||new Set(files.map(f=>f.id)).size!==files.length||files.some(f=>!ids.has(f.id)))
   throw Error('Liste des fichiers du pack incohérente.');
  for(const f of entries)if(paths.has(K.pathKey(f.name)))throw Error('Chemin dupliqué dans le pack. Renomme le fichier avant de l’ajouter. '+f.name);
  if(files.length+entries.length>200)throw Error('Pack limité à 200 fichiers, ajouts compris.');
  let bytes=entries.reduce((n,f)=>n+f.size,0);
  const all=[...entries,...files];
  for(const f of files){
   const asset=await app.store.get('assets',f.id);
   if(!asset?.blob)throw Error('Fichier absent du pack. '+f.name);
   bytes+=asset.blob.size;
   if(asset.blob.size>80*MB||bytes>180*MB)throw Error('Limite de 80 Mo par fichier et 180 Mo par pack, ajouts compris.');
   if(f.role!=='model')continue;
   if(report.models.length>=4)throw Error('Quatre modèles maximum.');
   const data=await asset.blob.arrayBuffer();
   const model=f.kind==='pmd'?M.parsePmd(data,{full:true}):M.parsePmx(data,{full:true});
   const audit=A.auditModel(model,f.name,all);
   if(audit.blockers.length)throw Error(audit.blockers.join(' '));
   report.models.push(audit);
  }
  const plan={append:true,entries,report,sceneVersion,songId:song.id};
  supplements.set(plan,{song,sceneVersion,entries:structuredClone(entries),models:structuredClone(report.models)});
  return plan;
 }
 async function commitSupplement(plan,confirmed,studio=null){
  const pending=supplements.get(plan);
  if(!confirmed||!pending)throw Error('Confirme explicitement l’ajout au pack actuel.');
  const {song,sceneVersion,entries,models}=pending;
  if(app.song!==song||JSON.stringify(song.scene)!==sceneVersion||saving.has(song))
   throw Error('Le morceau ou la scène a changé. Relance le contrôle avant ajout.');
  const scene=structuredClone(song.scene),project=scene.mmd;
  // Both solo selectors pick the first asset by role. Director clips reference
  // immutable asset IDs and continue to point at their original motions.
  project.assetIds.unshift(...entries.map(f=>f.id));
  project.files.unshift(...entries.map(({blob,...meta})=>meta));
  project.compatibilityReport={version:21,...project.compatibilityReport,models};
  project.warnings=[...new Set(models.flatMap(m=>m.warnings))];
  for(const model of models){
   const file=project.files.find(f=>f.role==='model'&&f.name===model.name);
   file.info={...file.info,compatibility:model,warnings:model.warnings};
  }
  if(studio?.attachments){
   const props=project.files.filter(f=>f.role==='accessory');
   if(props.length!==studio.attachments.length)throw Error('La liste des accessoires a changé.');
   for(const [i,f] of props.entries()){
    const data=studio.attachments[i];
    root.PulseMMDProject.attachment(data);
    f.info.attachment=structuredClone(data);
    const summary=project.compatibilityReport?.project?.accessories?.find(a=>a.name===f.name);
    if(summary)Object.assign(summary,{anchor:data.animation[0].bone,frames:data.animation.length});
   }
  }
  if(studio){
   const actor=entries.find(f=>f.role==='motion');
   const original=project.files.find(f=>f.id===studio.sourceId&&f.role==='motion');
   if(actor){
    if(studio.stance){
     const ranges=root.PulseFootPlant.ranges(studio.stance);
     if(ranges.length)actor.info.stance={version:1,ranges};
    }
    // A copy does not change the user's approved tempo. The animation
    // duration can change after removing a key, so re-check the loop.
    if(original?.info?.sync){
     try{actor.info.sync=root.PulseMotionSync.normalize(original.info.sync,actor.info.duration);}
     catch{throw Error('La nouvelle durée ne contient plus le calage validé. Rétablis la fin de la motion ou ajuste son calage avant de copier.');}
    }
   }else if(studio.stance)throw Error('Les repères d’appui nécessitent une motion corporelle.');
  }
  if(studio?.activate&&entries.length){
   const initial=scene.mmdDirector||root.PulseAutoShow.effectiveDirector(scene);
   const target=project.files.find(f=>f.id===studio.modelId&&f.role==='model');
   const actor=entries.find(f=>f.role==='motion');
   const slotIndex=studio.slot;
   if(!target||!Number.isInteger(slotIndex)||slotIndex<0||slotIndex>3)throw Error('Danseur cible invalide.');
   const d=root.PulseDirector.normalizeDirector({...initial,enabled:true,count:initial?.count||1,duration:song.duration});
   const slot=d.slots[slotIndex];
   if(!slot)throw Error('Le danseur choisi n’est plus présent.');
   if(actor){
    const replace=slot.clips.filter(c=>c.motionAssetId===studio.sourceId);
    if(slot.clips.length&&!replace.length)throw Error('Ce danseur ne joue pas la motion choisie. Décoche la mise en scène pour sauvegarder une copie indépendante.');
    if(replace.length)for(const clip of replace){clip.motionAssetId=actor.id;delete clip.rigSource;}
    if(!slot.clips.length||slot.motionAssetId===studio.sourceId)slot.motionAssetId=actor.id;
    slot.modelAssetId=target.id;
    if(scene.autoShow){
     scene.autoShow.locks.choreography=true;
     scene.autoShow.overrides.choreography=true;
    }
   }
   if(entries.some(f=>f.role==='camera')){
    d.useCamera=true;
    for(const c of slot.clips)c.camera=true;
    if(scene.autoShow)for(const key of ['camera','lighting']){
     scene.autoShow.locks[key]=true;
     scene.autoShow.overrides[key]=true;
    }
   }
   scene.mmdDirector=d;
  }
  const candidate={...song,scene};
  // Adding a choice must not cause Auto Show to regenerate its existing tracks.
  if(scene.autoShow)scene.autoShow.basis=root.PulseAutoShow.sourceKey(candidate);
  const rows=entries.map(f=>['assets',{id:f.id,name:f.name,kind:'mmd-'+f.role,blob:f.blob}]);
  rows.push(['songs',candidate]);
  saving.add(song);
  try{await app.store.atomic(rows);}finally{saving.delete(song);}
  supplements.delete(plan);
  song.scene=candidate.scene;
  if(app.song===song){
   app.modelLoaded=null;
   try{await app.applyScene();}catch(e){app.lastMMDDiagnostic=['Ajout enregistré mais rendu non chargé. '+e.message];}
   app.renderMMD();app.renderLibrary();$('mmdPanel').open=true;
   app.toast(!entries.length?'Attaches enregistrées.':studio?.activate?'Copie VMD enregistrée et reliée au danseur.':entries.length+' fichier(s) ajouté(s). Les pistes Director sont conservées.');
  }
  return candidate.scene.mmd;
 }
 app.prepareMMDImport=async function(input,opts={}){
  const checkpoint=()=>{if(opts.signal?.aborted)throw new DOMException('Import MMD annulé.','AbortError');};
  checkpoint();
  const sourceSong=this.song;if(!sourceSong)throw Error('Choisir un morceau.');let files=[...input],archive=null;
  const sceneVersion=JSON.stringify(sourceSong.scene);
  if(files.length===1&&/\.zip$/i.test(files[0].name)){archive=await P.unpackZip(files[0],opts);files=archive.files;}
  let selected=files.filter(f=>P.EXT.test(f.name));const ignored=files.filter(f=>!P.EXT.test(f.name)).map(f=>f.name).concat(archive?.ignored||[]);
  if(!selected.length||selected.length>200||selected.reduce((n,f)=>n+f.size,0)>180*MB)throw Error('Pack : 1 à 200 fichiers MMD/textures et 180 Mo maximum. RAR/7z : décompresser puis importer le dossier.');
  if(selected.some(f=>f.size>80*MB))throw Error('Fichier MMD limité à 80 Mio.');
  checkpoint();
  const conversion=await root.PulseMMDProject.prepare(selected,checkpoint);
  checkpoint();
  if(conversion)selected=conversion.files;
  const seen=new Set(),entries=[],models=[],invalidFiles=[],accessories=[];
  for(const blob of selected){
   checkpoint();
   opts.progress?.(entries.length+1,selected.length,'Lecture des fichiers');
   const name=blob.webkitRelativePath||blob.name,key=K.pathKey(name);if(seen.has(key))throw Error('Chemin dupliqué : '+name);seen.add(key);if(blob.size>80*MB)throw Error('Fichier limité à 80 Mo : '+name);
   const kind=M.ext(name),model=['pmx','pmd'].includes(kind),e={id:C.uid(),name,kind,role:model?'model':kind==='vmd'?'motion':kind==='vpd'?'pose':'texture',blob,size:blob.size,info:{kind}};
   Object.assign(e.info,conversion?.extra.get(blob));
   if(e.info.attachment)e.role='accessory';
   entries.push(e);if(model)continue;
   try{const info=await M.inspect(blob);e.role=M.role(info);e.info={...e.info,kind:info.kind,model:info.model,duration:info.duration,motionCount:info.motionCount,cameraCount:info.cameraCount,morphCount:info.morphCount};
    if(kind==='vmd'){
     for(const key of ['version','lightCount','shadowCount','displayCount','ikCount'])e.info[key]=info[key];
     e.info.motionFeatures=root.PulseAutoShow.motionFeatures(root.PulseMMDProject.restoreNames(M.parseVmd(await blob.arrayBuffer(),{full:true}),e.info));
    }
    if(kind==='vpd')e.info.bones=info.bones;
    if(e.role==='texture')e.info.dimensions=await decodeTexture(blob);
   }catch(err){if(e.role==='texture')e.decodeError=err.message;else{e.invalid=err.message;invalidFiles.push({name,error:err.message});}}
   await new Promise(r=>setTimeout(r,0));
  }
  // Motions and poses have no individual confirmation checkbox. Do not
  // silently save the rest of a pack if a supplied timeline is unreadable.
  if(invalidFiles.length)throw Error('Ajout annulé. '+invalidFiles.map(f=>f.name+' — '+f.error).join(' · '));
  const candidates=entries.filter(f=>f.role==='model'||f.role==='accessory');
  let done=0;
  for(const e of candidates){
   checkpoint();
   opts.progress?.(++done,candidates.length,'Contrôle des modèles');
   try{const m=e.kind==='pmx'?M.parsePmx(await e.blob.arrayBuffer(),{full:true}):M.parsePmd(await e.blob.arrayBuffer(),{full:true});const report=A.auditModel(m,e.name,entries);e.info={...e.info,kind:e.kind,name:m.name,version:m.version,rig:!report.blockers.length&&e.role==='model'?root.PulseRigMap.profile(m):undefined,boneNames:report.boneNames,ikNames:m.bones.filter(b=>b.ik).map(b=>b.name),morphNames:report.morphNames,warnings:report.warnings,compatibility:report};
    if(e.role==='accessory'){
     root.PulseMMDProject.attachment(e.info.attachment);
     if(report.blockers.length)throw Error(report.blockers.join(' '));
     accessories.push(report);
    }else models.push(report);
   }catch(err){if(e.role==='accessory')throw err;e.invalid=err.message;models.push({name:e.name,format:e.kind.toUpperCase(),status:'blocked',blockers:[err.message],warnings:[],textures:[],compatibleMotions:[],missingTextures:0});}
   await new Promise(r=>setTimeout(r,0));
  }
  checkpoint();
  const report={version:21,archive:archive?.archive||null,encoding:archive?.encoding||null,models,ignored,invalidFiles,rendererAvailable:app.stage.available,limits:{bones:1024,vertices:350000,triangles:500000,models:4},notice:'Contrôle technique, fidélité non certifiée. Tissus PMX 2.1 limités à quatre nappes BDEF1, BDEF2 ou BDEF4 épinglées ou ancrées. Éclairage toon adapté et solveur local sans Bullet. Les profils EMM reconnus activent des effets natifs. Aucun script FX exécuté.'};
  report.budget=root.PulseResources.forecast([...models.slice(0,4),...accessories],app.stage.resourceLimits());
  if(conversion){
   report.project=conversion.special;
   report.accessories=accessories;
   if(accessories.some(r=>r.missingTextures))report.project.warnings.push('Textures manquantes sur un accessoire.');
   report.notice+=' '+root.PulseMMDProject.describe(report.project);
  }
  if(!models.length){
   const plan=await prepareSupplement(sourceSong,sceneVersion,entries,report);
   checkpoint();
   return plan;
  }
  return {entries,report,songId:sourceSong.id,sceneVersion};
 };
 app.commitMMDImport=async function(plan,{models,allowMissing=false,confirmAppend=false,nativeEffects=true,ensemble=null}={}){
  if(plan.append||supplements.has(plan))return commitSupplement(plan,confirmAppend===true);
  if(this.song?.id!==plan.songId||JSON.stringify(this.song.scene)!==plan.sceneVersion)throw Error('Le morceau ou la scène a changé : relancer le contrôle avant import.');
  if(!models){
   const blocked=plan.report.models.find(m=>m.blockers.length);
   if(blocked)throw Error(blocked.name+' — '+blocked.blockers.join(' '));
   models=plan.report.models.slice(0,4).map(m=>m.name);
  }
  const reports=A.selectedReport(plan.report,models);if(!allowMissing&&[...reports,...(plan.report.accessories||[])].some(m=>m.missingTextures))throw Error('Textures manquantes/illisibles. Complète le dossier ou accepte explicitement le rendu incomplet.');
  const names=new Set(models),entries=plan.entries.filter(e=>e.role==='model'?names.has(e.name):!e.invalid&&!e.decodeError),ids=new Set(entries.map(e=>e.id));
  const pixelBytes=entries.filter(e=>e.role==='texture').reduce((n,e)=>n+(e.info.dimensions?.width||0)*(e.info.dimensions?.height||0)*4,0)*(Math.max(reports.length,plan.report.project?.models.length||0)+(plan.report.accessories?.length||0));
  if(pixelBytes>384*MB)throw Error('Budget textures dépassé pour cette troupe (384 Mo estimés). Réduire les textures ou le nombre de modèles.');
  const project={id:C.uid(),offsetMs:0,rate:1,ik:true,useCamera:true,loop:false,physics:false,assetIds:[...ids],files:entries.map(({blob,decodeError,invalid,...e})=>e),warnings:[...new Set(reports.flatMap(m=>m.warnings))],compatibilityReport:{...plan.report,models:reports}};
  const scene=structuredClone(this.song.scene);scene.mmd=project;delete scene.mmdDirector;delete scene.mmdInheritedFrom;
  if(scene.autoShow){scene.autoShow.director=null;scene.autoShow.basis='mmd-pack-replaced';scene.autoShow.locks.choreography=false;scene.autoShow.overrides.choreography=false;}
  root.PulseMMDProject.setup(scene,plan.report.project,this.song.duration);
  if(ensemble){
   if(shared.manual(plan.report.project))throw Error('Conserve la distribution du projet ou choisis un pack sans mise en scène.');
   shared.setup(scene,ensemble,this.song.duration);
  }
  if(!nativeEffects)project.nativeEffects=[];
  const song=this.song,candidate={...song,scene},ops=entries.map(e=>['assets',{id:e.id,name:e.name,blob:e.blob,kind:'mmd-'+e.role}]);ops.push(['songs',candidate]);
  await this.store.atomic(ops);Object.assign(song,candidate);this.modelLoaded=null;
  try{await this.applyScene();}catch(e){this.lastMMDDiagnostic=['Pack enregistré mais rendu non chargé : '+e.message];}
  this.renderMMD();this.renderLibrary();$('mmdPanel').open=true;this.toast('Pack enregistré : '+reports.length+' modèle(s). '+(this.stage.available?'Consulte le rendu et les diagnostics.':'WebGL2 absent : scène 2D de secours.'));return project;
 };
 // Keep the programmatic API while making the UI a two-phase preflight/commit flow.
 app.importMMDFiles=async function(files,opts={}){return this.commitMMDImport(await this.prepareMMDImport(files,opts),opts);};
 function chosen(){return [...$('modal').querySelectorAll('[data-import-model]:checked')].map(e=>e.value);}
 function updateButton(){if(!active)return;const models=active.report.models.filter(m=>chosen().includes(m.name)),bad=!models.length||models.length>4||models.some(m=>m.blockers.length)||[...models,...(active.report.accessories||[])].some(m=>m.missingTextures)&&!$('miMissing').checked;$('miCommit').disabled=bad;$('miPreview').disabled=models.length!==1||!app.stage.available;$('miCount').textContent=models.length+' modèle(s) choisi(s) / 4 maximum';
  $('miMissing').parentElement.hidden=![...models,...(active.report.accessories||[])].some(m=>m.missingTextures);
  const compatible=shared.update(active,models.map(m=>m.name)),together=!!shared.read();
  $('miPreview').textContent=together?'Tester la troupe en 3D sans enregistrer':'Tester un modèle en 3D sans enregistrer';
  if(together){
   $('miCommit').disabled=bad||!compatible;
   $('miPreview').disabled=!compatible||!app.stage.available;
  }
  const estimate=root.PulseResources.forecast([...models,...(active.report.accessories||[])],app.stage.resourceLimits());
  const info=$('miBudget');
  info.textContent=estimate.triangles.toLocaleString('fr')+' triangles · jusqu’à '+(estimate.geometryBytes/1048576).toFixed(1)+
      ' Mio de géométrie GPU hors textures. Profil '+estimate.profile+'. '+estimate.message;
  info.className=estimate.message?'mmd-alert':'muted';
 }
 function showSupplement(plan){
  const {entries,report}=plan,labels={motion:'Danse ou expressions',camera:'Caméra et éclairage',pose:'Pose'};
  const details=entries.map(f=>{
   const i=f.info;
   const counts=f.kind==='vpd'?i.bones+' os · '+i.morphCount+' morphs':
    'VMD '+i.version+' · '+i.motionCount+' clés d’os · '+i.morphCount+' morphs · '+i.cameraCount+' caméras · '+i.lightCount+' lumières · '+i.shadowCount+' ombres · '+i.displayCount+' affichages · '+i.ikCount+' commandes IK';
   const match=f.role==='motion'?report.models.map(m=>{
    const v=m.compatibleMotions.find(v=>v.name===f.name);
    return v?'<p>'+esc(m.name)+' · '+v.matched+'/'+v.total+' noms d’os identiques'+(v.aliases?' · '+v.aliases+' par alias':'')+' · '+v.matchedMorphs+'/'+v.totalMorphs+' morphs communs.</p>':'';
   }).join(''):'';
   return '<article class="mmd-model-audit"><strong>'+esc(f.name)+'</strong><p>'+labels[f.role]+' · '+counts+'</p>'+match+'</article>';
  }).join('');
  app.openModal(`<div class="eyebrow">MMD / AJOUT AU PACK</div><h2>COMPLÉTER LE PACK ACTUEL</h2>
   <p>Pour « ${esc(app.song.title)} » · ${report.models.map(m=>esc(m.name)).join(' · ')}</p>
   <div class="mmd-model-audits">${details}</div>
   <p>En solo, le premier nouveau fichier de chaque type devient prioritaire. Les pistes VMD animent les os de la pose VPD. Une caméra désactivée le reste.</p>
   <p>Les fichiers précédents et les pistes Director et Auto Show restent en place. Dans Director, sélectionne la nouvelle danse dans un clip ou active la caméra VMD du clip.</p>
   ${report.ignored.length?'<p>'+report.ignored.length+' fichier(s) ignoré(s).</p>':''}
   <label class="check"><input id="miConfirmAppend" type="checkbox"> Je confirme l’ajout au pack de ce morceau.</label>
   <div class="buttons"><button id="miCommit" class="primary" disabled>Ajouter au pack</button><button id="miCancel">Annuler sans enregistrer</button></div>`);
  active=plan;$('modal').classList.add('mmd-import-modal');
  $('miCancel').onclick=()=>app.closeModal();
  $('miConfirmAppend').onchange=()=>{$('miCommit').disabled=!$('miConfirmAppend').checked;};
  $('miCommit').onclick=()=>app.run(async()=>{
   if(active!==plan)return;
   await app.commitMMDImport(plan,{confirmAppend:$('miConfirmAppend').checked});
   if(active===plan)app.closeModal();
  },'Ajout des fichiers MMD…');
  return plan;
 }
 async function showPreflight(files,opts={}){
  const cancel=$('cancelAnalysis'),label=cancel.textContent;
  const controller=app.analysisAbort=new AbortController();
  cancel.textContent='Annuler le contrôle';
  cancel.hidden=false;
  let plan;
  try{
   plan=await app.prepareMMDImport(files,{...opts,signal:controller.signal,
    progress:(done,total,phase='Décompression locale')=>{
     $('busyText').textContent=phase+' · '+done+' / '+total;
    }});
  }catch(error){
   if(controller.signal.aborted)throw new DOMException('Contrôle annulé. La scène est inchangée.','AbortError');
   throw error;
  }finally{
   cancel.textContent=label;
   cancel.hidden=true;
   if(app.analysisAbort===controller)app.analysisAbort=null;
  }
  if(plan.append)return showSupplement(plan);
  app.openModal(`<div class="eyebrow">MMD / CONTRÔLE AVANT IMPORT</div><h2>TON MODÈLE, AVANT LA SCÈNE.</h2><p id="miBudget" role="status"></p><p>Un PMX/PMD contient le modèle. Les textures doivent l’accompagner ; les VMD sont des animations séparées. Aucun fichier de ce pack n’est encore enregistré.</p><p class="muted">${esc(plan.report.notice)}</p>${plan.report.project?.effects.length?'<label class="check"><input type="checkbox" id="miEffects" checked> Activer les équivalents natifs avec les détails de concert.</label>':''}${!app.stage.available?'<p class="mmd-alert">WebGL2 indisponible : édition et sauvegarde possibles, mais pas de personnages 3D ici.</p>':''}<div class="mmd-model-audits">${plan.report.models.map((m,i)=>`<article class="mmd-model-audit ${m.status}"><label class="check"><input type="checkbox" data-import-model value="${esc(m.name)}" ${!m.blockers.length&&i<4?'checked':''} ${m.blockers.length?'disabled':''}><strong>${esc(m.name)}</strong></label><p>${m.blockers.length?'REFUSÉ':m.status==='partial'?'IMPORTABLE AVEC LIMITES':'STRUCTURE IMPORTABLE · à vérifier visuellement'}</p>${m.stats?`<p>${m.stats.vertices.toLocaleString('fr')} sommets · ${m.stats.triangles.toLocaleString('fr')} triangles · ${m.stats.bones} os · ${m.stats.materials} matériaux<br>${m.stats.grants} héritages dont ${m.stats.local} en repère modèle · ${m.stats.fixed} axes fixes · ${m.stats.axes} repères locaux · ${m.stats.late} os après physique<br>Danse auto : ${m.stats.proceduralBones} os reconnus. Textures à compléter : ${m.missingTextures}.${m.physics?.bodies||m.physics?.softBodies?'<br>'+m.physics.bodies+' corps, '+m.physics.joints+' articulations, '+m.physics.clothLayers+'/'+m.physics.softBodies+' nappes, '+m.physics.clothVertices+' sommets de tissu et '+m.physics.clothAnchors+' ancres. Dynamique secondaire optionnelle.':''}</p>`:''}${m.blockers.map(e=>`<p class="mmd-alert">${esc(e)}</p>`).join('')}<details ${m.missingTextures?'open':''}><summary>${m.warnings.length} avertissement(s) & compatibilité des motions</summary>${m.warnings.map(e=>`<p>${esc(e)}</p>`).join('')}${m.compatibleMotions.map(v=>`<p>VMD ${esc(v.name)} : ${v.matched}/${v.total} noms d’os correspondants · ${v.aliases||0} alias · ${v.matchedMorphs||0}/${v.totalMorphs||0} morphs correspondants. Ce ratio ne certifie pas une chorégraphie adaptée.</p>`).join('')}</details></article>`).join('')}</div>${plan.report.invalidFiles.length?`<p class="mmd-alert">Motions/poses invalides exclues : ${plan.report.invalidFiles.map(f=>esc(f.name)+' — '+esc(f.error)).join('; ')}</p>`:''}<p>${plan.report.ignored.length} fichier(s) hors runtime ignoré(s) ; aucun script ni effet MME exécuté.</p><label class="check"><input id="miMissing" type="checkbox"> J’accepte les textures absentes/illisibles : rendu incomplet, matériaux de secours.</label><p id="miCount"></p><div class="buttons"><button id="miPreview">Tester un modèle en 3D sans enregistrer</button><button id="miExport">Exporter le diagnostic JSON</button><button id="miCommit" class="primary">${app.song.scene.mmd?'Remplacer le pack et sa timeline':'Importer la sélection'}</button><button id="miCancel">Annuler sans modifier le morceau</button></div>${app.song.scene.mmd?'<p class="mmd-alert">Ce remplacement détache la timeline MMD précédente. Exporte le morceau pour la conserver. Les partitions restent intactes.</p>':''}<p id="miMessage" role="status"></p><canvas id="miCanvas" width="800" height="450" hidden aria-label="Aperçu technique du modèle MMD"></canvas>`);
  active=plan;$('modal').classList.add('mmd-import-modal');
  const changed=()=>{
   if(preview){disposePreview();$('miCanvas').hidden=true;$('miMessage').textContent='Sélection modifiée. Relance le test pour voir la nouvelle troupe.';}
   updateButton();
  };
  shared.prepare(plan,changed);
  for(const e of $('modal').querySelectorAll('[data-import-model],#miMissing'))e.onchange=changed;
  $('miCancel').onclick=()=>app.closeModal();$('miExport').onclick=()=>root.PulseServices.download(JSON.stringify(plan.report,null,2),'DIVA_PULSE_DIAGNOSTIC_MMD.json');
  $('miCommit').onclick=()=>app.run(async()=>{await app.commitMMDImport(plan,{models:chosen(),allowMissing:$('miMissing').checked,nativeEffects:$('miEffects')?.checked!==false,ensemble:shared.read()});app.closeModal();},'Enregistrement atomique du pack MMD…');
  const testSelection=async()=>{
   disposePreview();const m=plan.entries.find(e=>e.name===chosen()[0]),textures=plan.entries.filter(e=>e.role==='texture'&&!e.decodeError),r=plan.report.models.find(e=>e.name===m.name),match=r.compatibleMotions.find(x=>x.matched>0||x.aliases>0||x.matchedMorphs>0),v=match?plan.entries.find(e=>e.name===match.name):null;
   // The previous canvas may own a deliberately lost WebGL context.
   const old=$('miCanvas'),canvas=old.cloneNode(false);old.replaceWith(canvas);canvas.hidden=false;preview=new root.PulseStage.Stage(canvas);if(!preview.available)throw Error('Aperçu WebGL2 indisponible.');preview.cameraMode='front';
   const stage=preview,choice=shared.read();
   stage.onError=()=>{
    if(active!==plan||preview!==stage)return;
    disposePreview();
    canvas.hidden=true;
    app.lastMMDPreview={rendered:false,interrupted:true};
    $('miMessage').textContent='Aperçu 3D interrompu. Ta sélection reste disponible. Relance le test pour revoir la scène.';
   };
   if(choice){
    try{await shared.preview(stage,plan,chosen(),choice,app.song.duration);}
    catch(e){if(preview!==stage)return;disposePreview();throw e;}
    if(active!==plan||preview!==stage){stage.clearDirector();return;}
    animatePreview(stage);
    const members=stage.director.models.map((model,i)=>root.PulseMMDInspection.describe(model,stage,i+1,false));
    const glError=stage.gl.getError(),rendered=!glError&&members.every(d=>d.state==='drawn');
    app.lastMMDPreview={members,rendered,glError};
    $('miMessage').textContent=(rendered?members.length+' danseurs envoyés au GPU.':'Vérifie le rendu de la troupe.')+
     ' '+members.map((d,i)=>'D'+(i+1)+' · '+d.anim.bones.matched+'/'+d.anim.bones.total+' os').join(' / ')+'. Rien n’est enregistré.';
    return;
   }
   let info;
   try{info=await stage.loadMMD(await m.blob.arrayBuffer(),v?[await v.blob.arrayBuffer()]:[],null,textures,m.name,false,0,[v?.info]);}
   catch(e){if(preview!==stage)return;disposePreview();throw e;}
   if(active!==plan||preview!==stage){stage.clearCustom();return;}
   stage.custom.useIK=true;stage.custom.loop=true;
   if(!v){
    const gesture=root.PulseDanceRoutine?root.PulseDanceRoutine.bind(stage.custom.pmx)({
     proceduralStyle:'wave',proceduralEnergy:.5,danceCycle:{version:1,beats:8,swing:false,crowd:false,phase:0}
    }):root.PulseAutoShow.proceduralMotion(stage.custom.bones,'wave',.5);
    Object.defineProperties(stage.custom,Object.getOwnPropertyDescriptors(gesture));
   }
   animatePreview(stage);
   const details=root.PulseMMDInspection.describe(info.model,stage,1,false);
   const glError=stage.gl.getError(),rendered=!glError&&details.state==='drawn';
   app.lastMMDPreview={name:m.name,bones:info.bones,rendered,glError,details};
   const motion=details.anim;
   const state=rendered?details.surfaces+' surfaces envoyées au GPU':
    glError?'Erreur WebGL · '+glError:'Aucun dessin observé à cette image';
   $('miMessage').textContent=state+' · '+info.bones+' os. '+(v?'VMD · '+v.name:'Danse de contrôle à 120 BPM')+
    (motion?' · '+motion.bones.matched+' pistes d’os et '+motion.expressions.matched+' pistes d’expression associées.':'')+
    ' Rien n’est enregistré.';

  };
  $('miPreview').onclick=()=>app.run(testSelection,'Test de rendu MMD…');
  if(opts.demo&&$('miTogether'))$('miTogether').checked=true;
  updateButton();
  if(opts.demo&&!$('miPreview').disabled){
   await testSelection();
   if(active===plan)$('miCanvas').scrollIntoView({block:'center'});
  }
  return plan;
 }
 const panel=$('mmdPanel');panel.insertAdjacentHTML('beforeend',`<section class="mmd-import-guide"><h3>IMPORTER UN MODÈLE TÉLÉCHARGÉ</h3><p>ZIP ou dossier complet, textures incluses. RAR/7z : décompresser d’abord. Joins le PMM aux modèles et aux fichiers .x. Accessoires rigides en texte ou binaire sans compression. Un fichier EMM peut proposer des effets natifs. Aucun script exécuté.</p><div class="buttons"><button id="importMmdZip">＋ Importer un ZIP MMD</button><label>Noms dans les ZIP anciens<select id="mmdZipEncoding"><option value="auto">Auto UTF-8 / japonais</option><option value="utf-8">UTF-8</option><option value="shift-jis">Japonais Shift-JIS</option></select></label><button id="showMmdAudit">Diagnostic du pack actuel</button></div><input id="mmdZipInput" type="file" accept=".zip" hidden><div class="buttons"><button id="setDefaultMmd">Utiliser cette troupe pour les futures musiques</button><button id="clearDefaultMmd">Ne plus réutiliser automatiquement</button></div><p id="mmdDefaultStatus" role="status"></p></section>`);
 for(const id of ['mmdInput','mmdFolderInput','mmdZipInput'])$(id).onchange=e=>{const files=[...e.target.files];e.target.value='';if(files.length)app.run(()=>showPreflight(files,{encoding:$('mmdZipEncoding').value}),'Contrôle local des modèles & textures…');};
 $('importMmdZip').insertAdjacentHTML('beforebegin','<button id="appendMmd">＋ Ajouter un VMD ou VPD au pack</button><input id="mmdSupplement" type="file" accept=".vmd,.vpd" multiple hidden>');
 $('appendMmd').onclick=()=>$('mmdSupplement').click();
 $('mmdSupplement').onchange=e=>{
  const files=[...e.target.files];e.target.value='';
  if(files.length)app.run(()=>{
   if(files.some(f=>!/[.](vmd|vpd)$/i.test(f.name)))throw Error('Choisir uniquement des fichiers VMD ou VPD.');
   return showPreflight(files);
  },'Contrôle local des animations MMD…');
 };
 $('mmdInput').accept='.pmx,.pmd,.pmm,.x,.emm,.vmd,.vpd,.png,.jpg,.jpeg,.bmp,.tga,.sph,.spa,.webp,.zip';$('importMmdZip').onclick=()=>$('mmdZipInput').click();
 $('showMmdAudit').onclick=()=>root.PulseMMDInspection.open(app);
 function relayFile(){
  const raw=atob($('relayNative').textContent.trim());
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return new File([bytes],'Relais.zip',{type:'application/zip'});
 }
 panel.insertAdjacentHTML('beforeend',
  '<section class="mmd-relay"><div><h3>Relais · Duo MMD</h3>'+
  '<p>Vela et Aube partagent une danse. Essaie la troupe sans modifier le morceau, même hors ligne.</p></div>'+
  '<div class="buttons"><button id="miRelay">Essayer le duo</button><button id="miSaveRelay">Télécharger le ZIP</button></div></section>');
 $('miRelay').onclick=()=>app.run(()=>showPreflight([relayFile()],{demo:true}),'Préparation du duo Relais…');
 $('miSaveRelay').onclick=()=>root.PulseServices.download(relayFile(),'Relais.zip');
 function renderDefault(){const source=app.songs.find(s=>s.id===app.settings.mmdDefaultSourceId);$('mmdDefaultStatus').textContent=source?.scene?.mmd?'Nouvelles musiques → troupe de « '+source.title+' ». Les scènes déjà créées ne changent pas.':'Aucune troupe automatique. Choisis un morceau contenant ton pack puis active ce réglage.';}
 wrap('renderMMD',old=>{old();renderDefault();});wrap('renderLibrary',old=>{old();renderDefault();});
 $('setDefaultMmd').onclick=()=>app.run(async()=>{if(!app.song?.scene?.mmd)throw Error('Importer un pack MMD avant de le choisir.');const prefs={...app.settings,mmdDefaultSourceId:app.song.id};await app.store.put('settings',prefs);app.settings=prefs;renderDefault();},'Choix de la troupe…');
 $('clearDefaultMmd').onclick=()=>app.run(async()=>{const prefs={...app.settings,mmdDefaultSourceId:null};await app.store.put('settings',prefs);app.settings=prefs;renderDefault();},'Réglage de la troupe…');
 // Insert the source pack before Auto Show sees a newly imported song.
 const put=app.store.put.bind(app.store),atomic=app.store.atomic.bind(app.store);
 async function inherited(song){if(!app.settings.mmdDefaultSourceId||app.songs.some(s=>s.id===song.id))return song;const source=await app.store.get('songs',app.settings.mmdDefaultSourceId);if(!source?.scene?.mmd)return song;for(const id of source.scene.mmd.assetIds||[]){const a=await app.store.get('assets',id);if(!a?.blob)return song;}return A.attachDefault(song,source);}
 app.store.put=async function(n,v){if(n!=='songs')return put(n,v);const next=await inherited(v);await put(n,next);v.scene=next.scene;};
 app.store.atomic=async function(rows,options={}){const opts=structuredClone(options);const restoring=rows.some(([n])=>n==='settings'),staged=[];for(const [n,v] of rows)staged.push([n,n==='songs'&&!restoring?await inherited(v):v]);await atomic(staged,opts);rows.forEach(([n,v],i)=>{if(n==='songs')v.scene=staged[i][1].scene;});};
 root.PulseMotionDesk?.install(app,(plan,options)=>{
  if(plan.propsOnly&&options.attachments){
   const song=app.song;
   const models=song.scene.mmd.compatibilityReport.models;
   supplements.set(plan,{song,sceneVersion:JSON.stringify(song.scene),entries:[],models});
  }
  return commitSupplement(plan,true,options);
 });
 document.documentElement.dataset.mmdImportReady='true';
}
root.PulseMMDImportApp=install;
})(globalThis);
