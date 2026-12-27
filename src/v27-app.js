/* V28 continuation: bounded dynamics, explicit draft recovery and atomic publication.
 * Existing control IDs are retained for V27 accessibility / regression compatibility. */
(function(root){'use strict';
const P=root.PulseSecondaryPhysics,D=root.PulsePhysicsDrafts,C=root.PulseCore,$=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function install(app){
 const wrap=(name,fn)=>{const old=app[name].bind(app);app[name]=(...args)=>fn(old,...args);};
 app.physicsRecoveries=new Map();app.physicsDraftWrite=Promise.resolve();let serial=Date.now();
 app.queuePhysicsRecovery=function(owner,value,cursor=0){
  const snapshot=D.validate({songId:owner.id,packId:owner.scene?.mmd?.id||null,updated:serial=Math.max(Date.now(),serial+1),cursor,baseSignature:D.signature(owner.scene?.secondaryPhysics27),settings:value});
  this.physicsRecoveries.set(owner.id,snapshot);
  const status=()=>this.song===owner?$('physicsDraftStatus28'):null;
  if(status())status().textContent='Brouillon en mémoire · enregistrement local…';
  this.physicsDraftWrite=this.physicsDraftWrite.catch(()=>{}).then(()=>this.store.put('settings',snapshot)).then(()=>{
   if(this.physicsRecoveries.get(owner.id)===snapshot&&status())status().textContent=this.store.persistent?'Brouillon sauvegardé localement · scène inchangée.':'Brouillon TEMPORAIRE · exporter avant de fermer.';
  }).catch(e=>{
   if(this.physicsRecoveries.get(owner.id)===snapshot&&status())status().textContent='Écriture refusée · brouillon conservé en mémoire et dans l’export de secours. '+e.message;
  });return this.physicsDraftWrite;
 };
 app.getPhysicsRecovery=async function(owner){
  const memory=this.physicsRecoveries.get(owner.id);let stored;try{stored=await this.store.get('settings','physics-draft:'+owner.id);}catch(e){if(!memory)throw e;}
  return D.merge(stored?[stored]:[],memory?[memory]:[],[owner])[0]||null;
 };
 app.discardPhysicsRecovery=async function(owner){
  await this.physicsDraftWrite;const tomb={id:'physics-draft:'+owner.id,songId:owner.id,updated:serial=Math.max(Date.now(),serial+1),discarded:true};
  await this.store.put('settings',tomb);this.physicsRecoveries.set(owner.id,tomb);
 };
 const models=()=>app.stage.director?.models||[app.stage.custom].filter(m=>m?.kind==='mmd');let preview=null;
 function resetWorlds(){for(const m of models()){m.secondaryWorld?.dispose();m.secondaryWorld=null;m.secondaryError=null;m.secondaryKey=null;}}
 function restore(){
  if(!preview)return;
  preview=null;delete app.physicsPreview;
  app.stage.secondarySettings=P.normalize(app.song?.scene?.secondaryPhysics27);
  resetWorlds();$('modal').classList.remove('physics27-modal');
 }
 wrap('openModal',(old,...args)=>{restore();return old(...args);});wrap('closeModal',old=>{restore();return old();});
 wrap('selectSong',async(old,...args)=>{restore();return old(...args);});
 wrap('applyScene',async old=>{app.stage.secondarySettings=P.normalize(app.song?.scene?.secondaryPhysics27);const out=await old();return out;});
 wrap('startGame',async(old,...args)=>{resetWorlds();return old(...args);});
 app.physicsReport=()=>models().map((m,i)=>({slot:i+1,name:m.name,...P.inspect(m.pmx.physics),state:m.secondaryError?'fault':m.secondaryWorld?'active':'off',error:m.secondaryError||null,stats:m.secondaryWorld?{...m.secondaryWorld.stats,skinFallbacks:m.secondaryWorld.cloths.reduce((n,l)=>n+l.skinFallbacks,0)}:null}));
 app.saveSecondarySettings=async function(owner,value){
  if(this.song!==owner)throw Error('Le morceau a changé.');const settings=P.normalize(value);await this.physicsDraftWrite;
  if(this.song!==owner)throw Error('Le morceau a changé.');
  const next={...owner,scene:{...owner.scene,secondaryPhysics27:settings}},tomb={id:'physics-draft:'+owner.id,songId:owner.id,updated:serial=Math.max(Date.now(),serial+1),discarded:true};
  await this.store.atomic([['songs',next],['settings',tomb]]);
  Object.assign(owner,next);this.physicsRecoveries.set(owner.id,tomb);
  if(this.song===owner){this.stage.secondarySettings=settings;resetWorlds();}return settings;
 };
 $('mmdPanel').insertAdjacentHTML('beforeend','<div class="buttons"><button id="physicsOpen27">DYNAMIQUE SECONDAIRE · EXPÉRIMENTALE</button></div>');
 function previewReport(m){
  const first='Danseur '+m.slot+' · ',s=m.stats;
  if(m.error)return first+m.error;
  if(!s)return first+(m.canSimulate?'dynamique désactivée':'sans données simulables');
  const details=[s.steps+' pas',s.resets+(s.resets>1?' remises à zéro':' remise à zéro'), 'retard '+Math.round((s.backlogSeconds||0)*1000)+' ms',s.reason];
  if(s.sampledSteps)details.push(s.sampledSteps+' poses intermédiaires');
  if(s.poseFallbacks)details.push(s.poseFallbacks+' interpolations de secours');
  if(s.strandImpacts)details.push(s.strandImpacts+' impacts de mèches');
  if(m.clothLayers){
   details.push(s.layerContacts+' contacts entre couches',s.selfContacts+' dans les plis',
    s.sweptContacts+' par balayage',s.edgeContacts+' sur les arêtes',s.bendingLinks+' liens de flexion');
   if(s.faceBudgetReached||s.sweepBudgetReached||s.edgeBudgetReached||s.edgeSweepBudgetReached||s.bendLimit)details.push('limite atteinte');
   if(s.skinFallbacks)details.push(s.skinFallbacks+' sommets sur la pose animée');
  }
  return first+details.join(' · ');
 }
 // The application already owns a frame callback. The silent preview replaces
 // the background draw, never the game or the audio transport.
 function openPreview(owner,settings){
  const stage=app.stage,cv=$('physicsCanvas27'),ctx=cv.getContext('2d');
  const state={owner,settings,time:0,playing:false,last:0,dirty:true,reason:'position initiale',frame,interrupt,restore:rebuild};
  function playing(on,message){
   state.playing=on;
   state.last=performance.now();
   $('physicsPlay27').setAttribute('aria-pressed',String(on));
   if(message)$('physicsMessage27').textContent=message;
  }
  function position(){
   $('physicsTime27').textContent=state.time.toFixed(2)+' s';
   $('physicsCursor27').value=state.time;
  }
  function reset(time,value,reason){
   state.time=time;state.settings=value;state.reason=reason;state.dirty=true;
   state.last=performance.now();
   stage.secondarySettings=value;
   resetWorlds();position();
  }
  function interrupt(){
   playing(false,'La 3D est interrompue. Réglages et position conservés. La lecture restera en pause.');
  }
  function rebuild(){
   if(preview!==state||owner!==app.song)return;
   playing(false,'La 3D est de retour. Simulation réinitialisée à la position conservée. Relance la lecture quand tu es prêt.');
   reset(state.time,state.settings,'retour de la 3D');
  }
  function frame(ts){
   if(preview!==state||document.hidden||app.sceneRestoring||!stage.available||stage.gl.isContextLost())return;
   if(!state.dirty&&(!state.playing||ts-state.last<1000/60-1))return;
   if(state.playing&&!state.dirty){
    // Gaps visible on the clock are passed on to the bounded solver. Do not
    // disguise an overloaded frame as exactly one second of motion.
    state.time+=(ts-state.last)/1000;
    if(state.time>=owner.duration)reset(state.time%owner.duration,state.settings,'nouvelle boucle');
   }
   state.last=ts;state.dirty=false;
   const chart=app.chart,t=state.time,offset=t-(chart?.offset||0);
   const bpm=chart?C.tempoAt(chart,offset):owner.bpm||120;
   const beat=chart?C.timeToBeat(chart,offset):t*bpm/60;
   try{
    stage.render(t,bpm,{dynamics:true,preview:true,pv:true,beat});
    if(stage.gl.isContextLost())return;
    if(state.reason){
     for(const m of models()){
      const stats=m.secondaryWorld?.stats;
      if(stats?.reason==='initial')stats.reason=state.reason;
     }
     state.reason=null;
    }
    ctx.clearRect(0,0,cv.width,cv.height);
    ctx.drawImage(stage.canvas,0,0,cv.width,cv.height);
    position();
    $('physicsLive27').textContent=app.physicsReport().map(previewReport).join('\n');
   }catch(e){playing(false,'Aperçu arrêté. '+e.message);}
  }
  return Object.assign(state,{setPlaying:playing,reset});
 }
 function suspend(){
  if(preview?.playing)preview.setPlaying(false,'Onglet suspendu. La pose est en pause. Relance la lecture quand tu es prêt.');
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();});
 document.addEventListener('freeze',suspend);
 root.addEventListener('pagehide',suspend);
 $('modal').addEventListener('close',()=>{if(!$('modal').open)restore();});
 app.openSecondaryPhysics=function(){
  if(!this.song)return;const owner=this.song,settings=P.normalize(owner.scene.secondaryPhysics27),reports=this.physicsReport();
  this.openModal(`<div class="eyebrow">28 / MMD &amp; MOUVEMENTS SECONDAIRES</div><h2>DES CHAÎNES QUI RÉAGISSENT.</h2><p>Les os guident les corps articulés. La gravité et les collisions sont simulées localement. <strong>Ce n’est pas Bullet et ce n’est pas une compatibilité MMD exhaustive.</strong> Mode désactivé par défaut. Les notes et la motion source restent intactes.</p><section id="physicsRecovery28" class="physics27-report" hidden><h3>REPRENDRE SON TRAVAIL</h3><p id="physicsRecoveryInfo28"></p><div class="buttons"><button id="physicsRecover28">Reprendre le brouillon</button><button id="physicsDiscard28">Écarter ce brouillon</button></div></section><p id="physicsDraftStatus28" role="status">Les changements valides sont conservés à part, sans remplacer la scène.</p><div id="physicsReports27">${reports.length?reports.map(r=>`<section class="physics27-report"><h3>Danseur ${r.slot} · ${esc(r.name)}</h3><p>${r.bodies} corps, dont ${r.dynamic} dynamiques · ${r.supportedJoints}/${r.joints} articulations prises en compte, ${r.clothLayers}/${r.softBodies} nappes de tissu, ${r.clothVertices} sommets et ${r.clothAnchors} ancres. ${r.clothVertices?'Sommets BDEF1 / BDEF2 / BDEF4 · '+r.clothWeights.join(' / ')+'.':''} ${r.canSimulate?'Simulable avec les limites ci-dessous.':'Pas de dynamique appliquée à ce modèle.'}</p><p>${r.warnings.map(esc).join(' ')}</p></section>`).join(''):'Charger un PMX/PMD avec des corps articulés ou un PMX 2.1 avec un tissu épinglé ou ancré.'}</div><label class="check"><input type="checkbox" id="physicsEnabled27" ${settings.enabled?'checked':''}>Activer la dynamique secondaire pour ce morceau</label><div class="physics27-controls"><label>Gravité (unités modèle / s²)<input id="physicsGravity27" type="number" min="0" max="100" step=".1" value="${settings.gravity}"></label><label>Amortissement additionnel<input id="physicsDamping27" type="number" min="0" max=".95" step=".01" value="${settings.damping}"></label><label>Influence 0–1<input id="physicsStrength27" type="number" min="0" max="1" step=".05" value="${settings.strength}"></label><label>Itérations par pas<input id="physicsIterations27" type="number" min="2" max="12" step="1" value="${settings.iterations}"></label></div><label class="check"><input type="checkbox" id="physicsCollisions27" ${settings.collisions?'checked':''}>Collisions locales selon les groupes du modèle</label><label class="check"><input type="checkbox" id="physicsGround27" ${settings.ground?'checked':''}>Plan de sol à Y = 0 dans le modèle</label><canvas id="physicsCanvas27" width="720" height="320" aria-label="Aperçu silencieux de la dynamique secondaire"></canvas><label>Position d’aperçu <span aria-live="off" id="physicsTime27">0.00 s</span><input id="physicsCursor27" aria-label="Position de l’aperçu en secondes" type="range" min="0" max="${owner.duration}" step=".01" value="0"></label><div class="buttons"><button id="physicsPlay27" aria-pressed="false">Lire l’aperçu silencieux</button><button id="physicsPause27">Pause</button><button id="physicsReset27">Repartir de la pose</button></div><p id="physicsLive27" aria-live="off"></p><p id="physicsMessage27" role="status">Aperçu uniquement. Enregistre les réglages pour les appliquer au morceau.</p><details><summary>Limites de cette simulation</summary><p>Pas fixe 60 Hz, 128 corps et 256 articulations par modèle. Les contacts des mèches avec les capsules, sphères et boîtes orientées suivent la longueur des capsules. Les boîtes dynamiques sont approchées par des sphères pour le sol et les autres boîtes. Les rotations utilisent les moments d’inertie principaux du corps. Les capsules combinent un cylindre et deux hémisphères. Les tissus PMX 2.1 acceptent les épingles et les ancres rigides directes. Jusqu’à 4 nappes disjointes par modèle, 192 sommets, 384 triangles et 32 corps rigides au total. Chaque nappe est limitée à 96 sommets, 192 triangles et 16 os en BDEF1, BDEF2 ou BDEF4. Si les rotations des os s’annulent, le sommet garde la pose animée. Les contacts sommet-face respectent les groupes du modèle, y compris dans les plis hors voisinage direct. Le balayage des sommets détecte les changements de côté sur les triangles et les traversées de corps rigides. Les contacts entre arêtes et avec les capsules sont limités par pas, comme les 4 096 candidats sommet-face et les 512 balayages de sommet. Les rotations rapides, plusieurs traversées par pas ou des contacts entre arêtes peuvent échapper au calcul. Les ancres par proximité, les impulsions de morphs et les interactions entre danseurs restent hors périmètre. Le modèle est simulé dans son propre repère : les déplacements de formation ne génèrent pas d’inertie.</p><p>Le rattrapage se limite à 12 pas par image. Le retard est affiché. Un retour, un saut ou un retard de plus de 1 s, plus de 128 poses en attente ou un déplacement discontinu réinitialisent la simulation. Une interruption de l’onglet met l’aperçu en pause. La reprise reste manuelle. Le déplacement du curseur ne recalcule pas l’historique physique. Les corps marqués dynamiques peuvent modifier la pose animée ; désactiver pour retrouver le VMD sans simulation.</p></details><div class="buttons"><button id="physicsSave27" class="primary">ENREGISTRER LA DYNAMIQUE</button><button id="physicsExport27">Exporter le diagnostic JSON</button><button id="physicsCancel27">Fermer sans appliquer</button></div>`);
  $('modal').classList.add('physics27-modal');
  const session=openPreview(owner,settings);
  preview=app.physicsPreview=session;
  app.stage.secondarySettings=settings;resetWorlds();
  const fields=()=>P.normalize({enabled:$('physicsEnabled27').checked,gravity:$('physicsGravity27').value,damping:$('physicsDamping27').value,strength:$('physicsStrength27').value,iterations:$('physicsIterations27').value,collisions:$('physicsCollisions27').checked,ground:$('physicsGround27').checked});
  const refresh=()=>{
   try{
    const value=fields();
    session.reset(session.time,value,'réglages modifiés');
    app.queuePhysicsRecovery(owner,value,session.time);
    $('physicsMessage27').textContent='Aperçu non appliqué. Fermer rétablit la scène. Le brouillon reste récupérable.';
   }catch(e){$('physicsMessage27').textContent=e.message;}
  };
  for(const id of ['physicsEnabled27','physicsGravity27','physicsDamping27','physicsStrength27','physicsIterations27','physicsCollisions27','physicsGround27'])$(id).onchange=refresh;
  $('physicsCursor27').oninput=()=>{
   session.setPlaying(false,'Position modifiée. La simulation repart de la pose choisie.');
   session.reset(Number($('physicsCursor27').value),session.settings,'déplacement du curseur');
  };
  $('physicsCursor27').onchange=()=>{
   try{app.queuePhysicsRecovery(owner,fields(),session.time);}
   catch(e){$('physicsMessage27').textContent=e.message;}
  };
  $('physicsPlay27').onclick=()=>{
   try{
    fields();
    if(!app.stage.available||app.sceneRestoring)throw Error('La 3D est indisponible. Tu peux conserver les réglages.');
    if(session.playing)return;
    session.setPlaying(true,'Aperçu silencieux en cours. La scène enregistrée reste inchangée.');
   }catch(e){$('physicsMessage27').textContent=e.message;}
  };
  $('physicsPause27').onclick=()=>session.setPlaying(false,'Aperçu en pause. La pose et le retard de simulation sont conservés.');
  $('physicsReset27').onclick=()=>{
   session.setPlaying(false,'Retour à la pose de départ. La simulation est en pause.');
   session.reset(0,session.settings,'retour au départ');
  };
  $('physicsSave27').onclick=()=>app.run(async()=>{
   const value=fields();
   session.setPlaying(false);
   await app.saveSecondarySettings(owner,value);
   if(preview===session)this.closeModal();
   this.toast(value.enabled?'Dynamique secondaire enregistrée. Contrôler le rendu en PV.':'Dynamique désactivée. La motion source est conservée.');
  },'Enregistrement de la dynamique…');
  // Read-only discovery: existing drafts are not applied before an explicit recovery click.
  app.getPhysicsRecovery(owner).then(recovery=>{
   if(preview!==session||app.song!==owner||!recovery)return;
   const conflict=D.conflicts(recovery,owner);$('physicsRecovery28').hidden=false;
   $('physicsRecoveryInfo28').textContent='Brouillon du '+new Date(recovery.updated).toLocaleString('fr')+' · curseur '+recovery.cursor.toFixed(2)+' s.'+(conflict.settings?' Les réglages enregistrés ont changé depuis : la reprise ne les remplace pas avant confirmation.':'')+(conflict.pack?' Le pack MMD a changé : vérifier tous les modèles dans l’aperçu.':'');
   $('physicsRecover28').onclick=()=>{
    if(preview!==session)return;const v=recovery.settings;
    for(const [id,key]of [['physicsGravity27','gravity'],['physicsDamping27','damping'],['physicsStrength27','strength'],['physicsIterations27','iterations']])$(id).value=v[key];
    for(const [id,key]of [['physicsEnabled27','enabled'],['physicsCollisions27','collisions'],['physicsGround27','ground']])$(id).checked=v[key];
    session.setPlaying(false);
    session.reset(recovery.cursor,P.normalize(v),'reprise du brouillon');
    $('physicsRecovery28').hidden=true;
    $('physicsMessage27').textContent='Brouillon repris dans l’aperçu, pas dans la scène. Enregistrer pour publier.';
   };
   $('physicsDiscard28').onclick=()=>app.run(async()=>{await app.discardPhysicsRecovery(owner);if(preview===session){$('physicsRecovery28').hidden=true;$('physicsDraftStatus28').textContent='Brouillon écarté. Scène enregistrée inchangée.';}},'Abandon du brouillon seulement…');
  }).catch(e=>{if(preview===session&&$('physicsDraftStatus28'))$('physicsDraftStatus28').textContent='Récupération indisponible : '+e.message;});
  $('physicsCancel27').onclick=()=>this.closeModal();$('physicsExport27').onclick=()=>root.PulseServices.download(new Blob([JSON.stringify({version:28,settings:fields(),reports:this.physicsReport(),limits:'PBD secondary approximation, not Bullet'},null,2)],{type:'application/json'}),'DIVA_PULSE_DYNAMIQUE_DIAGNOSTIC.json');
 };
 $('physicsOpen27').onclick=()=>app.openSecondaryPhysics();
 wrap('init',async old=>{await old();document.documentElement.dataset.v27Ready='true';document.documentElement.dataset.v28Ready='true';});
}
root.PulseV27={install};
})(globalThis);
