/* ART-02, ART-04, ART-05. Geometry here is in metres in stage coordinates. */
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../../src/concert-house.js');

test('An absent or invalid per-song venue has stable defaults',()=>{
    for(const input of [null,undefined,{},99,
        {look:'__proto__',crowd:'x',seed:Infinity,props:0},
        {look:['aurore'],crowd:['off'],seed:-1,props:null}]){
        assert.deepEqual(H.normalize(input),{look:'local',crowd:'full',seed:37,props:true});
    }
    const config={look:'lagune',crowd:'small',seed:0,props:false};
    assert.deepEqual(H.normalize(config),config);
    assert.deepEqual(H.placement('sakura',{crowd:'off',props:false}).guests,[]);
    assert.deepEqual(H.placement('sakura',config).positions,[]);
});
test('512 arrangements keep dance floor, scenery, props, seats and extra reservations apart',()=>{
    for(const stage of ['arena','rooftop','sakura','orbital']){
        const extra=[{x:5.11,z:1.55,r:.74},{x:-3.86,z:2.41,r:.82}];
        for(let seed=0;seed<128;seed++){
            const floor=H.placement(stage,{seed},extra);
            const {fixed,positions,guests}=floor;
            assert.ok(positions.length>=4&&positions.length<=8);
            assert.ok(guests.length>=28&&guests.length<=78);
            assert.deepEqual(floor,H.placement(stage,{seed},extra));
            const all=[...positions,...guests];
            for(let i=0;i<all.length;i++){
                assert.ok(H.clear(all[i],fixed));
                assert.ok(H.clear(all[i],all.slice(0,i),.015));
                assert.ok(Math.abs(all[i].x)+all[i].r<=7.5&&Math.abs(all[i].z)+all[i].r<=6.5);
            }
        }
        assert.notDeepEqual(H.placement(stage,{seed:1}).positions,H.placement(stage,{seed:2}).positions);
    }
});
test('Occlusion removes only objects between the lens and subjects and keeps the camera clear',()=>{
    const actor=[0,1.3,0],eye=[0,1.85,7],o={x:0,z:3,r:.28,h:2};
    assert.equal(H.visible(o,eye,[actor]),false);
    assert.equal(H.visible({...o,x:1},eye,[actor]),true);
    assert.equal(H.visible({...o,z:6.48},eye,[actor]),false);
    assert.equal(H.visible({...o,z:-1.6},eye,[actor]),true);
    assert.equal(H.visible({...o,h:.7},eye,[actor]),true);
    assert.equal(H.visible({...o,x:1},eye,[actor,[1.72,1.3,0]]),false);
    assert.equal(H.visible(o,[0,8,7],[actor]),true);
    assert.equal(H.visible(o,eye,[[0,1,3.8]]),false);
});
test('Aurore at 277 degrees keeps the feet visible, including the depth of the lantern',()=>{
    const eye=[-8.83366,3.033877,1.08464];
    const prop=H.placement('arena',{look:'aurore',crowd:'full',seed:49,props:true}).positions[0];
    assert.equal(H.visible(prop,eye,[[0,1.24,0]]),true);
    assert.equal(H.visible(prop,eye,[[0,1.24,0,1.24]]),false);
    assert.equal(H.visible({...prop,h:.55},eye,[[0,1.24,0,1.24]]),true);
    assert.equal(H.visible(prop,[8.83366,3.033877,-1.08464],[[0,1.24,0,1.24]]),true);
});
test('Performance cues neither score nor depend on the display refresh rate',()=>{
    const log=Object.freeze([{rating:'MISS',time:1},{rating:'COOL',time:3},{rating:'FINE',time:3.2}]);
    const v=H.response(log,3.15);
    assert.equal(H.response(log,1.1),0);
    assert.ok(v>0&&H.response(log,3.15,31)>v);
    assert.ok(H.response(log,3.32)>v);
    assert.equal(H.response(log,5),0);
    assert.equal(H.response(log,3.15),v);
    assert.equal(H.response([],1),0);
    assert.equal(H.response(Array(48).fill(log[1]),3.2,100),1);
});
test('Wristbands crest on the beat, travel across the venue and freeze in calm mode',()=>{
    const o=H.placement('arena',{seed:52}).guests[4];
    for(const look of Object.keys(H.LOOKS)){
        const sample=b=>H.cue(o,b,.4,.6,look);
        assert.ok(sample(8).flash>sample(8.5).flash);
        assert.notEqual(sample(8).blend,sample(9).blend);
        assert.ok(sample(8).flash>H.cue(o,8,.4,0,look).flash);
        assert.deepEqual(H.cue(o,5,.9,1,look,true),H.cue(o,0,.2,0,look,true));
        assert.deepEqual(sample(8),sample(8));
    }
});
