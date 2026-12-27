'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../../src/automap-core.js');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);

// Independent clock, including accelerando and ritardando. Timings are
// calculated before any audio is synthesized or analyzed.
function metronome(bpm,rubato=0,steps=88,offset=.671){
 const sr=22050,truth=[];
 let now=offset;
 for(let i=0;i<steps;i++){
    truth.push(now);
    now+=60/(bpm*(1+rubato*Math.sin(2*Math.PI*i/32)));
 }
 const pcm=new Float32Array(Math.ceil((now+.03)*sr));
 for(let k=0;k<truth.length;k++){
    const at=Math.round(truth[k]*sr);
    for(let i=0;i<2200;i++){
       const t=i/sr;
       pcm[at+i]=Math.sin(2*Math.PI*(k%4?606:913)*t)*Math.exp(-34*t)*(k%4?.55:.9);
    }
 }
 const analysis=C.analyzeMusicPCM(pcm,sr);
 const map=C.estimateTempoMap(analysis),base=Math.round(C.beatAtTime(map,truth[0],analysis.phase));
 const gaps=truth.map((t,i)=>Math.abs(t-C.timeAtBeat(map,base+i,analysis.phase)));
 return {analysis,map,gaps};
}

test('A fast beat and a slow beat are not folded to the same tempo',()=>{
    for(const bpm of [185,90]){
        const {analysis:a,map,gaps}=metronome(bpm);
        assert.equal(map.length,1);
        assert.ok(Math.max(...gaps)<.004);
        assert.ok(Math.abs(a.bpm-bpm)<.01);
        if(bpm===185){
            assert.ok(a.octaveAmbiguous && a.confidence<.5);
            const free=C.generateChartFamily(a,{quantize:true});
            const fixed=C.generateChartFamily(a,{quantize:true,bpm});
            assert.ok(free.charts.every(c=>!c.generator.quantize && c.generator.timing.ambiguous));
            assert.ok(fixed.charts.every(c=>c.generator.quantize && c.generator.timing.method==='manual'));
        }
    }
});
test('Continuous changes in both directions retain beat numbers, phase and confidence',()=>{
    for(const [bpm,variation] of [[134,.125],[104,.09],[162,.143],[82,.05]]){
        const {analysis:a,map,gaps}=metronome(bpm,variation);
        assert.ok(a.variableTempo&&map.length>2);
        if(variation>.08)assert.ok(a.expressive);
        assert.equal(a.tempoMethod,'accents');
        assert.ok(Math.max(...gaps)<.035);
        assert.ok(map.every(m=>m.confidence>0 && m.confidence<=1));
        const family=C.generateChartFamily(a,{seed:7});
        assert.ok(family.report.ok && family.report.sharedAnchors);
        for(const c of family.charts){
            assert.deepEqual(c.generator.timing.segments,map);
            assert.equal(c.generator.algorithmRevision,20);
        }
    }
});
test('A local adjustment keeps the tempo keys and beats outside the selected interval',()=>{
    const rng=C.rng(4763);
    const c=C.validateChart({id:'curve',bpm:115,offset:.131,gridOffset:.173,
        tempoMap:[{time:0,bpm:115},{time:5.52,bpm:156},{time:6.25,bpm:138},{time:7.625,bpm:124}],
        notes:[{id:'p',time:6.42,lane:1,type:'hold',duration:.43,locked:true}]});
    const unchanged=structuredClone(c),origin=C.timeToBeat(c,c.gridOffset);
    for(let i=0;i<200;i++){
        const point=4.8+3*rng(),delta=(rng()-.5)*.11;
        const {chart,number,from,to,previous,next}=C.shiftPulse(c,point,delta,2+i%4,19);
        assert.deepEqual(chart.notes,c.notes);
        near(next,previous+delta);
        near(C.timeToBeat(chart,next),origin+number);
        near(C.beatToTime(chart,origin+number),next);
        for(const t of [0,.5,from-.001,from,to,to+.001,13,16.125]){
            near(C.timeToBeat(chart,t),C.timeToBeat(c,t));
        }
        for(const key of c.tempoMap){
            const destination=C.beatToTime(chart,C.timeToBeat(c,key.time));
            assert.ok(chart.tempoMap.some(k=>Math.abs(k.time-destination)<1e-6));
        }
    }
    assert.deepEqual(c,unchanged);
    for(const args of [[0,.01,2],[6,.32,2],[6,NaN,2],[6,.01,0],[6,.01,1.5],[21,.01,2]])
        assert.throws(()=>C.shiftPulse(c,...args,19));
    assert.throws(()=>C.shiftPulse({...c,tempoMap:[{time:0,bpm:398}]},.925,.025,1,18));
    assert.deepEqual(c,unchanged);
});
test('Tap tempo rejects unstable and unordered taps and tolerates a missed pulse',()=>{
    assert.equal(C.tapPeriod([0,502,1001]).bpm,undefined);
    assert.equal(C.tapPeriod([0,500,1000,1500,2500,3000,3500]).bpm,120);
    assert.ok(C.tapPeriod([0,150,470,1400,1600,2980]).unstable);
    assert.throws(()=>C.tapPeriod([2000,1100,1200,1430]));
    assert.throws(()=>C.tapPeriod([NaN]));
    assert.throws(()=>C.tapPeriod(Array.from({length:13},(_,i)=>500*i)));
});
