'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const C=require('../../src/core.js');

// Exercise the actual App class without booting any controls or audio device.
const source=fs.readFileSync(require.resolve('../../src/app.js'),'utf8');
const parts=source.split('    const app = new App();');
assert.equal(parts.length,2);
const scope={PulseCore:C,PulseServices:{wave:b=>[b.duration]},PulseStage:{},matchMedia:()=>({matches:false})};
vm.runInNewContext(parts[0]+'})(globalThis);',scope);
const first=()=>({id:'model',duration:62.9375,audioAsset:'a'});
function fixture(){
    const song=first();
    return Object.assign(Object.create(scope.PulseAppClass.prototype),{song,buffers:new Map(),
        audio:{async init(){},async decode(b){return b}},
        store:{async get(){return {blob:{duration:62.93750566893424}}}}});
}
test('Audition leaves authored beat boundaries stable across integral PCM frame rounding',async()=>{
    const app=fixture();
    const buffer=await app.prepareAudio();
    assert.equal(app.song.duration,62.9375);
    assert.deepEqual(app.song.waveform,[62.93750566893424]);
    assert.equal(await app.prepareAudio(),buffer);
    const another={...first(),id:'other',duration:59};
    app.song=another;
    assert.equal((await app.prepareAudio()).duration,62.93750566893424);
    assert.equal(another.duration,62.93750566893424);
    assert.equal(app.buffers.get('model'),buffer);
});

for(const part of ['init','get','decode']){
    test('Previous song stays isolated after a delayed '+part,async()=>{
        const app=fixture(),original=app.song;
        const service=part==='get'?app.store:app.audio;
        const normal=service[part],pending=Promise.withResolvers(),entered=Promise.withResolvers();
        service[part]=async(...args)=>{
            service[part]=normal;
            entered.resolve();
            await pending.promise;
            return normal(...args);
        };
        const old=app.prepareAudio();
        await entered.promise;
        const selected=app.song={id:'current',duration:37.5,audioAsset:'b'};
        const clip={duration:37.5};
        app.buffers.set(selected.id,clip);
        await app.prepareAudio();
        pending.resolve();
        await assert.rejects(old,/morceau a changé/);
        assert.equal(app.song,selected);
        assert.equal(app.buffer,clip);
        assert.equal(app.bufferId,selected.id);
        assert.equal(app.buffers.size,1);
        assert.deepEqual(selected.waveform,[37.5]);
        assert.equal(selected.duration,37.5);
        assert.deepEqual(original,first());
    });
}
