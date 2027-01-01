/* Six original practice lessons. Synthesized here; no recordings or official charts. */
(function(root){
'use strict';
const C=root.PulseCore||(typeof require==='function'?require('./core.js'):null);
const LESSONS=[
 {id:'pulse',title:'01 · Trouver la pulsation',difficulty:'EASY',hint:'Frappe × lorsque la note rejoint sa cible. Écoute la pulsation régulière.',goal:'90 % de précision, sans MISS ni WRONG.'},
 {id:'alternation',title:'02 · Les quatre symboles',difficulty:'NORMAL',hint:'Alterner △, □, × et ○. Garde les yeux sur les prochaines cibles, pas sur le clavier.',goal:'90 % de précision, sans MISS ni WRONG.'},
 {id:'chords',title:'03 · Les accords',difficulty:'HARD',hint:'Appuie sur les deux symboles reliés en même temps. Sur écran tactile, utilise deux doigts.',goal:'90 % de précision, sans MISS ni WRONG.'},
 {id:'holds',title:'04 · Tenir le HOLD',difficulty:'HARD',hint:'Vise COOL ou FINE sur △ et tiens trois temps. Continue à jouer les autres symboles. Relâcher tôt arrête le bonus.',goal:'90 %, aucun MISS/WRONG et au moins 1 600 points de bonus HOLD.',holdGoal:1600},
 {id:'slides',title:'05 · Slides et chaînes',difficulty:'HARD',hint:'Appuie sur ‹ ou › au contact. Un COOL ou FINE lance la chaîne. Garde la touche enfoncée pendant trois maillons, puis relâche.',goal:'90 % de précision, sans MISS ni WRONG.'},
 {id:'finale',title:'06 · Premier concert',difficulty:'EXTREME',hint:'Combine alternances, doubles frappes, slides et maintiens. La régularité compte davantage que la vitesse.',goal:'90 % de précision, sans MISS ni WRONG.'}
];
function academyChart(lesson) {
 const notes=[],add=(time,lane,type='tap',duration=0)=>{const i=notes.length;notes.push({id:`a-${lesson.id}-${i}`,time,lane,type,duration,x:.17+(i%7)*.105,y:.32+.25*((Math.floor(i/7))%2),angle:(i%2?1:-1)*55,distance:.7,approach:1.6});};
 for(let i=0;i<56;i++){
  const t=2+i*.5;
  if(lesson.id==='pulse'){if(i%2===0)add(t,2);}
  else if(lesson.id==='alternation')add(t,i%4);
  else if(lesson.id==='chords'){if(i%2===0){const pair=[[0,1],[2,3],[0,2],[1,3]][(i/2)%4];for(const lane of pair)add(t,lane);}}
  else if(lesson.id==='holds'){if(i%8===0)add(t,0,'hold',1.5);else if([2,4,6].includes(i%8))add(t,1+(i/2)%3);}
  else if(lesson.id==='slides'){if(i%4===0){const lane=4+(Math.floor(i/4)%2);add(t,lane,'slide');for(let k=1;k<4;k++)add(t+k*.25,lane,'chain',.25);}}
  else if(lesson.id==='finale'){if(i%8===0){add(t,0);add(t,1);}else if(i%8===4)add(t,4+(Math.floor(i/8)%2),'slide');else if(i%8===2)add(t,2,'hold',.6);else add(t,i%2?3:1);}
 }
 return C.validateChart({id:`academy-v5-${lesson.id}`,title:lesson.title,difficulty:lesson.difficulty,bpm:120,notes,source:'academy',meterMap:[{beat:0,numerator:4,denominator:4}],sections:[{id:'lesson',label:lesson.title,from:2,to:30}],academyLesson:lesson.id});
}
function academyAudio(sampleRate=22050) {
 const samples=new Float32Array(sampleRate*32),random=C.rng(535),scale=[220,261.6256,329.6276,293.6648,220,391.9954,329.6276,293.6648];
 const tone=(time,duration,hz,amp,kind)=>{const from=Math.round(time*sampleRate),n=Math.round(duration*sampleRate);for(let i=0;i<n&&from+i<samples.length;i++){const t=i/sampleRate,env=Math.min(1,t/.008)*Math.exp(-t/(duration*.27));let v;if(kind==='kick')v=Math.sin(2*Math.PI*(44*t+85*.022*(1-Math.exp(-t/.022))));else if(kind==='hat')v=(random()*2-1)*Math.exp(-t*60);else v=Math.sin(2*Math.PI*hz*t)+.18*Math.sin(2*Math.PI*hz*2*t);samples[from+i]+=v*env*amp;}};
 for(let i=0;i<56;i++){const t=2+i*.5;tone(t,.26,0,.38,'kick');tone(t,.35,scale[i%8],.13,'tone');tone(t+.25,.075,0,.07,'hat');if(i%4===0)tone(t,1.3,scale[Math.floor(i/4)%8]/2,.12,'tone');}
 const bytes=new ArrayBuffer(44+samples.length*2),view=new DataView(bytes),str=(at,s)=>[...s].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)));
 str(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);str(36,'data');view.setUint32(40,samples.length*2,true);for(let i=0;i<samples.length;i++)view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
 return {samples,sampleRate,bytes};
}
function lessonPassed(lesson,result,rate=1){return rate>=1&&result.total>0&&result.accuracy>=90&&result.counts.MISS===0&&result.counts.WRONG===0&&(result.holdBonus||0)>=(lesson.holdGoal||0);}
function mergeAcademyProgress(current={},incoming={}) {
 const out=structuredClone(current);
 if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))throw Error('Progression de l’académie invalide.');
 for(const lesson of LESSONS){const v=incoming[lesson.id];if(v===undefined)continue;
  if(!v||!Number.isFinite(v.accuracy)||v.accuracy<0||v.accuracy>100||!Number.isInteger(v.attempts)||v.attempts<0||v.attempts>1000000||typeof v.completed!=='boolean')throw Error('Résultat d’académie invalide.');
  const old=out[lesson.id]||{accuracy:0,completed:false,attempts:0};out[lesson.id]={accuracy:Math.max(old.accuracy||0,v.accuracy),completed:!!old.completed||v.completed,attempts:Math.max(old.attempts||0,v.attempts)};
 }
 return out;
}
function academyPath(progress={}) {
 const completed=LESSONS.filter(l=>progress[l.id]?.completed===true).length;
 return {completed,total:LESSONS.length,next:LESSONS.find(l=>progress[l.id]?.completed!==true)||null};
}
function academySkills(chart) {
 const notes=chart?.notes||[];
 if(!notes.length)return [];
 const times=new Map();
 for(const n of notes){if(!times.has(n.time))times.set(n.time,new Set());times.get(n.time).add(n.lane);}
 const present=new Set(['pulse']);
 if(new Set(notes.filter(n=>n.lane<4).map(n=>n.lane)).size>1)present.add('alternation');
 if([...times.values()].some(lanes=>lanes.size>1))present.add('chords');
 if(notes.some(n=>n.type==='hold'))present.add('holds');
 if(notes.some(n=>n.lane>=4||n.type==='slide'||n.type==='chain'))present.add('slides');
 return LESSONS.filter(l=>present.has(l.id));
}
Object.assign(C,{LESSONS,academyChart,academyAudio,lessonPassed,mergeAcademyProgress,academyPath,academySkills});

