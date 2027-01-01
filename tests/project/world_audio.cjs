const test=require('node:test');
const assert=require('node:assert/strict');
const R=require('../../src/room-audio.js');
test('New worlds have distinct bounded stereo acoustics with a silent predelay',()=>{
    const signatures=new Set();
    for(const id of ['foundry','cathedral','abyss','greenhouse']){
        const a=R.impulse(id,48000,0),b=R.impulse(id,48000,1);
        assert.deepEqual(a,R.impulse(id,48000,0));
        assert.equal(a.length,Math.ceil(R.halls[id].decay*48000));
        assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));
        const first=a.findIndex(v=>Math.abs(v)>1e-8);
        assert.equal(first,Math.round(R.halls[id].delays[0]*48));
        assert.ok(a.slice(0,first).every(v=>v===0));
        assert.ok(a.every(v=>Math.abs(v)<1));
        assert.notDeepEqual(a,b);
        assert.equal(R.options({hallPreset:id}).hallPreset,id);
        signatures.add(a.length+':'+first);
    }
    assert.equal(signatures.size,4);
});
