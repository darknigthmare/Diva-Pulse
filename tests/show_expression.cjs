/* ANI-06 / 08 / 09 / 10. Run with node --test tests/show_expression.cjs. */
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../src/core.js');
for(const name of ['creator','live-core','precision-core','automap-core','v10-core','director-core'])require('../src/'+name+'.js');
const A=require('../src/autoshow-core.js'),F=require('../src/face-core.js');
const {Stage}=require('../src/stage.js');

function song(){
 const chart=C.validateChart({id:'lab',bpm:120,difficulty:'HARD',notes:[],sections:
  ['intro','verse','verse','chorus','break','outro'].map((role,i)=>({id:String(i),role,label:role,from:4*i,to:4*i+4}))});
 return {id:'show',duration:24,bpm:120,charts:[chart],scene:{cast:['one','two','three'],dance:'idol',camera:'auto',stage:'arena',spacing:1,lights:true}};
}
const rig=()=>{
 const stage=Object.create(Stage.prototype);
 stage.geo=()=>null;
 return [stage,stage.rig('one','classic')];
};
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);

test('All 32 track combinations survive regeneration, restore and targeted unlocking',()=>{
 const settings={stage:'sakura',choreography:'wave',formations:1.3,camera:'close',lighting:false};
 const field={stage:'stage',choreography:'dance',formations:'spacing',camera:'camera',lighting:'lights'};
 const tracks={stage:'stageTrack',choreography:'danceTracks',formations:'formations',camera:'cameraTrack',lighting:'lightTrack'};
 for(let mask=0;mask<32;mask++){
  const locked=A.TRACKS.filter((_,i)=>mask&(1<<i));
  const s=song();
  for(const key of locked)s.scene[field[key]]=settings[key];
  const before=structuredClone(s);
  const a=A.prepare(s), old=a.scene.autoShow;
  const b=A.prepare(JSON.parse(JSON.stringify(a)),{seed:99,mood:'concert',regenerate:true});
  assert.deepEqual(s,before);
  assert.deepEqual(b.charts,s.charts);
  const restored=A.validate(JSON.parse(JSON.stringify(b.scene.autoShow)));
  for(const k of A.TRACKS){
   assert.equal(restored.locks[k],locked.includes(k));
   assert.equal(restored.overrides[k],locked.includes(k));
   assert.deepEqual(b.scene[field[k]],s.scene[field[k]]);
   if(locked.includes(k))assert.deepEqual(restored[tracks[k]],old[tracks[k]]);
  }
  if(locked.length){
   const next=A.prepare(b,{unlock:[locked[0]],regenerate:true});
   for(const k of locked){
    assert.equal(next.scene.autoShow.overrides[k],k!==locked[0]);
    assert.deepEqual(next.scene[field[k]],s.scene[field[k]]);
   }
  }
 }
});

test('Seeded phrases vary with the music, stay editable, and unite the chorus',()=>{
 const styles=new Set();
 for(const levels of [[.06,.12,.19,.3,.04,.18],[.2,.6,.7,.98,.15,.65],[.6,.9,.45,.83,.3,.41]]){
  const s=song();
  s.analysis={duration:24,confidence:.85,phase:0,bpm:120,tempoWindows:[],regions:[],
   energy:Array.from({length:24},(_,time)=>({time,value:levels[Math.floor(time/4)]}))};
  const a=A.generate(s,{seed:7}),b=A.generate(s,{seed:7});
  assert.deepEqual(a,b);
  styles.add(a.danceTracks[0].map(x=>x.style).join());
  const chorus=A.sample(a,13).dances,verse=A.sample(a,5).dances;
  assert.ok(chorus.every(c=>c.phase===0&&c.style===chorus[0].style));
  assert.deepEqual(verse.map(x=>x.phase).sort((a,b)=>a-b),[-.5,-.25,0]);
  assert.equal(verse[A.sample(a,5).form.lead].phase,0);
  assert.notEqual(a.danceTracks[0][1].style,a.danceTracks[0][2].style);
  const edit=structuredClone(a);
  edit.danceTracks[0][0].style='spin';
  assert.equal(A.validate(edit).danceTracks[0][0].style,'spin');
  assert.notEqual(a.danceTracks[0][0].style,'spin');
 }
 assert.equal(styles.size,3);
});

