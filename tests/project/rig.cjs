const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
global.PulseCore=require('../../src/core.js');
const R=require('../../src/rig-map.js');
const E=require('../../src/motion-edit.js');
const S=require('../../src/skeleton.js');
const M=require('../../src/mmd-core.js');
const C=require('../../src/motion-codec.js');
const P=require('../../src/pmm.js');
const D=require('../../src/director-core.js');
const W=require('../../src/director-workflow.js');
const sampler=Object.create(require('../../src/stage.js').Stage.prototype);
const read=n=>new Uint8Array(fs.readFileSync('examples/orbite/'+n)).buffer;
const profiles=[M.parsePmx(read('Vela.pmx'),{full:true}),M.parsePmd(read('Kilo.pmd'),{full:true})].map(R.profile);
const source={...E.empty('Vela'),...P.parseProject(read('Orbite.pmm')).models[0]};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,'Expected '+y+', got '+x);
const motion=(name,frame,x=0,y=0,z=0)=>({name,frame,pos:[x,y,z],rot:[0,0,0,1]});

test('Common aliases distinguish sides, IK and forward kinematic tracks',()=>{
    for(const [a,b] of [['右足ＩＫ','footIK_R'],['左腕','mixamorig:LeftArm'],['右ひじ','forearm.R'],
        ['左手首','Hand_L'],['上半身２','Chest'],['右足','RightUpLeg'],['足首.L','左足首']])
        assert.equal(R.role(a),R.role(b),a);
    assert.notEqual(R.role('右足ＩＫ'),R.role('右足首'));
    assert.notEqual(R.role('LeftArm'),R.role('RightArm'));
    assert.equal(R.role('Unspecified'),null);
});
test('Retarget reference gesture from X to Y and adjust length without flipping handedness',()=>{
    const rig=(dir,names)=>({bones:[{name:names[0],parent:-1,pos:[0,0,0]},{name:names[1],parent:0,pos:dir}]});
    const src=rig([2,0,0],['左腕','左ひじ']),dst=rig([0,4,0],['LeftArm','LeftElbow']);
    const rows=R.mapping(['左腕'],src,dst);
    const k=R.transform({...motion('左腕',0,1),rot:S.fromEuler([.42,0,0])},rows[0]);
    near(k.pos[0],0);near(k.pos[1],2);near(S.toEuler(k.rot)[1],.42);
    const v=R.rotate(R.between([1,0,0],[-1,0,0]),[1,0,0]);near(v[0],-1);
    const scale=R.mapping(['左腕'],src,dst,[{from:'左腕',degrees:[0,0,30],gain:.25}]);
    near(R.transform(motion('左腕',0,1),scale[0]).pos[1],.5);
    near(S.toEuler(R.transform(motion('左腕',0,1),scale[0]).rot)[2],Math.PI/6);
});
test('Orbit neutral profiles keep the arm swing and move the torso by the relative rig height',()=>{
    const before=JSON.stringify(source);
    const rows=R.mapping(E.names(source,'bones'),profiles[0],profiles[1]);
    assert.ok(rows.every(r=>r.to&&!r.collision&&r.neutral));
    const mapped=R.remap(source,rows),compiled=R.compileFor(M.compileMotions([source]),...profiles);
    for(const side of ['左','右']){
        const k=source.bones.find(x=>x.name===side+'腕'&&x.frame===30);
        const t=mapped.bones.find(x=>x.name===k.name&&x.frame===30);
        near(S.toEuler(t.rot)[2],S.toEuler(k.rot)[2]);
        near(compiled.boneTracks.get(k.name)[2].rot[2],t.rot[2]);
    }
    const a=source.bones.find(k=>k.name==='センター'),b=mapped.bones.find(k=>k.name==='センター');
    near(b.pos[0]/a.pos[0],R.describe(profiles[1]).height/R.describe(profiles[0]).height);
    assert.equal(JSON.stringify(source),before);
    const collision=R.mapping(['左腕','右腕'],...profiles,[{from:'右腕',to:'左腕'}]);
    assert.throws(()=>R.remap(source,collision),/même/);
});
test('D1 to D3 clipboard requires matching verified bone and facial tracks. No silent loss',()=>{
    const models=profiles.map((rig,i)=>({id:'m'+i,name:rig.name,info:{rig,morphNames:['あ']}}));
    const features={boneNames:['センター','左腕','頭'],morphNames:['あ']};
    const motions=[{id:'motion',info:{motionFeatures:features}}];
    const d=D.normalizeDirector({count:3,duration:20,slots:[{modelAssetId:'m0',clips:[{start:1,end:3,motionAssetId:'motion'}]},
        {},{modelAssetId:'m1'}]});
    const clip=W.copyForTransfer(d,['clip:0:0'],models);
    const copy=W.pasteTo(d,clip,6,2,models,motions);
    assert.equal(copy.slots[2].clips[0].rigSource,'Vela');
    assert.equal(copy.slots[2].clips[0].start,6);
    features.boneNames.push('inconnu');
    assert.throws(()=>W.pasteTo(d,clip,6,2,models,motions),/refusé/);
    assert.equal(d.slots[2].clips.length,0);
    assert.equal(clip.entries[0].value.rigSource,undefined);
    features.boneNames.pop();features.morphNames.push('non-jouable');
    assert.throws(()=>W.pasteTo(d,clip,6,2,models,motions),/refusé/);
});
test('Exact foot anchors, limited pelvis adjustment, unchanged takes and repeatable backward seek',()=>{
    const name='右足ＩＫ';
    const raw=E.empty();
    for(let i=0;i<4;i++)raw.bones.push(motion(name,i*10,.3*i,.03*i),motion('センター',i*10,i));
    const draft=new E.Session(raw);
    assert.deepEqual(E.detectContacts(raw),[{name,from:0,to:30}]);
    draft.apply(E.lockContact(raw,{name,from:3,to:28},sampler));
    const keys=E.track(draft.current,'bones',name);
    for(let i=56;i>=6;i--)near(sampler._mmdSample(keys,i*.5).pos[0],.09);
    near(E.track(draft.current,'bones','センター')[2].pos[1],-.051);
    assert.equal(raw.bones[2].pos[0],.3);
    const copy=M.parseVmd(C.writeVmd(draft.current),{full:true});
    near(E.track(copy,'bones',name).find(k=>k.frame===28).pos[0],.09);
    draft.back();assert.equal(draft.dirty,false);
    draft.forward();assert.equal(draft.dirty,true);
});
test('Horizontal drift removed, no jump at a loop seam and immutable undo',()=>{
    const raw={...E.empty(),bones:[motion('センター',0,2,1),motion('センター',15,4,1.3),motion('センター',30,5,1.2),
        motion('右足ＩＫ',0,0),motion('右足ＩＫ',15,2),motion('右足ＩＫ',30,3)]};
    const inPlace=E.rootMotion(raw,'stationary',sampler);
    assert.deepEqual(inPlace.bones.map(b=>b.pos[0]),[2,2,2,0,0,0]);
    const loop=E.rootMotion(raw,'loop',sampler);
    const roundtrip=M.parseVmd(C.writeVmd(loop),{full:true});
    for(const name of ['センター','右足ＩＫ']){
        const keys=E.track(roundtrip,'bones',name);
        assert.deepEqual(keys[0].pos,keys.at(-1).pos);
    }
    const draft=new E.Session(raw);
    assert.throws(()=>draft.set('bones',motion('センター',15)),/déjà/);
    draft.set('bones',motion('センター',16),raw.bones[1]);
    assert.equal(draft.current.bones.length,raw.bones.length);
    assert.equal(raw.bones[1].frame,15);
    draft.back();assert.equal(draft.current,raw);
});

