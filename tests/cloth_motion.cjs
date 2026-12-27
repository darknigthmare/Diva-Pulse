/* Original PMX 2.1 folded swatch. No external model or motion required. */
const assert=require('node:assert/strict');
const {writer}=require('./v23-fixtures.cjs');
const M=require('../src/mmd-core.js');
const P=require('../src/secondary-physics.js');
const S=require('../src/skeleton.js');
const {rotate,add,sub,mul}=P.math;
const parse=opts=>M.parsePmx(Uint8Array.from(swatch(opts)).buffer,{full:true});

function swatch({type=1,weights=[.1,.2,.3,.4],factor=.25,height=.24,mask=255,copies=1,linked=false}={}){
 const w=writer(),vec=(...a)=>a.forEach(x=>w.f(x));
 w.fixed('PMX ',4);w.f(2.1);w.b([8,1,0,1,1,1,1,1,1]);
 w.t('Fold');w.t('');w.t('');w.t('');
 const vertices=[[-1,0,-1],[0,0,1],[1,0,-1]];
 for(let i=0;i<copies;i++)vertices.push([0,height,0],[0,height,.1],[.1,height,0]);
 w.i(vertices.length);
 for(const [x,y,z] of vertices){
  vec(x,y,-z,0,1,0,.5,.5);w.u(type);
  if(type===0)w.u(1);
  else if(type===1){w.b([0,1]);w.f(factor);}
  else{w.b([0,1,2,3]);vec(...weights);}
  w.f(1);
 }
 const faces=vertices.map((_,i)=>i);
 if(linked)faces.push(0,3,4,0,4,5,0,1,3,1,2,3);
 w.i(faces.length);w.b(faces);w.i(0);
 w.i(1);w.t('Silk');w.t('');vec(.85,.45,.17,1,0,0,0,1,0,0,0);w.u(1);
 vec(0,0,0,1,0);w.b([255,255,0,1,0]);w.t('');w.i(faces.length);
 w.i(4);
 for(let i=0;i<4;i++){
  w.t('Bone'+i);w.t('');vec(i,0,0);w.u(255);w.i(0);w.b([0,0]);vec(0,1,0);
 }
 w.i(0);w.i(0);w.i(0);w.i(0);w.i(1);
 w.t('Fold');w.t('');w.b([0,0,1,mask,0,0]);w.i(0);w.i(0);
 vec(1,.02);w.i(0);vec(1,.02,...Array(16).fill(0));
 for(let n=0;n<4;n++)w.i(3);
 vec(0,0,0);w.i(0);w.i(3);w.b([0,1,2]);
 return w.done();
}
function motion(){
 const w=writer();
 w.fixed('Vocaloid Motion Data 0002',30);w.fixed('Fold',20);w.i(8);
 for(let i=0;i<4;i++)for(const frame of [0,30]){
  w.fixed('Bone'+i,15);w.i(frame);
  const a=frame?(.08+.06*i):0;
  for(const x of [a,0,0,0,0,Math.sin(a),Math.cos(a)])w.f(x);
  const curve=Buffer.alloc(64);
  for(let k=0;k<4;k++){curve[k]=curve[k+4]=20;curve[k+8]=curve[k+12]=107;}
  w.b(curve);
 }
 for(let k=0;k<5;k++)w.i(0);
 return w.done();
}
const pose=()=>[0,1,2,3].map(i=>({p:[i,0,0],q:[0,0,0,1]}));
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,x+' != '+y);
const make=(opts={},settings={},bodies=[])=>{
 const mesh=parse(opts);
 const world=new P.World({...mesh.physics,bodies},mesh.bones,{gravity:0,...settings});
 world.update(0,pose());return {mesh,world,cloth:world.cloth};
};
if(process.argv[2]==='--fixtures'){
 console.log(JSON.stringify([swatch({type:1}),swatch({type:2}),motion()].map(b=>b.toString('base64'))));
}else{
 for(const type of [1,2]){
  const {mesh,world,cloth}=make({type},{gravity:9.8,collisions:false});
  const target=pose().map(({p},i)=>({p:add(p,[i*.1,.2,0]),q:S.fromEuler([.2*i,.07*i,.1])}));
  world.update(1/60,target);
  assert.equal(world.report.clothWeights[type],6);
  cloth.deform(mesh.positions,mesh.normals,world.clothPose,1);
  const skin=(index,source)=>{
   let result=[0,0,0];
   for(let j=0;j<4;j++){
    const slot=index*4+j,bone=mesh.joints[slot],{q,p}=target[bone];
    const v=Array.from(source.slice(index*3,index*3+3));
    result=add(result,mul(add(p,rotate(q,sub(v,mesh.bones[bone].pos))),mesh.weights[slot]));
   }
   return result;
  };
  for(const p of cloth.points){
   const actual=skin(p.index,cloth.positions);
   p.p.forEach((v,k)=>near(actual[k],v));
   near(Math.hypot(...cloth.normals.slice(3*p.index,3*p.index+3)),1);
  }
  const original=cloth.positions.slice(),morph=mesh.positions.slice();
  morph[10]+=.075;
  cloth.deform(morph,mesh.normals,world.clothPose,1);
  near(cloth.positions[10]-original[10],.075);
  cloth.deform(mesh.positions,mesh.normals,world.clothPose,0);
  assert.deepEqual(cloth.positions,mesh.positions);
 }
 const singular=make({type:1,factor:.5});
 const opposed=pose();opposed[1].q=S.fromEuler([0,Math.PI,0]);
 singular.world.update(1/60,opposed);
 singular.cloth.deform(singular.mesh.positions,singular.mesh.normals,singular.world.clothPose,1);
 assert.equal(singular.cloth.skinFallbacks,6);
 assert.deepEqual(singular.cloth.positions,singular.mesh.positions);
 assert.deepEqual(singular.cloth.normals,singular.mesh.normals);
 for(const opts of [{type:4},{type:2,weights:[.1,.1,.1,.1]},{type:1,factor:1.5}]){
  const data=parse(opts).physics;
  assert.equal(data.cloths.length,0);assert.ok(data.warnings.some(w=>w.includes('hors périmètre')));
 }
 console.log('PASS BDEF2/4 skin round trip, pins, morph preservation, collapsed bones and unsupported weights');
 const cross=(opts={},settings={},bodies=[])=>{
  const {world,cloth}=make(opts,settings,bodies);
  for(const p of cloth.points.slice(3))p.v=[0,-30,0];
  world.update(1/60,pose());
  return {world,y:cloth.points[3].p[1]};
 };
 const folded=cross();
 near(folded.y,.04);
 assert.ok(folded.world.stats.selfContacts>0&&folded.world.stats.sweptContacts>0);
 near(cross({mask:0}).y,-.26);
 near(cross({linked:true}).y,-.26);
 near(cross({},{collisions:false}).y,-.26);
 folded.world.update(0,pose());
 assert.equal(folded.world.stats.sweptContacts,0);assert.equal(folded.world.stats.selfContacts,0);
 const slow=make({height:.01});
 slow.world.update(1/60,pose());
 near(slow.cloth.points[3].p[1],.04);assert.equal(slow.world.stats.sweptContacts,0);
 const movingFace=make({type:0});
 const lifted=pose();lifted[1].p[1]=.5;
 movingFace.world.update(1/60,lifted);
 near(movingFace.cloth.points[3].p[1],.54);
 const miss=make();
 for(const p of miss.cloth.points.slice(3)){
  p.p[0]+=.85;p.p[2]+=.5;p.v=[0,-30,0];
 }
 miss.world.update(1/60,pose());
 assert.equal(miss.world.stats.sweptContacts,0);
 near(miss.cloth.points[3].p[1],-.26);
 console.log('PASS swept and resting self-contact, direct neighbors excluded, disabled settings, masks and seek');
 const obstacle=(shape,position=[0,0,0])=>({
  shape,mode:0,group:0,mask:65535,position,mass:1,bone:-1,
  rotation:shape===2?[0,0,Math.PI/2]:[0,0,0],size:shape===1?[.5,.015,.5]:[.03,.3,0]
 });
 for(const shape of [0,1,2]){
  const result=cross({mask:1},{},[obstacle(shape)]);
  assert.ok(result.world.stats.sweptContacts>0);
  near(result.y,shape===1?.035:.05);
  near(cross({mask:1},{},[obstacle(shape,[2,0,0])]).y,-.26);
  const moving=make({mask:1,type:0},{},[{...obstacle(shape,[0,.5,0]),bone:0}]);
  const end=pose();end[0].p[1]=-1;
  moving.world.update(1/60,end);
  near(moving.cloth.points[3].p[1],-.5-(shape===1?.035:.05));
 }
 const dense=cross({mask:1,copies:24},{},Array.from({length:32},()=>obstacle(2,[0,0,.17])));
 assert.equal(dense.world.stats.sweepTests,512);assert.ok(dense.world.stats.sweepBudgetReached);
 console.log('PASS static and moving sphere, capsule and thin box, near misses, 512-sweep budget');
}
