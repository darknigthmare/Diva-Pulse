/* V25 — opt-in audio face track, non-destructive manual editor, binary backup. */
(function(root){'use strict';const F=root.PulseFace,B=root.PulseBundle,C=root.PulseCore,S=root.PulseServices,$=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function install(app){
 const wrap=(name,fn)=>{const old=app[name].bind(app);app[name]=(...args)=>fn(old,...args);};
 const panel=document.createElement('section');panel.className='settings-card';panel.id='v25Settings';
 panel.innerHTML='<div class="eyebrow">25 / VISAGES & ARCHIVES</div><h2>LE MOUVEMENT, SANS PERDRE LA SOURCE.</h2><label class="check"><input id="autoFaceImport25" type="checkbox"> Préparer une bouche automatique à l’import des nouvelles musiques</label><p>Option volontaire : le mix entier pilote une ouverture de bouche, pas des phonèmes. Sur un instrumental, laisse cette option désactivée. Les VMD faciaux restent prioritaires.</p><div class="buttons"><button id="faceOpenSettings25">Visage du morceau sélectionné</button><button id="bundleExport25">Exporter .pulsebundle binaire</button></div><p>Le .pulsebundle évite l’encodage base64 des médias et vérifie leurs empreintes par blocs avant restauration. Maximum 1 Gio de médias ; débit et mémoire dépendent du navigateur. Ce n’est ni un chiffrement, ni une synchronisation Google Drive. Le .pulsepack historique reste disponible.</p><p id="bundleStatus25" role="status"></p>';
 $('settings').append(panel);
 $('mmdPanel').insertAdjacentHTML('beforeend','<button id="faceOpen25">VISAGE · AUDIO / CLÉS MANUELLES / VOYELLES</button><p class="muted">Personnages intégrés ou PMX/PMD avec morph de bouche. Utilise une piste de voix, le mix ou des voyelles minutées. Les VMD restent prioritaires.</p>');
 $('faceOpen25').onclick=$('faceOpenSettings25').onclick=()=>app.openFaceTrack();
 $('autoFaceImport25').onchange=()=>app.run(async()=>{const prefs={...app.settings,autoFaceImport:$('autoFaceImport25').checked};await app.store.put('settings',prefs);app.settings=prefs;app.renderSettings();},'Préférence visage…');
 wrap('renderSettings',old=>{old();$('autoFaceImport25').checked=!!app.settings.autoFaceImport;});
 app.analyzeFaceBuffer=async function(buffer,signal,voiceGuide=false){
  if(buffer.duration>600||buffer.length*Math.min(2,buffer.numberOfChannels)*4>134217728)throw Error('Analyse visage limitée à 10 minutes et 128 Mio PCM.');
  if(signal?.aborted)throw new DOMException('Analyse annulée.','AbortError');
  if(!root.Worker)throw Error('Worker indisponible : utiliser les clés manuelles.');
  const channels=Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>new Float32Array(buffer.getChannelData(i))),url=URL.createObjectURL(new Blob([F.workerSource()],{type:'text/javascript'}));
  return new Promise((resolve,reject)=>{let worker,settled=false;const finish=(error,result)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',cancel);worker?.terminate();URL.revokeObjectURL(url);error?reject(error):resolve(result);},cancel=()=>finish(new DOMException('Analyse annulée.','AbortError'));
   try{worker=new Worker(url);worker.onmessage=e=>e.data.ok?finish(null,e.data.result):finish(Error(e.data.error));worker.onerror=e=>finish(Error(e.message||'Analyse visage interrompue.'));signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)return cancel();worker.postMessage({channels,sampleRate:buffer.sampleRate,voiceGuide},channels.map(c=>c.buffer));}catch(e){finish(e);}
  });
 };
 wrap('publishMappedSong',async(old,song,buffer,asset,original,signal)=>{
  if(app.settings.autoFaceImport&&!song.scene.faceTrack){try{const a=await app.analyzeFaceBuffer(buffer,signal);song.scene={...song.scene,faceTrack:F.validate({mode:'audio',duration:song.duration,envelope:a.envelope,sourceKind:'mix',sourceHash:song.audioHash||null,sourceName:song.title})};song.faceWarning=a.silent?'Signal quasi silencieux : bouche immobile.':'Ouverture pilotée par le mix, pas par des phonèmes.';}catch(e){if(e.name==='AbortError')throw e;song.faceWarning=e.message;}}
  return old(song,buffer,asset,original,signal);
 });
 wrap('applyScene',async old=>{app.stage.faceTrack=app.song?.scene?.faceTrack?F.validate(app.song.scene.faceTrack):null;return old();});
 const resetPreview=()=>{app.actingDesk?.dispose();app.actingDesk=null;app.facePreviewTime=null;app.stage.faceTrack=app.song?.scene?.faceTrack||null;};
 wrap('openModal',(old,...args)=>{resetPreview();return old(...args);});wrap('closeModal',old=>{resetPreview();return old();});$('modal').addEventListener('close',()=>{if(!$('modal').open)resetPreview();});
 const render=app.stage.render.bind(app.stage);app.stage.render=(time,bpm,opts)=>{const out=render(Number.isFinite(app.facePreviewTime)?app.facePreviewTime:time,bpm,Number.isFinite(app.facePreviewTime)?{...opts,menu:false,preview:false}:opts);const mini=$('faceStage25');if(mini&&app.stage.available&&!app.stage.gl.isContextLost()){
  // Replace the previous frame, including translucent edges and highlights.
  const ctx=mini.getContext('2d');
  ctx.clearRect(0,0,mini.width,mini.height);
  ctx.drawImage(app.stage.canvas,0,0,mini.width,mini.height);
 }const el=$('faceLive25');if(el){const models=app.stage.director?.models||[app.stage.custom].filter(x=>x?.kind==='mmd');el.textContent=models.map((m,i)=>{const d=m.faceDiagnostic;return `Danseur ${i+1} : `+(!d?'piste désactivée':!d.selected?'hors sélection':d.missing?'morph de bouche absent':d.blocked?'VMD facial prioritaire':`${d.mouth} → ${d.open.toFixed(2)}${d.fallback?' (ouverture seule)':''}${d.actingBlocked?.length?' · priorité à la piste existante pour '+d.actingBlocked.map(root.PulseActingDesk.label).join(', '):''}${d.unmapped?.length?' · morphs absents pour '+d.unmapped.map(root.PulseActingDesk.label).join(', '):''}`);}).join(' · ');}return out;};
 app.saveFaceTrack=async function(owner,track,asset=null){if(this.song!==owner)throw Error('Le morceau sélectionné a changé.');const plan=F.validate(track),next={...owner,scene:{...owner.scene,faceTrack:plan}},rows=[['songs',next]];if(asset)rows.unshift(['assets',asset]);await this.store.atomic(rows);Object.assign(owner,next);if(this.song===owner)this.stage.faceTrack=owner.scene.faceTrack;return plan;};
 app.openFaceTrack=function(){
  if(!this.song)return;const owner=this.song;let draft=F.validate(owner.scene.faceTrack||{mode:'off',duration:owner.duration}),pendingAsset=null,lastRecoveryJSON=JSON.stringify(draft),session=Symbol('face26');app.faceSession26=session;
  const models=this.stage.director?.models||[this.stage.custom].filter(m=>m?.kind==='mmd'),names=[...new Set(models.flatMap(m=>m.pmx.morphs.filter(x=>[0,1,2].includes(x.type)).map(x=>x.name)))];
  this.openModal(`<div class="eyebrow">VISAGE / ${esc(owner.title)}</div><h2>LÈVRES &amp; EXPRESSIONS</h2><p>Le mix commande l’ouverture. Une voix isolée permet de proposer des mouvements de bouche. Les repères phonétiques donnent les sons minutés.</p><div id="faceRecovery26" hidden><strong>Brouillon récupérable</strong><p id="faceRecoveryInfo26"></p><div class="buttons"><button id="faceRecover26">Reprendre le brouillon</button><button id="faceDiscard26">Écarter ce brouillon</button></div></div><p id="faceDraftStatus26" role="status">La scène reste inchangée jusqu’à Enregistrer.</p><div class="face25-options"><label>Mode<select id="faceMode25"><option value="off">Désactivé</option><option value="audio">Enveloppe audio</option><option value="manual">Clés manuelles</option><option value="viseme">Sons minutés</option></select></label><label>Danseur<select id="faceSlot25"><option value="-1">Suivre le personnage principal</option>${[0,1,2,3].map(i=>`<option value="${i}">Danseur ${i+1}</option>`).join('')}</select></label><label>Morph de bouche<select id="faceMouth25"><option value="auto">Détection auto</option>${names.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></label><label>Expression du visage<select id="faceEmotion"><option value="">Neutre</option><option value="joy">Joie</option><option value="focus">Détermination</option><option value="gentle">Douceur</option><option value="surprise">Surprise</option><option value="sorrow">Tristesse</option><option value="anger">Colère</option></select></label><label>Gain<input id="faceGain25" type="number" min="0" max="3" step=".05"></label><label>Ouverture maximale<input id="faceMax25" type="number" min="0" max="1" step=".05"></label><label>Seuil d’énergie<input id="faceFloor25" type="number" min="0" max=".8" step=".01"></label><label>Retard (+) / avance (−), s<input id="faceOffset25" type="number" min="-30" max="30" step=".01"></label></div><label class="check"><input id="faceProtect25" type="checkbox"> Préserver les morphs déjà animés par le VMD (même à zéro)</label><label class="check"><input id="faceBlink25" type="checkbox"> Clignement des personnages intégrés et des morphs reconnus</label><div class="buttons"><button id="faceAnalyze25">Analyser le mix du morceau</button><label class="button">Charger une voix isolée<input id="faceGuide25" type="file" accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac"></label></div><p id="faceSource25"></p>
   <section id="voiceCues" hidden>
    <h3>Voix guide</h3>
    <label for="voiceStyle">Type de voix et de sons</label>
    <select id="voiceStyle" aria-describedby="voiceMethod">
     <option value="sustained">Chant · voyelles</option>
     <option value="vowels">Parole · voyelles</option>
     <option value="speech">Parole · voyelles et consonnes</option>
    </select>
    <p id="voiceMethod"></p>
    <label class="check" id="voiceFilter" hidden><input type="checkbox" id="voiceClear"> Garder les formes les plus nettes</label>
    <p id="voiceStatus" role="status"></p>
    <label id="voiceLabel">Son à essayer<select id="voiceList"></select></label>
    <div class="buttons"><button id="voiceTry" aria-pressed="false">Essayer la sélection</button><button id="voiceAccept">Ajouter la sélection</button><button id="voiceAcceptAll">Ajouter la liste</button><button id="voiceScan">Réanalyser la voix guide</button></div>
    <p>L’essai joue le son en contexte sans modifier le brouillon. Après ajout, corrige les repères dans « Voyelles minutées et consonnes » puis enregistre le visage.</p>
   </section><canvas id="faceStage25" width="640" height="280" aria-label="Aperçu du spectacle au curseur"></canvas><canvas id="faceGraph25" width="900" height="120" aria-label="Niveau de la voix guide en bleu et ouverture de la bouche en vert, dans le temps"></canvas><label>Curseur d’aperçu <input id="faceCursor25" type="range" min="0" max="${owner.duration}" step=".000001" value="0"></label><p id="facePreview25" role="status">Aperçu silencieux : le corps et le visage suivent le curseur. Fermer annule l’aperçu.</p><details><summary>Clés manuelles d’ouverture</summary><div class="buttons"><label>Ouverture 0–1<input id="faceKeyValue25" type="number" value=".5" min="0" max="1" step=".05"></label><button id="faceAddKey25">Placer une clé au curseur</button><button id="faceClearKeys25">Vider les clés du brouillon</button></div><div id="faceKeys25"></div></details><details id="visemePanel">
   <summary>Voyelles minutées et consonnes</summary>
   <p>Saisir les sons à la main ou importer des phonèmes ci-dessus. Les intervalles suivent la piste avant décalage. Laisse un espace pour fermer la bouche ou enchaîne deux voyelles pour les fondre. Le mode automatique utilise les morphs disponibles. MBP ferme les lèvres pour M, B et P. FV, L, S et CH marquent les consonnes.</p>
   <div class="face25-options">
    <label>Début (s)<input type="number" id="visemeFrom" step="any" min="0" value="0" required></label>
    <label>Fin (s)<input type="number" id="visemeTo" step="any" min="0" value=".2" required></label>
    <label>Forme<select id="visemeVowel">${F.ARTICULATIONS.map(v=>`<option>${v}</option>`).join('')}</select></label>
    <label>Intensité<input type="number" id="visemeWeight" min="0" max="1" step=".01" value="1" required></label>
   </div>
   <div class="buttons"><button id="visemeCursor">Début au curseur</button><button id="visemeAdd">Ajouter un son</button></div>
   <label>Intervalles enregistrés dans le brouillon<select id="visemeList"></select></label>
   <div class="buttons"><button id="visemeReplace">Modifier la sélection</button><button id="visemeRemove">Retirer la sélection</button></div>
   <p id="visemeStatus" role="status"></p>
  </details><p id="faceLive25" role="status"></p><label>Importer une piste visage dans le brouillon<input id="faceImport25" type="file" accept=".json,.pulseface.json"></label><p id="faceMessage25" role="status"></p><div class="buttons"><button id="faceSave25" class="primary">ENREGISTRER LE VISAGE</button><button id="faceExport25">Exporter cette piste JSON</button><button id="faceCancel25">Annuler / fermer</button></div>`);
  $('modal').classList.add('face25-modal');
  const visemeList=$('visemeList');
  let proposals=null,available=[],desk=null;
  function checkSession(signal){
   if(signal.aborted||app.song!==owner||app.faceSession26!==session||!$('modal').open||!$('faceGraph25'))
    throw new DOMException('Analyse annulée.','AbortError');
  }
  function proposalsFor(asset,result){
   return {asset,cues:result.candidates,speech:result.speech||[]};
  }
  function renderProposals(){
   const guide=draft.sourceKind==='voice-guide'&&draft.sourceAsset;
   $('voiceCues').hidden=!guide;
   if(!guide||proposals?.asset!==guide)proposals=null;
   const style=$('voiceStyle').value;
   $('voiceMethod').textContent=style==='sustained'?
    'Les résonances suggèrent cinq voyelles, dont U pour le son « ou ». Les voix aiguës et les instruments peuvent les fausser.':
    'Estimation locale sur parole isolée, réglée avec des voix anglophones. Le bruit, l’accent ou la langue peuvent changer le résultat. Aucun mot n’est transcrit.';
   const cues=proposals?(style==='sustained'?proposals.cues:
    style==='vowels'?proposals.speech.filter(c=>F.VOWELS.includes(c.vowel)):proposals.speech):[];
   const speech=style!=='sustained';
   $('voiceFilter').hidden=!speech||!proposals;
   const free=F.availableCues(draft,cues);
   available=speech&&$('voiceClear').checked?free.filter(c=>c.clear):free;
   const list=$('voiceList');
   list.replaceChildren();
   for(const c of available){
    const tag=speech&&!c.clear?'À revoir · ':'';
    list.add(new Option(`${tag}${c.from.toFixed(2)} – ${c.to.toFixed(2)} s · ${c.vowel}`));
   }
   $('voiceLabel').hidden=$('voiceTry').hidden=$('voiceAccept').hidden=$('voiceAcceptAll').hidden=!available.length;
   const visible=available.length,filtered=free.length-visible,blocked=cues.length-free.length;
   $('voiceStatus').textContent=!proposals?'Relance l’analyse pour obtenir de nouvelles propositions.':
    !cues.length?'Aucune proposition dans ce mode. Tu peux saisir les sons à la main.':
    [(visible===1?'1 proposition':visible+' propositions'),
     filtered?'Filtre actif ('+filtered+')':'',
     blocked?'Conflit ou hors morceau ('+blocked+')':''].filter(Boolean).join(' · ');
   if(visible)$('voiceAcceptAll').textContent='Ajouter la liste ('+visible+')';
  }
  function accept(all){
   try{
    const selected=all?available:[available[$('voiceList').selectedIndex]];
    if(!selected[0])return;
    draft=F.validate({...fields(),mode:'viseme',visemes:[...(draft.visemes||[]),...selected]});
    const used=new Set(selected);
    const key=$('voiceStyle').value==='sustained'?'cues':'speech';
    proposals[key]=proposals[key].filter(c=>!used.has(c));
    fill();
    selectViseme(draft.visemes.findIndex(c=>c.from===selected[0].from));
    $('visemeList').focus();
   }catch(e){$('voiceStatus').textContent=e.message;}
  }
  $('voiceClear').onchange=$('voiceStyle').onchange=()=>{desk.stop();renderProposals();};
  $('voiceList').onchange=()=>desk.stop();
  $('voiceTry').onclick=()=>{
   const candidate=available[$('voiceList').selectedIndex];
   if(candidate)desk.audition(candidate);
  };
  $('voiceAccept').onclick=()=>accept(false);
  $('voiceAcceptAll').onclick=()=>accept(true);
  $('voiceScan').onclick=()=>app.run(async()=>{
   app.analysisAbort=new AbortController();
   const signal=app.analysisAbort.signal,source=draft.sourceAsset;
   $('cancelAnalysis').hidden=false;
   const asset=pendingAsset||app.facePendingAssets?.get(source)||await app.store.get('assets',source);
   if(!asset?.blob||asset.kind!=='face-guide'||asset.id!==source)throw Error('Recharge la voix isolée pour relancer l’analyse.');
   const buffer=await app.audio.decode(asset.blob);
   const result=await app.analyzeFaceBuffer(buffer,signal,true);
   checkSession(signal);
   if(source!==draft.sourceAsset)return;
   desk.stop();proposals=proposalsFor(source,result);
   renderProposals();
  },'Analyse de la voix…');
  function renderVisemes(){
   renderProposals();
   const cues=draft.visemes||[];
   visemeList.replaceChildren();
   for(const c of cues)visemeList.add(new Option(`${c.from.toFixed(3)} – ${c.to.toFixed(3)} s · ${c.vowel} · ${Math.round(c.weight*100)} %`));
   visemeList.disabled=$('visemeRemove').disabled=$('visemeReplace').disabled=!cues.length;
   $('visemeStatus').textContent=cues.length?cues.length+' intervalle(s)':'Aucun son saisi.';
   $('visemePanel').open=draft.mode==='viseme';
   if(cues.length)selectViseme(0,false);
  }
  function selectViseme(i,seek=true){
   visemeList.selectedIndex=i;
   const c=draft.visemes[i];
   $('visemeFrom').value=c.from;
   $('visemeTo').value=c.to;
   $('visemeVowel').value=c.vowel;
   $('visemeWeight').value=c.weight;
   if(seek){
    $('faceCursor25').value=(c.from+c.to)/2+draft.offset;
    preview();
   }
  }
  visemeList.onchange=()=>selectViseme(visemeList.selectedIndex);
  $('faceMode25').addEventListener('change',()=>{
   if($('faceMode25').value==='viseme')$('visemePanel').open=true;
  });
  $('visemeCursor').onclick=()=>{
   const from=C.clamp(+$('faceCursor25').value-draft.offset,0,draft.duration);
   $('visemeFrom').value=from.toFixed(3);
   $('visemeTo').value=Math.min(from+.2,draft.duration).toFixed(3);
  };
  function editViseme(action){
   try{
    const cues=[...(draft.visemes||[])],i=visemeList.selectedIndex;
    if(action!=='add')cues.splice(i,1);
    let from;
    if(action!=='remove'){
     for(const id of ['visemeFrom','visemeTo','visemeWeight'])if(!$(id).reportValidity())return;
     from=+$('visemeFrom').value;
     cues.push({from,to:+$('visemeTo').value,vowel:$('visemeVowel').value,weight:+$('visemeWeight').value});
    }
    draft=F.validate({...fields(),mode:'viseme',visemes:cues});
    fill();
    if(cues.length)selectViseme(from===undefined?Math.min(i,cues.length-1):draft.visemes.findIndex(c=>c.from===from));
    else preview();
   }catch(e){$('visemeStatus').textContent=e.message;}
  }
  $('visemeAdd').onclick=()=>editViseme('add');
  $('visemeReplace').onclick=()=>editViseme('replace');
  $('visemeRemove').onclick=()=>editViseme('remove');
  if(draft.mouth!=='auto'&&!names.includes(draft.mouth))$('faceMouth25').insertAdjacentHTML('beforeend',`<option value="${esc(draft.mouth)}">${esc(draft.mouth)} · absent du modèle chargé</option>`);
  function fill(){renderVisemes();$('faceEmotion').value=draft.emotion||'';if(!Array.from($('faceMouth25').options).some(o=>o.value===draft.mouth))$('faceMouth25').add(new Option(draft.mouth+' · absent du modèle chargé',draft.mouth));for(const [id,key]of [['faceMode25','mode'],['faceSlot25','slot'],['faceMouth25','mouth'],['faceGain25','gain'],['faceMax25','maxOpen'],['faceFloor25','floor'],['faceOffset25','offset']])$(id).value=draft[key];$('faceProtect25').checked=draft.respectVmd;$('faceBlink25').checked=draft.blink;desk?.refresh();}
  function fields(){return {...draft,mode:$('faceMode25').value,emotion:$('faceEmotion').value||undefined,slot:Number($('faceSlot25').value),mouth:$('faceMouth25').value,gain:Number($('faceGain25').value),maxOpen:Number($('faceMax25').value),floor:Number($('faceFloor25').value),offset:Number($('faceOffset25').value),respectVmd:$('faceProtect25').checked,blink:$('faceBlink25').checked};}
  // The guide is usually shorter than the song. Show the recorded phrase
  // at full width while its cursor remains inside the recorded interval.
  const graph=document.createElement('canvas');
  let drawn=null,drawnSpan=0;
  function draw(track=draft){
   desk?.paint();
   const canvas=$('faceGraph25');
   if(!canvas)return;
   const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
   const time=+$('faceCursor25').value;
   const guide=track.sourceKind==='voice-guide'?track.envelope:null;
   const guideEnd=guide?Math.max(1,guide.duration+track.offset):0;
   const span=time<=guideEnd&&guide?Math.min(track.duration,guideEnd):track.duration;
   if(drawn!==track||drawnSpan!==span){
    graph.width=w;graph.height=h;
    const base=graph.getContext('2d');
    base.fillStyle='#0c1828';
    base.fillRect(0,0,w,h);
    if(guide){
     base.fillStyle='#275974';
     const dx=w/(guide.fps*span);
     for(let i=0;i<guide.values.length;i++){
      const left=w*track.offset/span+dx*(i-.5);
      if(left>w)break;
      if(left+dx<=0)continue;
      const size=(h-14)*guide.values[i]/255;
      base.fillRect(left,h-6-size,Math.max(1,dx-.8),size);
     }
    }
    base.strokeStyle='#72efd4';
    base.lineWidth=3;
    base.beginPath();
    for(let i=0;i<w;i++){
     const y=h-6-F.sample(track,i/(w-1)*span)*(h-12);
     if(i)base.lineTo(i,y);else base.moveTo(i,y);
    }
    base.stroke();
    if(track.mode==='viseme'){
     for(const cue of track.visemes){
      const left=(cue.from+track.offset)/span*w;
      if(left>w)break;
      base.fillStyle=F.VOWELS.includes(cue.vowel)?'#72efd4':'#c3abff';
      base.fillRect(left,0,Math.max(1,(cue.to-cue.from)/span*w-2),6);
     }
    }
    drawn=track;drawnSpan=span;
   }
   ctx.drawImage(graph,0,0);
   ctx.fillStyle='#ffd27a';
   ctx.fillRect(Math.min(w-3,time/span*w),0,3,h);
   $('faceSource25').textContent=(track.sourceName||'Aucune source analysée')+(track.envelope?` · ${track.envelope.duration.toFixed(2)} s · ${track.envelope.values.length} valeurs`:'')+' · '+(track.mode==='viseme'?'Sons minutés':track.mode==='manual'?'Clés manuelles':track.sourceKind==='voice-guide'?'Voix guide isolée':'Mix complet : approximation');
   $('facePreview25').textContent=`${Number($('faceCursor25').value).toFixed(2)} s · ouverture ${F.sample(track,+$('faceCursor25').value).toFixed(2)} avant priorité VMD. ${track.mode==='viseme'?Object.keys(F.visemeAt(track,+$('faceCursor25').value).weights).join(' + ')||'Repos':''} ${models.length?'':app.stage.custom?'Le modèle GLB ne prend pas en charge la piste visage.':'Les personnages intégrés utilisent la bouche automatique.'}`;
  }
  function preview(){try{desk?.stop();draft=F.validate(fields());const current=JSON.stringify(draft);if(current!==lastRecoveryJSON&&app.queueFaceRecovery){lastRecoveryJSON=current;app.queueFaceRecovery(owner,draft,pendingAsset,+$('faceCursor25').value);}app.facePreviewTime=+$('faceCursor25').value;app.stage.faceTrack=draft;$('faceMessage25').textContent=app.queueFaceRecovery?'Aperçu non appliqué à la scène. Le brouillon est conservé séparément ; Enregistrer pour l’appliquer.':'Brouillon NON enregistré. Les VMD faciaux sont prioritaires si la protection est cochée.';draw();}catch(e){$('faceMessage25').textContent=e.message;}}
  function keys(){const host=$('faceKeys25');host.replaceChildren();for(const [i,key]of draft.keys.entries()){const row=document.createElement('div');row.className='face25-key';const text=document.createElement('span');text.textContent=key.time.toFixed(2)+' s → '+key.open.toFixed(2);const b=document.createElement('button');b.textContent='Retirer';b.setAttribute('aria-label','Retirer la clé '+key.time.toFixed(2));b.onclick=()=>{draft.keys.splice(i,1);keys();preview();};row.append(text,b);host.append(row);}}
  async function analyze(file=null){if(app.song!==owner)throw Error('Le morceau a changé.');app.analysisAbort=new AbortController();const signal=app.analysisAbort.signal;$('cancelAnalysis').hidden=false;let buffer,asset=null,hash=owner.audioHash||null;
   if(file){if(!file.size||file.size>80*1048576)throw Error('Voix guide limitée à 80 Mio.');buffer=await app.audio.decode(file);hash=await S.fingerprint(file);asset={id:C.uid(),name:file.name,kind:'face-guide',blob:file,hash};}else{await app.prepareAudio();buffer=app.buffer;}
   const result=await app.analyzeFaceBuffer(buffer,signal,!!file);
   checkSession(signal);
   const state=fields(),mode=file&&['viseme','manual'].includes(state.mode)?state.mode:'audio';
   draft=F.validate({...state,mode,envelope:result.envelope,sourceKind:file?'voice-guide':'mix',sourceAsset:asset?.id||null,sourceHash:hash,sourceName:file?.name||owner.title});
   pendingAsset=asset;
   proposals=file?proposalsFor(asset.id,result):null;
   fill();preview();
   $('faceMessage25').textContent=result.silent?'Signal faible. Vérifie le guide avant d’enregistrer.':'Analyse prête. Vérifie le décalage et les voyelles avant d’enregistrer.';
  }
  if(app.getFaceRecovery)app.getFaceRecovery(owner).then(saved=>{if(app.faceSession26!==session||!$('faceRecovery26')||!saved||saved.discarded)return;const record=root.PulseFaceDrafts.validate(saved);if(JSON.stringify(record.track)===JSON.stringify(draft))return;$('faceRecovery26').hidden=false;$('faceRecoveryInfo26').textContent='Dernière modification : '+new Date(record.updated).toLocaleString()+(record.baseSignature!==String(C.hashText(JSON.stringify(owner.scene.faceTrack||null)))?' · La scène source a changé depuis ce brouillon. Reprise volontaire uniquement.':' · Aucun changement automatique de la scène.');$('faceRecover26').onclick=()=>{draft=F.validate(record.track);pendingAsset=app.facePendingAssets.get(draft.sourceAsset)||null;lastRecoveryJSON=JSON.stringify(draft);fill();keys();$('faceCursor25').value=Math.min(record.cursor,owner.duration);preview();$('faceRecovery26').hidden=true;$('faceDraftStatus26').textContent='Brouillon repris. Enregistrer pour l’appliquer.';};$('faceDiscard26').onclick=()=>app.run(async()=>{await app.discardFaceRecovery(owner);if(app.faceSession26===session&&$('faceRecovery26')){$('faceRecovery26').hidden=true;$('faceDraftStatus26').textContent='Brouillon écarté ; scène enregistrée conservée.';}},'Suppression du brouillon uniquement…');}).catch(e=>app.toast('Brouillon visage : '+e.message,true));
  desk=app.actingDesk=root.PulseActingDesk.install({
   app,owner,morphs:names,get:()=>draft,read:fields,select:selectViseme,
   isOpen:()=>app.song===owner&&app.faceSession26===session&&$('modal').open&&!!$('faceGraph25'),
   asset:async id=>{
    const a=pendingAsset||app.facePendingAssets?.get(id)||await app.store.get('assets',id);
    return a?.kind==='face-guide'&&a.id===id?a:null;
   },
   change:values=>{
    const index=visemeList.selectedIndex;
    draft=F.validate({...fields(),...values});fill();
    if(index>=0&&draft.visemes?.[index])selectViseme(index,false);
    preview();
   },
   seek:(time,playing)=>{
    $('faceCursor25').value=time;
    if(playing){app.facePreviewTime=time;app.stage.faceTrack=desk.shown();draw(app.stage.faceTrack);}
    else preview();
   }
  });
  fill();keys();draw();for(const id of ['faceMode25','faceSlot25','faceMouth25','faceGain25','faceMax25','faceFloor25','faceOffset25','faceProtect25','faceBlink25','faceCursor25','faceEmotion'])$(id).addEventListener('input',preview);
  $('faceAnalyze25').onclick=()=>app.run(()=>analyze(),'Analyse locale de l’ouverture…');$('faceGuide25').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)app.run(()=>analyze(f),'Analyse de la voix guide…');};
  $('faceAddKey25').onclick=()=>{try{const time=+$('faceCursor25').value,open=+$('faceKeyValue25').value,next=F.validate({...fields(),mode:'manual',keys:[...draft.keys.filter(k=>Math.abs(k.time-time)>1e-7),{time,open}]});draft=next;fill();keys();preview();}catch(e){$('faceMessage25').textContent=e.message;}};
  $('faceClearKeys25').onclick=()=>{draft.keys=[];keys();preview();};
  $('faceSave25').onclick=()=>app.run(async()=>{draft=F.validate(fields());await app.saveFaceTrack(owner,draft,pendingAsset);app.closeModal();app.renderLibrary();app.toast('Piste visage enregistrée. Notes et VMD source inchangés.');},'Sauvegarde du visage…');
  $('faceExport25').onclick=()=>{try{const p=F.validate(fields());S.download(JSON.stringify({format:'DIVA-PULSE-FACE',version:p.version,track:{...p,sourceAsset:null}},null,2),owner.title+'.pulseface.json');}catch(e){app.toast(e.message,true);}};
  $('faceImport25').onchange=e=>{
   const file=e.target.files[0];
   e.target.value='';
   if(file)app.run(async()=>{
    if(file.size>4*1048576)throw Error('Piste visage limitée à 4 Mio.');
    let raw;
    try{raw=JSON.parse(await file.text());}
    catch{throw Error('Piste visage illisible. Choisir un fichier .pulseface.json valide.');}
    const next=F.readDocument(raw,owner.duration);
    if(app.song!==owner||app.faceSession26!==session||!$('faceGraph25'))throw Error('Éditeur fermé ou morceau changé.');
    draft=next;pendingAsset=null;fill();keys();preview();
    $('faceMessage25').textContent='Piste importée dans le brouillon. Enregistrer pour l’appliquer.';
   },'Lecture de la piste visage…');
  };
  $('faceCancel25').onclick=()=>app.closeModal();
 };
 $('modal').addEventListener('close',()=>{$('modal').classList.remove('face25-modal');});
 app.exportBundle=async function(onlySong=null,{handle}={}){
  const job=this.analysisAbort=new AbortController();
  const {signal}=job,cancel=$('cancelAnalysis'),previous=cancel.textContent;
  const progress=title=>(n,total)=>{
   $('busyText').textContent=title+' · '+(n/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' Mio';
  };
  if(handle&&onlySong)throw Error('Écriture directe réservée à la bibliothèque complète.');
  cancel.hidden=false;
  cancel.textContent='Annuler la copie';
  try{
   const {data,assets}=await this.buildBackupData(onlySong,{signal});
   const blob=await B.pack(data,assets,{signal,onProgress:progress('Contrôle des médias')});
   signal.throwIfAborted();
   const name=handle?.name||(onlySong?onlySong.title:'DIVA_PULSE_BIBLIOTHEQUE_V26')+'.pulsebundle';
   if(handle){
    await B.writeFile(handle,blob,{signal,onProgress:progress('Écriture sur le disque'),
     onClosing(){cancel.hidden=true;$('busyText').textContent='Fermeture de la copie…';}});
    await this.recordFullExport(blob,{direct:true});
    cancel.textContent='Arrêter la vérification';
    if(!await this.checkBackupCopy(await handle.getFile(),job))
     throw Error('Le fichier relu est différent de l’export. Vérifie la copie et conserve les originaux.');
   }else{
    S.download(blob,name);
    if(!onlySong)await this.recordFullExport?.(blob);
   }
   this.lastBundleExport={name,bytes:blob.size,assets:assets.length,verified:!!handle};
   $('bundleStatus25').textContent=assets.length+' médias · '+(blob.size/1048576).toFixed(2)+' Mio · '+
    (handle?'fichier relu et vérifié.':'téléchargement demandé. Vérifie la copie reçue.');
   return blob;
  }finally{cancel.hidden=true;cancel.textContent=previous;}
 };
 $('bundleExport25').onclick=()=>app.run(()=>app.exportBundle(),'Sauvegarde binaire sans base64…');
 wrap('restoreBackup',async(old,file)=>{if(!/\.pulsebundle$/i.test(file.name))return old(file);app.analysisAbort=new AbortController();$('cancelAnalysis').hidden=false;const parsed=await B.unpack(file,{signal:app.analysisAbort.signal,onProgress:(n,total)=>{$('busyText').textContent=`Vérification avant restauration : ${(n/1048576).toFixed(1)} / ${(total/1048576).toFixed(1)} Mio`;}});app.lastBundleRead={assets:parsed.blobs.size,bytes:parsed.totalBytes};return app.reviewBackup(parsed.raw,parsed.blobs);});
 $('restoreLibrary').textContent='Importer .pulsepack / .pulsebundle';
 wrap('init',async old=>{await old();app.renderSettings();document.documentElement.dataset.v25Ready='true';});
}
root.PulseV25={install};
})(globalThis);
