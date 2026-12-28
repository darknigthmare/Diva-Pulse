const assert=require('node:assert/strict');
const test=require('node:test');
global.PulseCore=require('../../src/core.js');
require('../../src/creator.js');
require('../../src/mmd-core.js');
require('../../src/mmd-surface.js');
require('../../src/face-core.js');
require('../../src/director-core.js');
require('../../src/motion-sync.js');
const {Stage}=require('../../src/stage.js');
const Physics=require('../../src/secondary-physics.js');
const F=require('../v27-fixtures.cjs');
const q=[0,0,0,1];
const near=(x,v)=>assert.ok(Math.abs(x-v)<1e-8,x+' ≠ '+v);
const motion=(x,weight)=>({
    boneTracks:new Map([['anchor',[0,30].map(frame=>({frame,pos:[x*frame/30,0,0],rot:q}))]]),
    morphTracks:new Map([['lift',[{frame:0,weight}]]]),
    cameraTracks:[]
});
function setup(){
    const stage=Object.create(Stage.prototype);
    const bone={parent:-1,name:'anchor',pos:[0,0,0],flags:0};
    const morph={name:'lift',type:2,items:[{index:0,translation:[0,1,0],rotation:q}]};
    const actor={bones:[{name:'anchor',baseP:[0,0,0],baseQ:q,p:[0,0,0],q}],
        pmx:{bones:[bone],morphs:[morph]},morphByName:new Map([['lift',morph]]),
        directorSlot:0,faceDiagnostic:{unchanged:true}};
    const clip={loop:false,rate:1,motionStart:0};
    actor.directorClips=[
        {...clip,start:0,end:.5,motion:motion(2,0)},
        {...clip,start:.5,end:2,motion:motion(4,1),transition:.5}
    ];
    stage.director={models:[actor],config:{formations:[{time:0,lead:0,visible:[true]}]}};
    return {stage,actor};
}

test('A missed frame holds the outgoing VMD at its endpoint and samples the incoming bone morph',()=>{
    const {stage,actor}=setup();
    const at=stage._physicsSampler(actor,true),before=structuredClone(actor.bones);
    for(const t of [.5,.53,.6,.75,.9,.99]){
        const a=(t-.5)*2,bone=at(t)[0];
        near(bone.p[0],(1-a)*1+a*4*(t-.5));
        near(bone.p[1],a);
    }
    assert.deepEqual(actor.bones,before);
    assert.deepEqual(actor.faceDiagnostic,{unchanged:true});
    assert.equal(actor.sampledFrame,undefined);
    assert.equal(stage.director.activeCamera,undefined);
});

test('Missed samples use the chart beat grid including tempo changes and source loop phase',()=>{
    const {stage,actor}=setup();
    const clip=actor.directorClips[0];
    actor.directorClips=[{...clip,end:4,loop:true,sourceBpm:120,loopBeats:2,loopPhaseBeats:.25}];
    stage.director.config.rhythm={bpm:120,tempoMap:[{time:0,bpm:120},{time:.5,bpm:60}]};
    const at=stage._physicsSampler(actor,true);
    for(const t of [0,.16,.49,.5,.75,1,1.3,1.525,2.1,3.8]){
        const beat=t<.5?t*2:1+(t-.5);
        near(at(t)[0].p[0],(beat+.25)%2);
    }
    assert.equal(at(4),null);
    stage.director.config.formations.push({time:.6,visible:[false]});
    assert.equal(at(.7),null);
});

const skeleton=[{name:'anchor',parent:-1,pos:[0,3,0]},{name:'arm',parent:0,pos:[1,3,0]}];
const pose=x=>[{p:[x,3,0],q},{p:[1,0,0],q}];
function world(){
    const w=new Physics.World({bodies:F.bodies(),joints:F.joints()},skeleton,{enabled:true,collisions:false});
    w.update(0,pose(0));
    return w;
}

test('An abrupt internal jump that returns to the original endpoints never imparts a velocity',()=>{
    const w=world();
    w.update(.1,pose(0),time=>pose(time>.045?50:0));
    assert.match(w.stats.reason,/entre deux images/);
    assert.equal(w.stats.resets,2);
    assert.equal(w.stats.stepsThisFrame,2);
    assert.equal(w.inputTime,.1);
    assert.equal(w.simTime,.1);
    assert.equal(w.frames.length,1);
    assert.equal(w.stats.backlogSeconds,0);
    for(const b of w.items){
        assert.deepEqual(b.w,[0,0,0]);
        assert.deepEqual(b.v,[0,0,0]);
    }
    w.update(.2,pose(0),()=>pose(0));
    assert.equal(w.stats.stepsThisFrame,6);
    assert.equal(w.stats.resets,2);
});

test('Unavailable pose samples interpolate between saved targets and keep a visible fallback count',()=>{
    const w=world(),baseline=world();
    w.update(.2,pose(1),()=>null);
    baseline.update(.2,pose(1));
    assert.equal(w.stats.poseFallbacks,11);
    assert.equal(w.stats.sampledSteps,0);
    assert.deepEqual(w.items.map(b=>b.p),baseline.items.map(b=>b.p));
    const grid=[];
    w.update(.86,pose(2),t=>{grid.push(t);return pose(1);});
    assert.equal(grid.length,12);
    grid.forEach((value,i)=>near(value,(13+i)/60));
    w.update(.86,pose(2),()=>assert.fail('paused preview sampled a pose'));
    w.dispose();
    assert.equal(w.lastStepTargets,null);
});
