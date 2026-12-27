/* PER-01. The stage budget owns no audio, input or presentation clock. */
const test=require('node:test');
const assert=require('node:assert/strict');
const {SceneBudget}=require('../../src/stage.js');

function setup(){
    let now=0;
    const b=new SceneBudget();
    const tick=(ms,draw=true,interactive=true,tier=b.level)=>{
        if(draw)b.submitted(tier);
        b.observe(now+=ms,true,true,interactive);
        return b.level;
    };
    tick(0,false);
    return {b,tick};
}

test('Two actual slow draws at minimum detail preserve the last frame for this take',()=>{
    const {b,tick}=setup();
    assert.equal(tick(1900),2);
    assert.equal(tick(16,false),2);
    assert.equal(tick(130),2);
    assert.equal(b.hold,null);
    assert.equal(tick(1450),2);
    assert.deepEqual(b.hold,{afterMs:3496,stallMs:1450,stalls:2});
    b.suspend();
    assert.equal(b.hold.stalls,2);
    b.startTake();
    assert.equal(b.hold,null);
    assert.equal(b.level,2);
    tick(1600,false);
    for(let i=0;i<180;i++)tick(16);
    assert.equal(b.level,0);
    assert.equal(b.hold,null);
});

test('The same stalled scene cannot be charged twice, including after a pause',()=>{
    const {b,tick}=setup();
    tick(350);
    tick(80);
    for(let i=0;i<100;i++)tick(123,false);
    assert.equal(b.stalls,1);
    assert.equal(b.hold,null);
    b.submitted(2);
    b.suspend();
    tick(17_000,false);
    tick(210);
    assert.equal(b.stalls,1);
    assert.equal(b.hold,null);
    for(let i=0;i<12;i++)tick(16,false);
    tick(230,false);
    assert.equal(b.stalls,0);
    assert.equal(b.hold,null);
});

test('Forced LOD, isolated hitches and an alternating display and scene cadence',()=>{
    const {b,tick}=setup();
    tick(125); assert.equal(b.level,1);
    tick(160); assert.equal(b.level,2);
    for(let i=0;i<4;i++){
        tick(70);
        for(let j=0;j<20;j++)tick(16,j%2===0);
    }
    assert.equal(b.hold,null);
    b.reset();
    tick(1,false);
    for(let i=0;i<4;i++){
        b.submitted(2);
        tick(16,false);
        tick(76,false);
    }
    assert.deepEqual(b.hold,{afterMs:368,stallMs:76,stalls:4});
    b.reset();
    assert.equal(b.level,0);
    assert.equal(b.hold,null);
});

test('PV playback and a disabled adaptive setting never freeze a scene',()=>{
    const {b,tick}=setup();
    for(let i=0;i<25;i++){
        tick(5000,true,false,2);
        tick(70,true,false,2);
    }
    assert.equal(b.hold,null);
    b.startTake();
    for(let i=0;i<25;i++){
        b.submitted(2);
        b.observe(i*130,true,false,true);
    }
    assert.equal(b.hold,null);
    assert.equal(b.level,0);
});

const {openingFrame}=require('../../src/scene-resources.js');
test('Opening uses a yielded zero-time fence and releases it on success or cancellation',async()=>{
    for(const outcome of ['ok','cancel','lost','wait-failed','exhausted']){
        let active=true,lost=false,elapsed=0,deleted=0,drawn=0,checks=0,woke=0,flushed=0;
        const sync={};
        const gl={
            TIMEOUT_EXPIRED:1,WAIT_FAILED:2,CONDITION_SATISFIED:3,
            isContextLost:()=>lost,
            fenceSync:()=>sync,
            deleteSync(token){assert.equal(token,sync);deleted++},
            clientWaitSync(token,flags,t){
                checks++;
                assert.ok(woke>=checks);
                assert.equal(flags,0);assert.equal(t,0);assert.equal(token,sync);
                if(outcome==='wait-failed')return gl.WAIT_FAILED;
                if(outcome==='exhausted'||checks<4)return gl.TIMEOUT_EXPIRED;
                return gl.CONDITION_SATISFIED;
            },
            flush(){flushed++}
        };
        const frame=await openingFrame(gl,()=>++drawn,()=>active,()=>elapsed,async()=>{
            elapsed+=10;woke++;
            if(woke===2){
                if(outcome==='lost')lost=true;
                if(outcome==='cancel')active=false;
            }
        });
        assert.equal(drawn,1);
        assert.equal(flushed,1);
        assert.equal(deleted,lost?0:1);
        assert.deepEqual(frame,outcome==='ok'?{ms:40,pending:false}:
            outcome==='exhausted'?{ms:1000,pending:true}:null);
    }
});
test('Opening on a slow device requires a second low-detail measurement before freezing',()=>{
    const b=new SceneBudget();
    const slow={tier:2,ms:240,pending:false};
    for(const samples of [[],[slow],[slow,{tier:2,ms:30,pending:false}],
        [{...slow,tier:0}],[{...slow,pending:true}]]){
        b.startTake(samples);
        assert.equal(b.hold,null);
    }
    b.startTake([slow,slow]);
    assert.deepEqual(b.hold,{afterMs:0,stallMs:240,stalls:2});
    b.startTake();
    assert.equal(b.hold,null);
});

test('The library downshifts after a long presentation, stays live and ignores idle gaps',()=>{
    const b=new SceneBudget();
    b.observe(0,false,true);
    b.observe(1250,false,true);
    assert.equal(b.level,0);
    b.submitted(0);
    b.observe(2500,false,true);
    assert.equal(b.level,2);
    for(let i=1;i<=12;i++){
        b.submitted(2);
        b.observe(2500+i*1200,false,true);
    }
    assert.equal(b.hold,null);
    assert.equal(b.level,2);
    assert.equal(b.stalls,0);
});
