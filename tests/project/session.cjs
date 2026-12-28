const test=require('node:test');
const assert=require('node:assert/strict');
const {Samples,Session,audioStats}=require('../../src/session-meter.js');
test('A bounded rolling distribution does not forget session maxima or fabricated zeroes',()=>{
    const s=new Samples(6);
    assert.deepEqual(s.summary(),{total:0,window:0,p50:null,p95:null,p99:null,max:null,over50:0});
    for(const v of [NaN,-1,88,5,10,20,30,40,50,Infinity])s.add(v);
    assert.deepEqual(s.summary(),{total:7,window:6,p50:20,p95:50,p99:50,max:88,over50:1});
});
test('Metrics split display, rendering and audio, excluding paused intervals and private inputs',()=>{
    const ctx=new EventTarget();
    ctx.playbackStats={underrunEvents:4,underrunDuration:.5};
    const app={mode:'practice',audio:{ctx},stage:{available:true,resources:()=>({models:4,geometryBytes:123,textureBytes:400}),
        frame:0,adaptiveRendering:true,budget:{level:1},drawCalls:50,trianglesSaved:1245,animationMs:7,submissionMs:2}};
    const meter=new Session(app,'emulated');
    meter.input('key-Secret');meter.input('pad-axis-1');meter.input('unknown:secret');
    for(let i=0;i<8;i++){
        if(!(i%2))app.stage.frame++;
        meter.sample(i*16,app);
    }
    meter.suspend();
    meter.sample(13160,app);meter.sample(13176,app);
    ctx.playbackStats.underrunEvents=5;
    ctx.state='interrupted';
    ctx.dispatchEvent(new Event('statechange'));
    const r=meter.end(app,'exit');
    ctx.dispatchEvent(new Event('statechange'));
    assert.equal(r.displayMs.max,16);
    assert.equal(r.sceneMs.p99,32);
    assert.equal(r.animationMs.total,4);
    assert.equal(r.trianglesSaved,4980);
    assert.deepEqual(r.inputs,['key','pad','autre']);
    assert.ok(!JSON.stringify(r).toLowerCase().includes('secret'));
    assert.equal(r.audio.underrunEvents,1);
    assert.equal(r.contextInterruptions,1);
    assert.equal(meter.interruptions,1);
    assert.deepEqual(r.levels,[0,4,0]);
});
test('An unavailable audio counter is never reported as a successful test',()=>{
    for(const context of [null,{}, {playbackStats:{}},{get playbackStats(){throw Error()}}])
        assert.equal(audioStats(context),null);
});
