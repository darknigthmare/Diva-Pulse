/* Original PMX strips for MMD-01, MMD-02, MMD-08. No external files. */
const assert = require('node:assert/strict');
const {writer} = require('./v23-fixtures.cjs');
const M = require('../src/mmd-core.js');
const P = require('../src/secondary-physics.js');
const S = require('../src/skeleton.js');
const parse = bytes => M.parsePmx(Uint8Array.from(bytes).buffer,{full:true});
const pose = x => [{p:[x,0,0],q:[0,0,0,1]}];

function model({cloth=false, reverse=false, textured=false, pins=[0,1], shape=0, margin=.025}={}){
 const w=writer(), vec=(...a)=>a.forEach(v=>w.f(v));
 w.fixed('PMX ',4);w.f(2.1);w.b([8,1,0,1,1,1,1,1,1]);
 w.t('Sheet');w.t('');w.t('');w.t('');
 const panels=cloth?[{color:[1,.8,.2,1],z:0}]:[
  {color:[1,0,0,textured?1:.5],z:.4,texture:textured},
  {color:[0,0,1,.5],z:-.4}
 ];
 if(reverse)panels.reverse();
 w.i(panels.length*4);
 for(const panel of panels){
  const vertices=cloth?[[-1,1,0],[1,1,0],[-1,.9,1],[1,.9,1]]:
   [[-1,0,panel.z],[1,0,panel.z],[-1,2,panel.z],[1,2,panel.z]];
  for(const [x,y,z] of vertices){
   vec(x,y,-z,0,0,-1,.5,.5);w.b([0,0]);w.f(1);
  }
 }
 w.i(6*panels.length);
 panels.forEach((_,i)=>w.b([0,2,1,1,2,3].map(n=>n+i*4)));
 w.i(+textured);if(textured)w.t('film.tga');
 w.i(panels.length);
 for(const panel of panels){
  w.t('');w.t('');vec(...panel.color,0,0,0,1,0,0,0);w.u(1);
  vec(0,0,0,1,0);w.b([panel.texture?0:255,255,0,1,0]);w.t('');w.i(6);
 }
 w.i(1);w.t('root');w.t('');vec(0,0,0);w.u(255);w.i(0);w.b([0,0]);vec(0,1,0);
 w.i(0);w.i(0);w.i(0);w.i(0);w.i(+cloth);
 if(cloth){
  w.t('cloth');w.t('');w.b([shape,0,1,255,255,0]);w.i(0);w.i(0);vec(1,margin);w.i(0);
  vec(1,.02,...Array(16).fill(0));
  for(let i=0;i<4;i++)w.i(3);
  vec(1,1,1);w.i(0);w.i(pins.length);w.b(pins);
 }
 return w.done();
}

if(process.argv[2]==='--fixtures'){
 const out={};
 for(const [name,opts] of Object.entries({flat:{},reverse:{reverse:true},mixed:{textured:true},cloth:{cloth:true}})){
  out[name]=model(opts).toString('base64');
 }
 console.log(JSON.stringify(out));
}else{
 const mesh=parse(model({cloth:true})),data=mesh.physics;
 assert.equal(data.softBodies,1);assert.equal(P.inspect(data).clothVertices,4);
 assert.equal(data.trailingBytes,0);
 for(const opts of [{pins:[]},{shape:1}]){
  const info=P.inspect(parse(model({cloth:true,...opts})).physics);
  assert.equal(info.canSimulate,false);assert.ok(info.warnings.some(w=>w.includes('hors périmètre')));
 }
 assert.throws(()=>parse(model({cloth:true,pins:[255]})),/Épingle/);
 assert.throws(()=>parse(model({cloth:true,margin:NaN})),/fini/);
 assert.throws(()=>parse(model({cloth:true}).subarray(0,-1)),/limite|tronqué/);
 console.log('PASS PMX 2.1 pinned cloth, unsupported shape and unpinned fallback, invalid pin, NaN and truncation');
 const original=mesh.positions.slice();
 const make=()=>new P.World(data,mesh.bones,{ground:true,enabled:true});
 const outputs=[];
 for(const hz of [30,60,144]){
  const world=make();
  for(let i=0;i<=hz*3;i++)world.update(i/hz,pose(.15*i/hz));
  assert.equal(world.stats.steps,180);
  const {cloth}=world;
  const render=()=>{cloth.deform(mesh.positions,mesh.normals,world.previousTargets.at(-1),1);return [...cloth.positions];};
  const output=render();
  assert.deepEqual(output.slice(0,6),[...original.slice(0,6)]);
  assert.ok(output[7]<.5&&output[10]<.5);
  assert.ok(cloth.points.every(p=>p.p[1]>=data.cloth.margin-1e-8));
  for(const link of cloth.links){
   const d=Math.hypot(...link.a.p.map((x,k)=>x-link.b.p[k]));
   assert.ok(Math.abs(d-link.rest)<.035);
  }
  world.update(3,pose(.45));assert.deepEqual(render(),output);
  world.update(0,pose(0));assert.deepEqual(render(),[...original]);assert.equal(cloth.moved,false);
  world.dispose();assert.equal(world.cloth,null);
  outputs.push(output);
 }
 for(const row of outputs)row.forEach((v,i)=>assert.ok(Math.abs(outputs[0][i]-v)<1e-5));
 assert.deepEqual(mesh.positions,original);
 console.log('PASS 180 fixed steps at 30, 60 and 144 Hz, gravity, pins, ground, rest lengths, pause, seek and disposal');

 const body=(shape,mode,position,size)=>({name:'strand',bone:-1,shape,mode,position,size,group:0,mask:65535,
  rotation:[0,0,0],mass:1,linearDamping:0,angularDamping:0,restitution:0,friction:0});
 const obstacle=body(0,0,[1,.9,1],[.18,0,0]);
 const withObstacle=new P.World({...data,bodies:[obstacle]},mesh.bones);
 withObstacle.update(0,pose(0));withObstacle.update(1/60,pose(0));
 const point=withObstacle.cloth.points.find(p=>p.index===3);
 assert.ok(withObstacle.stats.contacts>0);
 assert.ok(Math.hypot(...point.p.map((x,k)=>x-obstacle.position[k]))>=.18+data.cloth.margin-1e-6);
 console.log('PASS cloth collision with a guided sphere');
 const hair=()=>body(2,1,[0,0,0],[.1,2,0]);
 const strand=new P.World({bodies:[hair(),hair()],joints:[]},mesh.bones,{ground:true});
 const [a,b]=strand.items;
 a.p=[0,2,0];b.p=[.25,2,0];strand.collide();
 assert.equal(strand.stats.contacts,0,'long parallel hairs should not collide at their bounding radius');
 b.p=[.1,2,0];strand.collide();
 assert.ok(Math.abs(b.p[0]-a.p[0]-.2)<1e-6);
 b.p=[2,2,0];a.p=[0,0,0];a.q=S.fromEuler([0,0,Math.PI/2]);strand.collide();
 assert.ok(Math.abs(a.p[1]-.1)<1e-6);
 b.p=[1.15,.1,0];b.info.mode=0;b.positionMass=0;strand.collide();
 assert.ok(Math.abs(a.p[0]+.05)<1e-6);
 console.log('PASS parallel hair capsules, oriented ground and rotated end-cap contact');
}
