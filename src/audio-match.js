/* V26 original local acoustic resemblance descriptor. NOT an identity proof.
   Spectral shape + relative amplitude; no network, catalog lookup or copyrighted audio. */
(function(root,factory){const api=factory();root.PulseAudioMatch=api;if(typeof module!=='undefined')module.exports=api;})(globalThis,function factory(){
'use strict';
const RATE=11025,FPS=20,N=1024,BANDS=12,MAX_SECONDS=600;
const LIMITS=[45,90,150,240,380,600,900,1350,2000,2800,3700,4600,5513];
function validate(p){
 if(!p||p.version!==26||p.rate!==FPS||p.bands!==BANDS||!Number.isFinite(p.duration)||p.duration<.1||p.duration>MAX_SECONDS+.01)throw Error('Empreinte acoustique incompatible.');
 const count=Math.ceil(p.duration*FPS);
 if(p.chroma!==undefined){
  const c=p.chroma;
  if(c?.version!==1||c.rate!==FPS||typeof c.levels!=='string'||c.levels.length!==count*12||/[^#-~]/.test(c.levels))
   throw Error('Empreinte mélodique incompatible.');
 }
 if(p.detail!==undefined){
  const d=p.detail;
  if(d?.version!==1||d.rate!==200||typeof d.levels!=='string'||d.levels.length!==Math.ceil(p.duration*d.rate)||/[^#-~]/.test(d.levels))
   throw Error('Empreinte acoustique fine incompatible.');
 }
 if(!Array.isArray(p.energy)||p.energy.length!==count||!Array.isArray(p.spectrum)||p.spectrum.length!==count*BANDS)throw Error('Taille de l’empreinte acoustique invalide.');
 if(p.energy.some(x=>!Number.isInteger(x)||x<0||x>255)||p.spectrum.some(x=>!Number.isInteger(x)||x<0||x>255))throw Error('Valeur acoustique invalide.');
 return p;
}
function fft(re,im){
 for(let i=1,j=0;i<N;i++){let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];}}
 for(let size=2;size<=N;size<<=1){const angle=-2*Math.PI/size,wr=Math.cos(angle),wi=Math.sin(angle);for(let start=0;start<N;start+=size){let ar=1,ai=0;for(let j=0;j<size/2;j++){const a=start+j,b=a+size/2,tr=ar*re[b]-ai*im[b],ti=ar*im[b]+ai*re[b];re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;const x=ar*wr-ai*wi;ai=ar*wi+ai*wr;ar=x;}}}
}
// Sum pitch classes across octaves. Interpolate each FFT bin between two
// neighbouring semitones. We compare energy, so antiphase stereo remains audible.
function pitchBins(){
 const bins=[];
 for(let k=1;k<N/2;k++){
  const hz=k*RATE/N;
  if(hz<130||hz>3100)continue;
  const note=69+12*Math.log2(hz/440),lo=Math.floor(note);
  bins.push({k,p:lo%12,q:(lo+1)%12,w:note-lo});
 }
 return bins;
}
function pitchAgreement(source,target,offset){
 if(!source.chroma||!target.chroma)return null;
 const a=source.chroma.levels,b=target.chroma.levels;
 const shift=offset*FPS,lo=Math.floor(shift),t=shift-lo;
 const frames=new Float32Array(source.energy.length);
 let total=0,active=0,count=0,sum=0,min=1,at=0;
 const size=2*FPS;
 // A four-bar change can be hidden in the mean of a whole track. Evaluate
 // each two-second window with at least one full second of shared signal.
 for(let i=0;i<frames.length;i++){
  const j=i+lo;
  if(j>=0&&j+1<target.energy.length&&source.energy[i]>13&&
     target.energy[j]*(1-t)+target.energy[j+1]*t>13){
   let dot=0,xx=0,yy=0;
   for(let p=0;p<12;p++){
    const x=a.charCodeAt(12*i+p)-35;
    const k=12*j+p;
    const y=(1-t)*b.charCodeAt(k)+t*b.charCodeAt(k+12)-35;
    dot+=x*y;xx+=x*x;yy+=y*y;
   }
   if(xx&&yy){
    // Store (cosine + 1) so absence and orthogonal spectra stay distinct.
    frames[i]=1+Math.min(1,dot/Math.sqrt(xx*yy));
    total+=frames[i]-1;active++;count++;sum+=frames[i]-1;
   }
  }
  if(i>=size&&frames[i-size]){count--;sum-=frames[i-size]-1;}
  if(i>=size-1&&count>=FPS&&sum/count<min){min=sum/count;at=(i-size+1)/FPS;}
 }
 if(active<3*FPS)return null;
 return {average:+(total/active).toFixed(4),minimum:+min.toFixed(4),at};
}
function analyze(channels,sampleRate=RATE){
 if(sampleRate!==RATE||!Array.isArray(channels)||channels.length<1||channels.length>2||channels.some(x=>!(x instanceof Float32Array)))throw Error('PCM 11025 Hz mono/stéréo attendu.');
 const length=channels[0].length,duration=length/RATE;if(length<RATE*.1||duration>MAX_SECONDS+.01||channels.some(x=>x.length!==length))throw Error('Analyse acoustique : 0,1 seconde à 10 minutes.');
 for(const ch of channels)for(const x of ch)if(!Number.isFinite(x))throw Error('Échantillon acoustique non fini.');
 const count=Math.ceil(duration*FPS),energies=new Float64Array(count),spectrum=[],hann=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(N-1))),bins=new Int8Array(N/2+1);bins.fill(-1);
 for(let k=1;k<bins.length;k++){const hz=k*RATE/N;for(let b=0;b<BANDS;b++)if(hz>=LIMITS[b]&&hz<LIMITS[b+1]){bins[k]=b;break;}}
 const re=new Float64Array(N),im=new Float64Array(N),power=new Float64Array(BANDS);
 const pitches=pitchBins(),chord=new Float64Array(12);
 let tones='';
 for(let frame=0;frame<count;frame++){
  chord.fill(0);
  const center=Math.round((frame+.5)*RATE/FPS),from=center-(N>>1);power.fill(0);let energy=0;
  for(const ch of channels){let sum=0,mean=0,n=0;for(let i=0;i<N;i++){const at=from+i,x=at>=0&&at<length?ch[at]:0;re[i]=x;mean+=x;n++;}mean/=n;
   for(let i=0;i<N;i++){const x=re[i]-mean;sum+=x*x;re[i]=x*hann[i];im[i]=0;}energy+=sum/N;fft(re,im);
   for(let k=1;k<bins.length;k++)if(bins[k]>=0)power[bins[k]]+=re[k]*re[k]+im[k]*im[k];
   for(const {k,p,q,w} of pitches){
    const value=re[k]*re[k]+im[k]*im[k];
    chord[p]+=value*(1-w);chord[q]+=value*w;
   }
  }
  const norm=chord.reduce((a,b)=>a+b,0)||1;
  for(const x of chord)tones+=String.fromCharCode(35+Math.round(91*Math.sqrt(x/norm)));
  energies[frame]=Math.sqrt(energy/channels.length);
  const total=power.reduce((a,b)=>a+b,0)||1;
  for(let b=0;b<BANDS;b++)spectrum.push(Math.round(255*Math.sqrt(power[b]/total)));
 }
 const sorted=Array.from(energies).sort((a,b)=>a-b),peak=sorted[Math.floor((count-1)*.97)]||0;
 const energy=Array.from(energies,x=>Math.round(Math.min(1,x/Math.max(peak,.0001))*255));
 // Optional envelope at 5 ms, one printable character per bin. Legacy V26
 // descriptors remain usable with their original 50 ms comparison.
 const rate=200;
 let levels='';
 for(let i=0;i<Math.ceil(duration*rate);i++){
  const start=Math.floor(i*RATE/rate),end=Math.min(length,Math.floor((i+1)*RATE/rate));
  let sum=0;
  for(const ch of channels)for(let k=start;k<end;k++)sum+=ch[k]*ch[k];
  const rms=Math.sqrt(sum/(channels.length*(end-start)));
  levels+=String.fromCharCode(35+Math.min(91,Math.round(70*rms/Math.max(.0001,peak))));
 }
 return validate({version:26,rate:FPS,bands:BANDS,duration,energy,spectrum,chroma:{version:1,rate:FPS,levels:tones},detail:{version:1,rate,levels}});
}
function corr(a,b){const n=a.length;if(n<10)return 0;let x=0,y=0,xx=0,yy=0,xy=0;for(let i=0;i<n;i++){x+=a[i];y+=b[i];xx+=a[i]*a[i];yy+=b[i]*b[i];xy+=a[i]*b[i];}const d=Math.sqrt(Math.max(0,n*xx-x*x)*Math.max(0,n*yy-y*y));return d>1e-7?(n*xy-x*y)/d:0;}
function detailRhythm(source,target,offset){
 const a=source.detail.levels,b=target.detail.levels;
 const exact=offset*source.detail.rate,shift=Math.floor(exact),w=exact-shift;
 const from=Math.max(0,-shift),to=Math.min(a.length,b.length-shift-(w>0?1:0));
 let x=0,y=0,xx=0,yy=0,xy=0;
 for(let i=from;i<to;i++){
  const u=a.charCodeAt(i)-35,l=b.charCodeAt(i+shift);
  const v=(w>0?l+w*(b.charCodeAt(i+shift+1)-l):l)-35;
  x+=u;y+=v;xx+=u*u;yy+=v*v;xy+=u*v;
 }
 const n=to-from,den=Math.sqrt(Math.max(0,n*xx-x*x)*Math.max(0,n*yy-y*y));
 return den?(n*xy-x*y)/den:0;
}
function alignEnvelope(source,target,measurement){
 const bin=1/source.detail.rate,offset=measurement.offset;
 let rhythm=detailRhythm(source,target,offset);
 if(measurement.spread<=10&&Math.abs(offset)<2&&rhythm<.99999){
  // A fractional delay splits an attack between adjacent 5 ms windows.
  // Interpolate the peak only within the middle bin of a concave maximum.
  const l=detailRhythm(source,target,offset-bin);
  const r=detailRhythm(source,target,offset+bin);
  const height=2*rhythm-l-r;
  if(height>1e-5&&rhythm>=l&&rhythm>=r){
   const refined=+((offset+bin*(r-l)/(2*height)).toFixed(3));
   const score=detailRhythm(source,target,refined);
   if(score>rhythm){
    measurement.binOffset=offset;
    measurement.offset=refined;
    rhythm=score;
   }
  }
 }
 measurement.rhythm=+rhythm.toFixed(4);
}
function measureOffset(source,target,coarse){
 const a=source.detail,b=target.detail;
 if(!a||!b)return null;
 const rate=a.rate,center=Math.round(coarse*rate),span=24;
 const start=Math.max(0,span-center),end=Math.min(a.levels.length,b.levels.length-center-span);
 const markers=[];
 for(let part=0;part<7;part++){
  const mid=Math.round(start+(end-start)*(part+.5)/7);
  const half=Math.min(rate*2,Math.floor((end-start)/14));
  if(half<50)continue;
  const scores=[];
  for(let shift=center-span;shift<=center+span;shift++){
   let x=0,y=0,xx=0,yy=0,xy=0;
   for(let i=mid-half;i<mid+half;i++){
    const u=a.levels.charCodeAt(i),v=b.levels.charCodeAt(i+shift);
    x+=u;y+=v;xx+=u*u;yy+=v*v;xy+=u*v;
   }
   const n=2*half,vx=xx-x*x/n,vy=yy-y*y/n;
   const score=vx>4*n&&vy>4*n?(xy-x*y/n)/Math.sqrt(vx*vy):0;
   scores.push({shift,score});
  }
  scores.sort((u,v)=>v.score-u.score);
  const peak=scores[0];
  if(peak.score<.72 || scores.some(s=>Math.abs(s.shift-peak.shift)>4 && s.score>peak.score-.012))continue;
  markers.push({at:mid/rate,ms:peak.shift*5,score:+peak.score.toFixed(3)});
 }
 if(markers.length<3)return null;
 const sorted=markers.map(m=>m.ms).sort((a,b)=>a-b);
 const ms=sorted[Math.floor(sorted.length/2)];
 const drift=markers.at(-1).ms-markers[0].ms,spread=sorted.at(-1)-sorted[0];
 return {offset:ms/1000,drift,spread,stable:spread<=30&&Math.abs(ms)<=2000,markers};
}
function compare(source,target){
 validate(source);validate(target);
 const rejected=reason=>({candidate:false,reason,score:0,offset:0,identityVerified:false});
 if(Math.min(source.duration,target.duration)<8)return rejected('Huit secondes au minimum pour une comparaison.');
 if(Math.abs(source.duration-target.duration)>2.05)return rejected('Durées trop différentes : aucune adaptation de vitesse.');
 if(Math.min(source.energy.filter(x=>x>12).length,target.energy.filter(x=>x>12).length)<FPS*3)return rejected('Signal silencieux ou insuffisant.');
 let best=null;
 const plausible=[];
 for(let shift=-40;shift<=40;shift++){
  const from=Math.max(0,-shift),to=Math.min(source.energy.length,target.energy.length-shift),overlap=(to-from)/Math.min(source.energy.length,target.energy.length);if(overlap<.90)continue;
  const step=Math.max(1,Math.floor((to-from)/1200)),a=[],b=[];let spectral=0,active=0;const chunks=Array.from({length:4},()=>[[],[]]);
  for(let i=from;i<to;i+=step){const j=i+shift,ea=source.energy[i]/255,eb=target.energy[j]/255;a.push(ea);b.push(eb);const k=Math.min(3,Math.floor((i-from)*4/(to-from)));chunks[k][0].push(ea);chunks[k][1].push(eb);
   if(ea>.05&&eb>.05){let dot=0,aa=0,bb=0;for(let f=0;f<BANDS;f++){const x=source.spectrum[i*BANDS+f],y=target.spectrum[j*BANDS+f];dot+=x*y;aa+=x*x;bb+=y*y;}spectral+=dot/Math.sqrt(aa*bb||1);active++;}
  }
  const rhythm=corr(a,b),shape=active?spectral/active:0,score=.65*Math.max(0,rhythm)+.35*shape;
  if(!best||score>best.score||score>=.8){
   const item={candidate:false,score,rhythm,shape,overlap,offset:shift/FPS,segments:chunks.map(x=>corr(...x)),identityVerified:false};
   if(!best||score>best.score)best=item;
   if(score>=.8)plausible.push(item);
  }
 }
 if(!best)return rejected('Recouvrement insuffisant.');
 // Repeating drum hits may favour an adjacent beat over the true offset.
 // Compare up to four independent peaks using both the fine envelope and
 // pitched content. A drift on the strongest peak still rejects the copy.
 if(plausible.length>1&&source.chroma&&target.chroma&&source.detail&&target.detail){
  const first=best,peaks=[];
  let rank=-1;
  for(const item of plausible.sort((a,b)=>b.score-a.score)){
   if(peaks.length>=4||item.score<first.score-.12)break;
   if(peaks.some(p=>Math.abs(p-item.offset)<.2))continue;
   peaks.push(item.offset);
   const fine=measureOffset(source,target,item.offset);
   if(!fine?.stable){
    if(item===first&&fine)break;
    continue;
   }
   const harmony=pitchAgreement(source,target,fine.offset);
   if(!harmony)continue;
   const fit=fine.markers.reduce((sum,m)=>sum+m.score,0)/fine.markers.length;
   const confidence=.35*item.score+.35*fit+.20*harmony.average+.10*harmony.minimum;
   if(confidence>rank&&(item===first||fine.markers.length>=5&&fit>=.91&&harmony.average>=.95&&harmony.minimum>=.90)){
    rank=confidence;best=item;best.timing=fine;best.melody=harmony;
   }
  }
 }
 best.candidate=best.rhythm>=.92&&best.shape>=.94&&best.segments.filter(x=>x>=.82).length>=3;
 if(best.shape>=.88&&best.rhythm>=.6){
  const fine=best.timing||measureOffset(source,target,best.offset);
  if(fine){
   best.timing=fine;
   if(!fine.stable)return {...best,candidate:false,reason:'Décalage variable entre les passages. Copie refusée.'};
   // Trimming half a 50 ms frame can split every kick. A full-track
   // comparison on the aligned 5 ms envelope can resolve this only with
   // stable independent markers and corroborating pitch information.
   alignEnvelope(source,target,fine);
   best.offset=fine.offset;
   if(fine.binOffset!==undefined)delete best.melody;
   if(!best.candidate&&fine.markers.length>=5&&fine.spread<=10&&fine.rhythm>=.95&&best.shape>=.92){
    const tones=best.melody||pitchAgreement(source,target,best.offset);
    if(tones&&tones.average>=.95&&tones.minimum>=.90){
     best.melody=tones;
     best.candidate=true;
    }
   }
   if(fine.markers.length>=5 && fine.markers.every(x=>x.score>=.91) && best.shape>=.92 && best.rhythm>=.9)best.candidate=true;
  }
 }
 if(best.candidate){
  const match=best.melody||pitchAgreement(source,target,best.offset);
  if(match){
   best.melody=match;
   if(match.average<.95||match.minimum<.90)return {...best,candidate:false,reason:'Harmonie ou mélodie différente vers '+match.at.toFixed(1)+' s. Copie refusée.'};
  }
 }
 best.reason=best.candidate?'Ressemblance forte ; vérifier la version, les frappes et le décalage avant copie.':'Ressemblance insuffisante pour proposer les partitions.';
 return best;
}
function copyCharts(source,target,ids,offset){
 const C=globalThis.PulseCore;if(!C)throw Error('Moteur de partitions absent.');
 if(!Number.isFinite(offset)||Math.abs(offset)>2)throw Error('Décalage de copie limité à ±2 secondes.');
 if(source.id===target.id||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.length>50)throw Error('Sélection de partitions invalide.');
 if(target.charts.length+ids.length>50)throw Error('Maximum 50 partitions par morceau.');
 if(Math.abs(source.duration-target.duration)>2.05)throw Error('Les durées divergent. Vérifie la version audio.');
 const fit=source.acoustic26 && target.acoustic26 ? compare(source.acoustic26,target.acoustic26) : null;
 if(fit && !fit.candidate)throw Error(fit.reason);
 const copies=ids.map(id=>{const original=source.charts.find(c=>c.id===id);if(!original)throw Error('Partition source absente.');const total=(original.offset||0)+offset;if(Math.abs(total)>30)throw Error('Offset de partition hors plage.');const chart=C.validateChart({...structuredClone(original),id:C.uid(),title:original.title+' · copie à vérifier',offset:total,source:'acoustic-copy',provenance:{...original.provenance,method:'local-acoustic-candidate-v26',sourceSongId:source.id,sourceChartId:original.id,sourceSignature:C.chartSignature(original),sourceAudioHash:source.audioHash||null,targetAudioHash:target.audioHash||null,acceptedOffset:offset,measuredOffset:fit?.offset,driftMs:fit?.timing?.drift,identityVerified:false,acceptedAt:new Date().toISOString()}});if(chart.notes.some(n=>n.time+chart.offset<-.001||n.time+chart.offset+(n.type==='hold'?n.duration:0)>target.duration+.001))throw Error('Une note sortirait de l’audio cible ; copie refusée.');return chart;});
 return {...target,charts:[...target.charts,...copies]};
}
function workerSource(){return 'const A=('+factory.toString()+')();onmessage=e=>{try{const d=e.data;postMessage({ok:true,result:d.action==="analyze"?A.analyze(d.channels,d.sampleRate):d.sources.map(s=>({songId:s.songId,...A.compare(s.fingerprint,d.target)})).filter(x=>x.candidate).sort((a,b)=>b.score-a.score)});}catch(x){postMessage({ok:false,error:x.message});}};';}
return {RATE,FPS,BANDS,analyze,compare,validate,copyCharts,workerSource};
});