test('A beat-long blend crosses a tempo change and preserves the outgoing pose and phase',()=>{
 const s=song();
 s.charts[0].tempoMap=[{time:0,bpm:120},{time:.25,bpm:240}];
 const plan=A.generate(s);
 near(plan.danceTracks[0][0].transition,.375);
 const track=plan.danceTracks[1];
 Object.assign(track[0],{style:'pose',phase:.25,energy:1});
 Object.assign(track[1],{style:'clap',phase:-.5,energy:.9});
 const [stage,r]=rig();
 const sample=t=>{
  const show=A.sample(plan,t);
  stage.animatePhrase(r,1,show,track);
  const p=r.parts;
  return [p.body.p[1],...p.head.q,...p.arms[0].q,...p.legs[0].knee.q,...p.tails[0].q];
 };
 const last=sample(4-1e-8),first=sample(4),middle=sample(4.125);
 last.forEach((v,i)=>near(first[i],v));
 assert.notDeepEqual(first,middle);
 sample(23);assert.deepEqual(sample(4.125),middle);
 assert.deepEqual(sample(4),first);
});

test('Contextual expression is bounded, staggered, reversible and optional',()=>{
 const plan=A.generate(song());
 const t=13,show=A.sample(plan,t);
 const pose=(slot,extra={})=>F.expression(null,t,{show,slot,lead:0,...extra});
 assert.ok(pose(0).smile>0);
 assert.ok(pose(1).gaze*pose(2).gaze<0);
 const neutral={open:0,blink:0,smile:0,gaze:0};
 assert.deepEqual(pose(0,{reduceMotion:true}),neutral);
 assert.deepEqual(F.expression({mode:'off'},t,{show}),neutral);
 let blinking=0;
 for(let i=0;i<2400;i++){
  const time=i/100,show=A.sample(plan,time);
  const a=F.expression(null,time,{show,slot:0}),b=F.expression(null,time,{show,slot:1});
  assert.ok(a.open===0&&a.blink>=0&&a.blink<=1&&Math.abs(a.gaze)<=1&&a.smile>=0&&a.smile<=1);
  if(a.blink>.1){blinking++;assert.equal(b.blink,0);}
 }
 assert.ok(blinking>5&&blinking<160);
});

test('Built-in mouth follows the chosen lead, manual keys, envelope and preview cancellation',()=>{
 const [stage,r]=rig(),{eyes,mouth}=r.parts;
 const capture=()=>[...mouth.p,...mouth.s,...eyes.flatMap(e=>[...e.white.s,...e.iris.p,...e.lash.p])];
 const neutral=capture();
 const manual=F.validate({mode:'manual',duration:4,slot:-1,offset:.25,blink:true,keys:[{time:0,open:0},{time:1,open:1}]});
 const original=structuredClone(manual);
 stage.faceTrack=manual;stage.animateFace(r,1.25,0,1,null);assert.deepEqual(capture(),neutral);
 stage.animateFace(r,1.25,0,0,null);
 near(mouth.s[1],.014+.072*.8);
 stage.animateFace(r,1.7,0,0,null);assert.ok(eyes[0].white.s[1]<.005);
 stage.reduceMotion=true;stage.animateFace(r,1.7,0,0,null);assert.deepEqual(capture(),neutral);
 assert.deepEqual(manual,original);
 stage.faceTrack=F.validate({mode:'audio',duration:1,floor:0,envelope:{fps:25,duration:1,values:Array(26).fill(128)}});
 stage.animateFace(r,.5,0,0,null);near(mouth.s[1],.014+.072*128/255);
 stage.faceTrack=null;stage.animateFace(r,.5,0,0,null);
 assert.deepEqual(capture(),neutral);
});

test('Cinematic automatic claps touch on beats and separate on offbeats',()=>{
 const {mul,point,trs}=require('../src/stage.js').math;
 const [stage,r]=rig();
 stage.cinematicLighting=true;
 const clip={start:0,phase:0,transition:0,energy:.9,style:'clap'};
 const span=beat=>{
  stage.animatePhrase(r,0,{time:beat/2,beat,dances:[clip]},[clip]);
  const matrix=n=>trs(n.p,n.q,n.s);
  const [a,b]=r.parts.arms.map(n=>point(mul(matrix(n),matrix(n.elbow)),[0,-.45,.01]));
  return Math.hypot(...a.map((v,k)=>v-b[k]));
 };
 near(span(2),.15);assert.ok(span(2.5)>.9);near(span(3),.15);
 stage.reduceMotion=true;assert.ok(span(3)>.5);
});