// A V37 record only changes when its score increases, including HOLD points.
// Score thresholds keep an earned medal even if the new accuracy is lower.
function installLiveGoals(app,$){
 const metals=['Objectif','Bronze','Argent','Or'];
 const profiles={standard:'Standard',precision:'Précision',accessible:'Accessible'};
 const points=n=>n.toLocaleString('fr-FR')+' pts';
 function goal(song,chart,profile,records=app.scores){
  // Avoid hashing an entire chart until this song, variant and profile have a record.
  let id;
  const record=records.find(r=>r.songId===song.id&&r.chartId===chart.id&&r.judgmentProfile===profile&&
   r.id===(id??=app.scoreKey(chart,{songId:song.id,profile})));
  // A negative chart offset can place notes before the first playable instant.
  const total=record?.total;
  const valid=record?.rulesVersion===4&&record.cleared===true&&!record.failed&&!record.noFail&&
   (!record.mode||record.mode==='play')&&Number.isSafeInteger(total)&&total>0&&total===record.processed&&
   total===(chart.offset<0?chart.notes.filter(n=>n.time+chart.offset>=-1e-7).length:chart.notes.length)&&
   Number.isSafeInteger(record.holdBonus)&&record.holdBonus>=0&&record.baseScore+record.holdBonus===record.score&&
   record.accuracy===100*record.baseScore/(total*1000)&&
   Number.isSafeInteger(record.score)&&record.score>=600*total&&
   Number.isFinite(record.accuracy)&&record.accuracy>=60&&record.accuracy<=100;
  const score=valid?record.score:0;
  const tier=!valid?0:score>=950*total?3:score>=800*total?2:1;
  const target=tier===1?800*total:tier===2?950*total:0;
  const hint=tier===0?'Termine le live avec au moins 60 % de précision.':tier===3?'Défi accompli. Choisis une autre partition.':
   `${metals[tier+1]} à ${points(target)} · encore ${points(target-score)}`;
  return {tier,hint,score,signature:valid?record.id.slice((song.id+'/'+chart.id+'/').length):null};
 }
 function selectChart(song,chart){
  return app.run(async()=>{
   app.closeModal();
   if(song.id!==app.song.id)await app.selectSong(song.id);
   app.difficulty=chart.difficulty;
   app.selectedChartId=chart.id;
   await app.showView('library');
   $('playButton').focus();
   $('playButton').scrollIntoView({block:'center'});
  },'Sélection de la partition…');
 }
 const looks=[
  {level:1,name:'Pulse',mark:'◇'},
  {level:2,name:'Aurore',mark:'✦'},
  {level:4,name:'Prisme',mark:'◆'},
  {level:7,name:'Solaire',mark:'☀'},
  {level:12,name:'Nova',mark:'★'}
 ];
 const dayNumber=()=>Math.floor(Date.now()/86400000);
 const dailyTier=(day,profile)=>1+(day+Object.keys(profiles).indexOf(profile))%3;
 const trackKey=song=>song.builtin?'demo:'+song.demoId:song.audioHash?'audio:'+song.audioHash:'song:'+song.id;
 const stampKey=(song,chart,signature)=>JSON.stringify([trackKey(song),chart.difficulty,signature]);
 function experience(profile,library){
  const proofs=new Map(),day=dayNumber(),required=dailyTier(day,profile);
  let xp=0;
  for(const track of library){
   const best=new Map();
   for(const c of track.charts){
    if(!c.tier)continue;
    best.set(c.level,Math.max(c.tier,best.get(c.level)||0));
    proofs.set(stampKey(c.song,c.chart,c.signature),c.tier);
   }
   for(const tier of best.values())xp+=[0,50,75,100][tier];
  }
  // A restored preference cannot grant XP by itself. Each distinct day
  // must still match a qualifying record on the current audio and chart.
  const days=new Set(),stamps=app.settings['careerDays_'+profile];
  if(Array.isArray(stamps))for(const stamp of stamps){
   if(Number.isInteger(stamp?.day)&&stamp.day>0&&stamp.day<=day&&
      proofs.get(stamp.key)>=dailyTier(stamp.day,profile))days.add(stamp.day);
  }
  xp+=days.size*25;
  const level=1+Math.floor(xp/100);
  const look=looks.find(l=>l.name===app.settings['careerLook_'+profile]&&l.level<=level)||looks[0];
  return {xp,level,look,day,required,done:days.has(day),days:days.size};
 }
 // A pack restores copies with new song IDs,
 // but a demo or an audio fingerprint still counts as a single piece.
 function career(profile){
  const records=new Map(),tracks=new Map(),levels=new Set();
  for(const record of app.scores){
   if(record.judgmentProfile!==profile)continue;
   if(!records.has(record.songId))records.set(record.songId,[]);
   records.get(record.songId).push(record);
  }
  for(const song of app.songs){
   const key=trackKey(song);
   const track=tracks.get(key)||{best:0,charts:[]};
   for(const chart of song.charts){
    if(!chart.notes.length||chart.notes.at(-1).time+chart.offset< -1e-7)continue;
    const {tier,signature}=goal(song,chart,profile,records.get(song.id)||[]);
    if(tier)levels.add(chart.difficulty);
    track.best=Math.max(track.best,tier);
    track.charts.push({song,chart,tier,signature,level:C.DIFFICULTIES.indexOf(chart.difficulty)});
   }
   if(track.charts.length)tracks.set(key,track);
  }
  const library=Array.from(tracks.values());
  for(const track of library)track.charts.sort((a,b)=>a.level-b.level||b.tier-a.tier);
  const reached=tier=>library.filter(t=>t.best>=tier);
  const cleared=reached(1).length;
  const target=tier=>{
   // Offer different starting points, then favour the nearest promotion.
   if(!cleared&&library.length){
    const choices=library[(tier-1)%library.length].charts;
    return choices.find(c=>c.level===tier-1)||choices[0];
   }
   const track=library.filter(t=>t.best<tier).sort((a,b)=>b.best-a.best)[0];
   return track?.charts.find(c=>c.tier===track.best);
  };
  const steps=C.DIFFICULTIES.map((_,i)=>library.flatMap(t=>t.charts.filter(c=>c.level===i)));
  const firstMissing=steps.find((choices,i)=>choices.length&&!levels.has(C.DIFFICULTIES[i]));
  const missions=[
   {name:'Découverte',objective:'Réussis ton premier live.',amount:cleared,required:1,next:target(1),
    detail:'Trois morceaux au maximum, priorité aux partitions inédites.',
    route:library.map(t=>t.charts.find(c=>!c.tier)||t.charts[0]).sort((a,b)=>a.tier-b.tier||a.level-b.level).slice(0,3)},
   {name:'Double affiche',objective:'Décroche au moins l’argent sur deux morceaux.',amount:reached(2).length,required:2,next:target(2),
    detail:'Rejoue deux de tes partitions primées.',
    route:reached(2).slice(0,2).map(t=>t.charts.find(c=>c.tier===t.best))},
   {name:'Rappel',objective:'Gagne l’or sur trois morceaux.',amount:reached(3).length,required:3,next:target(3),
    detail:'Relève le niveau avec la difficulté maximale de ces trois morceaux.',
    route:reached(3).slice(0,3).map(t=>t.charts.at(-1))},
   {name:'Ascension',objective:'Réussis un live dans chaque difficulté.',amount:levels.size,required:steps.length,next:firstMissing?.at(-1),
    detail:'Cinq manches, de EASY à EX EXTREME.',
    route:steps.filter(choices=>choices.length).map((choices,i)=>choices[i%choices.length])}
  ];
  return {missions,cleared,total:library.length,...experience(profile,library)};
 }
 // Search and sort redraw the library on each keystroke. Reuse the badge
 // between commits and recheck all signatures before opening the career.
 let cached;
 app.store.watch(e=>{if(e.type==='commit')cached=null;});
 function drawBadge(b,state,label){
  b.classList.add('career-badge');
  b.dataset.look=state.look.name;
  b.dataset.xp=state.xp;
  b.innerHTML='<span aria-hidden="true"></span><b></b>';
  b.querySelector('span').textContent=state.look.mark;
  b.querySelector('b').textContent=label;
 }
 function refresh(profile,force=false){
  if(force||cached?.profile!==profile||cached.scores!==app.scores||cached.day!==dayNumber()){
   cached={...career(profile),profile,scores:app.scores};
  }
  drawBadge($('careerButton'),cached,`Carrière · Niv. ${cached.level} · ${cached.look.name}`);
  return cached;
 }
 async function earnDaily(completion){
  const {song,chart,profile,result}=completion;
  if(!result.cleared)return false;
  const day=dayNumber(),field='careerDays_'+profile,stamps=Array.isArray(app.settings[field])?app.settings[field]:[];
  const {score,signature}=goal(song,chart,profile);
  const threshold=[0,600,800,950][dailyTier(day,profile)]*result.total;
  if(!signature||result.score>score||result.score<threshold)return false;
  const source=app.songs.find(s=>s.id===song.id);
  if(!source||refresh(profile,true).done)return false;
  const key=stampKey(source,chart,signature);
  try{
   const next=stamps.filter(s=>s?.day!==day);
   await app.savePreferences({[field]:[...next,{day,key}]});
   return true;
  }catch{
   if(completion.current())app.toast('Défi non enregistré. Réessaie un live pour gagner le bonus.',true);
   return false;
  }
 }
 function showResultBadge(state,bonus=false){
  const b=$('careerResult');
  if(!b)return;
  const label=bonus?'Défi réussi +25 XP':state.done?'Ma carrière':'Défi du jour · '+metals[state.required];
  drawBadge(b,state,`${state.look.name} · Niv. ${state.level} · ${state.xp} XP · ${label}`);
 }
 function openCareer(){
  const profile=app.settings.judgmentProfile||'standard';
  const state=refresh(profile,true);
  const {missions,cleared,total,level,xp,look,done,required,days}=state;
  const unlocked=missions.filter(m=>m.amount>=m.required).length;
  app.openModal(`<div class="eyebrow">CARRIÈRE · ${profiles[profile]} · ${cleared}/${total} MORCEAUX RÉUSSIS</div>
   <h2>MA CARRIÈRE</h2>
   <section id="careerProfile">
    <div id="careerIdentity"></div>
    <progress id="careerLevel" aria-label="Expérience du niveau" value="${xp%100}" max="100"></progress>
    <div id="careerDaily" data-done="${done}"><b>Défi du jour · ${metals[required]} ou mieux</b>
     <span>${done?'Réussi · +25 XP · Prochain défi à minuit UTC':['','60 % de précision','800 pts par note','950 pts par note'][required]+' · +25 XP avant minuit UTC'}</span>
     <button id="careerTarget">Choisir une partition</button>
    </div>
    <details id="careerCloset"><summary>Insignes et cadres · ${look.name}</summary>
     <div id="careerLooks"></div>
     <p>Pour chaque morceau et difficulté, seule ta meilleure médaille compte. Le bronze rapporte 50 XP, l’argent 75 et l’or 100. Chaque tranche de 100 XP donne un niveau. Le défi ajoute 25 XP une fois par jour, même si tu ne bats pas ton record. Défis réussis · ${days}</p>
    </details>
   </section>
   <h3>MES TOURNÉES</h3>
   <p id="careerCounter">${unlocked}/${missions.length} tournées débloquées. Réussis chaque manche pour remporter la tournée. À toi de lancer la suivante après les résultats.</p>
   ${app.settings.noFail?'<p class="career-warning">Mode sans échec actif. Les tournées restent jouables mais les records sont en pause.</p>':''}
   <div id="careerMissions"></div>
   <p>Seuls les records en live normal de ce profil et des partitions actuelles comptent. Les copies d’une même démo ou d’un même audio identifié comptent une seule fois. Réimporte les records pour retrouver tes tournées et tes niveaux. Restaure aussi les réglages pour tes bonus quotidiens et ton insigne.</p>
   <button id="careerExport">Exporter ma bibliothèque</button>`);
  drawBadge($('careerIdentity'),state,`Niveau ${level} · ${xp} XP · encore ${100-xp%100} XP`);
  const next=missions[required-1].next||missions[0].route[0];
  $('careerTarget').hidden=done||!next;
  if(next)$('careerTarget').onclick=()=>selectChart(next.song,next.chart);
  for(const item of looks){
   const b=document.createElement('button');
   drawBadge(b,{look:item,xp},item.name+' · Niv. '+item.level);
   b.disabled=item.level>level;
   b.setAttribute('aria-pressed',item===look);
   b.onclick=()=>app.run(async()=>{
    if(refresh(profile,true).level<item.level)return;
    await app.savePreferences({['careerLook_'+profile]:item.name});
    const updated=refresh(profile,true);
    showResultBadge(updated);
    for(const choice of $('careerLooks').children)choice.setAttribute('aria-pressed',choice===b);
    $('careerCloset').querySelector('summary').textContent='Insignes et cadres · '+item.name;
    drawBadge($('careerIdentity'),updated,$('careerIdentity').querySelector('b').textContent);
    b.focus();
   },'Enregistrement de l’insigne…');
   $('careerLooks').append(b);
  }
  const list=$('careerMissions');
  for(const [i,m] of missions.entries()){
   const ready=m.amount>=m.required;
   const card=document.createElement('article');
   card.dataset.unlocked=ready;
   card.innerHTML=`<header><span>0${i+1} · ${ready?'DÉBLOQUÉE':'MISSION'}</span><b>${Math.min(m.amount,m.required)}/${m.required}</b></header>
    <h3>${m.name}</h3>
    <progress aria-label="${m.name}" value="${Math.min(m.amount,m.required)}" max="${m.required}"></progress>
    <p>${m.objective}</p><small>${ready?'':'À gagner · '}${m.detail}</small>`;
   const action=document.createElement('button');
   if(ready){
    const lineup=document.createElement('ol');
    for(const {song,chart} of m.route){
     const item=document.createElement('li');
     item.textContent=song.title+' · '+chart.difficulty;
     lineup.append(item);
    }
    card.append(lineup);
    action.className='primary';
    action.textContent='Lancer '+m.name;
    action.onclick=()=>app.run(async()=>{
     app.closeModal();
     const entries=m.route.map(({song,chart})=>({songId:song.id,chartId:chart.id,difficulty:chart.difficulty}));
     const tour={title:m.name,entries,index:0,careerProfile:profile,clears:[]};
     const previous=app.activeSetlist;
     app.activeSetlist=tour;
     try{await app.launchQueueEntry();}
     finally{if(app.activeSetlist===tour&&app.view!=='game')app.activeSetlist=previous;}
    },'Préparation de la tournée…');
   }else if(m.next){
    const {song,chart}=m.next;
    action.textContent='Viser '+song.title+' · '+chart.difficulty;
    action.onclick=()=>selectChart(song,chart);
   }else{
    action.disabled=true;
    action.textContent='Ajoute des partitions dans le Studio';
   }
   card.append(action);
   list.append(card);
  }
  $('careerExport').onclick=exportLibrary;
  $('modal').scrollTop=0;
  list.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
 }
 // Only the active concert has a running tally. Retrying a stage replaces
 // its outcome; career unlocks themselves always depend on saved records.
 function tourResult(completion){
  const tour=app.activeSetlist;
  if(!tour?.careerProfile)return;
  const {index,entries,clears}=tour,stage=entries[index];
  if(completion.profile!==tour.careerProfile||stage?.songId!==completion.song.id||
     stage.chartId!==completion.chart.id){
   $('setlistNext').hidden=true;
   return;
  }
  if(completion.mode!=='play')return;
  clears[index]=completion.eligible&&completion.result.cleared;
  const won=clears.filter(Boolean).length;
  const outcome=completion.chordAssist?'Accord assisté':completion.noFail?'Mode sans échec':won===entries.length?'Tournée remportée':
   index+1===entries.length?'Tournée terminée':`Manche ${index+1}/${entries.length}`;
  const b=document.createElement('button');
  b.id='tourResult';
  b.setAttribute('aria-haspopup','dialog');
  b.textContent=`${tour.title} · ${outcome} · ${won}/${entries.length} réussies · Mes tournées`;
  b.onclick=openCareer;
  $('performanceStats').append(b);
 }
 function exportLibrary(){app.closeModal();app.run(()=>app.exportBundle(),'Export de la bibliothèque…');}
 function button(id){
  const b=document.createElement('button');
  b.id=id;b.className='live-goal';b.setAttribute('aria-haspopup','dialog');
  b.innerHTML='<strong></strong><span></span><b>Parcours</b>';
  return b;
 }
 function show(b,song,chart,profile,completion){
  const {tier,hint,score}=goal(song,chart,profile);
  const refused=completion?.result.cleared&&completion.result.score>score&&!completion.newRecord;
  const paused=!completion&&app.settings.noFail;
  b.dataset.tier=tier;
  b.querySelector('strong').textContent=metals[tier];
  b.querySelector('span').textContent=refused?'Record non enregistré. Progression inchangée.':
   paused?'Progression en pause en mode sans échec.':
   (completion?.newRecord?'Nouveau record · ':completion&&tier?'Record conservé · ':'')+hint;
  b.onclick=()=>openPath(song,chart,profile);
 }
 function openPath(song,selected,profile){
  if(song.id!==app.song.id)return;
  const charts=app.song.charts.filter(c=>c.notes.length)
   .sort((a,b)=>C.DIFFICULTIES.indexOf(a.difficulty)-C.DIFFICULTIES.indexOf(b.difficulty));
  const entries=charts.map(chart=>({chart,...goal(song,chart,profile)}));
  const gold=entries.filter(row=>row.tier===3).length;
  const title=gold===entries.length&&gold?'TOUT EN OR':gold?'TÊTE D’AFFICHE':entries.some(row=>row.tier)?'ARTISTE LIVE':'PREMIÈRE SCÈNE';
  app.openModal(`<div class="eyebrow">PARCOURS · ${profiles[profile]} · ${gold}/${entries.length} EN OR</div>
   <h2>${title}</h2><button id="pathCareer">Carrière · Missions et tournées</button><h3 id="pathSong"></h3>
   <p>Bronze dès 60 % de précision avec de la vie restante. Vise 800 points par note en moyenne pour l’argent et 950 pour l’or, bonus HOLD inclus. Chaque variante et chaque profil ont leur propre record.</p>
   <div id="pathCharts" role="group" aria-label="Choisir la prochaine partition"></div>
   <p>Autoplay, replay, entraînement et mode sans échec ne donnent aucune médaille.
   ${app.store.persistent?'Les records sont enregistrés dans ce navigateur.':'Stockage temporaire. Exporte avant de fermer.'}
   Pour retrouver ton parcours, importe le .pulsebundle en conservant les records.</p>
   <button id="pathExport">Exporter ma bibliothèque</button>`);
  $('pathSong').textContent=song.title;
  const list=$('pathCharts');
  entries.forEach(({chart,tier,hint,score},i)=>{
   const row=document.createElement('button');
   row.dataset.tier=tier;
   row.innerHTML='<strong></strong><b></b><span></span>';
   row.querySelector('strong').textContent=`${i+1} · ${chart.difficulty} · ${chart.notes.length} notes`;
   row.querySelector('b').textContent=tier?metals[tier]+' · '+points(score):'À découvrir';
   row.querySelector('span').textContent=chart.title+' · '+hint;
   if(chart.id===selected.id)row.setAttribute('aria-current','true');
   row.onclick=()=>selectChart(song,chart);
   list.append(row);
  });
  $('pathCareer').onclick=openCareer;
  $('pathExport').onclick=exportLibrary;
  (list.querySelector('[aria-current]')||list.firstChild||$('pathExport')).focus();
 }
 const entry=button('liveGoal');
 $('practiceButton').parentElement.after(entry);
 $('catalogButton').parentElement.insertAdjacentHTML('beforeend','<button id="careerButton" aria-haspopup="dialog">Carrière · Tournées</button>');
 $('careerButton').onclick=openCareer;
 const wrap=globalThis.PulseExtensions.forTarget(app);
 wrap('renderLibrary',function(render){
  render();
  refresh(this.settings.judgmentProfile||'standard');
  const chart=this.chart;
  entry.hidden=!chart?.notes.length;
  if(!entry.hidden)show(entry,this.song,chart,this.settings.judgmentProfile||'standard');
 });
 // The result container is reset by the existing finish chain on each take.
 wrap('finish',async function(finishLive){
  const completion=await finishLive();
  if(completion?.result&&completion.current()){
   tourResult(completion);
   if(!completion.eligible)return completion;
   const bonus=await earnDaily(completion);
   if(!completion.current())return completion;
   const result=button('resultGoal');
   show(result,completion.song,completion.chart,completion.profile,completion);
   $('performanceStats').append(result);
   const badge=document.createElement('button');
   badge.id='careerResult';badge.setAttribute('aria-haspopup','dialog');badge.onclick=openCareer;
   $('performanceStats').append(badge);
   showResultBadge(refresh(completion.profile),bonus);
  }
  return completion;
 });
}
function install(app){
 const $=id=>document.getElementById(id),S=PulseServices;
 installLiveGoals(app,$);
 app.v5State={id:'v5-state',academy:{}};app.activeLesson=null;
 $('catalogButton').parentElement.insertAdjacentHTML('beforeend','<button id="academyButton" class="academy-entry">◇ Académie · 6 leçons</button>');
 const wrap=globalThis.PulseExtensions.forTarget(app);
 wrap('init',async (init)=>{await init();const saved=await app.store.get('settings','v5-state');if(saved)try{app.v5State.academy=mergeAcademyProgress({},saved.academy||{});}catch(e){app.toast('Progression conservée sur disque mais non chargée : '+e.message,true);}document.documentElement.dataset.academyReady='true';});
 app.installAcademy=async function(){const existing=this.songs.find(s=>s.academyVersion===1);if(existing)return existing;
  const data=academyAudio(),blob=new Blob([data.bytes],{type:'audio/wav'}),hash=await S.fingerprint(blob),id=C.uid(),audioId=C.uid();const song={id,title:'L’ATELIER DU RYTHME',artist:'DIVA PULSE · instrumental original',duration:32,bpm:120,accent:'#ebbc82',audioAsset:audioId,audioHash:hash,charts:LESSONS.map(academyChart),scene:this.cleanSceneV3({stage:'arena',cast:[root.PulseStage.defaultAvatar],camera:'wide',dance:'step'}),lyrics:[],favorite:false,academyVersion:1};
  await this.store.atomic([['assets',{id:audioId,kind:'audio',name:'ATELIER_DU_RYTHME_120BPM.wav',blob,hash}],['songs',song]]);this.songs.push(song);this.renderLibrary();return song;
 };
 const playLesson=(lesson,drill=false)=>app.run(async()=>{
  const song=await app.installAcademy();
  if(app.view==='game')await app.showView('library');
  await app.selectSong(song.id);
  app.selectedChartId='academy-v5-'+lesson.id;
  app.difficulty=lesson.difficulty;
  app.activeLesson=lesson;
  app.closeModal();
  // Six chart seconds at 75% give eight seconds of play after the count-in.
  await app.startGame('practice',{from:2,to:drill?8:30,rate:drill ? .75 : 1,loop:false,
   academy:lesson.id,academyDrill:drill,countClicks:true,preservePitch:false});
 },'Préparation de la leçon…');
 const chooseLive=()=>app.run(async()=>{
  app.closeModal();await app.showView('library');$('playButton').focus();
 },'Retour aux morceaux…');
 wrap('pause',function(pause){
  const result=pause();
  if(this.view!=='game'||!this.paused||!this.engine||!$('resumeGame')||$('academyPauseGuide'))return result;
  const skills=academySkills(this.gameChart),guide=document.createElement('details');
  guide.id='academyPauseGuide';guide.className='academy-help';
  guide.innerHTML='<summary>Réviser les techniques de cette partition</summary><p id="academyPauseTiming"></p>'+
   '<div id="academyPauseKeys" aria-label="Touches actuelles"></div><div id="academyPauseSkills"></div>'+
   '<p>La prise reste en pause pendant la lecture. Un essai guidé quitte cette prise sans enregistrer de record.</p>';
  $('resumeGame').parentElement.before(guide);
  const windows=this.engine.windows;
  $('academyPauseTiming').textContent=`Appuie quand les symboles se superposent. COOL à ±${Math.round(windows[0]*1000)} ms, FINE jusqu’à ±${Math.round(windows[1]*1000)} ms pour cette prise.`;
  const lanes=[...new Set(this.gameChart.notes.map(n=>n.lane))].sort((a,b)=>a-b);
  for(const lane of lanes){
   const key=document.createElement('kbd');
   key.textContent=C.LANES[lane]+' · '+String(this.settings.keys[lane]).replace(/^Key/,'');
   $('academyPauseKeys').append(key);
  }
  const hints={pulse:'Attends que la note rejoigne sa cible. Une frappe en avance a un écart négatif ; en retard, un écart positif.',
   alternation:'Lis le symbole de chaque cible et alterne les touches indiquées ci-dessus.',
   chords:'Appuie sur les symboles reliés au même instant. Sur écran tactile, utilise plusieurs doigts.',
   holds:'Un COOL ou FINE lance le bonus HOLD. Tiens la touche et continue les autres frappes. Relâcher arrête le bonus, limité par la note et à cinq secondes.',
   slides:'Appuie sur ‹ ou › au contact. Un COOL ou FINE arme la chaîne ; garde la direction enfoncée pour ses maillons, sans retaper.'};
  for(const lesson of skills){
   const row=document.createElement('section');row.dataset.skill=lesson.id;
   const title=document.createElement('h3'),hint=document.createElement('p'),button=document.createElement('button');
   title.textContent=lesson.title;hint.textContent=hints[lesson.id];
   button.dataset.pauseLesson=lesson.id;button.textContent='Quitter la prise et essayer · 75 %';
   button.setAttribute('aria-label','Quitter la prise et essayer · '+lesson.title+' · 75 %');
   button.onclick=()=>playLesson(lesson,true);
   row.append(title,hint,button);$('academyPauseSkills').append(row);
  }
  return result;
 });
 // A download request alone is not proof that the learner has a readable copy.
 function archiveLesson(stage='choose',message=''){
  const title=stage==='passed'?'COPIE VÉRIFIÉE.':stage==='failed'?'VÉRIFICATION À REPRENDRE.':'RETROUVE TON FICHIER.';
  app.openModal('<div class="eyebrow">ACADÉMIE / SAUVEGARDE</div><h2>'+title+'</h2>'+
   '<p id="academyProof" role="status"></p>'+
   (stage==='passed'?'<p>La bibliothèque sur cet appareil est restée intacte. Garde aussi une copie du fichier sur un autre support.</p>':
    '<p>Choisis le dernier fichier .pulsebundle téléchargé. Le jeu vérifie son contenu et ses médias sans importer de morceaux.</p>')+
   '<p>Pour récupérer une bibliothèque, ouvre les réglages et sélectionne le fichier à restaurer. Les morceaux seront ajoutés en copies.</p>'+
   '<input id="academyArchiveFile" type="file" accept=".pulsebundle" hidden>'+
   '<div class="buttons academy-copy-actions"><button id="academyRead" class="primary">'+(stage==='passed'?'Vérifier une autre copie':'Vérifier sans importer')+'</button>'+
   '<button id="academyNewCopy">Nouvel export</button>'+
   '<button id="academyReturn">Retour aux leçons</button></div>');
  const proof=$('academyProof');
  proof.dataset.step=stage;
  proof.textContent=message||'Aucune copie sélectionnée.';
  $('academyRead').onclick=()=>$('academyArchiveFile').click();
  $('academyArchiveFile').onchange=async e=>{
   const file=e.target.files[0];if(!file||app.busy)return;
   app.closeModal();
   const result=await app.run(async()=>{
    try{
     const verified=await app.checkBackupCopy(file);
     return [verified?'passed':'different',$('backupLog').textContent];
    }catch(error){
     return ['failed',error.name==='AbortError'?'Vérification annulée. Tu peux reprendre avec le même fichier.':
      'Copie non validée. '+error.message+' Choisis le fichier complet ou exporte une nouvelle copie.'];
    }
   },'Contrôle de la sauvegarde…');
   if(result&&!$('modal').open&&app.view==='library')archiveLesson(...result);
  };
  $('academyNewCopy').onclick=exportLesson;
  $('academyReturn').onclick=()=>{
   app.academyDialog();
   const section=document.querySelector('#modal .academy-help');section.open=true;
   $('academyCheck').focus();
  };
 }
 async function exportLesson(){
  if(app.busy)return;
  app.closeModal();
  const result=await app.run(async()=>{
   try{
    const blob=await app.exportBundle();
    return ['choose','Téléchargement demandé · '+(blob.size/1048576).toFixed(2)+' Mio. Vérifie maintenant la copie enregistrée.'];
   }catch(error){
    return ['failed',error.name==='AbortError'?'Export annulé.':'Export non terminé. '+error.message];
   }
  },'Export de la bibliothèque…');
  if(result&&!$('modal').open&&app.view==='library')archiveLesson(...result);
 }
 app.academyDialog=function(){
  const path=academyPath(this.v5State.academy),medals=path.completed;
  const windows=C.JUDGMENT_PROFILES[this.settings.judgmentProfile]||C.JUDGMENT_PROFILES.standard;
  this.openModal(`<div class="eyebrow">ACADÉMIE / <span id="academyMedals">${medals} / 6 MÉDAILLES</span></div>
   <h2>TES PREMIERS CONCERTS.</h2>
   <p>Essaie 8 secondes à 75 % après le décompte. Seule la leçon complète à vitesse normale compte pour la médaille.</p>
   <section id="academyPath" aria-labelledby="academyPathTitle">
    <h3 id="academyPathTitle">${path.next?'PROCHAINE ÉTAPE':'LES SIX LEÇONS SONT TERMINÉES.'}</h3>
    <p>${path.next?'Les leçons restent libres. Reprends la première technique sans médaille, puis tente-la à vitesse normale.':'Tu as validé chaque technique. Choisis un morceau, vise une médaille dans Parcours ou débloque une tournée dans Carrière.'}</p>
    <button id="academyNext" class="primary">${path.next?'Essai suivant · '+path.next.title+' · 75 %':'Choisir un morceau'}</button>
   </section>
   <div id="academyKeys" role="group" aria-label="Touches actuelles"></div>
   <details class="academy-help"><summary>Timing, calibration et sauvegarde</summary>
    <p>Appuie quand les symboles se superposent. Vise COOL à ±${Math.round(windows[0]*1000)} ms ou FINE jusqu’à ±${Math.round(windows[1]*1000)} ms. Sur écran tactile, appuie sur les boutons du bas.</p>
    <p>Un écart négatif indique une frappe en avance, un écart positif une frappe en retard. Si le décalage se répète, calibre ta sortie audio. Laisse passer deux clics, puis frappe au moins huit fois. Seul « Appliquer » modifie la compensation de saisie.</p>
    <fieldset id="academyClock">
     <legend>Exercice · Sur une entrée réglée à 0 ms, tu frappes régulièrement 40 ms après le clic. Que faut-il essayer ?</legend>
     <div class="buttons">
      <button data-answer="early">Saisie −40 ms</button>
      <button data-answer="visual">Visuel +40 ms</button>
      <button data-answer="late">Saisie +40 ms</button>
     </div>
     <p id="academyClockHint" role="status">Choisis le réglage qui corrigera le retard.</p>
    </fieldset>
    <button id="academyCalibrate">Calibrer les frappes</button>
    <p>${this.store.persistent?'Les médailles restent dans ce navigateur.':'Stockage temporaire. Exporte avant de fermer.'} Le fichier .pulsebundle conserve ta bibliothèque, les médias et les médailles. Réimporte-le depuis les réglages.</p>
    <div class="buttons"><button id="academyExport">Exporter ma bibliothèque</button>
    <button id="academyCheck">Vérifier une copie</button></div>
   </details>
   <div class="academy-grid">${LESSONS.map(l=>{
    const p=this.v5State.academy[l.id];
    return `<article class="lesson-card">
     <div class="lesson-medal" role="img" aria-label="${p?.completed?'Médaille obtenue':'Médaille à gagner'}">${p?.completed?'◆':'◇'}</div>
     <h3>${l.title}</h3><p>${l.hint}</p><small>${l.goal}</small>
     <div class="lesson-best">${p?`Meilleure précision · ${p.accuracy.toFixed(2)} % · ${p.attempts} tentative${p.attempts===1?'':'s'}`:'Pas encore jouée'}</div>
     <div class="academy-actions">
      <button data-drill="${l.id}" aria-label="Essai guidé à 75 % · ${l.title}">Essai · 75 %</button>
      <button class="secondary" data-lesson="${l.id}" aria-label="Jouer la leçon · ${l.title}">Jouer · 100 %</button>
     </div></article>`;
   }).join('')}</div>`);
  C.LANES.forEach((symbol,i)=>{
   const key=document.createElement('kbd');
   key.textContent=symbol+' · '+String(this.settings.keys[i]).replace(/^Key/,'');
   $('academyKeys').append(key);
  });
  document.querySelectorAll('[data-lesson], [data-drill]').forEach(b=>{
   const lesson=LESSONS.find(l=>l.id===(b.dataset.lesson||b.dataset.drill));
   b.onclick=()=>playLesson(lesson,!!b.dataset.drill);
  });
  $('academyNext').onclick=()=>path.next?playLesson(path.next,true):chooseLive();
  $('academyCalibrate').onclick=()=>this.run(()=>this.startCalibration(),'Préparation de la calibration…');
  const responses={
   early:'Ce réglage ajouterait 40 ms au retard. Essaie une valeur positive.',
   visual:'Le décalage visuel déplace les cibles à l’écran et ne change aucun jugement. Essaie la compensation de saisie.',
   late:'Exact. En retirant 40 ms à chaque frappe, le jeu rapproche ton geste du clic. Mesure ensuite ta propre compensation.'
  };
  for(const button of $('academyClock').querySelectorAll('button')){
   button.onclick=()=>{
    $('academyClockHint').textContent=responses[button.dataset.answer];
    $('academyClockHint').dataset.correct=String(button.dataset.answer==='late');
   };
  }
  $('academyExport').onclick=exportLesson;
  $('academyCheck').onclick=()=>archiveLesson();
 };
 // Use the existing subtitle slot only in guided practice, never over authored lyrics.
 wrap('drawGame',function(draw,time,ts){
  draw(time,ts);
  if(!this.practice?.academyDrill||!this.activeLesson||!this.engine||$('lyrics').textContent)return;
  const e=this.engine,hit=this.lastJudgment,n=e.notes[e.cursor],lane=n?.lane;
  let hint='';
  if(hit&&ts-hit.when<600&&hit.rating==='WRONG')hint='Regarde le symbole de la cible.';
  else if(hit&&ts-hit.when<600&&hit.rating==='MISS')hint=hit.note?.type==='chain'?'Garde la direction enfoncée.':'Reprends sur la prochaine cible.';
  else if(hit&&ts-hit.when<600&&Math.abs(hit.error)>e.windows[0])hint=hit.error<0?'En avance · attends un peu.':'En retard · frappe un peu plus tôt.';
  else if(this.activeLesson.id==='slides'&&n?.state==='pending'&&n.type==='chain')hint=e.chainArmed.has(lane)?'Garde la direction pour les maillons.':'Appuie sur '+C.LANES[lane]+' au prochain maillon.';
  else if(e.activeHolds.get(0)?.note.type==='hold')hint='Tiens △ et joue les autres symboles.';
  else if(e.activeHolds.get(2)?.note.type==='hold')hint='Tiens × jusqu’au bout du maintien.';
  else if(n?.state==='pending'){
   const next=e.notes[e.cursor+1];
   hint=next?.time===n.time?C.LANES[lane]+' + '+C.LANES[next.lane]+' ensemble':
    n.type==='hold'?'Maintiens '+C.LANES[lane]+' au contact.':
    n.type==='slide'?'Appuie sur '+C.LANES[lane]+' au contact.':'Frappe '+C.LANES[lane]+' au contact.';
  }
  $('lyrics').textContent=hint;
 });
 function advice(lesson,chart,result,drill){
  const misses=new Set(result.log.filter(x=>x.rating==='MISS').map(x=>x.noteId));
  if(chart.notes.some(n=>n.type==='chain'&&misses.has(n.id)))return 'Maillon manqué. Après un COOL ou FINE sur la tête, tiens la direction sans retaper.';
  if(result.counts.WRONG)return 'Mauvais symbole. Vérifie les touches indiquées dans l’académie.';
  if(result.counts.MISS)return lesson.id==='chords'?'Joue chaque paire reliée avec deux doigts au même instant.':'Cible manquée. Attends que les deux symboles se rejoignent.';
  // The drill contains two 1.5 s holds at 200 points per chart second.
  if(lesson.holdGoal&&result.holdBonus<(drill?600:lesson.holdGoal))return `Bonus HOLD de ${result.holdBonus} points. Tiens △ pendant trois temps sans interrompre les autres frappes.`;
  const timing=C.measuredTiming(chart,result.log);
  if(timing.n>=3&&Math.abs(timing.median)>15)return `Frappes en ${timing.median<0?'avance':'retard'} de ${Math.abs(Math.round(timing.median))} ms en médiane. Si cela se répète, essaie la calibration.`;
  return result.accuracy>=90?'Garde ce rythme à vitesse normale.':'Vise davantage de COOL en suivant le rythme.';
 }
 $('academyButton').onclick=()=>app.academyDialog();
 wrap('startGame',async function(start,mode,practice){if(!practice?.academy)this.activeLesson=null;return start(mode,practice);});
 wrap('finish',async function(finish){
  if(this.finishing)return;
  const lesson=this.activeLesson,completion=await finish();
  if(!completion?.result)return completion;
  const {mode,chart,practice,result}=completion;
  if(!lesson||mode!=='practice'||chart.id!=='academy-v5-'+lesson.id)return completion;
  const drill=!!practice.academyDrill,passed=!drill&&lessonPassed(lesson,result,practice.rate);
  const write=async()=>{
   const old=this.v5State.academy[lesson.id]||{accuracy:0,completed:false,attempts:0};
   const next={...this.v5State,academy:{...this.v5State.academy,[lesson.id]:{accuracy:Math.max(old.accuracy,result.accuracy),completed:old.completed||passed,attempts:Math.min(1000000,old.attempts+1)}}};
   await this.store.put('settings',next);this.v5State={...this.v5State,academy:next.academy};
  };
  let saved=false,saveError;
  const persist=async()=>{
   const pending=(this.academyWrite||Promise.resolve()).catch(()=>{}).then(async()=>{
    if(saved)return;
    await write();saved=true;
   });this.academyWrite=pending;
   try{await pending;}catch(e){saveError=e;this.toast('Progression non sauvegardée : '+e.message,true);}
  };
  if(!drill)await persist();
  if(!completion.current())return completion;
  const box=document.createElement('div');box.className='academy-result';
  let next=passed&&saved&&C.academyPath(this.v5State.academy).next;
  const complete=()=>passed&&saved&&!C.academyPath(this.v5State.academy).next;
  const title=drill?'ESSAI GUIDÉ':passed?(saved?'◆ LEÇON VALIDÉE':'OBJECTIF ATTEINT · À ENREGISTRER'):'◇ CONTINUE À T’ENTRAÎNER';
  const stored=()=>
   this.store.persistent?'Progression enregistrée localement.':'Progression temporaire. Exporte ta bibliothèque avant de fermer.';
  const status=drill?'Cet essai ne change ni tes médailles ni ta meilleure précision.':saved?stored():'Progression non sauvegardée. Réessaie sans rejouer la leçon.';
  box.innerHTML=`<h3 id="academyResultTitle">${title}</h3><p>${lesson.title} · ${drill?'Essai à 75 %':passed?'Objectif atteint.':lesson.goal}</p>
   <p id="academyAdvice">${advice(lesson,chart,result,drill)}</p><small id="academySaveStatus" role="status">${status}</small>
   ${!drill&&!saved?'<div id="academySaveRecovery"><button id="academySaveRetry">Réessayer l’enregistrement</button><details><summary>Détail technique</summary><textarea id="academySaveDetail" readonly aria-label="Détail de l’enregistrement refusé"></textarea><button id="academySaveCopy">Copier le détail</button><p id="academyCopyStatus" role="status"></p></details></div>':''}
   <div class="academy-actions">
    <button id="academyRetry">Essai guidé · 75 %</button>
    <button id="academyContinue" class="secondary">${next?'Suite · '+next.title:complete()?'Six leçons terminées · choisir un morceau':'Jouer la leçon · 100 %'}</button>
    <button id="backAcademy">Retour à l’académie</button>
   </div>`;
  $('performanceStats').append(box);
  $('academyRetry').onclick=()=>playLesson(lesson,true);
  $('academyContinue').onclick=()=>complete()?chooseLive():playLesson(next||lesson);
  $('backAcademy').onclick=async()=>{await this.showView('library');this.academyDialog();};
  if(!drill&&!saved){
   const detail=$('academySaveDetail'),retry=$('academySaveRetry');
   const describe=()=>{detail.value=JSON.stringify({action:'academy-progress',lesson:lesson.id,
    accuracy:result.accuracy,completed:passed,error:{name:saveError?.name||'Error',message:saveError?.message||String(saveError)}},null,2);};
   describe();
   retry.onclick=()=>{
    if(this.busy||saved||!completion.current())return;
    retry.disabled=true;
    return this.run(async()=>{
     await persist();
     if(!completion.current())return;
     retry.disabled=false;
     if(!saved){describe();$('academySaveStatus').textContent='Progression toujours non sauvegardée. Tu peux réessayer.';return;}
     next=passed&&C.academyPath(this.v5State.academy).next;
     $('academySaveRecovery').hidden=true;$('academySaveStatus').textContent=stored();
     if(passed)$('academyResultTitle').textContent='◆ LEÇON VALIDÉE';
     $('academyContinue').textContent=next?'Suite · '+next.title:complete()?'Six leçons terminées · choisir un morceau':'Jouer la leçon · 100 %';
     $('academyContinue').focus();
    },'Enregistrement de la tentative…');
   };
   $('academySaveCopy').onclick=async()=>{
    try{await navigator.clipboard.writeText(detail.value);if(completion.current())$('academyCopyStatus').textContent='Détail copié.';}
    catch{if(completion.current()){detail.focus();detail.select();$('academyCopyStatus').textContent='Texte sélectionné. Copie-le avec le menu de ton appareil ou Ctrl+C.';}}
   };
  }
  return completion;
 });
}
root.PulseAcademy=install;
if(typeof module!=='undefined'&&module.exports)module.exports=C;
})(globalThis);
