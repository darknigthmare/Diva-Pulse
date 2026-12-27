/* V33: bounded cosmetic feedback. This module never changes judgments or scores.
 * Audio is procedural/original; no downloaded samples. Times are monotonic ms.
 */
(function(root){
'use strict';
const MAX_EFFECTS=48,MAX_SPARKS=96,MAX_VOICES=12,MAX_CACHE=96;
const STYLES=['pulse','arcade','soft'];
const RATINGS=['COOL','FINE','SAFE','SAD','MISS','WRONG'];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function options(raw={}){
 if(!raw||typeof raw!=='object')raw={};
 return {vfxIntensity:typeof raw.vfxIntensity==='number'&&Number.isFinite(raw.vfxIntensity)?clamp(raw.vfxIntensity,0,1):.7,
 sfxStyle:STYLES.includes(raw.sfxStyle)?raw.sfxStyle:'pulse',missSound:raw.missSound===true};
}
function cue(event,when){
 if(!event||!RATINGS.includes(event.rating)||!Number.isFinite(when))return null;
 const n=event.note,lane=n?.lane;
 return {rating:event.rating,lane:Number.isInteger(lane)&&lane>=0&&lane<6?lane:0,
  x:Number.isFinite(n?.x)?clamp(n.x,0,1):.5,y:Number.isFinite(n?.y)?clamp(n.y,0,1):.5,
  visible:!!n&&Number.isFinite(n.x)&&Number.isFinite(n.y),slide:n?.type==='slide'||n?.type==='chain',
  hold:n?.type==='hold',chain:n?.type==='chain',
  when,duration:['MISS','WRONG'].includes(event.rating)?230:360};
}
class Effects{
 constructor(){this.clear();this.dropped=0;}
 clear(combo=0){this.items=[];this.combo=combo;this.milestone=0;}
 push(event,when){const c=cue(event,when);if(!c)return null;
  this.combo=['COOL','FINE'].includes(c.rating)?this.combo+1:0;
  c.milestone=this.combo>0&&this.combo%25===0?this.combo:0;
  c.rotation=c.lane*.3+(this.combo%13)*.47;
  if(c.milestone)this.milestone=c.milestone;
  if(this.items.length>=MAX_EFFECTS){this.items.shift();this.dropped++;}
  if(c.visible)this.items.push(c);return c;
 }
 frame(now){if(!Number.isFinite(now)){this.items=[];return [];}
  this.items=this.items.filter(c=>now>=c.when&&now-c.when<c.duration);
  return this.items.map(c=>({...c,progress:(now-c.when)/c.duration}));
 }
}
// Closed-form trajectories keep the same spray at any frame rate. Each
// segment follows the velocity tangent, including the slide's lateral push.
function spray(ctx,c,x,y,rad,count){
 const drift=c.slide?(c.lane===4?-1:1)*rad:0;
 const reach=rad*(c.milestone>=100?3.6:c.milestone?3:2.1);
 ctx.beginPath();ctx.lineCap='round';
 for(let i=0;i<count;i++){
  const u=c.progress*(1+.09*(i%4));
  if(u>=1)continue;
  const a=c.rotation+i*2.39996323,dx=Math.cos(a),dy=Math.sin(a);
  const speed=reach*(.7+.1*(i*3%5)),vx=dx*speed+drift,vy=dy*speed-rad;
  const px=x+dx*(rad+9)+vx*u,py=y+dy*(rad+9)+vy*u+1.6*rad*u*u;
  const tail=.15*(1-u);
  ctx.moveTo(px-vx*tail,py-(vy+3.2*rad*u)*tail);
  ctx.lineTo(px,py);
 }
 ctx.stroke();
}
// V37 uses a tap for a HOLD and the slide envelope for a continuation.
function referenceCue(event){
 const note=event?.note;
 if(note?.type!=='hold'&&note?.type!=='chain')return event;
 return {...event,note:{...note,type:note.type==='hold'?'tap':'slide'}};
}
function referenceSparks(ctx,c,x,y,radius,count){
 const r=radius+6,end=r+5*(1-c.progress);
 for(let i=0;i<count;i++){
  const angle=i/count*Math.PI*2+c.lane*.3,dx=Math.cos(angle),dy=Math.sin(angle);
  ctx.beginPath();ctx.moveTo(x+dx*r,y+dy*r);
  ctx.lineTo(x+dx*end,y+dy*end);ctx.stroke();
 }
}
// Short, non-musical confirmation effects. One buffer and voice per result.
const RESULT_SOUNDS=new Map([
 ['clear',[385,.12,1.35]],['record',[630,.17,1.9]],['perfect',[820,.22,2.1]]
]);
function resultCue(completion){
 if(!completion?.eligible||completion.mode!=='play'||!completion.result?.cleared)return null;
 return completion.result.fullCombo?'perfect':completion.newRecord?'record':'clear';
}
function soundSpec(event,style='pulse'){
 if(RESULT_SOUNDS.has(event?.resultCue)){
  const [frequency,duration,sweep]=RESULT_SOUNDS.get(event.resultCue);
  return {frequency,duration,sweep,texture:'finish',brightness:style==='soft'?.05:style==='arcade'?.27:.14,
   harmonic:.08,attack:.006,level:.61};
 }
 const c=cue(event,0);if(!c)return null;style=STYLES.includes(style)?style:'pulse';
 const good=['COOL','FINE'].includes(c.rating),bad=['SAD','MISS','WRONG'].includes(c.rating);
 const texture=good&&c.hold?'latch':good&&c.chain?'tick':'';
 return {frequency:bad?145+(c.lane*9):520+c.lane*82,duration:bad?.085:texture==='latch'?.14:texture==='tick'?.055:c.slide?.11:.075,
  texture,
  brightness:style==='arcade'?.26:style==='soft'?.03:.12,
  sweep:bad?.65:c.slide?1.55:.67,harmonic:c.rating==='COOL'?.22:0,
  attack:style==='soft'?.006:.0025,level:good?.8:.55};
}
function pcm(spec,sampleRate){
 if(!spec||!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>192000)throw Error('Fréquence audio hors plage.');
 for(const k of ['frequency','duration','brightness','sweep','harmonic','attack','level'])if(!Number.isFinite(spec[k]))throw Error('Son invalide.');
 if(spec.frequency<20||spec.frequency>4000||spec.duration<=0||spec.duration>.25||spec.attack<=0||spec.attack>=spec.duration||spec.sweep<=0||spec.sweep>4)throw Error('Son hors plage.');
 const out=new Float32Array(Math.ceil(sampleRate*spec.duration));let phase=0,seed=731,noise=0;
 const latch=spec.texture==='latch',tick=spec.texture==='tick';
 for(let i=0;i<out.length;i++){
  const t=i/sampleRate,u=i/Math.max(1,out.length-1);phase+=2*Math.PI*spec.frequency*(1+(spec.sweep-1)*u)/sampleRate;
  const attack=Math.min(1,t/spec.attack),release=(1-u)*(1-u),env=attack*release;
  let wave=Math.sin(phase)+spec.brightness*Math.sin(phase*3)+spec.harmonic*Math.sin(phase*2);
  // A low mechanical latch for HOLD and a short high-passed tick for
  // chains, mixed into the same mono sample without an extra voice.
  if(spec.texture==='finish'){
   // An inharmonic glass contact followed by a single upward sweep.
   wave=wave*.70+Math.sin(phase*1.417)*.23+Math.sin(phase*2.381)*.17*(1-u);
  }
  if(latch||tick){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const white=seed/2147483648-1;
   noise+=Math.min(1,6000/sampleRate)*(white-noise);
   const transient=latch?noise:white-noise;
   wave=wave*.72+transient*(.3+spec.brightness)*Math.max(0,1-t/(latch?.07:.018));
  }
  out[i]=clamp(wave/(1+Math.abs(spec.brightness)+Math.abs(spec.harmonic))*env*clamp(spec.level,0,1),-1,1);
 }
 out[0]=out[out.length-1]=0;return out;
}
// One rendered stereo buffer per crowd cue. Filtered air, short hand contacts
// and their early room reflections share one voice, regardless of crowd size.
const CROWD=new Map([['crowd',1.45],['applause',2.2],['impact',.19]]);
function audiencePCM(name,rate,channel=0){
 if(!CROWD.has(name)||!Number.isFinite(rate)||rate<8000||rate>192000)throw Error('Ambiance audio invalide.');
 const out=new Float32Array(Math.ceil(rate*CROWD.get(name)));
 let seed=71137+channel*173,low=0,mid=0;
 const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;};
 const impact=name==='impact',applause=name==='applause';
 const highCut=1-Math.exp(-2*Math.PI*(impact?240:applause?2300:1160)/rate);
 const lowCut=1-Math.exp(-2*Math.PI*(impact?55:400)/rate);
 for(let i=0;i<out.length;i++){
  const t=i/rate,n=noise();
  mid+=highCut*(n-mid);low+=lowCut*(mid-low);
  const air=mid-low;
  out[i]=impact?air*3.1*Math.exp(-t*18)+n*.45*Math.exp(-t*170):
   air*(applause?.24:.68)*(.88+.12*Math.sin(16*t+channel));
 }
 if(!impact){
  // Clap arrivals are scattered, with short double contacts and a room tail.
  for(let j=0;j<(applause?155:24);j++){
   const at=Math.floor((noise()+1)*.46*out.length);
   const length=Math.floor(rate*(.024+noise()*.01)),amp=(applause?.54:.17)*(.7+.3*noise());
   let last=0;
   for(let k=0;k<length;k++){
    const sample=noise(),contact=(sample-last*.6)*amp*(1-k/length)**3;
    last=sample;
    out[at+k]+=contact;
    out[at+k+Math.floor(rate*.009)]+=contact*.32;
    out[at+k+Math.floor(rate*(.037+channel*.006))]+=contact*.15;
   }
  }
 }
 for(let i=0;i<out.length;i++){
  const u=i/(out.length-1);
  const env=Math.min(1,u*(impact?36:10),(1-u)*(impact?5:3.1));
  out[i]=clamp(out[i]*env,-.9,.9);
 }
 return out;
}
class SoundBank{
 constructor(audio,snapshot){this.audio=audio;this.room=root.PulseRoomAudio?new root.PulseRoomAudio.Room(snapshot):null;this.cache=new Map();this.voices=new Set();this.stats={played:0,dropped:0};}
 stop(crowdOnly=false){this.room?.stop(crowdOnly);for(const v of [...this.voices]){if(crowdOnly&&!v.crowd)continue;try{v.source.stop();}catch{}v.cleanup();}}
 play(event,settings={}){try{return this._play(event,settings||{});}catch{this.stats.dropped++;return false;}}
 prepareContext(ctx){if(this.context!==ctx){this.stop();this.room?.reset();this.cache.clear();this.context=ctx;}}
 bufferFor(ctx,event,style){
  if(CROWD.has(event?.crowd)){
   const key='crowd/'+ctx.sampleRate+'/'+event.crowd;
   if(this.cache.has(key))return this.cache.get(key);
   const left=audiencePCM(event.crowd,ctx.sampleRate);
   const buffer=ctx.createBuffer(2,left.length,ctx.sampleRate);
   buffer.copyToChannel(left,0);buffer.copyToChannel(audiencePCM(event.crowd,ctx.sampleRate,1),1);
   if(this.cache.size>=MAX_CACHE)this.cache.delete(this.cache.keys().next().value);
   this.cache.set(key,buffer);
   return buffer;
  }
  const spec=soundSpec(event,style);if(!spec)return null;
  const key=JSON.stringify([ctx.sampleRate,style,spec]);let buffer=this.cache.get(key);
  if(!buffer){const data=pcm(spec,ctx.sampleRate);buffer=ctx.createBuffer(1,data.length,ctx.sampleRate);buffer.copyToChannel(data,0);
   if(this.cache.size>=MAX_CACHE)this.cache.delete(this.cache.keys().next().value);this.cache.set(key,buffer);}
  return buffer;
 }
 prewarm(settings={}){
  const ctx=this.audio.ctx;if(!ctx||ctx.state!=='running')return 0;
  this.prepareContext(ctx);
  try{this.room?.prepare(ctx,settings)}catch{/* Spatial cues may use the direct path. */}
  const style=options(settings).sfxStyle;let count=0;
  for(const rating of RATINGS)for(let lane=0;lane<6;lane++){
   const types=['COOL','FINE'].includes(rating)?['tap','slide','hold','chain']:['tap','slide'];
   for(const type of types){this.bufferFor(ctx,{rating,note:{lane,type}},style);count++;}
  }
  return count;
 }
 _play(event,settings){
  const a=this.audio,ctx=a.ctx,opts=options(settings);
  if(!ctx||ctx.state!=='running'||!a.sfxGain||settings.hitSound===false||!(a.sfxVolume>0))return false;
  if(['MISS','WRONG','SAD'].includes(event?.rating)&&!opts.missSound)return false;
  const crowd=event?.crowd;
  if(crowd){
   if(!CROWD.has(crowd)||settings.crowdSound!==true||root.document?.hidden)return false;
   if(crowd==='applause'&&settings.resultSound===false)return false;
  }else if(!soundSpec(event,opts.sfxStyle))return false;
  this.prepareContext(ctx);
  if(crowd){
   let count=0;
   for(const v of this.voices)if(v.crowd){
    if(v.crowd===crowd||++count>=2){this.stats.dropped++;return false;}
   }
  }else if(this.voices.size>=MAX_VOICES){
   // A reaction may never crowd out the sound of a judged note.
   for(const v of this.voices)if(v.crowd){try{v.source.stop();}catch{}v.cleanup();break;}
  }
  if(this.voices.size>=MAX_VOICES){this.stats.dropped++;return false;}
  const buffer=this.bufferFor(ctx,event,opts.sfxStyle);
  const source=ctx.createBufferSource(),gain=ctx.createGain();gain.gain.value=crowd?(crowd==='impact'?.15:.19):.12;source.buffer=buffer;
  if(event.milestone&&source.playbackRate)
   source.playbackRate.value=event.milestone%100===0?1.42:event.milestone%50===0?1.29:1.18;
  let detach=null;
  const v={source,crowd,cleanup:()=>{source.onended=null;try{source.disconnect();gain.disconnect()}catch{}
   detach?.();detach=null;this.voices.delete(v);}};
  try{source.connect(gain);
   if(this.room)detach=this.room.route(ctx,gain,a.sfxGain,event,settings);
   else gain.connect(a.sfxGain);
   source.onended=v.cleanup;this.voices.add(v);source.start();this.stats.played++;return true;}
  catch{v.cleanup();this.stats.dropped++;return false;}
 }
}
function install(app){
 const $=id=>document.getElementById(id),C=root.PulseCore;
 const wrap=(name,fn)=>{const old=app[name].bind(app);app[name]=(...args)=>fn(old,...args);};
 const motion=matchMedia('(prefers-reduced-motion: reduce)'),effects=new Effects(),sounds=new SoundBank(app.audio,()=>root.PulseRoomAudio.scene(app.stage));
 app.feedback33={effects,sounds};
 const reduced=()=>motion.matches||app.settings.reduceMotion===true;
 app.isMotionReduced=reduced;
 let celebration=null;
 const clearCelebration=()=>{celebration?.remove();celebration=null;};
 const reset=()=>{effects.clear();sounds.stop();clearCelebration();};
 const festive=()=>app.settings.concertBursts===true&&!reduced()&&!app.settings.reducedEffects&&
  app.settings.graphicsQuality>0&&options(app.settings).vfxIntensity>0&&!document.hidden;
 const celebrate=title=>{
  if(!festive())return;
  const box=document.createElement('span');
  box.className='celebration33';box.setAttribute('aria-hidden','true');
  box.style.setProperty('--strength',options(app.settings).vfxIntensity);
  const count=app.settings.graphicsQuality<1?10:20;
  for(let i=0;i<count;i++){
   const chip=document.createElement('span'),angle=i*2.39996323;
   const x=Math.cos(angle)*(40+7*(i%4)),y=Math.sin(angle)*(38+6*(i%3))-20;
   chip.style.setProperty('--x',x+'px');chip.style.setProperty('--y',y+'px');
   chip.style.setProperty('--spin',(110+i*37)+'deg');
   box.append(chip);
  }
  celebration=box;title.append(box);
  box.onanimationend=e=>{if(e.target===box&&box===celebration)clearCelebration();};
 };
 app.consumeFeedback33=(event,now)=>{
  const c=effects.push(event,now);if(!c||app.paused)return;
  const sound=app.referenceHud?.active?referenceCue(event):c.milestone?{...event,milestone:c.milestone}:event;
  sounds.play(sound,app.settings);
  if(c.milestone&&app.mode==='play'&&app.settings.crowdSound===true)
   sounds.play({crowd:c.milestone%50?'impact':'crowd'},app.settings);
 };
 app.drawFeedback33=function(ctx,rect,rad,now,time){
  const list=effects.frame(now),opts=options(this.settings);if(this.settings.reducedEffects||opts.vfxIntensity<=0)return;
  const calm=reduced()||this.settings.graphicsQuality===0,intensity=opts.vfxIntensity;
  const palette=['#82f5ce','#ffb2db','#9fc5ff','#ffd0a3','#86edf3','#86edf3'];
  ctx.save();try{
   const original=this.referenceHud?.active;
   let budget=MAX_SPARKS;
   for(let i=0;i<list.length;i++){const c=list[original?i:list.length-i-1],x=rect.x+c.x*rect.width,y=rect.y+c.y*rect.height,p=c.progress;
    const good=['COOL','FINE'].includes(c.rating),color=!original&&c.milestone?'#ffde87':good?palette[c.lane]:c.rating==='SAFE'?'#ffe4a8':'#ff9dad';
    const radius=rad+5+(calm?0:p*(good?32:9));ctx.globalAlpha=(1-p)*intensity;ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=calm?2:Math.max(1,2.6*(1-p));
    ctx.beginPath();
    if(good){ctx.arc(x,y,radius,0,Math.PI*2);ctx.stroke();
     if(!original&&!calm&&this.settings.concertBursts===true&&(c.milestone||c.rating==='COOL')){
      // Two short, opposing shock arcs leave the centre of the note clear.
      const start=c.rotation+p*1.7,reach=radius+rad*(c.milestone?1.2:.55)*p+5;
      ctx.beginPath();ctx.arc(x,y,reach,start,start+1.3);ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,reach,start+Math.PI,start+Math.PI+1.3);ctx.stroke();
     }
     if(original&&!calm&&budget&&c.rating==='COOL'){
      const count=Math.min(budget,this.settings.graphicsQuality<1?4:8);
      referenceSparks(ctx,c,x,y,radius,count);budget-=count;
     }else if(!original&&!calm&&budget&&(c.rating==='COOL'||c.milestone)){
      const count=Math.min(budget,this.settings.graphicsQuality<1?4:c.milestone>=100?16:c.milestone?12:8);
      spray(ctx,c,x,y,rad,count);budget-=count;
     }
     if(c.slide&&!calm){ctx.beginPath();const d=c.lane===4?-1:1;ctx.moveTo(x-d*(radius+12),y-6);ctx.lineTo(x-d*radius,y);ctx.lineTo(x-d*(radius+12),y+6);ctx.stroke();}
    }else{ctx.moveTo(x-7,y-7);ctx.lineTo(x+7,y+7);ctx.moveTo(x+7,y-7);ctx.lineTo(x-7,y+7);ctx.stroke();}
   }
   // Essential hold feedback is deliberately static in reduced-motion mode.
   for(const h of this.engine?.activeHolds?.values()||[]){const n=h.note,span=h.end-h.start;if(!n||span<=0||!Number.isFinite(time))continue;
    const p=clamp((time-h.start)/span,0,1);ctx.globalAlpha=.75*intensity;ctx.strokeStyle='#ffe4a8';ctx.lineWidth=3;ctx.beginPath();ctx.arc(rect.x+n.x*rect.width,rect.y+n.y*rect.height,rad+7,-Math.PI/2,-Math.PI/2+Math.PI*2*p);ctx.stroke();
   }
  }finally{ctx.restore();}
 };
 $('settings').insertAdjacentHTML('beforeend',`<section class="settings-card" id="feedbackSettings33">
  <div class="eyebrow">33 / RESSENTI DU LIVE</div><h2>CHAQUE FRAPPE COMPTE.</h2>
  <p>Les frappes COOL projettent des étincelles. La jauge de combo se remplit en 25 coups. Les paliers 25, 50 et 100 ont chacun leur accent sonore. Les maintiens et les chaînes ont chacun leur timbre.</p>
  <label>Intensité des effets<input id="vfxIntensity" type="range" min="0" max="1" step=".05"><output id="vfxIntensityOut"></output></label>
  <label>Signature sonore<select id="sfxStyle"><option value="pulse">Pulse · cristal</option><option value="arcade">Arcade · harmonique</option><option value="soft">Soft · doux</option></select></label>
  <label class="check"><input id="missSound" type="checkbox"> Signaler les erreurs par un son discret</label>
  <label class="check"><input id="crowdSound" type="checkbox"> Foule, impacts de combo et applaudissements</label>
  <label class="check"><input id="concertBursts" type="checkbox"> Ondes d’impact et confettis sur le rang final</label>
  <p>La foule réagit au départ du live et aux combos. Les applaudissements suivent le son de victoire. Leur volume suit celui des touches.</p>
  <label>Son à tester<select id="soundPreview33">
   <option value="tap">Frappe</option><option value="hold">Maintien</option><option value="slide">Glissé</option>
   <option value="chain">Chaîne</option><option value="combo">Combo ×25</option>
   <option value="clear">Live réussi</option><option value="record">Record</option><option value="perfect">Full combo</option>
   <option value="crowd">Foule</option><option value="impact">Impact</option><option value="applause">Applaudissements</option>
  </select></label>
  <label class="check"><input id="resultSound" type="checkbox"> Son de victoire en fin de partie classée</label>
  <button id="testFeedback33">Écouter le son</button>
  <p id="motionPreference33" role="status"></p>
  <p>Les effets respectent « Réduire les éclats », « Réduire les mouvements » et la préférence du système. Au maximum 48 impacts, 96 étincelles et 12 sons simultanés. Aucun flash plein écran.</p>
 </section>`);
 const syncRoom=root.PulseRoomAudio?.controls(app,sounds.room,sounds);
 const sync=()=>{
  syncRoom?.();
  $('crowdSound').checked=app.settings.crowdSound===true;
  $('concertBursts').checked=app.settings.concertBursts===true;
  const o=options(app.settings);$('resultSound').checked=app.settings.resultSound!==false;$('vfxIntensity').value=o.vfxIntensity;$('vfxIntensityOut').textContent=Math.round(o.vfxIntensity*100)+' %';$('sfxStyle').value=o.sfxStyle;$('missSound').checked=o.missSound;$('motionPreference33').textContent=reduced()?'Mouvements réduits : halos fixes, sans particules.':'Effets localisés actifs ; symboles et timing prioritaires.';};
 wrap('applySettings',prev=>{Object.assign(app.settings,options(app.settings));prev();syncMotion();
  if(app.audio.sfxGain)app.audio.sfxGain.gain.setTargetAtTime(app.audio.sfxVolume,app.audio.ctx.currentTime,.01);
  if(!app.settings.hitSound||app.audio.sfxVolume===0)sounds.stop();
  else if(app.settings.crowdSound!==true||app.settings.resultSound===false)sounds.stop(true);
  if(!festive())clearCelebration();
  sync();});
 wrap('renderSettings',prev=>{prev();sync();});
 for(const id of ['vfxIntensity','sfxStyle','missSound','resultSound','crowdSound','concertBursts'])$(id).onchange=()=>{
  const el=$(id),value=el.type==='checkbox'?el.checked:id==='vfxIntensity'?Number(el.value):el.value;
  app.run(async()=>{
   try{await app.savePreferences({[id]:value});app.applySettings();}finally{sync();}
  },'Enregistrement du ressenti…');
 };
 $('testFeedback33').onclick=()=>app.run(async()=>{
  const example=$('soundPreview33').value;
  await app.audio.init();
  if(app.view!=='settings')return;
  const lane=example==='slide'||example==='chain'?4:0;
  const note={lane,type:example==='combo'?'tap':example};
  if(CROWD.has(example)&&app.settings.crowdSound!==true)return app.toast('Active les sons de foule pour écouter cet effet.');
  if(example==='applause'&&app.settings.resultSound===false)return app.toast('Active le son de victoire pour écouter les applaudissements.');
  const played=sounds.play(CROWD.has(example)?{crowd:example}:RESULT_SOUNDS.has(example)?{resultCue:example}:
   {rating:'COOL',note,milestone:example==='combo'?25:0},app.settings);
  app.toast(played?'Son joué.':'Vérifiez les sons de frappe et leur volume.');
 },'Essai sonore…');
 // Some browsers defer media-query change events while a surface is busy.
 // Reconcile before the existing frame as well, never after stage rendering.
 const syncMotion=()=>{const value=reduced();document.documentElement.dataset.reducedMotion=String(value);if(app.stage.reduceMotion!==value){effects.clear(effects.combo);app.stage.reduceMotion=value;sync();}};
 motion.addEventListener?.('change',syncMotion);
 wrap('frame',(prev,ts)=>{syncMotion();if(celebration&&(!festive()||app.audio.ctx?.state!=='running'))clearCelebration();return prev(ts);});
 document.addEventListener?.('visibilitychange',()=>{if(document.hidden)clearCelebration();});
 // Render the longer stereo buffers before the transport starts its count-in.
 if(app.prepareAudio)wrap('prepareAudio',(prev,...args)=>{
  const ready=prev(...args);
  if(app.settings.crowdSound!==true||!app.settings.hitSound||!(app.audio.sfxVolume>0))return ready;
  return ready.then(buffer=>{
   const ctx=app.audio.ctx;
   if(ctx?.state==='running')try{
    sounds.prepareContext(ctx);
    for(const crowd of CROWD.keys())sounds.bufferFor(ctx,{crowd});
   }catch{/* An unavailable cosmetic effect must never cancel playback. */}
   return buffer;
  });
 });
 wrap('startGame',async(prev,...args)=>{
  reset();
  const started=await prev(...args);
  if(started!==false&&app.view==='game'&&app.mode==='play'&&!app.paused&&app.settings.crowdSound===true)
   sounds.play({crowd:'crowd'},app.settings);
  return started;
 });
 wrap('showView',(prev,view,...args)=>{if(view!=='game')reset();return prev(view,...args);});
 wrap('pause',prev=>{effects.clear(effects.combo);sounds.stop();return prev();});
 wrap('finish',async(prev,...args)=>{
  reset();
  const completed=await prev(...args);
  if(!completed?.result||!completed.current()||app.view!=='results')return completed;
  const cueName=resultCue(completed);
  if(cueName&&app.settings.resultSound!==false&&!document.hidden){
   sounds.play({resultCue:cueName},app.settings);
   if(app.settings.crowdSound===true)sounds.play({crowd:'applause'},app.settings);
  }
  const title=$('resultRank');
  title.dataset.reward=cueName||'';
  if(cueName)celebrate(title);
  if(cueName&&!reduced()&&!app.settings.reducedEffects&&options(app.settings).vfxIntensity>0&&app.settings.graphicsQuality>0)
   title.animate?.([{opacity:.55,transform:'scale(.88)'},{opacity:1,transform:'scale(1.05)',offset:.7},
    {opacity:1,transform:'scale(1)'}],{duration:320,easing:'ease-out'});
  return completed;
 });
 if(app.restartPracticeLoop)wrap('restartPracticeLoop',(...args)=>{reset();const [prev,...rest]=args;return prev(...rest);});
 // A released pointer capture is a release of that source, never of a second device.
 $('touchControls').addEventListener('lostpointercapture',e=>{if(e.target.closest?.('[data-lane]'))app.releaseSource('touch-'+e.pointerId,e.timeStamp);});
 const press=app.pressSource.bind(app);app.pressSource=(source,lane,stamp)=>{
  if(app.view==='game'&&(app.paused||app.finishing||!['play','practice'].includes(app.mode)))return;
  return press(source,lane,stamp);
 };
 document.documentElement.dataset.feedback33Ready='true';
}
const api={MAX_EFFECTS,MAX_SPARKS,MAX_VOICES,MAX_CACHE,STYLES,options,cue,referenceCue,resultCue,Effects,soundSpec,pcm,audiencePCM,SoundBank,install};
root.PulseFeedback33=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
