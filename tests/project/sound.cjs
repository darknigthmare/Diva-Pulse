/* SFX-01/02. Generated impulses only. No song is required for these checks. */
const test=require('node:test');
const assert=require('node:assert/strict');
require('../../src/core.js');require('../../src/services.js');
const {options,impulse,location,Room,scene}=require('../../src/room-audio.js');
const {preferences}=require('../../src/quality.js');
const {SoundBank}=require('../../src/feedback33.js');
test('The original graph and flat sound are the default, invalid imports are rejected in strict mode',()=>{
    assert.deepEqual(options(null),{soundSpace:'flat',hallPreset:'stage',hallWet:.25,stageSpread:.82});
    for(const invalid of [{soundSpace:'external'},{hallPreset:'__proto__'},{stageSpread:11},{hallWet:.8}]){
        assert.throws(()=>preferences(invalid,{strict:true}),/invalide/);
        assert.equal(preferences(invalid).warnings.length,1);
    }
    const p={soundSpace:'headphones',stageSpread:0,hallPreset:'orbital',hallWet:0};
    assert.deepEqual(options(preferences(p,{strict:true}).value),p);
});
test('Every stereo impulse is deterministic, bounded, and decays before its end',()=>{
    for(const id of ['arena','rooftop','sakura','orbital']){
        for(const rate of [8000,44100,48000,96000,192000]){
            const a=impulse(id,rate,0),b=impulse(id,rate,1);
            assert.deepEqual(a,impulse(id,rate,0));
            assert.notDeepEqual(a,b);
            for(const channel of [a,b]){
                assert.ok(channel.length<=rate*1.7);
                const energy=channel.reduce((s,x)=>s+x*x,0);
                assert.ok(energy>.3&&energy<.9);
                assert.ok(channel.slice(0,Math.floor(rate*.01)).every(v=>v===0));
                assert.ok(channel.slice(-100).every(v=>Math.abs(v)<.0001));
            }
        }
    }
    assert.throws(()=>impulse('unknown',48000,1));
    assert.throws(()=>impulse('arena',1e7,0));
});
test('Moving camera places the performer, targets stay screen-relative and calm mode stays fixed',()=>{
    const angle={eye:[0,0,4],target:[0,0,0],lead:[1,0,0]},reverse={...angle,eye:[0,0,-4]};
    assert.ok(location({resultCue:'clear'},1,angle)[0]>0);
    assert.ok(location({resultCue:'clear'},1,reverse)[0]<0);
    assert.deepEqual(location({crowd:'impact'},1,{...reverse,calm:true}),[0,0,-1]);
    const note={note:{lane:0,x:0,y:.25}};
    assert.deepEqual(location(note,.8,angle),location(note,.8,reverse));
    assert.ok(location(note,1)[0]<0&&location(note,1)[1]>0);
    const m=new Float32Array(16);m[12]=2;m[13]=3;m[14]=-2;
    assert.deepEqual(scene({director:{models:[{bones:[{name:'頭',world:m}]}]}}).lead,[2,3,-2]);
    assert.deepEqual(location({},1,{eye:[NaN,2,3],target:[0,0,0]}),[0,0,-1]);
});
test('Missing 3D nodes revert to one dry path with no connection leak',()=>{
    const links=new Set(),source={connect(x){links.add(x)},disconnect(){links.clear()}},out={};
    const ctx={createGain:()=>({gain:{},disconnect(){}})};
    const room=new Room();
    const disconnect=room.route(ctx,source,out,{note:{lane:5}},{soundSpace:'headphones'});
    assert.equal(disconnect,null);
    assert.equal(room.last.fallback,true);
    assert.deepEqual([...links],[out]);
    assert.equal(room.buses.size,0);
});
test('Context replacement frees return nodes and cached responses, muted cues allocate nothing',()=>{
    const a={ctx:{state:'running'},sfxGain:{},sfxVolume:0};
    const bank=new SoundBank(a);
    const values={soundSpace:'headphones',hallPreset:'sakura',stageSpread:.9};
    assert.equal(bank.play({rating:'COOL',note:{lane:2}},values),false);
    assert.equal(bank.room.responses.size,0);
    let freed=0;
    bank.room.responses.set('sakura',{});
    bank.room.buses.set('hits',{nodes:[{disconnect(){freed++}}]});
    bank.prepareContext({state:'running'});
    assert.equal(freed,1);assert.equal(bank.room.responses.size,0);
});
