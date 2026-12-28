'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../../src/core.js');
require('../../src/creator.js');
const chart=C.validateChart({id:'delivery',difficulty:'NORMAL',notes:[
    {time:1,lane:0,type:'hold',duration:1},
    {time:1,lane:1},{time:1.5,lane:4,type:'slide'},
    {time:1.75,lane:4,type:'chain',duration:.25},
    {time:2,lane:2},{time:2,lane:3},{time:2.5,lane:5,type:'slide'}
]});
function take(engine,inputs,endTime=3){
    return {format:'DIVA-PULSE-REPLAY',version:1,engine:C.VERSION,chart:engine.chart,
        inputs,endTime,judgmentProfile:engine.profile,delivery:{version:1,end:engine.lastTime}};
}
function act(engine,inputs,time,lane,down){
    inputs.push(C.replayEntry(inputs,engine,time,lane,down));
    if(down)engine.press(lane,time);
    else engine.release(lane,time);
}
function playback(tape,hz){
    const r=C.validateReplay(JSON.parse(JSON.stringify(tape)));
    const e=new C.JudgeEngine(r.chart,{judgmentProfile:r.judgmentProfile});
    let cursor=0;
    for(let i=0;i<Math.ceil(r.endTime*hz);i++)cursor=C.advanceRecorded(e,r,cursor,i/hz);
    cursor=C.advanceRecorded(e,r,cursor,r.endTime);
    assert.equal(cursor,r.inputs.length);
    return e.finish();
}
test('A delayed release retains a HOLD already awarded, no migration of old V1 inputs',()=>{
    const e=new C.JudgeEngine(chart),inputs=[];
    act(e,inputs,1,0,true);e.update(1.1);act(e,inputs,1.05,0,false);e.update(3);
    const r=take(e,inputs);
    assert.equal(e.finish().score,1020);
    assert.deepEqual(inputs[1],{time:1.1,lane:0,down:false,judgedAt:1.05,settledAt:1.1});
    assert.equal(C.simulateReplay(r).score,1020);
    delete r.delivery;inputs[1]={time:1.05,lane:0,down:false};
    assert.equal(C.simulateReplay(r).score,1010);
});
test('Delayed clock fields and version are bounded before playback',()=>{
    const r=take(new C.JudgeEngine(chart),[{lane:0,time:1,down:true,settledAt:1,judgedAt:.99}]);
    for(const delivery of [null,{}, {version:2,end:1},{version:1,end:Infinity},{version:1,end:7654}]){
        assert.throws(()=>C.validateReplay({...r,delivery}),/Horloge/);
    }
    for(const attr of ['settledAt','judgedAt']){
        for(const value of [2,-42,'1',NaN,null,undefined]){
            assert.throws(()=>C.validateReplay({...r,inputs:[{...r.inputs[0],[attr]:value}]}),/Horodatage/);
        }
    }
});
for(const profile of ['standard','precision','accessible']){
    test(profile+' · chord, HOLD, chain and expired tap, uneven input delivery at 0/24/60/144 Hz',()=>{
        const e=new C.JudgeEngine(chart,{judgmentProfile:profile}),inputs=[];
        const press=(t,l)=>act(e,inputs,t,l,true),release=(t,l)=>act(e,inputs,t,l,false);
        e.update(1.05);press(1,0);press(1,1);release(1.03,1);
        press(1.5,4);e.update(1.8);
        release(1.73,4);release(1.65,0);
        e.update(2.21);press(2,2);release(2.01,2);press(1.99,3);release(2.04,3);
        press(2.5,5);release(2.51,5);e.update(3);
        const r=take(e,inputs),live=e.finish();
        assert.equal(live.holdBonus,170);
        assert.equal(live.score,5170);
        assert.equal(live.maxCombo,4);
        assert.equal(live.counts.MISS,2);
        for(const simulated of [C.simulateReplay(r),...[0,24,60,144].map(hz=>playback(r,hz))]){
            assert.deepEqual(simulated,live);
        }
    });
    test(profile+' · 240 takes with variable latency and a compensated end',()=>{
        let seed=412;
        const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        for(let i=0;i<240;i++){
            const e=new C.JudgeEngine(chart,{judgmentProfile:profile}),inputs=[];
            const batch=[];
            for(const n of chart.notes){
                if(n.type==='chain'||random()<.1)continue;
                const t=n.time+random()*.2-.1;
                batch.push([t,n.lane,true,t+random()*.24]);
                const up=t+(n.type==='hold'?1:n.type==='slide'?.34:.05)*random();
                batch.push([up,n.lane,false,Math.max(batch.at(-1)[3],up+random()*.14)]);
            }
            batch.sort((a,b)=>a[3]-b[3]);
            let frame=0;
            for(const [t,lane,down,delivered] of batch){
                while(frame+.05<delivered){frame+=.05;e.update(frame);}
                act(e,inputs,t,lane,down);
            }
            e.update(3);
            const r=take(e,inputs,i%2?2.8:3.2),live=e.finish();
            for(const simulated of [C.simulateReplay(r),playback(r,[24,60,144][i%3])]){
                assert.deepEqual(simulated,live,'take '+i);
            }
        }
    });
}

test('A stale display pass cannot erase the timestamp of an already awarded HOLD',()=>{
    const manual=C.validateChart({id:'stale',notes:[
        {time:1,lane:0,type:'hold',duration:1},{time:1,lane:1},{time:2,lane:3}
    ]});
    for(const frames of [[],[1.05],[1.08,1.05],[.88,.8,1,1.01,1.025,1.05]]){
        const e=new C.JudgeEngine(manual),inputs=[];
        act(e,inputs,1,0,true);act(e,inputs,1,1,true);act(e,inputs,1,1,false);
        e.update(1.1);
        for(const t of frames)e.update(t);
        assert.equal(e.lastTime,1.1);
        act(e,inputs,1.05,0,false);
        assert.deepEqual(inputs[3],{time:1.1,lane:0,down:false,judgedAt:1.05,settledAt:1.1});
        act(e,inputs,2,3,true);act(e,inputs,2,3,false);e.update(3);
        const live=e.finish(),r=take(e,inputs);
        assert.equal(live.holdBonus,20);
        assert.equal(live.score,3020);
        for(const hz of [0,24,60,144,240])assert.deepEqual(playback(r,hz),live);
        e.reset(0,3);
        e.update(.9);
        assert.equal(e.lastTime,.9);
        assert.equal(e.holdBonus,0);
    }
});
