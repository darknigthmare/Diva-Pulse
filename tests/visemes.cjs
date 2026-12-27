const test=require('node:test');
const assert=require('node:assert/strict');
require('../src/core.js');
const F=require('../src/face-core.js'),D=require('../src/face-drafts.js');
const {Stage,math:{trs,mul,point}}=require('../src/stage.js');
const track=(extra={})=>F.validate({mode:'viseme',duration:4,offset:.1,
 visemes:F.VOWELS.map((vowel,i)=>({from:i/2,to:(i+1)/2,vowel})),...extra});
const near=(x,y,tol=1e-6)=>assert.ok(Math.abs(x-y)<tol,x+' vs '+y);
function rig(){
 const stage=Object.create(Stage.prototype);
 stage.geo=()=>null;
 stage.cinematicLighting=true;
 return [stage,stage.rig('one','classic')];
}

test('Legacy tracks retain their fields, manual keys and voice guide across viseme drafts',()=>{
 const old=F.validate({mode:'manual',duration:4,sourceKind:'voice-guide',sourceAsset:'guide',keys:[{time:1,open:.4}]});
 assert.equal(old.version,25);assert.equal('visemes' in old,false);
 const t=track({...old,mode:'viseme'}),copy=structuredClone(t);
 const [r]=D.remap([{songId:'a',cursor:.3,updated:1,track:JSON.parse(JSON.stringify(t))}],new Map([['a','b']]),new Map([['guide','voice']]));
 assert.deepEqual(t,copy);
 assert.deepEqual(r.track,{...t,version:26,sourceAsset:'voice'});
 near(F.sample(F.validate({...r.track,mode:'manual'}),1),.4);
});

test('Reject incomplete, overlapping, out of range, unknown and oversized vowel cues',()=>{
 const c={from:1,to:2,vowel:'O'};
 for(const change of [{vowel:'X'},{to:null},{from:-1},{to:5},{to:NaN},{to:1.009},{weight:1.01},{weight:-1},{from:undefined}]){
  assert.throws(()=>track({visemes:[{...c,...change}]}));
 }
 for(const visemes of [null,42,Array(10001).fill(c),[c,c], [null]])assert.throws(()=>track({visemes}));
});

test('Symmetric coarticulation is offset-aware, bounded, seek-independent and silent between cues',()=>{
 const t=track({gain:3,maxOpen:.6}),middle=F.visemeAt(t,.6);
 near(middle.weights.A,.3);near(middle.weights.E,.3);
 for(let i=0;i<4000;i++){
  const shape=F.visemeAt(t,i/1000);
  assert.ok(shape.open>=0&&shape.open<=.600001);
  assert.ok(Object.values(shape.weights).reduce((a,b)=>a+b,0)<=.600001);
 }
 assert.deepEqual(F.visemeAt(t,.6),middle);
 for(const x of [-10,0,.1,2.7,4,NaN])near(F.sample(t,x),0);
 const gaps=track({visemes:[{from:0,to:.01,vowel:'A'},{from:.03,to:.04,vowel:'U'}]});
 near(F.sample(gaps,.105),.8);near(F.sample(gaps,.12),0);
});

test('Five distinct built-in mouth silhouettes return to rest and respect the lead',()=>{
 const [s,r]=rig(),m=r.parts.mouth,rest=[...m.s];
 s.faceTrack=track();
 const poses=F.VOWELS.map((_,i)=>{s.animateFace(r,i/2+.35,0,0);return m.s.join();});
 assert.equal(new Set(poses).size,5);
 s.animateFace(r,.35,0,1);assert.deepEqual(m.s,rest);
 s.faceTrack=null;s.animateFace(r,.35,0,0);assert.deepEqual(m.s,rest);
});

test('Japanese MMD vowels use distinct morphs, shared jaw fallback and VMD group protection',()=>{
 const names=['あ','え','い','お','う'];
 const morphs=names.map(name=>({name,type:1}));
 morphs.push({name:'phrase',type:0,items:[{index:2,weight:1}]});
 const m={pmx:{morphs},morphByName:new Map(morphs.map(x=>[x.name,x]))};
 const p=track();
 for(const [i,name]of names.entries()){
  const pose={morphs:new Map()};
  F.apply(m,pose,p,i/2+.35);
  near(pose.morphs.get(name),.8);
  assert.equal(m.faceDiagnostic.mouth,name);
 }
 const pose={morphs:new Map([['phrase',0]])};
 F.apply(m,pose,p,.6,{previous:{morphTracks:new Map([['phrase',[]]])}});
 assert.deepEqual([...pose.morphs],[['phrase',0]]);
 assert.ok(m.faceDiagnostic.blocked);
 F.apply(m,pose,{...p,mouth:'phrase'},.6,{current:{morphTracks:new Map([['い',[]]])}});
 assert.ok(m.faceDiagnostic.blocked);
 assert.deepEqual([...pose.morphs],[['phrase',0]]);
 F.apply(m,pose,p,.6,{slot:1});assert.equal(pose.morphs.size,1);
 const jaw={pmx:{morphs:[{name:'jawOpen',type:1}]}};
 F.apply(jaw,pose,p,.6);near(pose.morphs.get('jawOpen'),F.sample(p,.6));
 assert.ok(jaw.faceDiagnostic.fallback);
});

test('IK leaves one horizontal sole anchored across opposed phases and resets in classic and calm modes',()=>{
 const [s,r]=rig(),track=[{start:0,end:2,phase:0,energy:1,style:'step',transition:0},
  {start:2,end:6,phase:1,energy:.7,style:'step',transition:.6}];
 const sample=time=>{
  const c=track[Number(time>=2)];
  s.animatePhrase(r,0,{time,beat:time*2,dances:[c]},track);
  return r.parts.legs.map(hip=>{
   const matrix=[r,r.parts.body,hip,hip.knee,hip.knee.shoe].map(n=>trs(n.p,n.q,n.s)).reduce(mul);
   const p=point(matrix,[0,-.5,0]);
   near(point(matrix,[0,-.5,.4])[1],p[1]);
   return p;
  });
 };
 const middle=sample(2.2);
 for(let i=0;i<600;i++){
  const feet=sample(i/100);
  near(Math.min(...feet.map(v=>v[1])),.04);
  feet.forEach(([x,y,z],i)=>{
   near(x,i?.185:-.185);
   if(y<.040001)near(z,.08);
  });
 }
 assert.deepEqual(sample(2.2),middle);
 assert.ok(sample(.25)[0][1]>.19);
 for(const key of ['reduceMotion','reducedEffects','cinematicLighting']){
  s[key]=key!=='cinematicLighting';
  s.animatePhrase(r,0,{time:.25,beat:.5,dances:[track[0]]},track);
  for(const hip of r.parts.legs){
   assert.deepEqual(hip.knee.shoe.p,[0,-.57,.08]);
   assert.deepEqual(hip.knee.shoe.q,[0,0,0,1]);
  }
  s[key]=key==='cinematicLighting';
 }
});
