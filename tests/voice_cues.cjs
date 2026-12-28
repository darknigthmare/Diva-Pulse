const test=require('node:test');
const assert=require('node:assert/strict');
require('../src/core.js');
for(const name of ['creator','live-core','precision-core','automap-core','v10-core','director-core','autoshow-core'])require('../src/'+name+'.js');
const F=require('../src/face-core.js');
const {Stage,math:{point,trs}}=require('../src/stage.js');

// Original synthetic resonances, deliberately offset from the five templates.
function synthetic(rate,pitch){
 const x=new Float32Array(2*rate);
 for(const [i,pair]of [[775,1325],[460,2050],[295,2490],[485,945],[310,700]].entries()){
  for(let f=pitch;f<=3500;f+=pitch){
   const strength=.04*(.12/(f/pitch)+pair.reduce((a,b)=>a+Math.exp(-((f-b)**2)/(2*95**2)),0));
   for(let j=0;j<rate*.32;j++)x[i*rate*.4+j]+=strength*Math.sin(2*Math.PI*f*j/rate);
  }
 }
 return x;
}
function rig(){
 const stage=Object.create(Stage.prototype);
 stage.geo=()=>null;
 stage.cinematicLighting=true;
 return [stage,stage.rig('one','classic')];
}

test('Voice-guide estimates use spectral shape across sample rates and survive stereo inversion',()=>{
 for(const [rate,pitch] of [[8000,100],[44100,125],[48000,155]]){
  const x=synthetic(rate,pitch),before=x.slice();
  const base=F.analyze([x],rate);
  assert.equal(base.candidates,undefined);
  const a=F.analyze([x,Float32Array.from(x,v=>-v)],rate,true);
  assert.deepEqual(a.envelope,base.envelope);
  assert.deepEqual(a.candidates,F.analyze([x],rate,true).candidates);
  assert.deepEqual(a.candidates.map(c=>c.vowel),['A','E','I','O','U']);
  assert.deepEqual(x,before);
  for(const [i,c] of a.candidates.entries()){
   assert.ok(Math.abs(c.from-i*.4)<1e-6&&Math.abs(c.to-i*.4-.32)<1e-6);
   assert.ok(c.weight>0&&c.weight<=1);
  }
 }
});

test('Do not label silence, DC, unvoiced noise, a lone sinusoid, or an isolated 40 ms frame',()=>{
 const rng=PulseCore.rng(42);
 const voice=synthetic(8000,125);
 for(const x of [new Float32Array(8000),new Float32Array(8000).fill(.25),
  Float32Array.from({length:8000},()=>rng()-.5),
  Float32Array.from({length:8000},(_,i)=>Math.sin(i*.25)),voice.slice(0,320)]){
  assert.deepEqual(F.analyze([x],8000,true).candidates,[]);
 }
 assert.throws(()=>F.analyze([new Float32Array([NaN])],8000,true));
});

test('Only whole proposals inside free intervals can enter a track, with VMD ownership unchanged',()=>{
 const {candidates}=F.analyze([synthetic(16000,125)],16000,true);
 const track=F.validate({mode:'viseme',duration:1.75,offset:.12,visemes:[{from:.15,to:.4,vowel:'U'},{from:1,to:1.2,vowel:'E'}]});
 const before=structuredClone(track);
 const keep=F.availableCues(track,candidates);
 assert.deepEqual(keep.map(c=>c.vowel),['E','O']);
 const merged=F.validate({...track,visemes:[...track.visemes,...keep],emotion:'joy'});
 assert.deepEqual(track,before);
 assert.equal(merged.version,27);
 assert.deepEqual(F.validate(JSON.parse(JSON.stringify(merged))),merged);
 const vowel={type:1,name:'え'};
 const m={pmx:{morphs:[vowel]},morphByName:new Map([['え',vowel]])};
 const pose={morphs:new Map([['え',0]])};
 F.apply(m,pose,merged,.62,{previous:{morphTracks:new Map([['え',[]]])}});
 assert.ok(m.faceDiagnostic.blocked);
 assert.deepEqual([...pose.morphs],[['え',0]]);
});

test('Three emotions are visible on the selected rig while leaving the mouth and other dancers unchanged',()=>{
 const [s,r]=rig(),{eyes,mouth}=r.parts;
 const base=F.validate({mode:'viseme',duration:2,visemes:[{from:0,to:1,vowel:'E'}]});
 const sample=(track,slot)=>{
  s.faceTrack=track;s.animateFace(r,.5,slot,0);
  return [...eyes[0].lash.q,...eyes[0].cheek.s,...eyes[0].white.s];
 };
 const neutral=sample(base,0),shape=mouth.s.slice(),looks=new Set();
 for(const emotion of ['joy','focus','gentle']){
  const t=F.validate({...base,emotion});
  looks.add(sample(t,0).join());
  assert.deepEqual(mouth.s,shape);
  assert.deepEqual(sample(t,1),neutral);
  assert.deepEqual(sample(null,0),neutral);
 }
 assert.equal(looks.size,3);
 assert.throws(()=>F.validate({...base,emotion:'unknown'}));
});

test('A cinematic transition through a half turn has no reversal or seek drift',()=>{
 const [s,r]=rig();
 s.autoShowPlan={rhythm:{tempoMap:[{time:0,bpm:120,beat:0}]}};
 for(const styles of [['spin','step'],['wave','spin']]){
  const clips=[{start:0,end:3.75,style:styles[0],phase:0,energy:.9,transition:0},
   {start:3.75,end:8,style:styles[1],phase:0,energy:.8,transition:.5}];
  const pose=time=>{
   s.animatePhrase(r,0,{time,beat:time*2,dances:[clips[time<3.75?0:1]]},clips);
   const p=r.parts;
   return [...point(trs([0,0,0],r.q),[0,0,1]),...p.head.q,...p.tails[0].q,...p.arms[0].elbow.q];
  };
  const middle=pose(4);
  let prev=pose(3.749);
  for(let i=0;i<502;i++){
   const now=pose(3.75+i/1000);
   assert.ok(Math.hypot(...now.map((x,k)=>x-prev[k]))<.03);
   prev=now;
  }
  pose(6);assert.deepEqual(pose(4),middle);
 }
});
