/* V23: input contracts, failure-safe editing, capability report, GPU recovery. */
(function(root){'use strict';
const C=root.PulseCore,S=root.PulseServices;
// The compact order string is a permutation of title, combo and statistics.
function hudViews(raw){
 const defaults=()=>({order:'TCS',verdict:'center',scoreFirst:false,scale:'normal'});
 const views={landscape:defaults(),portrait:defaults()};
 if(raw===undefined)return views;
 const record=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&
  Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
 if(!record(raw,Object.keys(views)))return null;
 for(const key of Object.keys(views)){
  const v=raw[key];
  if(!record(v,Object.keys(views[key]))||typeof v.order!=='string'||v.order.length!==3||
     [...v.order].sort().join('')!=='CST'||!['left','center','right'].includes(v.verdict)||
     typeof v.scoreFirst!=='boolean'||!['normal','large','compact'].includes(v.scale))return null;
  views[key]={...v};
 }
 return views;
}
function preferences(raw={}, {strict=false}={}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)){if(strict)throw Error('Réglage invalide : preferences');return {value:{id:'preferences'},warnings:['preferences']};}
 const out={...raw,id:'preferences'},warnings=[];
 const bad=(key,fallback)=>{if(strict)throw Error('Réglage invalide : '+key);warnings.push(key);out[key]=structuredClone(fallback);};
 const ranges={musicVolume:[0,1,.65],sfxVolume:[0,.6,.18],inputOffset:[-500,500,0],visualOffset:[-500,500,0],approachSpeed:[.5,2,1],graphicsQuality:[0,3,1.5],haloIntensity:[0,2,1],hallWet:[0,.6,.25],stageSpread:[0,1,.82],noteScale:[.5,2,1],stageDim:[0,1,0],autoMapDensity:[.5,1.5,1],midiChannel:[0,16,0]};
 for(const [k,[min,max,fallback]]of Object.entries(ranges))if(k in raw){const n=Number(raw[k]),validType=typeof raw[k]==='number'||typeof raw[k]==='string'&&raw[k].trim()!=='';if(!validType||!Number.isFinite(n)||n<min||n>max||k==='midiChannel'&&!Number.isInteger(n))bad(k,fallback);else out[k]=n;}
 const keys=['KeyD','KeyF','KeyJ','KeyK','KeyS','KeyL'];
 if('keys'in raw&&(!Array.isArray(raw.keys)||raw.keys.length!==6||new Set(raw.keys).size!==6||raw.keys.some(k=>typeof k!=='string'||!/^(Key[A-Z]|Digit\d|Numpad\w+|Arrow(Left|Right|Up|Down)|Bracket(Left|Right)|Semicolon|Quote|Comma|Period|Slash|Backslash|Minus|Equal|Intl\w+)$/.test(k))))bad('keys',keys);
 if('midiMapping'in raw&&(!Array.isArray(raw.midiMapping)||raw.midiMapping.length!==6||new Set(raw.midiMapping).size!==6||raw.midiMapping.some(x=>!Number.isInteger(x)||x<0||x>127)))bad('midiMapping',[60,62,64,65,67,69]);
 for(const key of ['holdGauge','resultSound','crowdSound','concertBursts','cinematicLighting','concertDetails','hdrLighting','ambientOcclusion','contactShadows','deckReflections','adaptiveRendering','plainBackdrop','reduceMotion','showTouch','useVideo','noFail','outputClock','steadyAudio','contrastNotes','hitSound','earlyLate','reducedEffects','padChords','autoMapImport','autoShowImport','autoFaceImport','audioMatchImport'])if(key in raw&&typeof raw[key]!=='boolean')bad(key,false);
 if('calibrations'in raw&&!root.PulseCalibration?.valid(raw.calibrations))bad('calibrations',{version:1,items:[]});
 if('soundSpace'in raw&&!['flat','speakers','headphones'].includes(raw.soundSpace))bad('soundSpace','flat');
 if('hallPreset'in raw&&!['stage','arena','rooftop','sakura','orbital','foundry','cathedral','abyss','greenhouse'].includes(raw.hallPreset))bad('hallPreset','stage');
 if('renderEngine'in raw&&!['webgl2','three'].includes(raw.renderEngine))bad('renderEngine','webgl2');
 if('groupFraming'in raw&&!['auto','all','off'].includes(raw.groupFraming))bad('groupFraming','auto');
 if('judgmentProfile'in raw&&!['standard','accessible','precision'].includes(raw.judgmentProfile))bad('judgmentProfile','standard');
 if('hudSkin'in raw&&!['classic','v37','dusk','contrast','copper','lagoon'].includes(raw.hudSkin))bad('hudSkin','classic');
 if('touchLayout'in raw&&!['classic','large','split'].includes(raw.touchLayout))bad('touchLayout','classic');
 if('hudViews'in raw){
  const valid=hudViews(raw.hudViews);
  if(!valid)bad('hudViews',hudViews());else out.hudViews=valid;
 }
 if('hudDetails'in raw&&typeof raw.hudDetails!=='boolean')bad('hudDetails',false);
 if(raw.chords){try{out.chords=C.validateChordBindings(raw.chords);if(out.chords.some(b=>(out.keys||keys).includes(b.code)))throw Error('Accord et touche unitaire en conflit.');}catch{bad('chords',[]);}}
 return {value:out,warnings};
}
function songAudit(song,assets){
 const issues=[],add=(severity,code,message)=>issues.push({severity,code,message});
 if(!song?.charts?.length)add('warning','no-chart','Aucune partition : importer une source ou lancer AutoMap.');
 const diffs=new Set((song.charts||[]).map(c=>c.difficulty)),missing=C.DIFFICULTIES.filter(d=>!diffs.has(d));if(missing.length)add('info','missing-difficulties','Difficultés absentes : '+missing.join(', ')+'.');
 for(const c of song.charts||[]){try{C.validateChart(c);}catch(e){add('error','invalid-chart',c.title+' : '+e.message);continue;}
  const out=c.notes.filter(n=>n.time+(c.offset||0)<0||n.time+(c.offset||0)>song.duration+.01);if(out.length)add('warning','out-of-audio',`${c.difficulty} : ${out.length} notes hors de l’audio.`);
 }
 const known=new Set(assets.map(a=>a.id)),refs=[song.audioAsset,song.videoAsset,...(root.PulseDirector?.assetReferences(song.scene)||[])].filter(Boolean);
 for(const id of new Set(refs))if(!known.has(id))add('error','missing-asset','Média absent : '+id);
 try{if(song.scene?.secondaryPhysics27)root.PulseSecondaryPhysics.normalize(song.scene.secondaryPhysics27);}catch(e){add('error','invalid-secondary',e.message);}
 try{if(song.scene?.faceTrack)root.PulseFace.validate(song.scene.faceTrack);}catch(e){add('error','invalid-face',e.message);}
 try{if(song.scene?.autoShow)root.PulseAutoShow.validate(song.scene.autoShow);}catch(e){add('error','invalid-show',e.message);}
 if(!song.scene?.autoShow&&!song.scene?.mmdDirector&&!song.scene?.events?.length)add('info','no-show','Aucun spectacle préparé pour ce morceau.');
 if(song.acoustic26)try{root.PulseAudioMatch.validate(song.acoustic26);}catch(e){add('warning','invalid-acoustic','Index acoustique à refaire : '+e.message);}
 if(song.charts?.some(c=>c.source==='acoustic-copy'))add('info','acoustic-copies','Partitions réutilisées après ressemblance acoustique : vérifier le timing dans le nouvel audio.');
 const motions=(song.scene?.mmd?.files||[]).filter(f=>f.role==='motion');if(motions.some(m=>!m.info?.sync?.bpm))add('info','unclocked-motion','Certaines motions conservent leur vitesse naturelle : leur BPM source n’est pas renseigné.');
 return {songId:song.id,title:song.title,charts:song.charts?.length||0,issues};
}
function replace(target,value){for(const k of Object.keys(target))delete target[k];Object.assign(target,structuredClone(value));}
function install(app){
 const $=id=>document.getElementById(id),wrap=globalThis.PulseExtensions.forTarget(app);
 const status=()=>{const e=$('saveStatus');if(!e)return;e.textContent=app.store.invalidated?'STOCKAGE FERMÉ':app.store.readOnly?'LECTURE SEULE':app.store.persistent?'STOCKAGE LOCAL':'TEMPORAIRE';e.title=app.store.reason||'Sauvegarde locale, pas une synchronisation Google Drive.';};
 app.store.watch(e=>{if(e.type==='unavailable'){status();app.toast(e.reason,true,15000);if(app.view==='game'&&!app.paused)app.pause();}
  if(e.type==='write-error'){for(const [kind,value] of e.rows||[])if(kind==='settings'){const before=app.store.committed(kind,value.id);if(!before)continue;const target=value.id==='preferences'?app.settings:value.id==='v3-state'?app.v3State:null;if(target){replace(target,before);if(value.id==='preferences')app.applySettings();}}}
 });
 // The snapshot belongs to the requested song, not whichever song is selected later.
 const serial=new Map();app.saveSong=async function(){const song=this.song,id=song.id,next=structuredClone(song),version=(serial.get(id)||0)+1;serial.set(id,version);const before=this.store.committed('songs',id)||structuredClone(song);
  try{await this.store.put('songs',next);if(serial.get(id)===version)replace(song,next);}catch(e){if(serial.get(id)===version){replace(song,this.store.committed('songs',id)||before);if(this.song===song){this.renderLibrary();this.renderWardrobe();}}throw e;}
 };
 wrap('init',async old=>{await old();for(const song of app.songs)if(!app.store.committed('songs',song.id))app.store.remember('songs',song);app.store.remember('settings',app.settings);app.store.remember('settings',app.v3State);status();if(app.preferenceWarnings?.length)app.toast('Réglages invalides réinitialisés : '+app.preferenceWarnings.join(', '),true,12000);document.documentElement.dataset.qualityReady='true';});
 // Recover WebGL resources, then reload scene assets from the store. Never overwrite notes.
 const lostText='La scène 3D est interrompue. Tu peux reprendre sur fond fixe.';
 const fallback=$('no3d'),restoredText='Scène 3D rechargée.';
 app.stage.onRestored=async()=>{
  const stage=app.stage,token=stage.contextGeneration,song=app.song;
  const current=()=>stage.available&&token===stage.contextGeneration&&song===app.song;
  app.sceneRestoring=token;
  app.modelLoaded=null;app.frameError=null;app.frozenStageRendered=false;
  try{
   // An open Director may show an unpublished draft. Rebuild that exact
   // configuration and clock without changing the saved scene.
   const preview=await app.restoreDirectorPreview?.();
   if(!current())return;
   if(!preview)await app.applyScene();
   if(!current())return;
   app.actingDesk?.paint();
   app.physicsPreview?.restore();
   const media=song?.scene?.modelAsset||song?.scene?.mmd?.assetIds?.length;
   if(media&&!app.modelLoaded)throw Error('Modèle non chargé. Vérifie les fichiers du morceau.');
   const notice=$('devicePause');
   if(notice?.dataset.interruption==='graphics'){
    notice.textContent='La scène 3D est de retour. Reprends quand tu es prêt.';
   }else if(app.view!=='game')app.toast(restoredText);
  }catch(e){
   if(current())app.toast('La 3D est revenue mais le spectacle n’a pas pu être rechargé. '+e.message,true);
  }finally{
   if(app.sceneRestoring===token){
    app.sceneRestoring=null;
    fallback.hidden=stage.available;
   }
  }
 };
 const onError=app.stage.onError;
 app.stage.onError=message=>{
  if(app.stage.available){onError?.(message);return;}
  app.sceneRestoring=null;
  app.mmdGeneration=(app.mmdGeneration||0)+1;
  app.modelLoaded=null;
  app.interruptDirectorPreview?.();
  app.physicsPreview?.interrupt();
  app.actingDesk?.stop();
  fallback.hidden=false;
  if($('toast').textContent===restoredText)$('toast').hidden=true;
  // A paused or finished take keeps its own dialog. A live one gets the
  // same explicit resume controls as a disconnected input device.
  if(app.view==='game'&&!app.paused&&!app.finishing){
   app.pauseForDevice(lostText);
   const notice=$('devicePause');
   if(notice)notice.dataset.interruption='graphics';
  }else onError?.(message);
 };
 const section=document.createElement('section');section.className='settings-card';section.id='qualityPanel';section.innerHTML='<div class="eyebrow">23 / DIAGNOSTIC DU PROJET</div><h2>CONTRÔLER AVANT DE JOUER.</h2><p>Vérifie les niveaux, les médias et les spectacles présents. Aucun fichier n’est modifié ni supprimé. Ce contrôle ne certifie pas la fidélité musicale ou MMD.</p><div class="buttons"><button id="runQuality" class="secondary">Auditer ma bibliothèque</button><button id="exportQuality">Exporter le diagnostic JSON</button></div><p id="qualityStatus" role="status"></p><div id="qualityRows"></div>';
 $('settings').append(section);
 const shortcuts=document.createElement('div');shortcuts.className='settings-shortcuts';shortcuts.setAttribute('role','navigation');shortcuts.setAttribute('aria-label','Rubriques des réglages');
 for(const [text,id]of [['Audio','musicVolume'],['Affichage','graphicsQuality'],['Commandes','keyBindings'],['Sauvegardes','exportLibrary'],['AutoMap','autoMapImport'],['Spectacle','autoShowImport','autoFaceImport','audioMatchImport'],['Diagnostic','qualityPanel']]){const el=$(id);if(!el)continue;const target=el.closest('section')||el;const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=()=>{
   const control=el.matches('button, input, select')?el:el.querySelector('button, input, select');
   control?.focus({preventScroll:true});
   target.scrollIntoView({block:'start',behavior:'instant'});
   control?.scrollIntoView({block:'nearest',behavior:'instant'});
  };shortcuts.append(b);}
 $('settings').querySelector('h1').after(shortcuts);
 // Browser estimates, separate from the player's offset and acoustic latency.
 const audioReport=()=>{
  const ctx=app.audio.ctx;
  if(!ctx)return null;
  const ms=v=>Number.isFinite(v)&&v>=0?Math.round(v*10000)/10:null;
  return {sampleRate:ctx.sampleRate,baseLatencyMs:ms(ctx.baseLatency),outputLatencyMs:ms(ctx.outputLatency),
   buffering:app.audio.buffering(),outputClock:!!(app.settings.outputClock&&ctx.getOutputTimestamp),inputOffsetMs:app.settings.inputOffset};
 };
 app.auditLibraryQuality=async function(){const assets=await this.store.all('assets'),songs=this.songs.map(s=>songAudit(s,assets));return {version:C.VERSION,createdAt:new Date().toISOString(),storage:this.store.invalidated?'closed':this.store.persistent?'indexeddb':'temporary',webgl:this.stage.available,scene:this.stage.diagnostics?.(),audio:audioReport(),limitations:[
   'Le solveur local limite les tissus PMX 2.1 à quatre nappes BDEF épinglées ou ancrées par modèle. Les résultats peuvent différer de Bullet.',
   'Les axes, les appuis et les visèmes dépendent des os, des morphs et des repères du fichier. Les suggestions vocales nécessitent une vérification.',
   'Le catalogue et les tests V37 portent sur les ressources locales et les états documentés.',
   'Les profils EMM reconnus utilisent des effets natifs. Les scripts FX sont ignorés. Les matériaux transparents sont triés par centre de surface.',
   'Les limites IK, les héritages et les animations reconnus sont à contrôler par modèle dans le panneau MMD.'
  ],songs};};
 const draw=report=>{app.lastQualityReport=report;const list=$('qualityRows');list.replaceChildren();let count=0;for(const row of report.songs){const details=document.createElement('details'),summary=document.createElement('summary');count+=row.issues.length;summary.textContent=row.title+' — '+(row.issues.length?row.issues.length+' points à examiner':'Contrôles structurels réussis');details.append(summary);for(const issue of row.issues){const p=document.createElement('p');p.textContent=({error:'ERREUR',warning:'À VÉRIFIER',info:'INFO'})[issue.severity]+' · '+issue.message;details.append(p);}list.append(details);} $('qualityStatus').textContent=`${report.songs.length} morceaux · ${count} points à vérifier · stockage ${report.storage}.`};
 $('runQuality').onclick=()=>app.run(async()=>draw(await app.auditLibraryQuality()),'Audit non destructif…');
 $('exportQuality').onclick=()=>app.run(async()=>S.download(JSON.stringify(await app.auditLibraryQuality(),null,2),'DIVA_PULSE_DIAGNOSTIC.json'),'Export du diagnostic…');
}
root.PulseQuality={preferences,hudViews,songAudit,install,replace};if(typeof module!=='undefined')module.exports=root.PulseQuality;
})(globalThis);
