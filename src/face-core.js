/* V25: deterministic audio envelope and optional isolated-guide vowel estimates.
   Original local implementation; the optional voice guide is never mixed into playback. */
(function(root,factory){const api=factory();root.PulseFace=api;if(typeof module!=='undefined')module.exports=api;})(globalThis,function factory(){
'use strict';
const FPS=25,MAX_SECONDS=7200,MAX_SAMPLES=FPS*MAX_SECONDS+1;
const canonical=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s_\-]/g,'');
const MOUTH=['あ','a','aa','mouthopen','jawopen','openmouth'],BLINK=['まばたき','blink','eyesclose','eyeclose'];
// Relative jaw aperture, width adjustment and MMD/VRM names.
const SHAPES={
 A:[1,-.016,['あ','a','aa','visemeaa']],
 E:[.59,.025,['え','e','ee','visemee']],
 I:[.27,.042,['い','i','ih','visemeih']],
 O:[.82,-.036,['お','o','oh','visemeoh']],
 U:[.45,-.046,['う','u','ou','visemeou']]
};
const VOWELS=Object.freeze(Object.keys(SHAPES));
function num(x,d,min,max,label){if(x===undefined)return d;if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)throw Error(label+' hors plage.');return x;}
function validate(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Piste visage invalide.');
 if(!['off','audio','manual','viseme'].includes(raw.mode))throw Error('Mode visage inconnu.');
 const p={version:25,mode:raw.mode,duration:num(raw.duration,1,.01,MAX_SECONDS,'Durée visage'),offset:num(raw.offset,0,-30,30,'Décalage visage'),gain:num(raw.gain,1,0,3,'Gain visage'),maxOpen:num(raw.maxOpen,.8,0,1,'Ouverture maximale'),floor:num(raw.floor,.08,0,.8,'Seuil'),slot:num(raw.slot,-1,-1,3,'Danseur'),mouth:raw.mouth??'auto',blink:raw.blink??false,respectVmd:raw.respectVmd??true,sourceKind:raw.sourceKind??'mix',sourceAsset:raw.sourceAsset??null,sourceName:String(raw.sourceName||'').slice(0,180),sourceHash:raw.sourceHash??null,seed:num(raw.seed,25,0,2147483647,'Graine')};
 if(!Number.isInteger(p.slot)||!Number.isInteger(p.seed)||typeof p.mouth!=='string'||p.mouth.length>120||!p.mouth.trim())throw Error('Cible visage invalide.');
 if(typeof p.blink!=='boolean'||typeof p.respectVmd!=='boolean')throw Error('Protection visage invalide.');
 if(!['mix','voice-guide','manual'].includes(p.sourceKind)||p.sourceAsset!==null&&typeof p.sourceAsset!=='string'||p.sourceHash!==null&&!/^(sha256:)?[a-f\d]{64}$/.test(p.sourceHash))throw Error('Source visage invalide.');
 if(raw.envelope!==undefined&&raw.envelope!==null){const e=raw.envelope;if(e.fps!==FPS||!Array.isArray(e.values)||e.values.length>MAX_SAMPLES||!e.values.length||e.values.some(v=>!Number.isInteger(v)||v<0||v>255))throw Error('Enveloppe visage invalide.');const duration=num(e.duration,0,.01,MAX_SECONDS,'Durée de l’enveloppe');if(e.values.length!==Math.floor(duration*FPS)+1)throw Error('Longueur de l’enveloppe incohérente.');p.envelope={fps:FPS,duration,values:[...e.values]};}
 if(!Array.isArray(raw.keys??[])||(raw.keys||[]).length>10000)throw Error('Clés visage invalides.');
 p.keys=(raw.keys||[]).map(k=>({time:num(k.time,undefined,0,p.duration,'Instant de clé'),open:num(k.open,undefined,0,1,'Ouverture de clé')}));
 if(p.keys.some(k=>k.time===undefined||k.open===undefined))throw Error('Clé visage incomplète.');p.keys.sort((a,b)=>a.time-b.time);
 for(let i=1;i<p.keys.length;i++)if(p.keys[i].time-p.keys[i-1].time<1e-7)throw Error('Deux clés visage au même instant.');
 if(p.mode==='audio'&&!p.envelope)throw Error('Analyser un audio avant d’activer la bouche.');
 // A V25 track is left byte-compatible until an explicit viseme edit.
 if(raw.visemes!==undefined||p.mode==='viseme'){
  const cues=raw.visemes===undefined?[]:raw.visemes;
  if(!Array.isArray(cues)||cues.length>10000)throw Error('Piste de visèmes invalide.');
  p.version=26;
  p.visemes=cues.map(c=>{
   const from=num(c?.from,undefined,0,p.duration,'Début de voyelle');
   const to=num(c?.to,undefined,0,p.duration,'Fin de voyelle');
   if(!VOWELS.includes(c?.vowel)||!(to-from>=.00999999))throw Error('Voyelle A, E, I, O ou U et durée minimale de 10 ms attendues.');
   return {from,to,vowel:c.vowel,weight:num(c.weight,1,0,1,'Intensité de voyelle')};
  }).sort((a,b)=>a.from-b.from);
  for(let i=1;i<cues.length;i++)if(p.visemes[i].from<p.visemes[i-1].to)throw Error('Deux voyelles se chevauchent.');
 }
 if(raw.emotion!==undefined){
  if(!['joy','focus','gentle'].includes(raw.emotion))throw Error('Expression du visage inconnue.');
  p.version=27;
  p.emotion=raw.emotion;
 }
 return p;
}
function analyze(channels,sampleRate,voiceGuide=false){
 if(!Array.isArray(channels)||!channels.length||channels.length>2||channels.some(a=>!(a instanceof Float32Array)))throw Error('Une ou deux pistes PCM attendues.');
 if(!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>192000)throw Error('Fréquence audio non prise en charge.');
 const n=channels[0].length,duration=n/sampleRate;
 if(!n||duration>600||channels.some(a=>a.length!==n)||n*channels.length*4>134217728)throw Error('Analyse visage limitée à 10 minutes et 128 Mio PCM.');
 const count=Math.floor(duration*FPS)+1,energy=new Float64Array(count),hop=sampleRate/FPS;
 for(let i=0;i<count;i++){let e=0;const from=Math.max(0,Math.round(i*hop-hop/2)),to=Math.min(n,Math.round(i*hop+hop/2)),length=to-from;
  for(const ch of channels){let sum=0,square=0;for(let j=from;j<to;j++){const x=ch[j];if(!Number.isFinite(x))throw Error('Échantillon audio non fini.');sum+=x;square+=x*x;}if(length)e=Math.max(e,Math.sqrt(Math.max(0,square/length-(sum/length)**2)));}energy[i]=e;
 }
 const sorted=Array.from(energy).sort((a,b)=>a-b),reference=sorted[Math.floor((sorted.length-1)*.95)]||0,noise=Math.max(.001,Math.min(reference*.12,.015)),values=[];
 let value=0;for(const e of energy){const target=reference>.001?Math.max(0,Math.min(1,(e-noise)/(Math.max(reference,noise+.001)-noise))):0;const a=target>value?.7:.35;value+=(target-value)*a;values.push(Math.round(Math.min(1,value)*255));}values[0]=0;values[values.length-1]=0;
 const result={envelope:{fps:FPS,duration,values},reference,silent:reference<=.001,kind:'audio-envelope-not-phonemes'};
 if(voiceGuide===true)result.candidates=estimateVowels(channels,sampleRate,reference);
 return result;
}
// Approximate F1/F2 locations in Hz. The five visemes are broad visual
// categories. In particular U corresponds to the rounded "ou" sound.
const FORMANTS={A:[750,1350],E:[475,1950],I:[300,2400],O:[500,925],U:[300,725]};
function estimateVowels(channels,sampleRate,reference){
 // One 40 ms block per frame at 8 kHz. Average each input bin and keep
 // the strongest channel, so inverted stereo never cancels the voice.
 const size=320,hop=sampleRate/FPS,frames=Math.floor(channels[0].length/hop);
 const samples=new Float64Array(size),scratch=new Float64Array(size);
 const window=Float64Array.from(samples,(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(size-1)));
 const coeff=Float64Array.from({length:132},(_,i)=>2*Math.cos(2*Math.PI*i/size));
 const power=new Float64Array(coeff.length),smooth=new Float64Array(123);
 const cues=[];
 let run=null;
 function classify(){
  // Reject aperiodic frames before estimating the spectral envelope.
  let voiced=false;
  for(let lag=18;lag<=106&&!voiced;lag++){
   let corr=0,energy=0;
   for(let j=lag;j<size;j++){
    const a=samples[j],b=samples[j-lag];
    corr+=a*b;energy+=a*a+b*b;
   }
   voiced=2*corr>.52*energy;
  }
  if(!voiced)return null;
  for(let i=0;i<size;i++)samples[i]*=window[i];
  // Goertzel power at 25 Hz intervals, then smooth over nearby harmonics.
  for(let k=3;k<power.length;k++){
   const c=coeff[k];let a=0,b=0;
   for(let j=0;j<size;j++){const v=samples[j]+c*a-b;b=a;a=v;}
   power[k]=a*a+b*b-c*a*b;
  }
  let peak=0;
  for(let k=7;k<smooth.length;k++){
   let value=0;
   for(let j=-7;j<=7;j++)value+=power[k+j]*(8-Math.abs(j));
   smooth[k]=value;
   if(value>peak)peak=value;
  }
  const peaks=[];
  for(let k=8;k<smooth.length-1;k++){
   if(smooth[k]>.018*peak&&smooth[k]>smooth[k-1]&&smooth[k]>=smooth[k+1])peaks.push(k);
  }
  let best=0,label=null;
  for(const first of peaks){
   if(first>42)break;
   for(const second of peaks){
    if(second-first<11||second<22)continue;
    for(const vowel of VOWELS){
     const [f1,f2]=FORMANTS[vowel];
     const distance=(Math.log(first*FPS/f1)/.25)**2+(Math.log(second*FPS/f2)/.22)**2;
     const score=Math.sqrt(smooth[first]*smooth[second])/peak/(1+distance);
     if(distance<2&&score>best){best=score;label=vowel;}
    }
   }
  }
  return label;
 }
 function finish(end){
  if(!run||end-run.start<2)return;
  cues.push({from:run.start/FPS,to:end/FPS,vowel:run.vowel,weight:Math.round(run.sum*100/(end-run.start))/100});
 }
 for(let i=0;i<frames;i++){
  let energy=0;
  for(const ch of channels){
   let total=0,square=0,from=Math.round(i*hop);
   for(let j=0;j<size;j++){
    const to=Math.round((i+(j+1)/size)*hop);
    let sum=0;for(let k=from;k<to;k++)sum+=ch[k];
    const x=sum/(to-from);from=to;
    scratch[j]=x;total+=x;square+=x*x;
   }
   const mean=total/size,rms=Math.sqrt(Math.max(0,square/size-mean*mean));
   if(rms>energy){
    energy=rms;
    for(let j=0;j<size;j++)samples[j]=scratch[j]-mean;
   }
  }
  const vowel=energy>Math.max(.002,reference*.09)?classify():null;
  if(vowel!==run?.vowel){
   finish(i);run=vowel?{vowel,start:i,sum:0}:null;
  }
  if(run)run.sum+=Math.min(1,.35+.65*energy/Math.max(.002,reference));
 }
 finish(frames);
 return cues;
}
// Both lists are sorted, non-overlapping intervals. A partial conflict
// discards the entire estimate. Never split or move an authored cue.
function availableCues(track,candidates){
 const existing=track.visemes||[];
 let i=0;
 return candidates.filter(c=>{
  while(i<existing.length&&existing[i].to<=c.from)i++;
  return c.to<=track.duration&&(!existing[i]||existing[i].from>=c.to);
 });
}
function workerSource(){return 'const F=('+factory.toString()+')();onmessage=e=>{try{postMessage({ok:true,result:F.analyze(e.data.channels,e.data.sampleRate,e.data.voiceGuide)});}catch(x){postMessage({ok:false,error:x.message});}};';}
function visemeAt(p,time){
 const result={open:0,width:0,weights:{}};
 if(p?.mode!=='viseme'||!Number.isFinite(time)||time<0||time>=p.duration)return result;
 const t=time-p.offset,cues=p.visemes;
 let lo=0,hi=cues.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(cues[mid].from<=t)lo=mid+1;else hi=mid;}
 const cue=cues[lo-1];
 if(!cue||t>=cue.to)return result;
 const add=(c,w)=>{
  const v=c.vowel,a=Math.min(p.maxOpen,p.gain*c.weight)*w;
  result.open+=SHAPES[v][0]*a;
  result.width+=SHAPES[v][1]*a;
  result.weights[v]=(result.weights[v]||0)+a;
 };
 // At a shared boundary both cues use the same symmetric window. A gap
 // always returns to rest, even for syllables shorter than one frame.
 const attack=t-cue.from<cue.to-t;
 const neighbour=attack?cues[lo-2]:cues[lo];
 const connected=attack?neighbour?.to===cue.from:neighbour?.from===cue.to;
 const fade=Math.min(.04,(cue.to-cue.from)/2,connected?(neighbour.to-neighbour.from)/2:Infinity);
 const phase=Math.min(1,Math.min(t-cue.from,cue.to-t)/fade);
 const u=connected?.5+.5*phase:phase,mix=u*u*(3-2*u);
 add(cue,mix);
 if(connected&&mix<1)add(neighbour,1-mix);
 return result;
}
function sample(p,time){
 if(!p||p.mode==='off'||!Number.isFinite(time)||time<0||time>=p.duration)return 0;
 if(p.mode==='viseme')return visemeAt(p,time).open;
 const t=time-p.offset;if(t<0)return 0;let v=0;
 if(p.mode==='audio'&&p.envelope){const e=p.envelope;if(t>=e.duration)return 0;const at=t*e.fps,i=Math.floor(at),f=at-i;v=((e.values[i]||0)*(1-f)+(e.values[i+1]||0)*f)/255;v=Math.max(0,(v-p.floor)/(1-p.floor));}
 else if(p.mode==='manual'&&p.keys.length){const ks=p.keys;if(t<ks[0].time||t>ks.at(-1).time)return 0;let lo=0,hi=ks.length-1;while(lo+1<hi){const m=(lo+hi)>>1;if(ks[m].time<=t)lo=m;else hi=m;}const a=ks[lo],b=ks[hi];v=a===b?a.open:a.open+(b.open-a.open)*Math.max(0,Math.min(1,(t-a.time)/(b.time-a.time||1)));}
 return Math.min(p.maxOpen,Math.max(0,v*p.gain));
}
// PMX morph tables are immutable for the life of a loaded model. Reuse
// their normalized names instead of indexing once per vowel per frame.
const nameMaps=new WeakMap();
function pick(model,target,aliases){
 const all=model.pmx?.morphs||[];
 if(target&&target!=='auto')return all.find(m=>m.name===target)||null;
 let byName=nameMaps.get(all);
 if(!byName){byName=new Map(all.map(m=>[canonical(m.name),m]));nameMaps.set(all,byName);}
 for(const a of aliases)if(byName.has(a))return byName.get(a);
 return null;
}
function touches(model,motion,target){
 if(!motion?.morphTracks||!target)return false;const all=model.pmx.morphs;
 // A user-selected group can contain a VMD-driven leaf and vice versa.
 // Traverse both graphs once, including nested groups and cyclic input.
 const closure=new Set(),seen=new Set();
 function visit(start,visited){
  const pending=[start];
  while(pending.length){
   const m=pending.pop();
   if(!m||visited.has(m))continue;
   if(visited===seen&&closure.has(m))return true;
   visited.add(m);
   if(m.type===0)for(const item of m.items)pending.push(all[item.index]);
  }
  return false;
 }
 visit(target,closure);
 for(const name of motion.morphTracks.keys())if(visit(model.morphByName.get(name),seen))return true;
 return false;
}
function blinkValue(time,seed,slot){if(time<0)return 0;const period=3.4+((seed+slot*17)%13)*.11,phase=((time+slot*.7)%period+period)%period;const x=(phase-1.7)/.075;return Math.abs(x)<1?(1-Math.abs(x)):0;}
function express(pose,emotion,amount){
 // Keep vowel aperture and width intact. Convey the expression through
 // eyelids, lash inclination and cheeks, including over a sustained vowel.
 const [slope,soften,lift]=emotion==='joy'?[-.15,.22,1]:
  emotion==='focus'?[.36,.15,-.15]:[.13,.37,.45];
 pose.slope=amount*slope;
 pose.soften=amount*soften;
 pose.lift=amount*lift;
}
// Built-in rigs have geometry instead of named PMX morphs. An authored face
// track (including 'off') takes full ownership. Energy never invents speech.
function expression(track,time,{show,slot=0,lead=0,seed=0,reduceMotion=false}={}){
 const pose={open:0,blink:0,smile:0,gaze:0};
 if(!Number.isFinite(time)||time<0)return pose;
 if(track){
  if(track.mode==='off'||time>=track.duration)return pose;
  if(slot===(track.slot<0?lead:track.slot)){
   if(track.mode==='viseme'){
    const shape=visemeAt(track,time);
    pose.open=shape.open;pose.width=shape.width;
   }else pose.open=sample(track,time);
   if(track.emotion)express(pose,track.emotion,1);
  }
  if(track.blink&&!reduceMotion)pose.blink=blinkValue(time,track.seed,slot);
  return pose;
 }
 const section=show?.section;
 if(!section||reduceMotion||time>=section.to)return pose;
 const u=Math.max(0,Math.min(1,(time-section.from)*4,(section.to-time)*4));
 const fade=u*u*(3-2*u);
 const energy=show.dances[slot]?.energy??section.energy;
 const accent=.5+.5*Math.cos(show.beat*Math.PI);
 const target=show.positions[lead]?.[0]??0,x=show.positions[slot]?.[0]??0;
 // Fade at both ends of a phrase so a lead change never snaps the gaze.
 pose.gaze=fade*(slot===lead?.45*Math.sin(show.beat*Math.PI/4):Math.tanh(target-x));
 pose.smile=fade*energy*(section.role==='chorus'?.85+.15*accent:section.role==='silence'?0:.35+.18*accent);
 pose.blink=fade*blinkValue(time,Math.abs(seed),slot);
 if(section.role!=='silence'){
  const mood=section.role==='chorus'?'joy':['build','solo'].includes(section.role)?'focus':'gentle';
  express(pose,mood,fade*(.45+.55*energy));
 }
 return pose;
}
function apply(model,pose,plan,time,{current=null,previous=null,slot=0,lead=0,reduceMotion=false}={}){
 if(!plan||plan.mode==='off'){model.faceDiagnostic=null;return;}
 const mouth=pick(model,plan.mouth,MOUTH),blink=pick(model,'auto',BLINK),selected=slot===(plan.slot<0?lead:plan.slot),motions=[current,previous];
 const targets=new Map();
 let fallback=false,missing=false;
 if(plan.mode==='viseme'){
  const {weights}=visemeAt(plan,time);
  for(const vowel of VOWELS){
   const [aperture,,aliases]=SHAPES[vowel];
   const exact=plan.mouth==='auto'?pick(model,'auto',aliases):null;
   const target=exact||mouth,w=weights[vowel]||0;
   if(!target){if(w)missing=true;continue;}
   if(!exact&&w)fallback=true;
   targets.set(target,(targets.get(target)||0)+w*(exact?1:aperture));
  }
 }else if(mouth)targets.set(mouth,sample(plan,time));
 // Keep the entire articulation under VMD control if it owns even one
 // vowel. Otherwise two different phonemes could drive the same lips.
 const blocked=plan.respectVmd&&[...targets.keys()].some(target=>motions.some(m=>touches(model,m,target)));
 if(!blocked&&(selected||plan.mode!=='viseme'))for(const [target,value]of targets)pose.morphs.set(target.name,selected?value:0);
 const blinkBlocked=blink&&plan.respectVmd&&motions.some(m=>touches(model,m,blink));
 if(plan.blink&&blink&&!blinkBlocked)pose.morphs.set(blink.name,reduceMotion||time>=plan.duration?0:blinkValue(time,plan.seed,slot));
 const names=[...targets.keys()].map(m=>m.name),active=names.filter(name=>pose.morphs.get(name)>0);
 model.faceDiagnostic={mouth:active.join(' + ')||names[0]||null,missing:missing||!names.length,selected,blocked,fallback,open:active.reduce((a,name)=>a+pose.morphs.get(name),0),blink:blink?.name||null};
}
return {FPS,validate,analyze,workerSource,sample,apply,pick,touches,blinkValue,expression,VOWELS,visemeAt,availableCues};
});
