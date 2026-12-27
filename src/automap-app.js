/* AutoMap V6: import -> exact local charts -> missing generated difficulties.
 * Writes use one transaction; failed/cancelled work never overwrites a chart. */
(function(root){
'use strict';
const C=PulseCore,S=PulseServices,Import=root.PulseImportAudio,$=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const abortError=()=>Object.assign(Error('Import / analyse annulé. Aucune nouvelle partition ajoutée.'),{name:'AbortError'});
const check=signal=>{if(signal?.aborted)throw abortError();};
const yieldTask=()=>new Promise(r=>setTimeout(r,0));
const devices=root.PulsePatterns.profiles;
function deviceSelect(id){
 const field='<select id="'+id+'">'+Object.entries(devices)
   .map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')+'</select>';
 return '<label>Commandes de jeu'+field+'</label>';
}
function controlInfo(host,report,charts,listen){
 const data=report?.playability,device=report?.device;
 if(!Array.isArray(data)||!Object.hasOwn(devices,device))return;
 const section=document.createElement('details'),title=document.createElement('summary');
 section.id='mapPlayability';
 title.textContent='Gestes et lecture · '+devices[device];
 section.append(title);
 const table=document.createElement('table');
 table.innerHTML='<thead><tr><th>Niveau</th><th>Touches</th><th>Alertes</th><th>Écoute</th></tr></thead><tbody></tbody>';
 section.append(table);
 for(const chart of charts.slice(0,5)){
  const row=data.find(r=>r?.difficulty===chart.difficulty);
  if(!row)continue;
  const conflicts=device==='thumbs'?row.thumb+row.travel:device==='pad'?row.pad:row.keyboard;
  const level=table.tBodies[0].insertRow();
  const label=document.createElement('th');
  label.scope='row';label.textContent=row.difficulty;level.append(label);
  level.insertCell().textContent=row.peak;
  const risks=level.insertCell();
  risks.textContent=conflicts+row.rapid+row.crossings+row.obscured+row.shortRead+row.overlaps;
  risks.className=risks.textContent==='0'?'clear':'warning';
  const peak=document.createElement('button');
  peak.className='map-listen-peak';
  peak.setAttribute('aria-label','Écouter le passage le plus dense en '+row.difficulty);
  peak.disabled=!chart.notes.length;
  peak.onclick=()=>{
   let maximum=0,from=0;
   for(let i=0,first=0;i<chart.notes.length;i++){
    while(chart.notes[i].time-chart.notes[first].time>8)first++;
    if(i+1-first>maximum){
     maximum=i+1-first;
     from=Math.max(0,chart.notes[first].time+chart.offset-1);
    }
   }
   $('mapListenFrom').value=+from.toFixed(3);
   listen(chart,from);
  };
  level.insertCell().append(peak);
 }
 const note=document.createElement('p');
 note.textContent='Les touches indiquent le maximum à tenir ensemble. Les alertes signalent des gestes difficiles ou des symboles trop proches. Écoute les huit secondes les plus denses avec un peu de marge.';
 const stop=document.createElement('button');
 stop.textContent='Arrêter l’écoute';
 stop.onclick=()=>$('mapStop').click();
 section.append(note,stop);
 host.before(section);
}
function install(app){
 const wrap=(name,fn)=>{const old=app[name].bind(app);app[name]=(...args)=>fn(old,...args);};
 const bind=(id,fn,event='click')=>$(id)?.addEventListener(event,e=>{try{Promise.resolve(fn(e)).catch(err=>app.toast(err.message,true));}catch(err){app.toast(err.message,true);}});
 // Fallback preserves exact file identity even when SubtleCrypto is absent.
 S.fingerprint=async function(file){const bytes=await file.arrayBuffer();if(root.crypto?.subtle){const digest=await root.crypto.subtle.digest('SHA-256',bytes);return 'sha256:'+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}return new Promise((res,rej)=>{let worker,url,timer;const done=(err,value)=>{worker?.terminate();if(url)URL.revokeObjectURL(url);clearTimeout(timer);err?rej(err):res('sha256:'+value);};try{url=URL.createObjectURL(new Blob([`onmessage=e=>{try{postMessage({hash:(${C.sha256Hex.toString()})(e.data)});}catch(e){postMessage({error:e.message});}}`],{type:'application/javascript'}));worker=new Worker(url);worker.onmessage=e=>done(e.data.error?Error(e.data.error):null,e.data.hash);worker.onerror=e=>done(Error('Calcul SHA-256 impossible : '+e.message));timer=setTimeout(()=>done(Error('Calcul de l’empreinte trop long.')),30000);worker.postMessage(bytes,[bytes]);}catch(e){done(e);}});};
 S.wave=function(buffer,bins=1600){const channels=Array.from({length:Math.min(buffer.numberOfChannels,2)},(_,i)=>buffer.getChannelData(i)),span=Math.max(1,Math.floor(buffer.length/bins)),out=[];for(let b=0;b<bins;b++){let peak=0;for(let i=b*span;i<Math.min(buffer.length,(b+1)*span);i+=4)for(const ch of channels)peak=Math.max(peak,Math.abs(ch[i]));out.push(peak);}return out;};
 const defaults={autoMapImport:true,autoMapCatalog:true,autoMapDensity:1,autoMapFocus:'balanced',autoMapDevice:'original',autoMapQuantize:true};
 $('addAudio').parentElement.insertAdjacentHTML('afterend','<div class="automap-importbar"><label class="check automap-toggle"><input id="autoMapQuick" type="checkbox" checked> 5 difficultés automatiques</label><span>Dépose tes audios ou utilise ＋</span></div>');
 $('generateButton').textContent='Générer / compléter les niveaux';
 $('playModes').insertAdjacentHTML('afterend','<div id="autoMapSummary" class="automap-summary" hidden></div><button id="autoMapReport" class="subtle" hidden>Voir le contrôle du mapping</button>');
 $('settings').insertAdjacentHTML('beforeend',`<section class="settings-card automap-settings"><div class="eyebrow">06 / AUTOMAP IMPORT</div><h2>TA MUSIQUE. CINQ NIVEAUX.</h2><label class="check"><input id="autoMapImport" type="checkbox" checked> Générer les difficultés manquantes après import audio</label><label class="check"><input id="autoMapCatalog" type="checkbox" checked> Réutiliser d’abord les partitions du catalogue pour le même fichier audio</label><div class="two-col"><label>Profil musical<select id="autoMapFocus"><option value="balanced">Équilibré · attaques du mix</option><option value="percussive">Accents graves et percussifs</option><option value="bright">Accents médiums et aigus</option></select></label>${deviceSelect('autoMapDevice')}<label>Densité souhaitée <output id="autoMapDensityValue">1×</output><input id="autoMapDensity" type="range" min=".5" max="1.5" step=".1" value="1"></label></div><label class="check"><input id="autoMapQuantize" type="checkbox" checked> Rapprocher d’une grille fiable les attaques à moins de 25 ms</label><p>Activé par défaut : importer un audio prépare EASY, NORMAL, HARD, EXTREME et EX EXTREME. Une partition déjà présente n’est jamais remplacée. Les difficultés générées partagent les mêmes repères ; les niveaux source restent indépendants.</p><p class="muted">Les profils décrivent des bandes de fréquences, pas une séparation voix/instruments. Une analyse incertaine conserve les attaques sans imposer une grille. La correction musicale absolue sur toute chanson n’est pas garantie.</p><div class="buttons"><button id="autoMapFillLibrary">Compléter les morceaux sans niveaux</button><button id="autoMapImportLog">Rapport du dernier import</button></div></section>`);
 $('busyText').insertAdjacentHTML('afterend','<progress id="mappingProgress" max="1" value="0" hidden aria-label="Progression de l’import musical"></progress>');
 const audioInput=$('audioInput');audioInput.multiple=true;
 audioInput.addEventListener('change',e=>{e.stopImmediatePropagation();const files=Array.from(e.target.files||[]);e.target.value='';if(files.length)Import.queue(app,files).catch(e=>app.toast(e.message,true));},true);

 const isAudio=f=>(f.type||'').startsWith('audio/')||/\.(wav|mp3|ogg|oga|m4a|aac|flac|aiff|opus)$/i.test(f.name||'');
 document.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();});
 document.addEventListener('drop',e=>{if(!e.dataTransfer?.files.length)return;const fs=Array.from(e.dataTransfer.files).filter(isAudio);if(!fs.length)return;e.preventDefault();if(app.busy)return app.toast('Un import est déjà en cours.',true);if(app.view!=='library'||$('modal').open)return app.toast('Revenir à la bibliothèque avant de déposer des musiques.');Import.queue(app,fs).catch(e=>app.toast(e.message,true));});
 wrap('applySettings',old=>{for(const [key,v] of Object.entries(defaults))app.settings[key]??=v;app.settings.autoMapDensity=C.clamp(C.finite(app.settings.autoMapDensity,1),.5,1.5);if(!['balanced','percussive','bright'].includes(app.settings.autoMapFocus))app.settings.autoMapFocus='balanced';if(!Object.hasOwn(devices,app.settings.autoMapDevice))app.settings.autoMapDevice='original';old();});
 wrap('renderSettings',old=>{old();for(const key of Object.keys(defaults)){const el=$(key);if(el.type==='checkbox')el.checked=!!app.settings[key];else el.value=app.settings[key];}$('autoMapQuick').checked=!!app.settings.autoMapImport;$('autoMapDensityValue').textContent=app.settings.autoMapDensity+'×';});
 for(const key of [...Object.keys(defaults),'autoMapQuick'])bind(key,async()=>{const field=key==='autoMapQuick'?'autoMapImport':key,el=$(key),v=el.type==='checkbox'?el.checked:el.type==='range'?+el.value:el.value,next={...app.settings,[field]:v};try{await app.store.put('settings',next);app.settings=next;}finally{app.renderSettings();}},'change');
 wrap('init',async old=>{await old();app.renderSettings();app.renderLibrary();document.documentElement.dataset.v6Ready='true';});
 app.mappingOptions=function(extra={}){return C.mappingOptions({seed:1,density:this.settings.autoMapDensity||1,focus:this.settings.autoMapFocus||'balanced',device:this.settings.autoMapDevice||'original',quantize:this.settings.autoMapQuantize!==false,...extra});};
 app.mappingProgress=function(value,text){$('mappingProgress').hidden=false;$('mappingProgress').value=value;$('busyText').textContent=text;};
 wrap('run',async(old,...args)=>{try{return await old(...args);}finally{if(!app.busy)$('mappingProgress').hidden=true;}});
 // Resample channels separately with the browser's offline audio resampler.
 // No L+R summation, which would cancel opposite-phase music. 2 input channels
 // are analyzed; exotic multichannel files remain playable but get a warning.
 app.audio.analyze=async function(buffer,{signal,onProgress=()=>{}}={}){
  check(signal);onProgress(.01,'Préparation des canaux audio');
  const rate=22050,count=Math.min(2,buffer.numberOfChannels),length=Math.ceil(buffer.duration*rate),channels=[];
  if(!count||length>rate*600.01)throw Error('Analyse limitée à 10 minutes et aux deux premiers canaux.');
  const Offline=root.OfflineAudioContext||root.webkitOfflineAudioContext;
  if(!Offline)throw Error('Rééchantillonnage audio indisponible : utiliser un navigateur avec Web Audio.');
  for(let i=0;i<count;i++){
    check(signal);
    const offline=new Offline(1,length,rate),input=offline.createBuffer(1,buffer.length,buffer.sampleRate);input.copyToChannel(buffer.getChannelData(i),0);
    const source=offline.createBufferSource();source.buffer=input;source.connect(offline.destination);source.start();
    const rendered=await Import.task(offline.startRendering(),signal);check(signal);channels.push(rendered.getChannelData(0).slice());onProgress(.03+.05*(i+1)/count,'Préparation des canaux audio');await yieldTask();
  }
  return new Promise((resolve,reject)=>{
    let worker,url,timer,settled=false;
    const finish=(error,result)=>{if(settled)return;settled=true;worker?.terminate();clearTimeout(timer);if(url)URL.revokeObjectURL(url);signal?.removeEventListener('abort',abort);if(error)reject(error);else resolve(result);};
    const abort=()=>finish(abortError());
    try{check(signal);url=URL.createObjectURL(new Blob([`onmessage=e=>{try{const result=(${C.analyzeMusicPCM.toString()})(e.data.channels,e.data.rate,(progress,stage)=>postMessage({progress,stage}));postMessage({result});}catch(error){postMessage({error:error.message});}}`],{type:'application/javascript'}));worker=new Worker(url);timer=setTimeout(()=>finish(Error('Analyse trop longue : aucun niveau partiel enregistré. Essayer un fichier plus court.')),180000);
      worker.onmessage=e=>{if('progress'in e.data){onProgress(.08+e.data.progress*.9,e.data.stage);return;}if(e.data.error)return finish(Error(e.data.error));const a=e.data.result;if(buffer.numberOfChannels>2)a.warnings.push('Audio multicanal : analyse limitée aux deux premiers canaux, lecture originale conservée.');onProgress(1,'Contrôle des difficultés');finish(null,a);};
      worker.onerror=e=>finish(Error('Analyse locale impossible : '+e.message));signal?.addEventListener('abort',abort,{once:true});check(signal);worker.postMessage({channels,rate},channels.map(a=>a.buffer));
    }catch(e){finish(e);}
  });
 };
 app.prepareMapping=async function(song,buffer,opts={},signal){
   check(signal);const analysis=song.analysis?.version===6&&!opts.reanalyze?song.analysis:await this.audio.analyze(buffer,{signal,onProgress:(p,text)=>this.mappingProgress(p,text)});check(signal);
   this.mappingProgress(.96,'Construction des cinq difficultés et contrôle de jouabilité…');await yieldTask();check(signal);
   const family=await Import.family(analysis,{...this.mappingOptions(opts),title:song.title},signal);check(signal);return family;
 };
 app.publishMappedSong=async function(song,buffer,asset,original,signal){
   this.mappingProgress(1,'Enregistrement de l’audio et des niveaux…');check(signal);
   const rows=[['songs',song]];if(asset)rows.unshift(['assets',asset]);
   // Once the atomic commit begins it cannot truthfully be cancelled.
   $('cancelAnalysis').disabled=true;try{await this.store.atomic(rows);}finally{$('cancelAnalysis').disabled=false;}
   // Publish only after IDB commit; failed writes do not mutate in-memory songs.
   if(original)Object.assign(original,song);else this.songs.push(song);
   this.buffers.set(song.id,buffer);await this.selectSong(song.id);this.buffer=buffer;this.bufferId=song.id;
   this.trimAudioBuffers();this.renderLibrary();
 };
 app.trimAudioBuffers=function(){let total=0;const budget=160*1048576,keep=new Set([this.song?.id]);for(const [id,b] of [...this.buffers].reverse()){const bytes=(b.length||0)*(b.numberOfChannels||1)*4;if(!keep.has(id)&&total+bytes>budget)this.buffers.delete(id);else total+=bytes;}};
 app.importAudio=async function(file,options={}){
   if(!file||file.size>100*1048576||file.size===0)throw Error('Audio vide ou supérieur à 100 Mo.');
   if(!options.signal)this.analysisAbort=new AbortController();const signal=options.signal||this.analysisAbort.signal;$('cancelAnalysis').hidden=false;check(signal);
   this.stopMappingPreview();this.stopPreview();this.mappingProgress(0,'Identification du fichier audio…');
   const hash=await Import.task(S.fingerprint(file),signal);check(signal);let original=options.targetSongId?this.songs.find(s=>s.id===options.targetSongId):this.songs.find(s=>s.audioHash===hash);
   // Library restoration can intentionally create two songs sharing one audio.
   // Completion must address the requested copy, not whichever hash matches first.
   if(options.targetSongId&&!original)throw Error('Le morceau à compléter n’existe plus.');
   if(options.targetSongId&&original.audioHash!==hash){const stored=await this.store.get('assets',original.audioAsset);if(!stored?.blob||await S.fingerprint(stored.blob)!==hash)throw Error('Le fichier ne correspond pas au morceau à compléter. Aucune source modifiée.');check(signal);}
   if(!original)for(const old of this.songs.filter(s=>s.audioHash?.startsWith('fnv32:'))){check(signal);const asset=await this.store.get('assets',old.audioAsset);if(asset?.blob?.size===file.size&&await S.fingerprint(asset.blob)===hash){original=old;break;}}
   if(original&&!C.missingDifficulties(original).length){if(original.audioHash!==hash){const next={...original,audioHash:hash};await this.store.put('songs',next);Object.assign(original,next);}await this.selectSong(original.id);const result={name:file.name,status:'reused',songId:original.id,generated:0,existing:original.charts.length,message:'Audio déjà connu : tous ses niveaux sont conservés.'};if(!options.quiet)this.toast(result.message);return result;}
   this.mappingProgress(.02,'Décodage du fichier audio…');const buffer=original&&this.buffers.get(original.id)||await Import.task(this.audio.decode(file),signal);check(signal);
   const title=String(file.name||'Musique').replace(/\.[^.]+$/,'').replace(/_+/g,' ').replace(/\s+/g,' ').trim().slice(0,180),id=original?.id||C.uid(),assetId=original?.audioAsset||C.uid();
   let song=original?structuredClone(original):{id,title,artist:'Audio personnel',duration:buffer.duration,bpm:120,charts:[],scene:this.cleanSceneV3({}),audioHash:hash,audioAsset:assetId,waveform:S.wave(buffer),accent:'#70f0dc',lyrics:[],favorite:false};
   song.audioHash=hash;
   this.mappingProgress(.04,'Vérification des correspondances du catalogue…');
   await yieldTask();check(signal);
   let attached=0;if(this.settings.autoMapCatalog!==false){const found=C.exactCatalogCharts(song,this.catalogState.entries);song=found.song;attached=found.added;}
   const auto=options.auto??this.settings.autoMapImport;const missing=C.missingDifficulties(song);let generated=0,family=null,failure=null;
   if(auto&&missing.length){try{family=await this.prepareMapping(song,buffer,options.mapping||{},signal);const charts=family.charts.filter(c=>missing.includes(c.difficulty));if(song.charts.length+charts.length>50)throw Error('Limite de 50 partitions atteinte : aucun remplacement automatique.');song.charts.push(...charts);generated=charts.length;song.analysis=family.analysis;song.bpm=family.charts[0].bpm;song.mappingReport={...family.report,created:new Date().toISOString(),familyId:family.familyId,generatedDifficulties:charts.map(c=>c.difficulty),sourceLevels:song.charts.filter(c=>!charts.includes(c)).length};}
     catch(e){if(signal?.aborted||e.name==='AbortError')throw abortError();failure=e.message;}
   }
   if(this.settings.autoShowImport!==false&&!song.analysis){try{song.analysis=await this.audio.analyze(buffer,{signal,onProgress:(v,text)=>this.mappingProgress(v,'Spectacle : '+text)});}catch(e){if(signal?.aborted||e.name==='AbortError')throw abortError();song.showAnalysisWarning=e.message;}}
   check(signal);song.importState={version:6,at:new Date().toISOString(),status:failure?'needs-review':generated?'ready':C.missingDifficulties(song).length?'manual':'ready',message:failure||'',generated,attached};
   const asset=original?null:{id:assetId,blob:file,name:file.name,kind:'audio',hash};
   this.mappingProgress(.98,'Vérification des sources audio…');check(signal);
   await this.publishMappedSong(song,buffer,asset,original,signal);
   const result={name:file.name,status:failure?'needs-review':generated?'generated':attached?'catalogue':'manual',songId:song.id,generated,existing:song.charts.length-generated,catalogue:attached,message:failure?`Audio conservé, mapping à compléter : ${failure}`:generated?`${generated} difficultés créées ; ${attached} niveau(x) source réutilisé(s).`:attached?`${attached} niveau(x) source associé(s) sans retouche.`:'Audio conservé. Studio et import de partitions disponibles.'};
   if(!options.quiet)this.toast(result.message,!!failure,12000);return result;
 };
 app.importAudioBatch=async function(files){
   if(!files.length||files.length>12)throw Error('Choisir de 1 à 12 musiques à la fois.');
   if(files.reduce((n,f)=>n+f.size,0)>400*1048576)throw Error('Un lot est limité à 400 Mo.');
   this.analysisAbort=new AbortController();const signal=this.analysisAbort.signal;this.importLog=[];this.closeModal();
   for(let i=0;i<files.length;i++){if(signal.aborted)break;$('busyTitle').textContent=`IMPORT ${i+1} / ${files.length} · ${files[i].name}`;
     try{this.importLog.push(await this.importAudio(files[i],{signal,quiet:true}));}
     catch(e){this.importLog.push({name:files[i].name,status:signal.aborted?'cancelled':'error',generated:0,message:e.message});if(signal.aborted)break;}
   }
   const remaining=files.slice(this.importLog.length);for(const f of remaining)this.importLog.push({name:f.name,status:'skipped',generated:0,message:'Non traité après annulation.'});
   this.showImportLog();return this.importLog;
 };
 app.showImportLog=function(){
   const log=this.importLog||[];this.openModal(`<div class="eyebrow">IMPORT / AUTOMAP V6</div><h2>${log.length?'BILAN DE L’IMPORT.':'AUCUN IMPORT DANS CETTE SESSION.'}</h2><div id="autoImportResults" class="import-results"></div><p>Les fichiers réussis avant une annulation restent disponibles. Un fichier en échec n’efface aucun niveau. Les partitions générées sont des propositions contrôlées, pas des partitions officielles.</p><div class="buttons"><button id="importLogClose" class="primary">RETOUR AUX MORCEAUX</button><button id="importLogExport">Exporter le rapport</button></div>`);
   for(const r of log){const row=document.createElement('article');row.className='import-result';row.innerHTML=`<div><strong>${esc(r.name)}</strong><small>${esc(r.message)}</small></div><span class="tag">${esc(({generated:'NIVEAUX PRÊTS',catalogue:'SOURCE ASSOCIÉE',reused:'DÉJÀ PRÉSENT',manual:'MODE MANUEL','needs-review':'À COMPLÉTER',error:'ÉCHEC',cancelled:'ANNULÉ',skipped:'NON TRAITÉ'})[r.status]||r.status)}</span>${r.songId?'<button>OUVRIR</button>':''}`;if(r.songId)row.querySelector('button').onclick=()=>this.run(async()=>{this.closeModal();await this.selectSong(r.songId);await this.showView('library');},'Ouverture du morceau…');$('autoImportResults').append(row);}
   $('importLogClose').onclick=()=>{this.closeModal();this.showView('library');};$('importLogExport').onclick=()=>S.download(JSON.stringify({version:6,entries:log},null,2),'DIVA_PULSE_IMPORT_AUTOMAP_V6.json');
 };
 bind('autoMapImportLog',()=>app.showImportLog());
 bind('autoMapFillLibrary',()=>{const songs=app.songs.filter(s=>!s.builtin&&C.missingDifficulties(s).length);app.openModal(`<div class="eyebrow">BIBLIOTHÈQUE EXISTANTE</div><h2>COMPLÉTER ${songs.length} MORCEAU(X)</h2><p>Seules les difficultés absentes sont ajoutées. Les niveaux manuels, importés ou générés restent inchangés. Aucun média n’est téléchargé.</p><button id="fillLibraryConfirm" class="primary" ${songs.length?'':'disabled'}>COMPLÉTER LES NIVEAUX MANQUANTS</button>`);$('fillLibraryConfirm').onclick=()=>app.run(async()=>{app.closeModal();app.analysisAbort=new AbortController();const signal=app.analysisAbort.signal;app.importLog=[];for(const song of songs){if(signal.aborted)break;try{const asset=await app.store.get('assets',song.audioAsset);if(!asset?.blob)throw Error('Audio manquant : réimporter le fichier original.');const file=new File([asset.blob],asset.name||song.title,{type:asset.blob.type});app.importLog.push(await app.importAudio(file,{auto:true,signal,quiet:true,targetSongId:song.id}));}catch(e){app.importLog.push({name:song.title,status:signal.aborted?'cancelled':'error',message:e.message});}}for(const song of songs.slice(app.importLog.length))app.importLog.push({name:song.title,status:'skipped',generated:0,message:'Non traité après annulation.'});app.showImportLog();},'Complétion des niveaux manquants…');});
 wrap('selectSong',async(old,id)=>{app.stopMappingPreview();await old(id);app.trimAudioBuffers();});
 wrap('showView',async(old,view)=>{app.stopMappingPreview();await old(view);});
 wrap('closeModal',old=>{app.stopMappingPreview();old();});
 wrap('renderLibrary',old=>{old();if(!app.song)return;const q=app.chart?.source==='generated'?app.chart?.generator?.quality:null,missing=C.missingDifficulties(app.song);$('autoMapSummary').hidden=!q&&!app.song.importState;
   $('autoMapSummary').textContent=q?`AUTOMAP · ${q.stars}★ estimées · ${q.nps} notes/s · ${q.peakNps} au pic · ${missing.length?missing.length+' difficulté(s) absente(s)':'5 difficultés disponibles'}`:app.song.importState?.message||(!missing.length?'5 difficultés disponibles':'Niveaux à compléter');
   $('autoMapReport').hidden=!app.song.mappingReport&&!q;$('autoMapReport').textContent=q?'Voir le contrôle du mapping':'Voir la famille générée (hors variante)';if(app.chart?.source?.startsWith('manual')&&app.chart?.generator?.version===6)$('autoMapSummary').textContent='Variante manuelle : le contrôle AutoMap d’origine ne valide pas les modifications.';
   const name=chart=>{
    const value=chart?.source==='generated'&&chart.generator?.options?.device;
    return value!=='original'&&Object.hasOwn(devices,value)?devices[value]:'';
   };
   if(app.chart?.source==='generated'&&app.chart?.generator?.version===6){
    $('songSource').textContent='AUTOMAP V6 / '+(name(app.chart)||'FAMILLE COHÉRENTE');
   }
   for(const option of $('chartVariant').options){
    const variant=app.song.charts.find(chart=>chart.id===option.value);
    const label=name(variant);
    if(label)option.textContent=label+' · '+variant.notes.length+' notes · '+variant.title;
   }
 });
 bind('autoMapReport',()=>app.showMappingReport());
 app.showMappingReport=function(){const familyId=this.chart?.generator?.familyId||this.song.mappingReport?.familyId,levels=new Map();for(const c of this.song.charts)if(c.source==='generated'&&c.generator?.familyId===familyId)levels.set(c.difficulty,c);if(this.chart?.source==='generated'&&this.chart?.generator?.familyId===familyId)levels.set(this.chart.difficulty,this.chart);const charts=[...levels.values()].sort((a,b)=>C.DIFFICULTIES.indexOf(a.difficulty)-C.DIFFICULTIES.indexOf(b.difficulty));if(!charts.length)return this.toast('La famille générée d’origine n’est plus présente. Contrôler la variante dans le studio.');const report=this.song.mappingReport?.familyId===familyId?this.song.mappingReport:{rows:charts.map(c=>c.generator.quality),warnings:[...new Set(charts.flatMap(c=>c.generator.quality?.warnings||[]))],ok:charts.every(c=>c.generator.quality?.ok)};const device=charts[0]?.generator?.options?.device;
   const details=device&&device!=='original'&&Object.hasOwn(devices,device)?
      {...report,device,playability:charts.map(c=>{
        const {hints,...reach}=root.PulsePatterns.audit(c.notes);
        return {difficulty:c.difficulty,...reach};
      })}:report;
   this.renderFamilyReport({owner:this.song.id,charts,report:details,analysis:this.song.analysis},false);
 };
 // Manual regeneration retains the preview/commit contract; auto import skips
 // this extra confirmation because the default import option explicitly asks
 // for playable levels. No existing partition is overwritten in either path.
 app.generateDialog=function(){
   this.stopMappingPreview();this.pendingGeneration=null;
   this.openModal(`<div class="eyebrow">AUTOMAP / FAMILLE DE DIFFICULTÉS</div><h2>UN MORCEAU. UNE PROGRESSION.</h2><p>La même analyse sert aux cinq niveaux. Les repères, silences et motifs communs restent cohérents. Les notes deviennent plus riches, pas simplement plus rapides.</p><div class="two-col"><label>BPM imposé (facultatif)<input id="genBpm" type="number" min="40" max="300" placeholder="Détection automatique"></label><label>Graine reproductible<input id="genSeed" type="number" value="1"></label><label>Densité<input id="genDensity" type="range" min=".5" max="1.5" step=".1" value="${this.settings.autoMapDensity||1}"></label><label>Disposition<select id="genStyle"><option value="ribbon">Ruban alterné</option><option value="arc">Arcs lisibles</option><option value="orbit">Orbite</option></select></label>${deviceSelect('genDevice')}<label>Profil<select id="genFocus"><option value="balanced">Équilibré</option><option value="percussive">Accents percussifs</option><option value="bright">Médiums / aigus</option></select></label></div><label class="check"><input id="genAll" type="checkbox" checked> Préparer les cinq difficultés</label><label class="check"><input id="genMissing" type="checkbox" ${C.missingDifficulties(this.song).length?'checked':''}> Ajouter uniquement les difficultés absentes</label><label class="check"><input id="genQuantize" type="checkbox" ${this.settings.autoMapQuantize?'checked':''}> Quantifier seulement près d’une grille fiable (±25 ms)</label><div class="buttons"><label class="check"><input id="genHolds" type="checkbox" checked> HOLD</label><label class="check"><input id="genSlides" type="checkbox" checked> Slides</label><label class="check"><input id="genChords" type="checkbox" checked> Accords</label></div><label class="check"><input id="genReanalyze" type="checkbox"> Refaire l’analyse audio</label><p>Les partitions déjà présentes ne sont jamais écrasées. Un aperçu permet d’écouter les nouvelles frappes avant l’ajout.</p><button id="genStart" class="primary">PRÉPARER LES NIVEAUX</button>`);
   $('genFocus').value=this.settings.autoMapFocus||'balanced';
   $('genDevice').value=this.settings.autoMapDevice||'original';
   $('genStart').onclick=()=>{let opts;try{opts=this.mappingOptions({bpm:$('genBpm').value||undefined,seed:+$('genSeed').value,density:+$('genDensity').value,style:$('genStyle').value,focus:$('genFocus').value,device:$('genDevice').value,all:$('genAll').checked,missing:$('genMissing').checked,quantize:$('genQuantize').checked,holds:$('genHolds').checked,slides:$('genSlides').checked,chords:$('genChords').checked,reanalyze:$('genReanalyze').checked,preview:true});}catch(e){return this.toast(e.message,true);}this.closeModal();this.run(()=>this.generate(opts),'Préparation des mappings…');};
 };
 app.generate=async function(opts={}){const owner=this.song.id;if(opts.missing&&!C.missingDifficulties(this.song).length)throw Error('Les cinq difficultés existent déjà. Décocher « uniquement absentes » pour créer des variantes.');await this.prepareAudio();this.analysisAbort=new AbortController();$('cancelAnalysis').hidden=false;const family=await this.prepareMapping(this.song,this.buffer,opts,this.analysisAbort.signal);if(this.song.id!==owner)throw Error('Le morceau a changé pendant la préparation.');let charts=opts.all===false?family.charts.filter(c=>c.difficulty===this.difficulty):family.charts;if(opts.missing)charts=charts.filter(c=>C.missingDifficulties(this.song).includes(c.difficulty));if(!charts.length)throw Error('Aucune difficulté absente à ajouter.');if(this.song.charts.length+charts.length>50)throw Error('Maximum 50 partitions par morceau.');const pending={owner,charts,analysis:family.analysis,report:family.report,familyId:family.familyId,missing:!!opts.missing};if(opts.preview){this.pendingGeneration=pending;this.generationPreview();return pending;}await this.commitGeneration(pending);return pending;};
 app.commitGeneration=async function(p=this.pendingGeneration){if(!p||p.owner!==this.song.id)throw Error('Le morceau sélectionné a changé. Relancer la prévisualisation.');const charts=p.missing?p.charts.filter(c=>C.missingDifficulties(this.song).includes(c.difficulty)):p.charts;if(!charts.length)throw Error('Ces difficultés ont déjà été ajoutées.');if(this.song.charts.length+charts.length>50)throw Error('Maximum 50 partitions par morceau.');const target=this.song,updated={...target,charts:[...target.charts,...charts],analysis:p.analysis,bpm:charts[0].bpm,mappingReport:{...p.report,created:new Date().toISOString(),familyId:p.familyId,generatedDifficulties:charts.map(c=>c.difficulty)},importState:{version:6,status:'ready',message:'',generated:charts.length}};await this.store.put('songs',updated);Object.assign(target,updated);if(target!==this.song||p.owner!==this.song.id)return;const c=charts.find(c=>c.difficulty===this.difficulty)||charts[0];this.difficulty=c.difficulty;this.selectedChartId=c.id;this.pendingGeneration=null;this.closeModal();this.renderLibrary();this.toast(`${charts.length} niveau(x) ajouté(s). Les sources restent inchangées.`);};
 app.generationPreview=function(){if(this.pendingGeneration)this.renderFamilyReport(this.pendingGeneration,true);};
 app.renderFamilyReport=function(p,pending){
   if(!p.analysis)return this.toast('Aucun rapport audio pour ce morceau.');const a=p.analysis,rows=p.report?.rows||p.charts.map(c=>c.generator.quality),warnings=p.report?.warnings||[];
   this.openModal(`<div class="eyebrow">AUTOMAP V6 / ${pending?'APERÇU AVANT AJOUT':'CONTRÔLE DU MAPPING'}</div><h2>${pending?'ÉCOUTE LA PROGRESSION.':'LE CONTRÔLE DE TA FAMILLE.'}</h2><div class="mapping-facts"><span><strong>${Math.round((p.charts[0]?.bpm||a.bpm)*100)/100}</strong> BPM estimés / utilisés</span><span><strong>${Math.round((a.confidence||0)*100)} %</strong> indice de pulsation</span><span><strong>${a.onsets?.length||0}</strong> attaques analysées</span></div><p class="mapping-good">${p.report?.ok?'Contrôles structurels réussis : densité, positions, maintiens et repères communs.':'Rapport à vérifier.'}</p><div id="generationRows" class="generation-table"></div><div class="mapping-preview-controls"><label>Passage de départ (s)<input id="mapListenFrom" type="number" min="0" max="${Math.max(0,a.duration-1)}" step=".1" value="${Math.max(0,(p.charts[0]?.notes[0]?.time||0)-.5).toFixed(1)}"></label><button id="mapStop">■ Arrêter l’écoute</button><span id="mapListenStatus" role="status">L’écoute superpose les frappes au morceau pendant 12 secondes.</span></div><div id="mapWarnings">${warnings.map(w=>`<p class="mapping-warning">${esc(w)}</p>`).join('')}</div><p class="muted">Les étoiles sont une estimation interne, pas le classement SEGA. L’indice de pulsation n’est pas un pourcentage de notes correctes. Les niveaux source ne sont pas convertis : seuls les niveaux AutoMap partagent ces repères.</p><details><summary>Tempo local et alternatives</summary><p>Candidats : ${esc((a.candidates||[]).join(', '))} BPM. ${a.variableTempo?'Tempo variable probable. Vérifie et ajuste la grille locale dans le Studio.':'Une grille globale reste une approximation.'}</p><div class="tempo-window-list">${(a.tempoWindows||[]).map(w=>`<span>${w.from.toFixed(0)}–${w.to.toFixed(0)} s : ${w.bpm} BPM</span>`).join('')}</div></details><div class="buttons">${pending?'<button id="genConfirm" class="primary">AJOUTER CES PARTITIONS</button><button id="genCancel">ANNULER</button>':'<button id="mapClose" class="primary">RETOUR</button>'}<button id="mapExportReport">Exporter le contrôle JSON</button></div>`);
   const segments=p.charts[0]?.tempoMap;
   if(segments?.length){
    const list=document.querySelector('#modal .tempo-window-list');
    list.replaceChildren();
    for(const segment of segments){
      const row=document.createElement('span');
      row.textContent=segment.time.toLocaleString('fr-FR',{maximumFractionDigits:3})+' s · '+
        segment.bpm.toLocaleString('fr-FR',{maximumFractionDigits:2})+' BPM';
      list.append(row);
    }
   }
   controlInfo($('generationRows'),p.report,p.charts,
     (c,from)=>this.run(()=>this.listenMapping(c,from,p.owner),'Écoute du passage…'));
   for(const c of p.charts){const s=rows.find(r=>r.difficulty===c.difficulty)||c.generator.quality,row=document.createElement('div');row.className='generation-row automap-row';row.innerHTML=`<strong>${esc(c.difficulty)}<small>${s.stars}★ estimées</small></strong><span>${s.notes} notes<br><small>${s.nps}/s · pic ${s.peakNps}/s</small></span><span>${s.chords} accords<br><small>${s.holds} HOLD · ${s.slides} slides</small></span><button data-listen="${esc(c.id)}">ÉCOUTER</button><canvas width="560" height="28" aria-label="Densité ${esc(c.difficulty)}"></canvas>`;const cv=row.querySelector('canvas'),ctx=cv.getContext('2d'),bins=C.chartDensity(c,a.duration,56),max=Math.max(1,...bins);ctx.fillStyle='#79e7da';bins.forEach((n,i)=>ctx.fillRect(i*10,28-n/max*25,7,n/max*25));row.querySelector('button').onclick=()=>this.run(()=>this.listenMapping(c,+$('mapListenFrom').value,p.owner),'Écoute du mapping…');$('generationRows').append(row);}
   $('mapStop').onclick=()=>this.stopMappingPreview();$('mapExportReport').onclick=()=>S.download(JSON.stringify({format:'DIVA-PULSE-MAPPING-QA',version:6,title:this.song.title,report:p.report,tempo:{bpm:a.bpm,confidence:a.confidence,candidates:a.candidates,windows:a.tempoWindows},charts:p.charts.map(c=>({id:c.id,difficulty:c.difficulty,signature:C.chartSignature(c),generator:c.generator}))},null,2),'DIVA_PULSE_MAPPING_V6.json');
   if(pending){$('genConfirm').onclick=()=>this.run(()=>this.commitGeneration(),'Sauvegarde des niveaux…');$('genCancel').onclick=()=>{this.pendingGeneration=null;this.closeModal();};}else $('mapClose').onclick=()=>this.closeModal();
 };
 app.stopMappingPreview=function(){this.mappingListenSerial=(this.mappingListenSerial||0)+1;clearInterval(this.mappingListenTimer);if(this.mappingListening){this.audio.stop();this.mappingListening=false;}for(const o of this.mappingOscillators||[])try{o.stop();o.disconnect();}catch{}this.mappingOscillators=[];if($('mapListenStatus'))$('mapListenStatus').textContent='Écoute arrêtée.';};
 app.listenMapping=async function(chart,from=0,owner=this.song.id,source=this.song){
   const selected=this.song;
   if(owner!==selected.id||source!==selected&&!this.songs.includes(source))throw Error('Le morceau a changé.');
   if(!Number.isFinite(from)||from<0||from>=source.duration)throw Error('Début d’écoute hors morceau.');
   this.stopMappingPreview();
   const serial=this.mappingListenSerial;
   await this.audio.init();
   if(serial!==this.mappingListenSerial||!$('modal').open||this.song!==selected)return;
   const buffer=source===selected?await this.prepareAudio():await this.audioForComparison(source);
   if(serial!==this.mappingListenSerial||!$('modal').open||this.song!==selected)return;
   if(source!==selected&&!this.songs.includes(source))throw Error('Enregistrement source indisponible.');
   this.audio.play(buffer,from,1);
   this.mappingListening=true;
   this.mappingOscillators=[];
   const audio=this.audio,ctx=audio.ctx,end=Math.min(buffer.duration,from+12);
   const notes=chart.notes.filter(n=>n.time+chart.offset>=from&&n.time+chart.offset<end);
   let index=0;
   const tick=()=>{if(serial!==this.mappingListenSerial)return;const now=audio.time;if(now>=end){this.stopMappingPreview();return;}$('mapListenStatus').textContent=`${chart.difficulty} · ${now.toFixed(1)} / ${end.toFixed(1)} s`;while(index<notes.length&&notes[index].time+chart.offset<=now+.12){const n=notes[index++],when=ctx.currentTime+Math.max(0,n.time+chart.offset-now),o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=740+n.lane*130;o.connect(g);g.connect(audio.sfxGain);g.gain.setValueAtTime(.25,when);g.gain.exponentialRampToValueAtTime(.001,when+.045);o.start(when);o.stop(when+.05);this.mappingOscillators.push(o);o.onended=()=>{o.disconnect();g.disconnect();const i=this.mappingOscillators.indexOf(o);if(i>=0)this.mappingOscillators.splice(i,1);};}};
   tick();this.mappingListenTimer=setInterval(tick,30);
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden)app.stopMappingPreview();});
 wrap('help',old=>{old();const p=document.createElement('p');p.textContent='V6 AutoMap : importer une musique crée les cinq difficultés manquantes après analyse locale. Le catalogue exact est prioritaire. Les niveaux faciles sont conservés comme repères dans les niveaux supérieurs. Le bouton Contrôle du mapping permet d’écouter les frappes et d’exporter le diagnostic. Les silences ou audios indécidables restent signalés, jamais remplis au hasard.';document.querySelector('#modalContent .dialog')?.append(p);});
}
root.PulseV6=install;
})(globalThis);
