/* Original PMX 2.1 fabric swatches. Vertices of different sheets are interleaved. */
const assert=require('node:assert/strict');
const {writer}=require('./v23-fixtures.cjs');
const M=require('../src/mmd-core.js');
const S=require('../src/skeleton.js');
const P=require('../src/secondary-physics.js');
function fixture({layers=2,body=0,near=0,shared=false,mask=255,repeats=1,margin=.025}={}){
 const w=writer(),vec=(...a)=>a.forEach(x=>w.f(x));
 w.fixed('PMX ',4);w.f(2.1);w.b([8,1,0,1,1,1,1,1,1]);
 w.t('Swatches');w.t('');w.t('');w.t('');
 w.i(4*layers);
 for(let j=0;j<4;j++)for(let i=0;i<layers;i++){
  vec(j%2?1:-1,1+i*.012,j<2?.5:-.5,0,1,0,.5,.5);
  w.b([0,j%2]);w.f(1);
 }
 w.i(6*layers*repeats);
 for(let i=0;i<layers;i++)for(let n=0;n<repeats;n++)
  w.b([0,2,1,1,2,3].map(j=>j*layers+i));
 w.i(0);w.i(layers);
 for(let i=0;i<layers;i++){
  w.t('Panel '+i);w.t('');vec(i%2,.7,1-i%2,1,0,0,0,1,0,0,0);w.u(1);
  vec(0,0,0,1,0);w.b([255,255,0,1,0]);w.t('');w.i(6*repeats);
 }
 w.i(2);
 for(let i=0;i<2;i++){
  w.t('Bone '+i);w.t('');vec(i,0,0);w.u(255);w.i(0);w.b([0,0]);vec(0,1,0);
 }
 w.i(0);w.i(0);w.i(1);
 w.t('Anchor');w.t('');w.b([1,0,255,255,2]);vec(.05,.2,0,-1,1,.5,0,0,0,1,0,0,0,0);w.u(0);
 w.i(0);w.i(layers);
 for(let i=0;i<layers;i++){
  const m=shared?0:i;
  w.t('Sheet '+i);w.t('');w.b([0,m,i+1,i?mask:255,0,0]);w.i(0);w.i(0);
  vec(1,margin);w.i(0);vec(1,.02,...Array(16).fill(0));
  for(let n=0;n<4;n++)w.i(3);
  vec(1,1,1);w.i(1);w.b([body,m,near]);w.i(1);w.u(layers+m);
 }
 return w.done();
}
const parse=opts=>M.parsePmx(Uint8Array.from(fixture(opts)).buffer,{full:true});
if(process.argv[2]==='--fixture'){
 console.log(fixture().toString('base64'));
}else{
 const mesh=parse(),data=mesh.physics,report=P.inspect(data);
 assert.deepEqual([report.softBodies,report.clothLayers,report.clothVertices,report.clothAnchors],[2,2,8,2]);
 assert.equal(data.trailingBytes,0);
 assert.equal(data.cloths[0].runs.length,4);
 for(const [opts,layers] of [[{layers:5},4],[{shared:true},1],[{near:1},0],[{repeats:97},0],[{margin:11},0]]){
  const info=parse(opts).physics;
  assert.equal(info.cloths.length,layers);
  assert.equal(info.trailingBytes,0);
  assert.ok(info.warnings.some(w=>w.includes('hors périmètre')));
 }
 assert.throws(()=>parse({body:1}),/Ancre/);
 assert.throws(()=>parse({near:2}),/Ancre/);
 console.log('PASS PMX direct anchors, interleaved layers, quotas, duplicate material, invalid and unsupported anchors');
 const pose=(x=0)=>[{p:[0,0,0],q:[0,0,0,1]},{p:[1+x,0,0],q:[0,0,0,1]}];
 const step=(opts,settings={})=>{
  const world=new P.World(parse(opts).physics,mesh.bones,{gravity:0,...settings});
  world.update(0,pose());world.update(1/60,pose());return world;
 };
 const world=step(),y=world.cloths.map(l=>l.points[2].p[1]);
 assert.ok(world.stats.layerContacts>0&&y[1]-y[0]>.045);
 assert.equal(step({mask:0}).stats.layerContacts,0);
 assert.equal(step({},{collisions:false}).stats.layerContacts,0);
 const many=step({layers:4,repeats:48});
 assert.equal(many.stats.faceTests,4096);assert.ok(many.stats.faceBudgetReached);
 world.update(2/60,pose(.15));
 for(const sheet of world.cloths){
  const [anchor,pin]=sheet.points;
  assert.ok(Math.abs(anchor.p[0]+.85)<1e-6&&Math.abs(pin.p[0]-1.15)<1e-6);
  sheet.deform(mesh.positions,mesh.normals,world.previousTargets,1);
  assert.ok(Math.abs(sheet.positions[0]+.85)<1e-6);
  assert.equal(sheet.positions[6],1);
 }
 console.log('PASS two-way contact, collision masks, bounded dense mesh, animated rigid anchor and BDEF1 pin');
 const outputs=[];
 for(const hz of [30,60,144]){
  const w=new P.World(data,mesh.bones,{ground:true});
  const read=()=>w.cloths.flatMap(l=>l.points.flatMap(p=>p.p));
  for(let i=0;i<=hz*2;i++)w.update(i/hz,pose());
  assert.equal(w.stats.steps,120);
  const output=read();
  assert.ok(output.every(Number.isFinite));
  w.update(2,pose());assert.deepEqual(read(),output);
  w.update(2.5,pose());assert.equal(w.stats.stepsThisFrame,12);
  w.update(0,pose());assert.ok(w.cloths.every(l=>!l.moved));
  assert.equal(w.stats.layerContacts,0);
  w.dispose();assert.equal(w.cloths.length,0);
  outputs.push(output);
 }
 assert.deepEqual(outputs[0],outputs[1]);assert.deepEqual(outputs[1],outputs[2]);
 console.log('PASS 120 steps at 30, 60 and 144 Hz, pause, backlog cap, seek and disposal');
 const hair={...data.bodies[0],bone:-1,size:[.1,2,0],mode:1,position:[0,0,0]};
 const box={...hair,shape:1,size:[.2,.25,.25],position:[.5,0,0],mode:0};
 const strands=new P.World({bodies:[hair,box],joints:[]},mesh.bones);
 const [a,b]=strands.items;
 strands.collide();assert.equal(strands.stats.contacts,0);
 b.p=[.25,0,0];strands.collide();assert.ok(Math.abs(a.p[0]+.05)<1e-6);
 a.q=b.q=S.fromEuler([0,0,Math.PI/2]);a.p=[0,0,0];b.p=[0,.25,0];
 strands.collide();assert.ok(Math.abs(a.p[1]+.05)<1e-6);
 a.p=[0,0,0];b.p=[1.3,0,0];strands.collide();assert.ok(Math.abs(a.p[0]+.05)<1e-6);
 console.log('PASS strand vs oriented box, broad-phase false positive, side and end-cap contacts');
 const obstacle={...hair,position:[1,1,.56],mode:0};
 const guided=new P.World({...data,bodies:[data.bodies[0],obstacle]},mesh.bones,{gravity:0});
 guided.update(0,pose());guided.update(1/60,pose());
 for(const layer of guided.cloths){
  const [x,,z]=layer.points[3].p;
  assert.ok(Math.hypot(x-1,z-.56)>=.125-1e-6);
 }
 const falling=new P.World({...data,bodies:[{...data.bodies[0],mode:1}]},mesh.bones,{collisions:false});
 falling.update(0,pose());falling.update(1/60,pose());
 for(const layer of falling.cloths){
  const [anchor,pin]=layer.points;
  layer.deform(mesh.positions,mesh.normals,falling.clothPose,1);
  assert.ok(anchor.p[1]<anchor.initial[1]);
  assert.equal(layer.positions[7],pin.initial[1]);
  assert.ok(layer.normals.every(Number.isFinite));
 }
 console.log('PASS both sheets against a hair capsule and dynamic anchor on a driven bone');
}
