/* V25: deterministic audio envelope and optional isolated-guide vowel estimates.
   Original local implementation; the optional voice guide is never mixed into playback. */
(function(root,factory){
 const speech=root.PulseSpeech||(typeof require==='function'?require('./spoken-shapes.js'):null);
 const api=factory(speech);
 root.PulseFace=api;
 if(typeof module!=='undefined')module.exports=api;
})(globalThis,function factory(speech){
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
 U:[.45,-.046,['う','u','ou','visemeou']],
 MBP:[0,-.013,['ん','mbp','visemepp','mouthclose']],
 FV:[.105,.006,['fv','visemeff']],
 L:[.38,.014,['l','visemenn','visemedd']],
 S:[.125,.032,['s','visemess']],
 CH:[.31,-.024,['ch','visemech']]
};
const VOWELS=Object.freeze(['A','E','I','O','U']);
const ARTICULATIONS=Object.freeze(Object.keys(SHAPES));
const MOODS={
 joy:[-.15,.22,1,['にこり','笑い','joy','happy','smile']],
 focus:[.36,.15,-.15,['真面目','まじめ','focus','determined']],
 gentle:[.13,.37,.45,['穏やか','gentle','relaxed']],
 surprise:[.06,-.12,.15,['びっくり','驚き','surprise','surprised']],
 sorrow:[-.32,.28,-.45,['困る','悲しみ','sorrow','sad']],
 anger:[.5,.27,-.23,['怒り','anger','angry']]
};
const EMOTIONS=Object.freeze(Object.keys(MOODS));
const LOOK={
 left:['視線左','lookleft'],right:['視線右','lookright'],
 up:['視線上','lookup'],down:['視線下','lookdown']
};
const CHANNELS=Object.freeze([...ARTICULATIONS,...EMOTIONS,...Object.keys(LOOK),'blink']);
function num(x,d,min,max,label){if(x===undefined)return d;if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)throw Error(label+' hors plage.');return x;}
// Editors may add a feature to an existing track. Only at file boundaries
// must that feature fit the schema originally declared by the writer.
const TRACK_VERSIONS=Object.freeze([25,26,27,28]);
function readTrack(raw){
 const track=validate(raw);
 if(raw.version!==undefined&&track.version>raw.version)
  throw Error('Piste visage V'+raw.version+' incompatible avec ces données. Version minimale V'+track.version+'.');
 return track;
}
function readDocument(raw,duration){
 if(raw?.format!=='DIVA-PULSE-FACE'||!TRACK_VERSIONS.includes(raw.version))
  throw Error('Format de piste visage inconnu. Choisir un fichier DIVA-PULSE-FACE V25 à V28.');
 if(!raw.track||typeof raw.track!=='object'||Array.isArray(raw.track))throw Error('Piste visage absente du document.');
 const track=readTrack({...raw.track,duration,sourceAsset:null});
 if((raw.track.version??track.version)>raw.version)
  throw Error('Version de piste visage supérieure à celle du document V'+raw.version+'.');
 return track;
}
function validate(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Piste visage invalide.');
 if(raw.format!==undefined)throw Error('Format de piste visage inattendu. Le format se déclare sur le document.');
 if(raw.version!==undefined&&!TRACK_VERSIONS.includes(raw.version))throw Error('Version de piste visage inconnue. Versions acceptées de 25 à 28.');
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
   if(!ARTICULATIONS.includes(c?.vowel)||!(to-from>=.00999999))throw Error('Visème connu et durée minimale de 10 ms attendus.');
   return {from,to,vowel:c.vowel,weight:num(c.weight,1,0,1,'Intensité de voyelle')};
  }).sort((a,b)=>a.from-b.from);
  for(let i=1;i<cues.length;i++)if(p.visemes[i].from<p.visemes[i-1].to)throw Error('Deux voyelles se chevauchent.');
 }
 if(raw.emotion!==undefined){
  if(!EMOTIONS.includes(raw.emotion))throw Error('Expression du visage inconnue.');
  p.version=27;
  p.emotion=raw.emotion;
 }
 if(p.visemes?.some(c=>!VOWELS.includes(c.vowel))||EMOTIONS.indexOf(p.emotion)>2)p.version=28;
 if(raw.channels!==undefined){
  if(!raw.channels||typeof raw.channels!=='object'||Array.isArray(raw.channels))throw Error('Correspondances visage invalides.');
  p.version=28;p.channels={};
  for(const [key,name] of Object.entries(raw.channels)){
   if(!CHANNELS.includes(key)||typeof name!=='string'||!name.trim()||name.length>120||/[\x00-\x1f]/.test(name))
    throw Error('Morph du visage invalide.');
   p.channels[key]=name;
  }
 }
 if(raw.acting!==undefined){
  const a=raw.acting;
  if(!a||typeof a!=='object'||typeof a.auto!=='boolean'||!Array.isArray(a.keys)||a.keys.length>2000)
   throw Error('Piste d’expressions invalide.');
  p.version=28;
  const keys=a.keys.map(k=>{
   const time=num(k?.time,undefined,0,p.duration,'Instant du regard');
   if(time===undefined||k.emotion!=='neutral'&&!EMOTIONS.includes(k.emotion))throw Error('Clé d’expression incomplète.');
   return {time,emotion:k.emotion,amount:num(k.amount,1,0,1,'Expression'),x:num(k.x,0,-1,1,'Regard horizontal'),y:num(k.y,0,-1,1,'Regard vertical')};
  }).sort((a,b)=>a.time-b.time);
  for(let i=1;i<keys.length;i++)if(keys[i].time-keys[i-1].time<1e-7)throw Error('Deux expressions au même instant.');
  p.acting={auto:a.auto,intensity:num(a.intensity,1,0,1,'Intensité globale'),rate:num(a.rate,1,.4,2,'Rythme des clignements'),keys};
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
 if(voiceGuide===true)result.candidates=estimateVowels(channels,sampleRate,reference,result);
 return result;
}
// Approximate F1/F2 locations in Hz. The five visemes are broad visual
// categories. In particular U corresponds to the rounded "ou" sound.
const FORMANTS={A:[750,1350],E:[475,1950],I:[300,2400],O:[500,925],U:[300,725]};
// A 32 ms linear-prediction window advances every 10 ms. Detect voiced
// intervals first. Only the harmonic envelope suggests a visual vowel.
// These are editable hypotheses. No words are inferred or transcribed.
function speechCues(pcm,reference,steady){
 const size=256,step=80,order=10,bins=69;
 const window=Float64Array.from({length:size},(_,i)=>.54-.46*Math.cos(2*Math.PI*i/(size-1)));
 const sample=new Float64Array(size),ac=new Float64Array(order+1);
 const lpc=new Float64Array(order+1),prev=new Float64Array(order+1);
 const spectrum=new Float64Array(bins);
 const coef=Float64Array.from({length:bins},(_,i)=>2*Math.cos(2*Math.PI*(i*50+100)/8000));
 const frames=[];
 function identify(pos){
  const first=pos-size/2;
  let energy=0,avg=0;
  for(let i=0;i<size;i++){
   const x=pcm[first+i]||0;
   avg+=x;energy+=x*x;
  }
  avg/=size;
  const rms=Math.sqrt(Math.max(0,energy/size-avg*avg));
  if(rms<Math.max(.002,reference*.052))return null;
  let periodic=false;
  for(let lag=18;lag<=108;lag++){
   let c=0,e=0;
   for(let j=lag;j<size;j+=2){
    const a=pcm[first+j]||0,b=pcm[first+j-lag]||0;
    c+=a*b;e+=a*a+b*b;
   }
   if(e>0&&2*c>.4*e){periodic=true;break;}
  }
  if(!periodic)return null;
  for(let i=0;i<size;i++)
   sample[i]=((pcm[first+i]||0)-.93*(pcm[first+i-1]||0)-.07*avg)*window[i];
  for(let k=0;k<=order;k++){
   let v=0;
   for(let i=k;i<size;i++)v+=sample[i]*sample[i-k];
   ac[k]=v;
  }
  // Levinson-Durbin recursion. A single tone collapses to two poles.
  let error=ac[0];
  if(error<1e-10)return null;
  lpc.fill(0);lpc[0]=1;
  for(let k=1;k<=order;k++){
   let sum=ac[k];
   for(let i=1;i<k;i++)sum+=lpc[i]*ac[k-i];
   const gain=-sum/error;
   if(!Number.isFinite(gain)||Math.abs(gain)>=1)return null;
   prev.set(lpc);
   for(let i=1;i<k;i++)lpc[i]+=gain*prev[k-i];
   lpc[k]=gain;
   error*=1-gain*gain;
   if(error<ac[0]*.001)return null;
  }
  for(let i=0;i<bins;i++){
   const cos=coef[i];
   let u=0,v=0;
   for(let k=0;k<=order;k++){
    const step=lpc[k]+cos*u-v;
    v=u;u=step;
   }
   spectrum[i]=1/Math.max(1e-9,u*u+v*v-cos*u*v);
  }
  const peaks=[];
  for(let k=2;k<bins-1;k++){
   if(spectrum[k]>spectrum[k-1]&&spectrum[k]>=spectrum[k+1]){
    const a=spectrum[k-1],b=spectrum[k],c=spectrum[k+1];
    peaks.push(100+50*(k+.5*(a-c)/(a-2*b+c)));
   }
  }
  const f1=peaks[0],f2=peaks.find(v=>v>Math.max(690,f1+230));
  if(!(f1<=1150&&f2&&f2<3270))return null;
  // A low nasal resonance without a second strong peak often occurs
  // with closed lips. Leave it unlabelled rather than suggesting U.
  const balance=spectrum[Math.round((f2-100)/50)]/spectrum[Math.round((f1-100)/50)];
  if(f1<290&&balance<.22)return null;
  const vowel=f1>625?'A':
     f2>1670?(f1<445?'I':'E'):
     f2>1350?(f1<380&&balance<.12?'U':f1>505||f1<485&&balance>.75?'E':'A'):
     f1<412?'U':'O';
  return {vowel,rms};
 }
 for(let pos=step/2;pos<=pcm.length-step/2;pos+=step)frames.push(identify(pos));
 const labels=[];
 // Stabilise isolated harmonic jumps without extending past a pause.
 for(let i=0;i<frames.length;i++){
  const weights={A:0,E:0,I:0,O:0,U:0};
  let active=0,top=0,best=null,energy=0;
  for(let j=-2;j<=2;j++){
   const f=frames[i+j];if(!f)continue;
   energy=Math.max(energy,f.rms);active++;
   const w=weights[f.vowel]+=3-Math.abs(j);
   if(w>top){top=w;best=f.vowel;}
  }
  labels.push(active>=3&&top>=4?{vowel:best,energy}:null);
 }
 // Reject isolated 40 ms bursts, including a burst surrounded by silence.
 // A 32 ms window alone would let either neighbour inherit its energy.
 const voiced=new Uint8Array(labels.length);
 for(let i=0;i<labels.length;i++){
  let power=0;
  for(let j=i*step;j<(i+1)*step;j++)power+=pcm[j]*pcm[j];
  if(power/step>Math.max(.002,reference*.05)**2)voiced[i]=1;
 }
 const out=[];
 for(let i=0;i<labels.length;){
  const head=labels[i];
  if(!head){i++;continue;}
  let j=i,sum=0;
  while(j<labels.length&&labels[j]?.vowel===head.vowel)sum+=labels[j++].energy;
  let full=0;
  for(let k=Math.max(0,i-2);k<Math.min(j+2,voiced.length);k++)full+=voiced[k];
  if(j-i>=4&&full>=5&&sum/(j-i)>reference*.15)out.push({from:i/100,to:j/100,vowel:head.vowel,
      weight:Math.round(100*Math.min(1,.35+.65*sum/(j-i)/Math.max(.002,reference)))/100});
  i=j;
 }
 // Long stable vowels are resolved better by the narrow harmonic bins.
 // Keep their exact boundaries, and use the short estimator in gaps.
 const sustained=steady.filter(c=>c.to-c.from>=.159999);
 const accepted=availableCues({visemes:sustained,duration:pcm.length/8000},out);
 const merged=[...sustained,...accepted].sort((a,b)=>a.from-b.from);
 const gaps=availableCues({visemes:merged,duration:pcm.length/8000},steady.filter(c=>c.weight>=.47));
 return [...merged,...gaps].sort((a,b)=>a.from-b.from).slice(0,10000);
}
function estimateVowels(channels,sampleRate,reference,result){
 // One 40 ms block per frame at 8 kHz. Average each input bin and keep
 // the strongest channel, so inverted stereo never cancels the voice.
 const size=320,hop=sampleRate/FPS,frames=Math.floor(channels[0].length/hop);
 const pcm=new Float32Array(frames*size);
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
  if(energy>0)pcm.set(samples,i*size);
  const vowel=energy>Math.max(.002,reference*.09)?classify():null;
  if(vowel!==run?.vowel){
   finish(i);run=vowel?{vowel,start:i,sum:0}:null;
  }
  if(run)run.sum+=Math.min(1,.35+.65*energy/Math.max(.002,reference));
 }
 finish(frames);
 if(speech)result.speech=speech.analyze(pcm);
 return frames<2?[]:speechCues(pcm,reference,cues);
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
function workerSource(){return 'const F=('+factory.toString()+')('+(speech?speech.workerSource():'null')+');onmessage=e=>{try{postMessage({ok:true,result:F.analyze(e.data.channels,e.data.sampleRate,e.data.voiceGuide)});}catch(x){postMessage({ok:false,error:x.message});}};';}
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
 if(target&&target!=='auto')return model.morphByName?.get(target)||all.find(m=>m.name===target)||null;
 let byName=nameMaps.get(all);
 if(!byName){byName=new Map(all.map(m=>[canonical(m.name),m]));nameMaps.set(all,byName);}
 for(const a of aliases)if(byName.has(a))return byName.get(a);
 return null;
}
// A face group and a VMD track may share leaves several levels down.
// Flatten the protected side once per pose (once per clip for export).
function occupied(model,morphs){
 const all=model.pmx?.morphs||[],found=new Set(),pending=[];
 for(const m of morphs)if(m)pending.push(m);
 while(pending.length){
  const m=pending.pop();
  if(!m||found.has(m))continue;
  found.add(m);
  if(m.type===0)for(const item of m.items)pending.push(all[item.index]);
 }
 return found;
}
function ownership(model,motions){
 const roots=new Set();
 for(const motion of motions)if(motion?.morphTracks)
  for(const name of motion.morphTracks.keys())roots.add(model.morphByName?model.morphByName.get(name):pick(model,name,[]));
 return occupied(model,roots);
}
function shares(model,target,set){
 if(!target||!set.size)return false;
 if(set.has(target))return true;
 if(target.type===0)for(const member of occupied(model,[target]))if(set.has(member))return true;
 return false;
}
function touches(model,motion,target){
 return !!target&&shares(model,target,ownership(model,[motion]));
}
function blinkValue(time,seed,slot){if(time<0)return 0;const period=3.4+((seed+slot*17)%13)*.11,phase=((time+slot*.7)%period+period)%period;const x=(phase-1.7)/.075;return Math.abs(x)<1?(1-Math.abs(x)):0;}
function express(pose,emotion,amount){
 const [slope,soften,lift]=MOODS[emotion];
 pose.slope=(pose.slope||0)+amount*slope;
 pose.soften=(pose.soften||0)+amount*soften;
 pose.lift=(pose.lift||0)+amount*lift;
}
const smooth=v=>v*v*(3-2*v);
function actingAt(track,time,slot=0,reduceMotion=false){
 const a=track?.acting,out={weights:{},x:0,y:0};
 if(!track||track.mode==='off'||time<0||time>=track.duration||!Number.isFinite(time))return out;
 if(!a){if(track.emotion)out.weights[track.emotion]=1;return out;}
 function add(emotion,amount){
  if(amount>0&&emotion!=='neutral')out.weights[emotion]=(out.weights[emotion]||0)+amount*a.intensity;
 }
 const keys=a.keys;
 let lo=0,hi=keys.length;
 while(lo<hi){const i=(lo+hi)>>1;if(keys[i].time<=time)lo=i+1;else hi=i;}
 if(lo){
  // Authored keys run on the song clock. A voice offset moves only lips
  // and automatic emphasis. It cannot retime a manual acting decision.
  const prev=keys[lo-1],next=keys[lo]||prev;
  const mix=prev===next?0:smooth((time-prev.time)/(next.time-prev.time));
  add(prev.emotion,prev.amount*(1-mix));add(next.emotion,next.amount*mix);
  if(!reduceMotion){
   out.x=(prev.x+(next.x-prev.x)*mix)*a.intensity;
   out.y=(prev.y+(next.y-prev.y)*mix)*a.intensity;
  }
 }else if(a.auto&&!reduceMotion){
  const level=t=>{
   const e=track.envelope;
   if(!e)return sample(track,t);
   const v=(t-track.offset)*e.fps;
   if(v<0||v>=e.values.length)return 0;
   const i=Math.floor(v),f=v-i;
   return (e.values[i]*(1-f)+(e.values[i+1]||0)*f)/255;
  };
  const strength=(level(time-.08)+level(time)*2+level(time+.08))*.25;
  const rise=Math.max(0,strength-level(time-.18));
  const phase=time*1.6+slot*1.9+(track.seed%17);
  if(track.emotion)add(track.emotion,.25+.75*strength);
  else{
   const accent=Math.min(1,rise*1.5);
   add('surprise',.48*accent);
   add('joy',strength*(1-.48*accent));
   add('gentle',.35*(1-strength)*(1-.48*accent));
  }
  out.x=Math.sin(phase)*a.intensity*(.28+.28*strength);
  out.y=Math.sin(phase*.47)*a.intensity*.18;
 }else if(track.emotion)add(track.emotion,1);
 return out;
}
function blinkAt(track,time,slot,reduceMotion){
 if(!track.blink||reduceMotion||time<0||time>=track.duration)return 0;
 const rate=track.acting?.rate||1;
 // Vary the period, keeping eyelid closure under 150 ms.
 const scaled=time*rate,blink=blinkValue(scaled,track.seed,slot);
 return rate>=1?blink:Math.max(0,1-(1-blink)/rate);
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
   if(track.acting||track.emotion){
    const act=actingAt(track,time,slot,reduceMotion);
    pose.gaze=act.x;pose.vertical=act.y;
    for(const [key,value] of Object.entries(act.weights))express(pose,key,value);
   }
  }
  pose.blink=blinkAt(track,time,slot,reduceMotion);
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
function apply(model,pose,plan,time,{current=null,previous=null,slot=0,lead=0,reduceMotion=false,owned=null}={}){
 if(!plan||plan.mode==='off'){model.faceDiagnostic=null;return;}
 const mapped=(key,aliases)=>pick(model,plan.channels?.[key]||'auto',aliases);
 const mouth=pick(model,plan.mouth,MOUTH),blink=mapped('blink',BLINK),selected=slot===(plan.slot<0?lead:plan.slot),motions=[current,previous];
 const targets=new Map();
 let fallback=false,missing=false;
 if(plan.mode==='viseme'){
  const {weights}=visemeAt(plan,time);
  for(const vowel of plan.version>=28?ARTICULATIONS:VOWELS){
   const [aperture,,aliases]=SHAPES[vowel];
   const exact=plan.channels?.[vowel]||plan.mouth==='auto'?mapped(vowel,aliases):null;
   const target=exact||mouth,w=weights[vowel]||0;
   if(!target){if(w)missing=true;continue;}
   if(!exact&&w)fallback=true;
   targets.set(target,(targets.get(target)||0)+w*(exact?1:aperture));
  }
 }else if(mouth)targets.set(mouth,sample(plan,time));
 // Keep the entire articulation under VMD control if it owns even one
 // vowel. Otherwise two different phonemes could drive the same lips.
 const protectedSet=plan.respectVmd?owned||ownership(model,motions):new Set();
 const blocked=plan.respectVmd&&[...targets.keys()].some(target=>shares(model,target,protectedSet));
 if(!blocked&&(selected||plan.mode!=='viseme'))for(const [target,value]of targets)pose.morphs.set(target.name,selected?value:0);
 const blinkBlocked=blink&&shares(model,blink,protectedSet);
 if(plan.blink&&blink&&!blinkBlocked&&!targets.has(blink))pose.morphs.set(blink.name,blinkAt(plan,time,slot,reduceMotion));
 const actingBlocked=[],unmapped=[];
 if(selected&&(plan.acting||plan.emotion)){
  const reserved=occupied(model,[...targets.keys(),blink,pick(model,'auto',BLINK)]);
  const act=actingAt(plan,time,slot,reduceMotion);
  const desired={...act.weights,left:-act.x,right:act.x,up:act.y,down:-act.y};
  const acting=new Map();
  for(const [key,w] of Object.entries(desired)){
   if(w<=0)continue;
   const target=mapped(key,LOOK[key]||MOODS[key][3]);
   if(!target){unmapped.push(key);continue;}
   // Never turn a mapped eye closure into a permanently closed expression,
   // or let the expression pass drive a lip target a second time.
   if(shares(model,target,reserved)||shares(model,target,protectedSet)){
    actingBlocked.push(key);continue;
   }
   acting.set(target.name,Math.min(1,(acting.get(target.name)||0)+w));
  }
  for(const [name,value] of acting)pose.morphs.set(name,value);
 }
 const names=[...targets.keys()].map(m=>m.name),active=names.filter(name=>pose.morphs.get(name)>0);
 model.faceDiagnostic={actingBlocked,unmapped,mouth:active.join(' + ')||names[0]||null,missing:missing||!names.length,selected,blocked,fallback,open:active.reduce((a,name)=>a+pose.morphs.get(name),0),blink:blink?.name||null};
}
return {FPS,validate,readTrack,readDocument,analyze,workerSource,sample,apply,pick,touches,blinkValue,expression,ownership,VOWELS,ARTICULATIONS,EMOTIONS,CHANNELS,visemeAt,availableCues,actingAt,blinkAt};
});