test('The import report distinguishes exact names, unique aliases and collisions',()=>{
    global.PulseMMDCompat=require('../../src/mmd-compat.js');
    const {auditModel}=require('../../src/mmd-audit.js');
    const robot=M.parsePmx(read('Vela.pmx'),{full:true});
    const report=names=>auditModel(robot,'Vela.pmx',[{name:'sample.vmd',kind:'vmd',info:{motionFeatures:{boneNames:names}}}]);
    const good=report(['左腕','mixamorig:RightArm']);
    assert.equal(good.compatibleMotions[0].matched,1);
    assert.equal(good.compatibleMotions[0].aliases,1);
    const bad=report(['左腕','mixamorig:LeftArm']);
    assert.ok(bad.compatibleMotions[0].collision);
    assert.equal(bad.compatibleMotions[0].aliases,0);
    assert.ok(bad.warnings.some(w=>w.includes('même os')));
});

test('Baked seams match the first pose, leave scene controls alone and subdivide incoming VMD curves',()=>{
    const end={...motion('左腕',60,4,.4),rot:S.fromEuler([0,1.8,0])};
    for(let i=0;i<4;i++)C.setCurve(end,i,[18,96,55,120]);
    const raw={...E.empty('Vela'),bones:[motion('左腕',0),end,motion('右腕',20,2),motion('右腕',30,1)],
        morphs:[{name:'あ',frame:0,weight:.1},{name:'あ',frame:40,weight:1}],
        displays:[{frame:39,visible:true,ik:[{name:'左足ＩＫ',enabled:true}]}],
        cameras:[{...E.initial('cameras','',112),fov:36}]};
    const copy=structuredClone(raw);
    assert.throws(()=>E.closePose(raw,60,sampler));
    const s=new E.Session(raw);
    s.apply(E.closePose(raw,12,sampler));
    assert.deepEqual(raw,copy);
    assert.equal(s.current.displays,raw.displays);
    assert.equal(s.current.cameras,raw.cameras);
    const roundtrip=M.parseVmd(C.writeVmd(E.split(s.current).actor),{full:true});
    const compiled=M.compileMotions([roundtrip]);
    for(const keys of compiled.boneTracks.values()){
        assert.deepEqual(keys.at(-1).pos,keys[0].pos);
        near(Math.abs(keys.at(-1).rot.reduce((n,r,i)=>n+r*keys[0].rot[i],0)),1);
    }
    const a=compiled.boneTracks.get('左腕');
    for(let frame=0;frame<=48;frame+=.125){
        const reference=sampler._mmdSample(raw.bones.slice(0,2),frame);
        assert.ok(Math.abs(sampler._mmdSample(a,frame).pos[0]-reference.pos[0])<.025);
    }
    near(compiled.morphTracks.get('あ').at(-1).weight,.1);
    s.back();assert.equal(s.current,raw);
});
test('A longer scene VMD cannot change the dance period or jump to frame zero on every clip cut',()=>{
    const actor={...E.empty(),bones:[motion('センター',0),motion('センター',30,1)]};
    const scene={...E.empty(),cameras:[E.initial('cameras','',240)]};
    const combined=M.compileMotions([actor,scene].map(m=>M.parseVmd(C.writeVmd(m),{full:true})));
    near(D.motionFrame(combined,5.25,true),7.5);
    near(D.sceneFrame(combined,5.25,true,7.5),157.5);
    near(D.sceneFrame(combined,9,true,0),30);
    near(D.sceneFrame({cameraTracks:[]},9,false,96),96);
});
